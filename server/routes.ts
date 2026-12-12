import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Router } from 'express';
import {
  getClientIp,
  hashPassword,
  isRecycleBinAuthorized,
  requireAdminOrDirector,
  requireAuth,
  requirePermission,
  signAuthToken,
  verifyAuthToken,
  verifyEnvAdminPasscode,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import { broadcastChatDelete, broadcastChatMessage } from './chatWs.ts';
import {
  generateNextAdmissionNumber,
  generateNextExpenseCode,
  generateNextReceiptNumber,
  generateNextStaffId,
  getDb,
  getKampalaDateAndTime,
  recalculateClassBalances,
  recalculateStudentBalance,
  recordActivityLog,
  recordTransactionNotification,
  rollForwardStudentAccount,
  STUDENT_CURRENT_TERM_FEE_SQL,
  STUDENT_CYCLE_PAID_SQL,
  STUDENT_TOTAL_FEE_SQL,
} from './db.ts';
import {
  calculatePleResults,
  defaultTeacherRemark,
  isUpperPrimaryEligible,
  scoreToPleGrade,
} from '../src/shared/grading.ts';
import { buildSystemManualPdfBytes } from '../src/shared/systemManualPdf.ts';
import {
  computeStudentIdValidity,
  FEES_2027,
  getAccountNameForCategory,
  getDefaultPermissionsForRole,
  hasPermission,
  normalizePermissions,
  PAYMENT_ACCOUNT_META,
  type AuthUser,
  type ChatMessage,
  type ChatRoomId,
  type DashboardRevenueCategoryItem,
  type PaymentCategory,
  type PermissionKey,
  type RecycleBinEntityType,
  type ReportCardSubjectRow,
  type StaffPayment,
  type StaffPaymentDemandSummary,
  type Student,
  type StudentAttendanceRecord,
  type StudentReportCard,
  type StudentReportCardResponse,
  type TeacherAttendanceRecord,
  type UserRole,
} from '../src/shared/types.ts';

const VALID_PAYMENT_CATEGORIES = new Set<string>(PAYMENT_ACCOUNT_META.map((m) => m.category));

function normalizePaymentCategory(raw: unknown): PaymentCategory {
  if (typeof raw === 'string' && VALID_PAYMENT_CATEGORIES.has(raw.trim())) {
    return raw.trim() as PaymentCategory;
  }
  return 'Tuition Fees';
}

export function createApiRouter(): Router {
  const router = Router();
  const db = getDb();
  const UPLOADS_ROOT = path.resolve(process.cwd(), 'data', 'uploads');

  const archiveToRecycleBin = (opts: {
    entityType: RecycleBinEntityType;
    entityId: number;
    displayName: string;
    summary: string;
    payload: unknown;
    user: AuthUser;
  }) => {
    db.prepare(
      `INSERT INTO recycle_bin (entity_type, entity_id, display_name, summary, payload_json, deleted_by, deleted_by_role)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      opts.entityType,
      opts.entityId,
      opts.displayName.slice(0, 160),
      opts.summary.slice(0, 400),
      JSON.stringify(opts.payload),
      opts.user.full_name || opts.user.username,
      opts.user.role
    );
  };

  const persistPhotoIfInline = (rawPhoto: unknown, folder: 'student_photos' | 'photos'): string | null => {
    if (typeof rawPhoto !== 'string' || !rawPhoto.trim()) return null;
    const trimmed = rawPhoto.trim();
    const uploadPattern =
      folder === 'student_photos'
        ? /^\/api\/uploads\/student_photos\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/
        : /^\/api\/uploads\/photos\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/;
    if (uploadPattern.test(trimmed)) return trimmed;

    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
    if (!match) return null;
    const rawExt = match[1].toLowerCase();
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) return null;
    const targetDir = path.join(UPLOADS_ROOT, folder);
    fs.mkdirSync(targetDir, { recursive: true });
    const prefix = folder === 'student_photos' ? 'stu' : 'photo';
    const fileName = `${prefix}_${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(targetDir, fileName), buffer);
    return `/api/uploads/${folder}/${fileName}`;
  };

  // ---------------- AUTHENTICATION & BOOTSTRAP ----------------

  router.get('/auth/status', (_req, res) => {
    const row = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
    const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    res.json({
      initialized: row.count > 0 || envPasscodeConfigured,
      userCount: row.count,
      envPasscodeConfigured,
    });
  });

  router.post('/auth/setup', (req, res) => {
    const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const existing = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };

    if (existing.count > 0 || envPasscodeConfigured) {
      res.status(409).json({ error: 'System authentication is already initialized. Please sign in.' });
      return;
    }

    const {
      adminUsername,
      adminFullName,
      adminPassword,
      provisionStaffAccounts,
      bursarPassword,
      teacherPassword,
    } = req.body ?? {};

    const cleanUsername = typeof adminUsername === 'string' ? adminUsername.trim().toLowerCase() : '';
    const cleanFullName = typeof adminFullName === 'string' ? adminFullName.trim() : '';

    if (!cleanUsername || cleanUsername.length < 3 || !/^[a-z0-9._-]+$/.test(cleanUsername)) {
      res.status(400).json({ error: 'Admin username must be at least 3 characters (letters, numbers, ., _, -).' });
      return;
    }
    if (!cleanFullName || cleanFullName.length < 2) {
      res.status(400).json({ error: 'Admin full name is required.' });
      return;
    }
    if (typeof adminPassword !== 'string' || adminPassword.length < 6) {
      res.status(400).json({ error: 'Admin password must be at least 6 characters.' });
      return;
    }

    if (provisionStaffAccounts) {
      if (typeof bursarPassword !== 'string' || bursarPassword.length < 6) {
        res.status(400).json({ error: 'Bursar password must be at least 6 characters.' });
        return;
      }
      if (typeof teacherPassword !== 'string' || teacherPassword.length < 6) {
        res.status(400).json({ error: 'Teacher password must be at least 6 characters.' });
        return;
      }
    }

    db.exec('BEGIN');
    try {
      const insertUser = db.prepare(
        `INSERT INTO users (username, full_name, role, password_hash, assigned_class, permissions, status)
         VALUES (?, ?, ?, ?, ?, ?, 'Active')`
      );

      const adminPermissions = getDefaultPermissionsForRole('admin');
      const adminResult = insertUser.run(
        cleanUsername,
        cleanFullName,
        'admin',
        hashPassword(adminPassword),
        'All Classes',
        JSON.stringify(adminPermissions)
      );

      if (provisionStaffAccounts) {
        insertUser.run(
          'bursar',
          'Ms. Namukasa Esther',
          'bursar',
          hashPassword(bursarPassword),
          'Finance Office',
          JSON.stringify(getDefaultPermissionsForRole('bursar'))
        );
        insertUser.run(
          'teacher',
          'Mrs. Nakato Grace',
          'teacher',
          hashPassword(teacherPassword),
          'P7 Blue',
          JSON.stringify(getDefaultPermissionsForRole('teacher'))
        );
      }

      const authUser: AuthUser = {
        id: Number(adminResult.lastInsertRowid),
        username: cleanUsername,
        full_name: cleanFullName,
        role: 'admin',
        assigned_class: 'All Classes',
        status: 'Active',
        permissions: adminPermissions,
      };

      recordActivityLog(db, {
        user_id: authUser.id,
        username: authUser.username,
        user_role: authUser.role,
        action: 'BOOTSTRAP_ADMIN',
        module: 'auth',
        target_id: String(authUser.id),
        details: provisionStaffAccounts
          ? 'Completed initial system setup and provisioned Headteacher, Bursar, and Teacher accounts.'
          : 'Completed initial Headteacher system setup.',
        ip_address: getClientIp(req),
      });

      db.exec('COMMIT');

      const token = signAuthToken(authUser);
      res.status(201).json({ token, user: authUser });
    } catch (err) {
      db.exec('ROLLBACK');
      const msg = err instanceof Error ? err.message : 'Setup failed';
      res.status(400).json({ error: msg });
    }
  });

  router.post('/auth/login', (req, res) => {
    const { username, password } = req.body ?? {};
    const cleanUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
    const rawPassword = typeof password === 'string' ? password : '';

    if (!cleanUsername || !rawPassword) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const ip = getClientIp(req);

    // Optional server-side ADMIN_PASSCODE override for admin/headteacher login
    if ((cleanUsername === 'admin' || cleanUsername === 'headteacher') && verifyEnvAdminPasscode(rawPassword)) {
      const adminUser: AuthUser = {
        id: 0,
        username: cleanUsername,
        full_name: 'Mr. Ssemakula David (Headteacher)',
        role: 'admin',
        assigned_class: 'All Classes',
        status: 'Active',
        permissions: getDefaultPermissionsForRole('admin'),
      };
      recordActivityLog(db, {
        user_id: null,
        username: adminUser.username,
        user_role: adminUser.role,
        action: 'LOGIN_SUCCESS',
        module: 'auth',
        details: 'Headteacher signed in via environment passcode.',
        ip_address: ip,
      });
      res.json({ token: signAuthToken(adminUser), user: adminUser });
      return;
    }

    const userRow = db
      .prepare('SELECT id, username, full_name, role, password_hash, assigned_class, permissions, status FROM users WHERE username = ?')
      .get(cleanUsername) as
      | {
          id: number;
          username: string;
          full_name: string;
          role: UserRole;
          password_hash: string;
          assigned_class: string | null;
          permissions: string | null;
          status: 'Active' | 'Inactive';
        }
      | undefined;

    if (!userRow || !verifyPassword(rawPassword, userRow.password_hash)) {
      recordActivityLog(db, {
        user_id: userRow?.id ?? null,
        username: cleanUsername,
        user_role: userRow?.role ?? 'unknown',
        action: 'LOGIN_FAILED',
        module: 'auth',
        details: `Failed sign-in attempt for username "${cleanUsername}".`,
        ip_address: ip,
      });
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    if (userRow.status !== 'Active') {
      recordActivityLog(db, {
        user_id: userRow.id,
        username: userRow.username,
        user_role: userRow.role,
        action: 'LOGIN_BLOCKED',
        module: 'auth',
        details: 'Sign-in blocked because account is marked Inactive.',
        ip_address: ip,
      });
      res.status(403).json({ error: 'This account is inactive. Contact the Headteacher.' });
      return;
    }

    const authUser: AuthUser = {
      id: userRow.id,
      username: userRow.username,
      full_name: userRow.full_name,
      role: userRow.role,
      assigned_class: userRow.assigned_class,
      status: userRow.status,
      permissions: normalizePermissions(userRow.permissions, userRow.role),
    };

    recordActivityLog(db, {
      user_id: authUser.id,
      username: authUser.username,
      user_role: authUser.role,
      action: 'LOGIN_SUCCESS',
      module: 'auth',
      details: `${authUser.full_name} (${authUser.role}) signed into HANNA SMS.`,
      ip_address: ip,
    });

    res.json({ token: signAuthToken(authUser), user: authUser });
  });

  router.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    recordActivityLog(db, {
      user_id: user.id || null,
      username: user.username,
      user_role: user.role,
      action: 'LOGOUT',
      module: 'auth',
      details: `${user.full_name} signed out.`,
      ip_address: getClientIp(req),
    });
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // ---------------- PUBLIC SCHOOL WEBSITE & ONLINE ADMISSIONS ----------------

  router.get('/public/school-info', (_req, res) => {
    const activeTermRow = db
      .prepare("SELECT term_name, academic_year FROM school_terms WHERE status = 'Active' ORDER BY id DESC LIMIT 1")
      .get() as { term_name: string; academic_year: string } | undefined;

    const activeTerm = activeTermRow ? `${activeTermRow.term_name} ${activeTermRow.academic_year}` : 'Term 1 2027';

    const activeStudents = (db.prepare("SELECT COUNT(*) AS count FROM students WHERE status = 'Active'").get() as { count: number }).count;
    const staffCount = (db.prepare("SELECT COUNT(*) AS count FROM staff WHERE status = 'Active'").get() as { count: number }).count;
    const classesCount = (db.prepare('SELECT COUNT(*) AS count FROM classes').get() as { count: number }).count;
    const p7Div1Count = (
      db
        .prepare(
          `SELECT COUNT(*) AS count FROM academic_marks am
           JOIN students s ON s.id = am.student_id
           JOIN classes c ON c.id = s.class_id
           WHERE c.class_name = 'P7' AND am.division = 'Division 1'`
        )
        .get() as { count: number }
    ).count;

    const classes = db
      .prepare(
        `SELECT id, class_name, stream,
                TRIM(class_name || ' ' || stream) AS full_label,
                termly_tuition_fee,
                boarding_tuition_fee
         FROM classes
         ORDER BY id ASC`
      )
      .all();

    const media = db
      .prepare(
        `SELECT id, slot_key, folder, filename, default_url, file_url, title, caption, category, is_custom, updated_at
         FROM website_media
         ORDER BY id ASC`
      )
      .all();

    res.json({
      school: {
        name: 'Hanna Islamic Primary School',
        motto: 'With Kuran We Live',
        po_box: 'P.O Box 1, Butaleja, Uganda',
        location: 'Muhula Road, Nampologoma, Butaleja District',
        email: 'biiroasadi804@gmail.com',
        phone: '+256706280591',
        tiktok: 'hannaislamic2017',
        active_term: activeTerm,
        admission_fee_minimum: 0,
      },
      stats: {
        active_students: activeStudents,
        staff_count: staffCount,
        classes_count: classesCount,
        ple_div1_count: p7Div1Count,
      },
      classes,
      media,
    });
  });

  router.post('/public/admissions/upload', (req, res) => {
    const { dataBase64 } = req.body ?? {};
    if (typeof dataBase64 !== 'string' || dataBase64.length === 0) {
      res.status(400).json({ error: 'Passport photo file data is required.' });
      return;
    }

    const cleanedBase64 = dataBase64.includes(',') ? dataBase64.split(',').pop() || '' : dataBase64;
    const buffer = Buffer.from(cleanedBase64, 'base64');

    if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
      res.status(400).json({ error: 'Passport photo must be under 3 MB.' });
      return;
    }

    let ext = '';
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      ext = 'jpg';
    } else if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      ext = 'png';
    } else if (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      ext = 'webp';
    } else {
      res.status(400).json({ error: 'Passport photo must be a valid JPEG, PNG, or WebP image.' });
      return;
    }

    const targetDir = path.resolve(UPLOADS_ROOT, 'student_photos');
    fs.mkdirSync(targetDir, { recursive: true });
    const fileName = `adm_${crypto.randomUUID()}.${ext}`;
    const destPath = path.resolve(targetDir, fileName);
    if (!destPath.startsWith(targetDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    fs.writeFileSync(destPath, buffer);
    res.status(201).json({ path: `/api/uploads/student_photos/${fileName}` });
  });

  router.post('/public/admissions', (req, res) => {
    const {
      full_name,
      gender,
      date_of_birth,
      class_id,
      section_type,
      include_lunch,
      include_uniform,
      include_admission,
      lin,
      guardian_name,
      guardian_phone,
      passport_photo,
      amount_paid,
      payment_method,
      payment_reference,
    } = req.body ?? {};

    const cleanName = typeof full_name === 'string' ? full_name.trim() : '';
    const cleanDob = typeof date_of_birth === 'string' ? date_of_birth.trim() : '';
    const cleanLin = typeof lin === 'string' ? lin.trim().slice(0, 60) : '';
    const cleanGuardian = typeof guardian_name === 'string' ? guardian_name.trim() : '';
    const cleanPhone = typeof guardian_phone === 'string' ? guardian_phone.trim() : '';
    const cleanRef = typeof payment_reference === 'string' ? payment_reference.trim().slice(0, 60) : '';
    const section: 'Day' | 'Boarding' = section_type === 'Boarding' ? 'Boarding' : 'Day';
    const wantLunch = section === 'Day' && Boolean(include_lunch);
    const wantUniform = Boolean(include_uniform);
    const wantAdmission = include_admission === undefined ? true : Boolean(include_admission);
    const cid = Number(class_id);
    const paid = Math.round(Number(amount_paid) || 0);

    if (cleanName.length < 2 || cleanName.length > 100) {
      res.status(400).json({ error: 'Learner full name is required (2-100 characters).' });
      return;
    }
    if (gender !== 'Male' && gender !== 'Female') {
      res.status(400).json({ error: 'Learner gender must be Male or Female.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDob)) {
      res.status(400).json({ error: 'Valid learner date of birth (YYYY-MM-DD) is required.' });
      return;
    }
    if (!Number.isInteger(cid) || cid <= 0) {
      res.status(400).json({ error: 'Please select the class for admission.' });
      return;
    }
    if (cleanGuardian.length < 2 || cleanGuardian.length > 100) {
      res.status(400).json({ error: 'Parent / Guardian full name is required.' });
      return;
    }
    if (!/^[0-9+\-\s()]{6,25}$/.test(cleanPhone)) {
      res.status(400).json({ error: 'Please enter a valid parent / guardian phone number.' });
      return;
    }
    if (!['Mobile Money', 'Bank Deposit', 'Cash'].includes(payment_method)) {
      res.status(400).json({ error: 'Payment method must be Mobile Money, Bank Deposit, or Cash.' });
      return;
    }
    if (paid < 0 || paid > 50000000) {
      res.status(400).json({
        error: 'Payment amount must be UGX 0 or a positive amount up to UGX 50,000,000.',
      });
      return;
    }

    const classRow = db
      .prepare(
        "SELECT id, TRIM(class_name || ' ' || stream) AS class_label, termly_tuition_fee, boarding_tuition_fee FROM classes WHERE id = ?"
      )
      .get(cid) as
      | { id: number; class_label: string; termly_tuition_fee: number; boarding_tuition_fee: number }
      | undefined;

    if (!classRow) {
      res.status(404).json({ error: 'Selected class does not exist.' });
      return;
    }

    const baseTuition = section === 'Boarding' ? classRow.boarding_tuition_fee : classRow.termly_tuition_fee;
    const expectedTotalFee =
      baseTuition +
      (wantLunch ? FEES_2027.LUNCH_FEE : 0) +
      (wantUniform ? FEES_2027.UNIFORM_FEE : 0) +
      (wantAdmission ? FEES_2027.ADMISSION_FEE : 0);

    let safePhoto: string | null = null;
    if (typeof passport_photo === 'string' && passport_photo.trim().length > 0) {
      const match = /^\/api\/uploads\/student_photos\/(adm_[a-zA-Z0-9-]+\.(?:jpg|jpeg|png|webp))$/.exec(
        passport_photo.trim()
      );
      if (match) {
        const baseDir = path.resolve(UPLOADS_ROOT, 'student_photos');
        const resolved = path.resolve(baseDir, match[1]);
        if (resolved.startsWith(baseDir + path.sep) && fs.existsSync(resolved)) {
          safePhoto = passport_photo.trim();
        }
      } else {
        safePhoto = persistPhotoIfInline(passport_photo, 'student_photos');
      }
    }

    const { date: kampalaToday } = getKampalaDateAndTime();
    const idIssuedYear = Number.parseInt(kampalaToday.slice(0, 4), 10) || new Date().getFullYear();
    const idValidUntilYear = computeStudentIdValidity(classRow.class_label, idIssuedYear).validUntilYear;
    const activeTermRow = db
      .prepare("SELECT term_name, academic_year FROM school_terms WHERE status = 'Active' ORDER BY id DESC LIMIT 1")
      .get() as { term_name: string; academic_year: string } | undefined;
    const termYear = activeTermRow ? `${activeTermRow.term_name} ${activeTermRow.academic_year}` : 'Term 1 2027';

    db.exec('BEGIN');
    try {
      const admissionNumber = generateNextAdmissionNumber(db);

      const stuRes = db
        .prepare(
          `INSERT INTO students (
             admission_number, lin, id_issued_year, id_valid_until_year,
             full_name, gender, date_of_birth, class_id,
             section_type, include_lunch, include_uniform, include_admission,
             guardian_name, guardian_phone, admission_date, passport_photo, fee_balance, status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')`
        )
        .run(
          admissionNumber,
          cleanLin,
          idIssuedYear,
          idValidUntilYear,
          cleanName,
          gender,
          cleanDob,
          classRow.id,
          section,
          wantLunch ? 1 : 0,
          wantUniform ? 1 : 0,
          wantAdmission ? 1 : 0,
          cleanGuardian,
          cleanPhone,
          kampalaToday,
          safePhoto,
          expectedTotalFee
        );

      const newStudentId = Number(stuRes.lastInsertRowid);
      const optionLabels = [
        `${section} Section`,
        ...(wantLunch ? ['Lunch'] : []),
        ...(wantUniform ? ['Uniform'] : []),
        ...(wantAdmission ? ['Admission Fee'] : []),
      ].join(', ');
      const paymentNotes = cleanRef
        ? `Online Admission 2027 (${optionLabels} · Ref: ${cleanRef})`
        : `Online Admission 2027 (${optionLabels})`;

      const createdPaymentIds: number[] = [];
      let primaryReceiptNumber = '';

      if (paid > 0) {
        let remaining = paid;
        const allocations: Array<{ category: PaymentCategory; amount: number; tag: string }> = [];

        if (wantAdmission && remaining > 0) {
          const alloc = Math.min(remaining, FEES_2027.ADMISSION_FEE);
          allocations.push({ category: 'Registration / Admission Fee', amount: alloc, tag: 'REG' });
          remaining -= alloc;
        }
        if (wantLunch && remaining > 0) {
          const alloc = Math.min(remaining, FEES_2027.LUNCH_FEE);
          allocations.push({ category: 'Lunch Fee', amount: alloc, tag: 'LNC' });
          remaining -= alloc;
        }
        if (wantUniform && remaining > 0) {
          const alloc = Math.min(remaining, FEES_2027.UNIFORM_FEE);
          allocations.push({ category: 'Uniform Fee', amount: alloc, tag: 'UNI' });
          remaining -= alloc;
        }
        if (remaining > 0) {
          allocations.push({ category: 'Tuition Fees', amount: remaining, tag: 'TUI' });
        }

        const baseReceiptNumber = generateNextReceiptNumber(db);
        primaryReceiptNumber = baseReceiptNumber;
        const insertPayStmt = db.prepare(
          `INSERT INTO finance_payments (
             receipt_number, student_id, term_year, payment_category, amount_paid, payment_method, payment_date, recorded_by, notes
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Online Admission Portal', ?)`
        );

        allocations.forEach((item, idx) => {
          const rct = idx === 0 ? baseReceiptNumber : `${baseReceiptNumber}-${item.tag}`;
          const payRes = insertPayStmt.run(
            rct,
            newStudentId,
            termYear,
            item.category,
            item.amount,
            payment_method,
            kampalaToday,
            `${paymentNotes} [${item.category}]`
          );
          createdPaymentIds.push(Number(payRes.lastInsertRowid));
        });
      }

      const remainingBalance = recalculateStudentBalance(db, newStudentId);

      recordActivityLog(db, {
        user_id: null,
        username: 'online_admission',
        user_role: 'public',
        action: 'ONLINE_ADMISSION',
        module: 'finance',
        target_id: primaryReceiptNumber || admissionNumber,
        details:
          paid > 0
            ? `Online admission registered ${cleanName} (${admissionNumber}) into ${classRow.class_label} [${section}] with ${payment_method} payment of UGX ${paid.toLocaleString('en-UG')} (Receipt ${primaryReceiptNumber}).`
            : `Online admission registered ${cleanName} (${admissionNumber}) into ${classRow.class_label} [${section}] with UGX 0 initial deposit (deferred payment).`,
        ip_address: getClientIp(req),
      });

      recordTransactionNotification(db, {
        title: 'Online Admission Registered',
        message:
          paid > 0
            ? `${cleanName} (${admissionNumber}) admitted to ${classRow.class_label} with UGX ${paid.toLocaleString('en-UG')} (${payment_method}).`
            : `${cleanName} (${admissionNumber}) admitted to ${classRow.class_label} (payment deferred).`,
        category: 'Admissions',
        entity_type: 'student',
        target_id: String(newStudentId),
        actor_name: cleanGuardian,
      });

      db.exec('COMMIT');

      const student = db
        .prepare(
          `SELECT s.*, TRIM(c.class_name || ' ' || c.stream) AS class_label,
                  ${STUDENT_CURRENT_TERM_FEE_SQL} AS current_term_fee,
                  ${STUDENT_TOTAL_FEE_SQL} AS termly_fee,
                  (${STUDENT_CYCLE_PAID_SQL}) AS total_paid
           FROM students s
           JOIN classes c ON c.id = s.class_id
           WHERE s.id = ?`
        )
        .get(newStudentId);

      const paySelectStmt = db.prepare(
        `SELECT fp.*, s.full_name AS student_name, s.admission_number,
                s.fee_balance AS student_balance,
                ${STUDENT_TOTAL_FEE_SQL} AS termly_fee,
                (${STUDENT_CYCLE_PAID_SQL}) AS total_paid,
                TRIM(c.class_name || ' ' || c.stream) AS class_label
         FROM finance_payments fp
         JOIN students s ON s.id = fp.student_id
         JOIN classes c ON c.id = s.class_id
         WHERE fp.id = ?`
      );
      const createdPayments = createdPaymentIds.map((pid) => {
        const row = paySelectStmt.get(pid) as Record<string, unknown>;
        return {
          ...row,
          account_name: getAccountNameForCategory(row.payment_category as string | undefined),
        };
      });

      res.status(201).json({
        message:
          paid > 0
            ? `${cleanName} has been officially registered (${section} Section) under Admission No. ${admissionNumber} and synced to the Bursary ledger.`
            : `${cleanName} has been officially registered (${section} Section) under Admission No. ${admissionNumber} with payment deferred to the Bursar office.`,
        student,
        payment: createdPayments[0] ?? null,
        payments: createdPayments,
        totals: {
          termlyFee: expectedTotalFee,
          totalPaid: paid,
          balance: remainingBalance,
        },
      });
    } catch (err) {
      db.exec('ROLLBACK');
      const msg = err instanceof Error ? err.message : 'Unable to complete online admission.';
      res.status(400).json({ error: msg });
    }
  });

  router.post('/public/contact', (req, res) => {
    const { sender_name, sender_phone, sender_email, subject, message } = req.body ?? {};
    const name = typeof sender_name === 'string' ? sender_name.trim() : '';
    const phone = typeof sender_phone === 'string' ? sender_phone.trim() : '';
    const email = typeof sender_email === 'string' ? sender_email.trim().slice(0, 120) : '';
    const subj = typeof subject === 'string' ? subject.trim().slice(0, 120) : '';
    const body = typeof message === 'string' ? message.trim().slice(0, 2000) : '';

    if (name.length < 2 || name.length > 100) {
      res.status(400).json({ error: 'Please provide your full name.' });
      return;
    }
    if (!/^[0-9+\-\s()]{6,25}$/.test(phone)) {
      res.status(400).json({ error: 'Please provide a valid phone number.' });
      return;
    }
    if (subj.length < 2) {
      res.status(400).json({ error: 'Please enter a subject for your inquiry.' });
      return;
    }
    if (body.length < 5) {
      res.status(400).json({ error: 'Please enter your message (at least 5 characters).' });
      return;
    }

    const result = db
      .prepare(
        `INSERT INTO contact_inquiries (sender_name, sender_phone, sender_email, subject, message)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(name, phone, email, subj, body);

    const newId = Number(result.lastInsertRowid);
    recordActivityLog(db, {
      user_id: null,
      username: 'public_visitor',
      user_role: 'public',
      action: 'CONTACT_INQUIRY',
      module: 'public',
      target_id: String(newId),
      details: `Received website inquiry "${subj}" from ${name} (${phone}).`,
      ip_address: getClientIp(req),
    });

    recordTransactionNotification(db, {
      title: 'Website Inquiry Received',
      message: `${name} (${phone}) sent an inquiry: "${subj}".`,
      category: 'Public',
      entity_type: 'contact_inquiry',
      target_id: String(newId),
      actor_name: name,
    });

    res.status(201).json({
      ok: true,
      id: newId,
      message: 'Thank you for contacting Hanna Islamic Primary School. Our administration office will reach out shortly.',
    });
  });

  // ---------------- PORTAL USER ACCOUNTS & MODULE PERMISSIONS ----------------

  const formatUserRow = (row: {
    id: number;
    username: string;
    full_name: string;
    role: UserRole;
    assigned_class: string | null;
    permissions: string | null;
    status: 'Active' | 'Inactive';
    created_at: string;
  }) => ({
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    role: row.role,
    assigned_class: row.assigned_class,
    status: row.status,
    created_at: row.created_at,
    permissions: normalizePermissions(row.permissions, row.role),
  });

  router.get('/users', requireAuth, requirePermission('users'), (_req, res) => {
    const rows = db
      .prepare('SELECT id, username, full_name, role, assigned_class, permissions, status, created_at FROM users ORDER BY id ASC')
      .all() as Array<{
      id: number;
      username: string;
      full_name: string;
      role: UserRole;
      assigned_class: string | null;
      permissions: string | null;
      status: 'Active' | 'Inactive';
      created_at: string;
    }>;
    res.json({ users: rows.map(formatUserRow) });
  });

  router.post('/users', requireAuth, requirePermission('users'), (req: AuthenticatedRequest, res) => {
    const { username, full_name, role, password, assigned_class, permissions } = req.body ?? {};
    const cleanUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
    const cleanFullName = typeof full_name === 'string' ? full_name.trim() : '';

    if (!cleanUsername || !/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
      res.status(400).json({ error: 'Username must be 3-32 characters (letters, numbers, ., _, -).' });
      return;
    }
    if (!cleanFullName) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (!['admin', 'director', 'bursar', 'teacher'].includes(role)) {
      res.status(400).json({ error: 'Role must be admin, director, bursar, or teacher.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const assignedPermissions: PermissionKey[] = normalizePermissions(permissions, role as UserRole);

    try {
      const result = db
        .prepare(
          `INSERT INTO users (username, full_name, role, password_hash, assigned_class, permissions, status)
           VALUES (?, ?, ?, ?, ?, ?, 'Active')`
        )
        .run(
          cleanUsername,
          cleanFullName,
          role,
          hashPassword(password),
          typeof assigned_class === 'string' ? assigned_class.trim() : null,
          JSON.stringify(assignedPermissions)
        );

      const newId = Number(result.lastInsertRowid);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_USER',
        module: 'users',
        target_id: String(newId),
        details: `Created ${role} login account "${cleanUsername}" for ${cleanFullName} with ${assignedPermissions.length} assigned module permissions.`,
        ip_address: getClientIp(req),
      });

      const created = db
        .prepare('SELECT id, username, full_name, role, assigned_class, permissions, status, created_at FROM users WHERE id = ?')
        .get(newId) as {
        id: number;
        username: string;
        full_name: string;
        role: UserRole;
        assigned_class: string | null;
        permissions: string | null;
        status: 'Active' | 'Inactive';
        created_at: string;
      };
      res.status(201).json({ user: formatUserRow(created) });
    } catch {
      res.status(409).json({ error: `Username "${cleanUsername}" already exists.` });
    }
  });

  router.patch('/users/:id', requireAuth, requirePermission('users'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const existing = db
      .prepare('SELECT id, username, role, assigned_class, permissions, status FROM users WHERE id = ?')
      .get(id) as
      | {
          id: number;
          username: string;
          role: UserRole;
          assigned_class: string | null;
          permissions: string | null;
          status: string;
        }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const { status, role, assigned_class, permissions, new_password } = req.body ?? {};
    const nextRole: UserRole = ['admin', 'director', 'bursar', 'teacher'].includes(role) ? role : existing.role;
    const nextStatus = ['Active', 'Inactive'].includes(status) ? status : existing.status;
    const nextAssignedClass =
      assigned_class === undefined
        ? existing.assigned_class
        : typeof assigned_class === 'string'
          ? assigned_class.trim() || null
          : null;

    const nextPermissions =
      permissions !== undefined
        ? normalizePermissions(permissions, nextRole)
        : nextRole !== existing.role
          ? getDefaultPermissionsForRole(nextRole)
          : normalizePermissions(existing.permissions, nextRole);

    if (id === req.authUser!.id && nextStatus === 'Inactive') {
      res.status(400).json({ error: 'You cannot deactivate your own active session account.' });
      return;
    }

    if (typeof new_password === 'string' && new_password.length > 0) {
      if (new_password.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }
      db.prepare('UPDATE users SET role = ?, status = ?, assigned_class = ?, permissions = ?, password_hash = ? WHERE id = ?').run(
        nextRole,
        nextStatus,
        nextAssignedClass,
        JSON.stringify(nextPermissions),
        hashPassword(new_password),
        id
      );
    } else {
      db.prepare('UPDATE users SET role = ?, status = ?, assigned_class = ?, permissions = ? WHERE id = ?').run(
        nextRole,
        nextStatus,
        nextAssignedClass,
        JSON.stringify(nextPermissions),
        id
      );
    }

    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'UPDATE_USER',
      module: 'users',
      target_id: String(id),
      details: `Updated account "${existing.username}" (Role: ${nextRole}, Status: ${nextStatus}, Permissions: ${nextPermissions.length}${new_password ? ', Password reset' : ''}).`,
      ip_address: getClientIp(req),
    });

    const updated = db
      .prepare('SELECT id, username, full_name, role, assigned_class, permissions, status, created_at FROM users WHERE id = ?')
      .get(id) as {
      id: number;
      username: string;
      full_name: string;
      role: UserRole;
      assigned_class: string | null;
      permissions: string | null;
      status: 'Active' | 'Inactive';
      created_at: string;
    };
    recordTransactionNotification(db, {
      title: 'User Account Updated',
      message: `${req.authUser!.full_name} updated account ${existing.username} (${nextRole}, ${nextStatus}).`,
      category: 'Users',
      entity_type: 'user',
      target_id: String(id),
      actor_name: req.authUser!.full_name,
    });
    res.json({ user: formatUserRow(updated) });
  });

  router.delete('/users/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    if (id === req.authUser!.id) {
      res.status(400).json({ error: 'You cannot delete your own active session account.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
      | { id: number; username: string; full_name: string; role: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    db.exec('BEGIN');
    try {
      archiveToRecycleBin({
        entityType: 'user',
        entityId: id,
        displayName: `${existing.full_name} (@${existing.username})`,
        summary: `Portal user (${existing.role}) moved to Recycle Bin`,
        payload: { user: existing },
        user: req.authUser!,
      });
      db.prepare('DELETE FROM users WHERE id = ?').run(id);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'DELETE_USER',
        module: 'users',
        target_id: String(id),
        details: `Deleted portal account "${existing.username}" (${existing.full_name}) -> moved to Recycle Bin.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'User Account Deleted',
        message: `${req.authUser!.full_name} deleted user @${existing.username} (recoverable in Recycle Bin).`,
        category: 'Users',
        entity_type: 'user',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete user account.' });
    }
  });

  // ---------------- DASHBOARD ----------------

  router.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const canSeeFinanceDashboard = hasPermission(req.authUser, 'dashboard_finance');
    const canSeeClassFees = canSeeFinanceDashboard || hasPermission(req.authUser, 'finance');

    const activeStudents = (db.prepare("SELECT COUNT(*) AS count FROM students WHERE status = 'Active'").get() as { count: number }).count;
    const totalStaff = (db.prepare("SELECT COUNT(*) AS count FROM staff WHERE status = 'Active'").get() as { count: number }).count;

    const p7Count = (
      db
        .prepare(
          `SELECT COUNT(*) AS count FROM students s
           JOIN classes c ON c.id = s.class_id
           WHERE s.status = 'Active' AND c.class_name = 'P7'`
        )
        .get() as { count: number }
    ).count;

    const p7Div1Count = (
      db
        .prepare(
          `SELECT COUNT(*) AS count FROM academic_marks am
           JOIN students s ON s.id = am.student_id
           JOIN classes c ON c.id = s.class_id
           WHERE c.class_name = 'P7' AND am.division = 'Division 1'`
        )
        .get() as { count: number }
    ).count;

    const rawClassEnrollment = db
      .prepare(
        `SELECT TRIM(c.class_name || ' ' || c.stream) AS class_label,
                COUNT(CASE WHEN s.status = 'Active' THEN 1 END) AS student_count,
                c.termly_tuition_fee
         FROM classes c
         LEFT JOIN students s ON s.class_id = c.id
         GROUP BY c.id
         ORDER BY c.id ASC`
      )
      .all() as Array<{ class_label: string; student_count: number; termly_tuition_fee: number }>;

    const classEnrollment = rawClassEnrollment.map((c) => ({
      ...c,
      termly_tuition_fee: canSeeClassFees ? c.termly_tuition_fee : 0,
    }));

    const topP7Candidates = db
      .prepare(
        `SELECT am.*, s.full_name AS student_name, s.admission_number,
                TRIM(c.class_name || ' ' || c.stream) AS class_label
         FROM academic_marks am
         JOIN students s ON s.id = am.student_id
         JOIN classes c ON c.id = s.class_id
         WHERE c.class_name = 'P7'
         ORDER BY am.aggregate_score ASC, am.total_marks DESC
         LIMIT 5`
      )
      .all();

    let totalFeesCollected: number | null = null;
    let totalExpectedFees: number | null = null;
    let totalOutstandingFees: number | null = null;
    let grandTotalRevenue: number | null = null;
    let revenueByCategory: DashboardRevenueCategoryItem[] = [];
    let totalExpenses: number | null = null;
    let netBalance: number | null = null;
    let clearedCount = 0;
    let pendingCount = 0;
    let recentPayments: unknown[] = [];
    let recentExpenses: unknown[] = [];

    if (canSeeFinanceDashboard) {
      const catRows = db
        .prepare(
          `SELECT COALESCE(payment_category, 'Tuition Fees') AS category,
                  COUNT(*) AS tx_count,
                  COALESCE(SUM(amount_paid), 0) AS total
           FROM finance_payments
           GROUP BY COALESCE(payment_category, 'Tuition Fees')`
        )
        .all() as Array<{ category: string; tx_count: number; total: number }>;

      const catMap = new Map<string, { tx_count: number; total: number }>();
      for (const r of catRows) {
        catMap.set(r.category, { tx_count: Number(r.tx_count || 0), total: Number(r.total || 0) });
      }

      revenueByCategory = PAYMENT_ACCOUNT_META.map((meta) => {
        const hit = catMap.get(meta.category);
        return {
          category: meta.category,
          account_name: meta.accountName,
          tx_count: hit?.tx_count ?? 0,
          total: hit?.total ?? 0,
          affects_fee_balance: meta.affectsFeeBalance,
        };
      });

      grandTotalRevenue = (
        db.prepare('SELECT COALESCE(SUM(amount_paid), 0) AS total FROM finance_payments').get() as { total: number }
      ).total;
      totalFeesCollected = grandTotalRevenue;
      totalExpectedFees = (
        db
          .prepare(
            `SELECT COALESCE(SUM(${STUDENT_TOTAL_FEE_SQL}), 0) AS total
             FROM students s
             JOIN classes c ON c.id = s.class_id
             WHERE s.status = 'Active'`
          )
          .get() as { total: number }
      ).total;
      totalOutstandingFees = (
        db.prepare("SELECT COALESCE(SUM(fee_balance), 0) AS total FROM students WHERE status = 'Active'").get() as {
          total: number;
        }
      ).total;

      totalExpenses = (db.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM expenses').get() as { total: number }).total;
      netBalance = grandTotalRevenue - totalExpenses;

      clearedCount = (db.prepare("SELECT COUNT(*) AS count FROM students WHERE status = 'Active' AND fee_balance = 0").get() as { count: number }).count;
      pendingCount = (db.prepare("SELECT COUNT(*) AS count FROM students WHERE status = 'Active' AND fee_balance > 0").get() as { count: number }).count;

      const rawRecent = db
        .prepare(
          `SELECT fp.*, s.full_name AS student_name, s.admission_number,
                  TRIM(c.class_name || ' ' || c.stream) AS class_label
           FROM finance_payments fp
           JOIN students s ON s.id = fp.student_id
           JOIN classes c ON c.id = s.class_id
           ORDER BY fp.payment_date DESC, fp.id DESC
           LIMIT 5`
        )
        .all() as Array<Record<string, unknown>>;

      recentPayments = rawRecent.map((p) => ({
        ...p,
        account_name: getAccountNameForCategory(p.payment_category as string | undefined),
      }));

      recentExpenses = db
        .prepare('SELECT * FROM expenses ORDER BY expense_date DESC, id DESC LIMIT 5')
        .all();
    }

    res.json({
      total_active_students: activeStudents,
      total_staff: totalStaff,
      total_fees_collected: totalFeesCollected,
      total_expected_fees: totalExpectedFees,
      total_outstanding_fees: totalOutstandingFees,
      grand_total_revenue: grandTotalRevenue,
      revenue_by_category: revenueByCategory,
      total_expenses: totalExpenses,
      net_balance: netBalance,
      p7_candidates_count: p7Count,
      p7_div1_count: p7Div1Count,
      cleared_students_count: clearedCount,
      pending_students_count: pendingCount,
      recent_payments: recentPayments,
      recent_expenses: recentExpenses,
      top_p7_candidates: topP7Candidates,
      class_enrollment: classEnrollment,
    });
  });

  // ---------------- STUDENTS ----------------

  router.get(
    '/students',
    requireAuth,
    requirePermission(['students', 'reports_students', 'finance', 'academics', 'report_cards', 'attendance_students', 'classes']),
    (req: AuthenticatedRequest, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const classId = req.query.class_id ? Number(req.query.class_id) : null;
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

      const conditions: string[] = [];
      const params: Array<string | number> = [];

      if (search) {
        conditions.push('(s.full_name LIKE ? OR s.admission_number LIKE ? OR COALESCE(s.lin, \'\') LIKE ? OR s.guardian_name LIKE ? OR s.guardian_phone LIKE ?)');
        const term = `%${search}%`;
        params.push(term, term, term, term, term);
      }
      if (classId && Number.isInteger(classId)) {
        conditions.push('s.class_id = ?');
        params.push(classId);
      }
      if (status === 'Active' || status === 'Inactive') {
        conditions.push('s.status = ?');
        params.push(status);
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const isFinanceAuthorized =
        hasPermission(req.authUser, 'finance') || hasPermission(req.authUser, 'dashboard_finance');

      const rows = db
        .prepare(
          `SELECT s.*,
                  TRIM(c.class_name || ' ' || c.stream) AS class_label,
                  ${STUDENT_CURRENT_TERM_FEE_SQL} AS current_term_fee,
                  ${STUDENT_TOTAL_FEE_SQL} AS termly_fee,
                  (${STUDENT_CYCLE_PAID_SQL}) AS total_paid
           FROM students s
           JOIN classes c ON c.id = s.class_id
           ${whereSql}
           ORDER BY c.id DESC, s.full_name ASC`
        )
        .all(...params) as Array<Record<string, unknown>>;

      const students = rows.map((r) => {
        if (!isFinanceAuthorized) {
          return {
            ...r,
            fee_balance: 0,
            total_paid: 0,
            termly_fee: 0,
            current_term_fee: 0,
            custom_fee: null,
            arrears_balance: 0,
            fee_notes: '',
          };
        }
        return r;
      });

      res.json({ students });
    }
  );

  router.get('/students/next-id', requireAuth, requirePermission('students'), (_req, res) => {
    res.json({ admission_number: generateNextAdmissionNumber(db) });
  });

  router.post('/students/upload', requireAuth, requirePermission('students'), (req: AuthenticatedRequest, res) => {
    const { dataBase64 } = req.body ?? {};
    if (typeof dataBase64 !== 'string' || dataBase64.length === 0) {
      res.status(400).json({ error: 'Photo file data is required.' });
      return;
    }

    const cleanedBase64 = dataBase64.includes(',') ? dataBase64.split(',').pop() || '' : dataBase64;
    const buffer = Buffer.from(cleanedBase64, 'base64');

    if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
      res.status(400).json({ error: 'Student passport photo must be under 3 MB.' });
      return;
    }

    let ext = '';
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      ext = 'jpg';
    } else if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      ext = 'png';
    } else if (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      ext = 'webp';
    } else {
      res.status(400).json({ error: 'Student passport photo must be a valid JPEG, PNG, or WebP image.' });
      return;
    }

    const targetDir = path.join(UPLOADS_ROOT, 'student_photos');
    fs.mkdirSync(targetDir, { recursive: true });
    const fileName = `stu_${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(targetDir, fileName), buffer);
    res.status(201).json({ path: `/api/uploads/student_photos/${fileName}` });
  });

  router.get(
    '/students/:id',
    requireAuth,
    requirePermission(['students', 'finance', 'academics', 'report_cards', 'reports_students']),
    (req: AuthenticatedRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid student ID.' });
        return;
      }

      const isFinanceAuthorized =
        hasPermission(req.authUser, 'finance') || hasPermission(req.authUser, 'dashboard_finance');

      const student = db
        .prepare(
          `SELECT s.*,
                  TRIM(c.class_name || ' ' || c.stream) AS class_label,
                  ${STUDENT_CURRENT_TERM_FEE_SQL} AS current_term_fee,
                  ${STUDENT_TOTAL_FEE_SQL} AS termly_fee,
                  (${STUDENT_CYCLE_PAID_SQL}) AS total_paid
           FROM students s
           JOIN classes c ON c.id = s.class_id
           WHERE s.id = ?`
        )
        .get(id) as Record<string, unknown> | undefined;

      if (!student) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const marks = db
        .prepare(
          `SELECT am.*, s.full_name AS student_name, s.admission_number,
                  TRIM(c.class_name || ' ' || c.stream) AS class_label
           FROM academic_marks am
           JOIN students s ON s.id = am.student_id
           JOIN classes c ON c.id = s.class_id
           WHERE am.student_id = ?
           ORDER BY am.updated_at DESC`
        )
        .all(id);

      const rawPayments = isFinanceAuthorized
        ? (db
            .prepare(
              `SELECT fp.*, s.full_name AS student_name, s.admission_number,
                      TRIM(c.class_name || ' ' || c.stream) AS class_label
               FROM finance_payments fp
               JOIN students s ON s.id = fp.student_id
               JOIN classes c ON c.id = s.class_id
               WHERE fp.student_id = ?
               ORDER BY fp.payment_date DESC, fp.id DESC`
            )
            .all(id) as Array<Record<string, unknown>>)
        : [];
      const payments = rawPayments.map((p) => ({
        ...p,
        account_name: getAccountNameForCategory(p.payment_category as string | undefined),
      }));

      res.json({
        student: isFinanceAuthorized
          ? student
          : {
              ...student,
              fee_balance: 0,
              total_paid: 0,
              termly_fee: 0,
              current_term_fee: 0,
              custom_fee: null,
              arrears_balance: 0,
              fee_notes: '',
            },
        payments,
        marks,
      });
    }
  );

  router.post('/students', requireAuth, requirePermission('students'), (req: AuthenticatedRequest, res) => {
    const {
      admission_number,
      lin,
      id_issued_year,
      id_valid_until_year,
      full_name,
      gender,
      date_of_birth,
      class_id,
      section_type,
      include_lunch,
      include_uniform,
      include_admission,
      custom_fee,
      arrears_balance,
      fee_notes,
      guardian_name,
      guardian_phone,
      admission_date,
      passport_photo,
      status,
    } = req.body ?? {};

    if (!full_name || !class_id || !guardian_name || !guardian_phone) {
      res.status(400).json({ error: 'Full name, class, guardian name, and phone are required.' });
      return;
    }
    if (gender !== 'Male' && gender !== 'Female') {
      res.status(400).json({ error: 'Gender must be Male or Female.' });
      return;
    }

    const classRow = db
      .prepare('SELECT id, class_name, stream, termly_tuition_fee, boarding_tuition_fee FROM classes WHERE id = ?')
      .get(Number(class_id)) as
      | { id: number; class_name: string; stream: string; termly_tuition_fee: number; boarding_tuition_fee: number }
      | undefined;
    if (!classRow) {
      res.status(400).json({ error: 'Selected class does not exist.' });
      return;
    }

    const isFinanceAuthorized =
      hasPermission(req.authUser, 'finance') || hasPermission(req.authUser, 'dashboard_finance');

    const section: 'Day' | 'Boarding' = section_type === 'Boarding' ? 'Boarding' : 'Day';
    const wantLunch = section === 'Day' && Boolean(include_lunch);
    const wantUniform = Boolean(include_uniform);
    const wantAdmission = Boolean(include_admission);

    const parsedCustomFee =
      isFinanceAuthorized && custom_fee !== undefined && custom_fee !== null && String(custom_fee).trim() !== ''
        ? Math.max(0, Math.round(Number(custom_fee) || 0))
        : null;
    const parsedArrears =
      isFinanceAuthorized && arrears_balance !== undefined && arrears_balance !== null && String(arrears_balance).trim() !== ''
        ? Math.max(0, Math.round(Number(arrears_balance) || 0))
        : 0;
    const parsedFeeNotes = isFinanceAuthorized && typeof fee_notes === 'string' ? fee_notes.trim().slice(0, 300) : '';

    const isOfflineSync = req.headers['x-offline-sync'] === '1';
    const rawAdm = typeof admission_number === 'string' ? admission_number.trim() : '';
    let finalAdmissionNumber =
      !rawAdm || rawAdm.toUpperCase() === 'AUTO' || rawAdm.startsWith('HIPS-OFF-')
        ? generateNextAdmissionNumber(db)
        : rawAdm;
    if (isOfflineSync && db.prepare('SELECT 1 FROM students WHERE admission_number = ?').get(finalAdmissionNumber)) {
      finalAdmissionNumber = generateNextAdmissionNumber(db);
    }

    const cleanAdmDate = String(admission_date || getKampalaDateAndTime().date);
    const parsedIssuedYear = Number.isInteger(Number(id_issued_year)) && Number(id_issued_year) >= 2000
      ? Number(id_issued_year)
      : Number.parseInt(cleanAdmDate.slice(0, 4), 10) || new Date().getFullYear();
    const computedValidUntil =
      Number.isInteger(Number(id_valid_until_year)) && Number(id_valid_until_year) >= parsedIssuedYear
        ? Number(id_valid_until_year)
        : computeStudentIdValidity(`${classRow.class_name} ${classRow.stream}`, parsedIssuedYear).validUntilYear;
    const cleanLin = typeof lin === 'string' ? lin.trim().slice(0, 60) : '';
    const safePhoto = persistPhotoIfInline(passport_photo, 'student_photos');

    try {
      const result = db
        .prepare(
          `INSERT INTO students (
             admission_number, lin, id_issued_year, id_valid_until_year,
             full_name, gender, date_of_birth, class_id,
             section_type, include_lunch, include_uniform, include_admission,
             custom_fee, arrears_balance, fee_notes,
             guardian_name, guardian_phone, admission_date, passport_photo, fee_balance, status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
        )
        .run(
          finalAdmissionNumber,
          cleanLin,
          parsedIssuedYear,
          computedValidUntil,
          String(full_name).trim(),
          gender,
          String(date_of_birth || '2014-01-01'),
          classRow.id,
          section,
          wantLunch ? 1 : 0,
          wantUniform ? 1 : 0,
          wantAdmission ? 1 : 0,
          parsedCustomFee,
          parsedArrears,
          parsedFeeNotes,
          String(guardian_name).trim(),
          String(guardian_phone).trim(),
          cleanAdmDate,
          safePhoto,
          status === 'Inactive' ? 'Inactive' : 'Active'
        );

      const newId = Number(result.lastInsertRowid);
      recalculateStudentBalance(db, newId);

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_STUDENT',
        module: 'students',
        target_id: String(newId),
        details: `Registered student ${String(full_name).trim()} (${finalAdmissionNumber}, ${section} Section).`,
        ip_address: getClientIp(req),
      });

      recordTransactionNotification(db, {
        title: 'New Student Registered',
        message: `${req.authUser!.full_name} registered ${String(full_name).trim()} (${finalAdmissionNumber}) in ${classRow.class_name} ${classRow.stream}.`,
        category: 'Students',
        entity_type: 'student',
        target_id: String(newId),
        actor_name: req.authUser!.full_name,
      });

      const created = db
        .prepare(
          `SELECT s.*, TRIM(c.class_name || ' ' || c.stream) AS class_label,
                  ${STUDENT_CURRENT_TERM_FEE_SQL} AS current_term_fee,
                  ${STUDENT_TOTAL_FEE_SQL} AS termly_fee,
                  0 AS total_paid
           FROM students s JOIN classes c ON c.id = s.class_id WHERE s.id = ?`
        )
        .get(newId) as Record<string, unknown>;
      res.status(201).json({
        student: isFinanceAuthorized
          ? created
          : {
              ...created,
              fee_balance: 0,
              total_paid: 0,
              termly_fee: 0,
              current_term_fee: 0,
              custom_fee: null,
              arrears_balance: 0,
              fee_notes: '',
            },
      });
    } catch {
      res.status(409).json({ error: `Admission number "${finalAdmissionNumber}" is already assigned.` });
    }
  });

  router.put('/students/:id', requireAuth, requirePermission('students'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id) as
      | {
          id: number;
          admission_number: string;
          lin?: string;
          id_issued_year?: number;
          id_valid_until_year?: number;
          full_name: string;
          gender: 'Male' | 'Female';
          date_of_birth: string;
          class_id: number;
          section_type?: 'Day' | 'Boarding';
          include_lunch?: number;
          include_uniform?: number;
          include_admission?: number;
          custom_fee?: number | null;
          arrears_balance?: number;
          fee_notes?: string;
          guardian_name: string;
          guardian_phone: string;
          admission_date: string;
          passport_photo: string | null;
          status: 'Active' | 'Inactive';
        }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const {
      admission_number,
      lin,
      id_issued_year,
      id_valid_until_year,
      full_name,
      gender,
      date_of_birth,
      class_id,
      section_type,
      include_lunch,
      include_uniform,
      include_admission,
      custom_fee,
      arrears_balance,
      fee_notes,
      carry_forward_balance,
      guardian_name,
      guardian_phone,
      admission_date,
      passport_photo,
      status,
    } = req.body ?? {};

    const nextAdm =
      admission_number !== undefined ? String(admission_number).trim() : existing.admission_number;
    const nextLin = lin !== undefined ? String(lin || '').trim().slice(0, 60) : String(existing.lin || '');
    const nextName = full_name !== undefined ? String(full_name).trim() : existing.full_name;
    const nextClassId = class_id !== undefined ? Number(class_id) : existing.class_id;
    const nextGuardian = guardian_name !== undefined ? String(guardian_name).trim() : existing.guardian_name;
    const nextPhone = guardian_phone !== undefined ? String(guardian_phone).trim() : existing.guardian_phone;
    const nextDob = date_of_birth !== undefined ? String(date_of_birth || existing.date_of_birth) : existing.date_of_birth;
    const nextAdmDate = admission_date !== undefined ? String(admission_date || existing.admission_date) : existing.admission_date;
    const nextGender = gender === 'Female' || gender === 'Male' ? gender : existing.gender;
    const nextStatus = status === 'Inactive' || status === 'Active' ? status : existing.status;

    if (!nextName || !nextAdm || !Number.isInteger(nextClassId) || nextClassId <= 0 || !nextGuardian || !nextPhone) {
      res.status(400).json({ error: 'All required student fields must be provided.' });
      return;
    }

    const nextClassRow = db.prepare('SELECT class_name, stream FROM classes WHERE id = ?').get(nextClassId) as
      | { class_name: string; stream: string }
      | undefined;
    const nextIssuedYear =
      id_issued_year !== undefined && Number.isInteger(Number(id_issued_year)) && Number(id_issued_year) >= 2000
        ? Number(id_issued_year)
        : existing.id_issued_year || Number.parseInt(nextAdmDate.slice(0, 4), 10) || new Date().getFullYear();
    const nextValidUntilYear =
      id_valid_until_year !== undefined && Number.isInteger(Number(id_valid_until_year)) && Number(id_valid_until_year) >= nextIssuedYear
        ? Number(id_valid_until_year)
        : nextClassRow
          ? computeStudentIdValidity(`${nextClassRow.class_name} ${nextClassRow.stream}`, nextIssuedYear).validUntilYear
          : existing.id_valid_until_year || nextIssuedYear;

    const isFinanceAuthorized =
      hasPermission(req.authUser, 'finance') || hasPermission(req.authUser, 'dashboard_finance');

    const nextSection: 'Day' | 'Boarding' =
      section_type === 'Boarding'
        ? 'Boarding'
        : section_type === 'Day'
          ? 'Day'
          : existing.section_type === 'Boarding'
            ? 'Boarding'
            : 'Day';
    const nextLunch =
      nextSection === 'Boarding'
        ? 0
        : include_lunch !== undefined
          ? include_lunch
            ? 1
            : 0
          : existing.include_lunch
            ? 1
            : 0;
    const nextUniform =
      include_uniform !== undefined ? (include_uniform ? 1 : 0) : existing.include_uniform ? 1 : 0;
    const nextAdmission =
      include_admission !== undefined ? (include_admission ? 1 : 0) : existing.include_admission ? 1 : 0;

    // Preserve existing photo when passport_photo is omitted from request body
    const safePhoto =
      passport_photo === undefined
        ? existing.passport_photo
        : passport_photo === null || passport_photo === ''
          ? null
          : persistPhotoIfInline(passport_photo, 'student_photos') ?? existing.passport_photo;

    const nextCustomFee =
      !isFinanceAuthorized || custom_fee === undefined
        ? existing.custom_fee ?? null
        : custom_fee === null || String(custom_fee).trim() === ''
          ? null
          : Math.max(0, Math.round(Number(custom_fee) || 0));

    let nextArrears =
      !isFinanceAuthorized || arrears_balance === undefined
        ? existing.arrears_balance ?? 0
        : Math.max(0, Math.round(Number(arrears_balance) || 0));

    const nextFeeNotes =
      !isFinanceAuthorized || fee_notes === undefined
        ? existing.fee_notes ?? ''
        : String(fee_notes).trim().slice(0, 300);

    try {
      db.exec('BEGIN');
      if (carry_forward_balance === true && nextClassId !== existing.class_id) {
        const carried = rollForwardStudentAccount(db, id, { clearCustomFee: false });
        if (arrears_balance === undefined || !isFinanceAuthorized) {
          nextArrears = carried.arrearsCarried;
        }
      }

      db.prepare(
        `UPDATE students
         SET admission_number = ?, lin = ?, id_issued_year = ?, id_valid_until_year = ?,
             full_name = ?, gender = ?, date_of_birth = ?, class_id = ?,
             section_type = ?, include_lunch = ?, include_uniform = ?, include_admission = ?,
             custom_fee = ?, arrears_balance = ?, fee_notes = ?,
             guardian_name = ?, guardian_phone = ?, admission_date = ?, passport_photo = ?, status = ?
         WHERE id = ?`
      ).run(
        nextAdm,
        nextLin,
        nextIssuedYear,
        nextValidUntilYear,
        nextName,
        nextGender,
        nextDob,
        nextClassId,
        nextSection,
        nextLunch,
        nextUniform,
        nextAdmission,
        nextCustomFee,
        nextArrears,
        nextFeeNotes,
        nextGuardian,
        nextPhone,
        nextAdmDate,
        safePhoto,
        nextStatus,
        id
      );

      recalculateStudentBalance(db, id);

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'UPDATE_STUDENT',
        module: 'students',
        target_id: String(id),
        details: `Updated student profile for ${nextName} (${nextAdm}, ${nextSection} Section).`,
        ip_address: getClientIp(req),
      });

      recordTransactionNotification(db, {
        title: 'Student Record Updated',
        message: `${req.authUser!.full_name} updated ${nextName} (${nextAdm}).`,
        category: 'Students',
        entity_type: 'student',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });

      db.exec('COMMIT');

      const updated = db
        .prepare(
          `SELECT s.*, TRIM(c.class_name || ' ' || c.stream) AS class_label,
                  ${STUDENT_CURRENT_TERM_FEE_SQL} AS current_term_fee,
                  ${STUDENT_TOTAL_FEE_SQL} AS termly_fee,
                  (${STUDENT_CYCLE_PAID_SQL}) AS total_paid
           FROM students s JOIN classes c ON c.id = s.class_id WHERE s.id = ?`
        )
        .get(id) as Record<string, unknown>;
      res.json({
        student: isFinanceAuthorized
          ? updated
          : {
              ...updated,
              fee_balance: 0,
              total_paid: 0,
              termly_fee: 0,
              current_term_fee: 0,
              custom_fee: null,
              arrears_balance: 0,
              fee_notes: '',
            },
      });
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback if not active
      }
      res.status(409).json({ error: 'Failed to update student (duplicate admission number or invalid class).' });
    }
  });

  router.delete('/students/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id) as
      | { id: number; full_name: string; admission_number: string; class_id: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const payments = db.prepare('SELECT * FROM finance_payments WHERE student_id = ?').all(id);
    const marks = db.prepare('SELECT * FROM academic_marks WHERE student_id = ?').all(id);
    const reportCards = db.prepare('SELECT * FROM report_cards WHERE student_id = ?').all(id) as Array<{ id: number }>;
    const reportCardSubjects = reportCards.map((rc) => ({
      report_card_id: rc.id,
      subjects: db.prepare('SELECT * FROM report_card_subjects WHERE report_card_id = ?').all(rc.id),
    }));
    const attendance = db.prepare('SELECT * FROM student_attendance WHERE student_id = ?').all(id);

    db.exec('BEGIN');
    try {
      archiveToRecycleBin({
        entityType: 'student',
        entityId: id,
        displayName: `${existing.full_name} (${existing.admission_number})`,
        summary: `Student deleted with ${payments.length} payment(s) and ${marks.length} exam record(s).`,
        payload: {
          student: existing,
          payments,
          marks,
          reportCards,
          reportCardSubjects,
          attendance,
        },
        user: req.authUser!,
      });

      db.prepare('DELETE FROM students WHERE id = ?').run(id);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'DELETE_STUDENT',
        module: 'students',
        target_id: String(id),
        details: `Removed student ${existing.full_name} (${existing.admission_number}) -> moved to Recycle Bin.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Student Deleted',
        message: `${req.authUser!.full_name} deleted ${existing.full_name} (${existing.admission_number}) to Recycle Bin.`,
        category: 'Students',
        entity_type: 'student',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete student record.' });
    }
  });

  // ---------------- CLASSES ----------------

  router.get('/classes', requireAuth, (req: AuthenticatedRequest, res) => {
    const canSeeFees = hasPermission(req.authUser, 'finance') || hasPermission(req.authUser, 'dashboard_finance');
    const rows = db
      .prepare(
        `SELECT c.id, c.class_name, c.stream,
                TRIM(c.class_name || ' ' || c.stream) AS full_label,
                c.class_teacher_id,
                st.full_name AS class_teacher_name,
                c.termly_tuition_fee,
                c.boarding_tuition_fee,
                COUNT(CASE WHEN s.status = 'Active' THEN 1 END) AS student_count
         FROM classes c
         LEFT JOIN staff st ON st.id = c.class_teacher_id
         LEFT JOIN students s ON s.class_id = c.id
         GROUP BY c.id
         ORDER BY c.id ASC`
      )
      .all() as Array<Record<string, unknown>>;
    const classes = rows.map((row) =>
      canSeeFees ? row : { ...row, termly_tuition_fee: 0, boarding_tuition_fee: 0 }
    );
    res.json({ classes });
  });

  router.post('/classes', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const { class_name, stream, class_teacher_id, termly_tuition_fee, boarding_tuition_fee } = req.body ?? {};
    const cleanName = typeof class_name === 'string' ? class_name.trim() : '';
    const cleanStream = typeof stream === 'string' ? stream.trim() : '';
    const fee = Math.max(0, Math.round(Number(termly_tuition_fee) || 0));
    const boardingFee = Math.max(0, Math.round(Number(boarding_tuition_fee ?? 400000)));
    const isOfflineSync = req.headers['x-offline-sync'] === '1';

    if (!cleanName) {
      res.status(400).json({ error: 'Class name is required.' });
      return;
    }

    try {
      const result = db
        .prepare(
          `INSERT INTO classes (class_name, stream, class_teacher_id, termly_tuition_fee, boarding_tuition_fee)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(cleanName, cleanStream, class_teacher_id ? Number(class_teacher_id) : null, fee, boardingFee);

      const newId = Number(result.lastInsertRowid);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_CLASS',
        module: 'classes',
        target_id: String(newId),
        details: `Created class ${cleanName} ${cleanStream} (Day: UGX ${fee.toLocaleString('en-UG')}, Boarding: UGX ${boardingFee.toLocaleString('en-UG')}).`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Class Created',
        message: `${req.authUser!.full_name} created class ${cleanName} ${cleanStream}`.trim() + '.',
        category: 'Classes',
        entity_type: 'class',
        target_id: String(newId),
        actor_name: req.authUser!.full_name,
      });

      const created = db
        .prepare(
          `SELECT c.id, c.class_name, c.stream, TRIM(c.class_name || ' ' || c.stream) AS full_label,
                  c.class_teacher_id, st.full_name AS class_teacher_name, c.termly_tuition_fee, c.boarding_tuition_fee, 0 AS student_count
           FROM classes c LEFT JOIN staff st ON st.id = c.class_teacher_id WHERE c.id = ?`
        )
        .get(newId);
      res.status(201).json({ schoolClass: created });
    } catch {
      if (isOfflineSync) {
        const existingCls = db
          .prepare(
            `SELECT c.id, c.class_name, c.stream, TRIM(c.class_name || ' ' || c.stream) AS full_label,
                    c.class_teacher_id, st.full_name AS class_teacher_name, c.termly_tuition_fee, c.boarding_tuition_fee,
                    COUNT(CASE WHEN s.status = 'Active' THEN 1 END) AS student_count
             FROM classes c LEFT JOIN staff st ON st.id = c.class_teacher_id LEFT JOIN students s ON s.class_id = c.id
             WHERE c.class_name = ? AND c.stream = ? GROUP BY c.id`
          )
          .get(cleanName, cleanStream);
        if (existingCls) {
          res.status(200).json({ schoolClass: existingCls });
          return;
        }
      }
      res.status(409).json({ error: `Class "${cleanName} ${cleanStream}" already exists.` });
    }
  });

  router.put('/classes/:id', requireAuth, requirePermission(['classes', 'finance']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM classes WHERE id = ?').get(id) as
      | {
          id: number;
          class_name: string;
          stream: string;
          class_teacher_id: number | null;
          termly_tuition_fee: number;
          boarding_tuition_fee: number;
        }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }

    const { class_name, stream, class_teacher_id, termly_tuition_fee, boarding_tuition_fee } = req.body ?? {};
    const canEditFee = hasPermission(req.authUser, 'finance');
    const fee = canEditFee
      ? Math.max(0, Math.round(Number(termly_tuition_fee ?? existing.termly_tuition_fee)))
      : existing.termly_tuition_fee;
    const boardingFee = canEditFee
      ? Math.max(0, Math.round(Number(boarding_tuition_fee ?? existing.boarding_tuition_fee ?? 400000)))
      : existing.boarding_tuition_fee;

    const canEditMeta = isRecycleBinAuthorized(req.authUser) || hasPermission(req.authUser, 'classes');
    const nextName = canEditMeta && class_name ? String(class_name).trim() : existing.class_name;
    const nextStream = canEditMeta && stream !== undefined ? String(stream).trim() : existing.stream;
    const nextTeacher =
      canEditMeta && class_teacher_id !== undefined
        ? class_teacher_id
          ? Number(class_teacher_id)
          : null
        : existing.class_teacher_id;

    try {
      db.exec('BEGIN');
      db.prepare(
        'UPDATE classes SET class_name = ?, stream = ?, class_teacher_id = ?, termly_tuition_fee = ?, boarding_tuition_fee = ? WHERE id = ?'
      ).run(nextName, nextStream, nextTeacher, fee, boardingFee, id);
      recalculateClassBalances(db, id);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'UPDATE_CLASS',
        module: 'classes',
        target_id: String(id),
        details: `Updated class ${nextName} ${nextStream} (Day: UGX ${fee.toLocaleString('en-UG')}, Boarding: UGX ${boardingFee.toLocaleString('en-UG')}).`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Class Updated',
        message: `${req.authUser!.full_name} updated class ${nextName} ${nextStream}`.trim() + '.',
        category: 'Classes',
        entity_type: 'class',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');

      const updated = db
        .prepare(
          `SELECT c.id, c.class_name, c.stream, TRIM(c.class_name || ' ' || c.stream) AS full_label,
                  c.class_teacher_id, st.full_name AS class_teacher_name, c.termly_tuition_fee, c.boarding_tuition_fee,
                  COUNT(CASE WHEN s.status = 'Active' THEN 1 END) AS student_count
           FROM classes c
           LEFT JOIN staff st ON st.id = c.class_teacher_id
           LEFT JOIN students s ON s.class_id = c.id
           WHERE c.id = ?
           GROUP BY c.id`
        )
        .get(id);
      res.json({ schoolClass: updated });
    } catch {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'Unable to update class (duplicate class/stream combination).' });
    }
  });

  router.delete('/classes/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM classes WHERE id = ?').get(id) as
      | { id: number; class_name: string; stream: string; class_teacher_id: number | null; termly_tuition_fee: number; boarding_tuition_fee: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }

    const enrolledRows = db.prepare('SELECT id FROM students WHERE class_id = ?').all(id) as Array<{ id: number }>;
    const studentIds = enrolledRows.map((r) => r.id);

    db.exec('BEGIN');
    try {
      if (studentIds.length > 0) {
        if (existing.class_name === 'Unassigned' && existing.stream === 'Archive') {
          db.exec('ROLLBACK');
          res.status(409).json({ error: 'Cannot delete the Unassigned Archive holding class while learners remain inside it.' });
          return;
        }
        let archiveCls = db
          .prepare("SELECT id FROM classes WHERE class_name = 'Unassigned' AND stream = 'Archive'")
          .get() as { id: number } | undefined;
        if (!archiveCls) {
          const ins = db
            .prepare("INSERT INTO classes (class_name, stream, termly_tuition_fee, boarding_tuition_fee) VALUES ('Unassigned', 'Archive', 0, 0)")
            .run();
          archiveCls = { id: Number(ins.lastInsertRowid) };
        }
        db.prepare('UPDATE students SET class_id = ? WHERE class_id = ?').run(archiveCls.id, id);
      }

      archiveToRecycleBin({
        entityType: 'class',
        entityId: id,
        displayName: `${existing.class_name} ${existing.stream}`.trim(),
        summary: studentIds.length > 0
          ? `Deleted class (${studentIds.length} student(s) moved to Unassigned Archive and re-linkable on restore).`
          : `Deleted class ${existing.class_name} ${existing.stream}.`,
        payload: {
          schoolClass: existing,
          studentIds,
        },
        user: req.authUser!,
      });

      db.prepare('DELETE FROM classes WHERE id = ?').run(id);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'DELETE_CLASS',
        module: 'classes',
        target_id: String(id),
        details: `Deleted class ${existing.class_name} ${existing.stream} -> moved to Recycle Bin.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Class Deleted',
        message: `${req.authUser!.full_name} deleted class ${existing.class_name} ${existing.stream}`.trim() + ' (recoverable in Recycle Bin).',
        category: 'Classes',
        entity_type: 'class',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');
      res.json({ ok: true, moved_students: studentIds.length });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete class.' });
    }
  });

  // ---------------- STAFF ----------------

  router.get(
    '/staff',
    requireAuth,
    requirePermission(['staff', 'classes', 'academics', 'staff_payments', 'attendance_teachers']),
    (req: AuthenticatedRequest, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

      const conditions: string[] = [];
      const params: string[] = [];

      if (search) {
        conditions.push('(full_name LIKE ? OR staff_id LIKE ? OR COALESCE(nin, \'\') LIKE ? OR assigned_class_subjects LIKE ? OR qualification LIKE ? OR email LIKE ?)');
        const term = `%${search}%`;
        params.push(term, term, term, term, term, term);
      }
      if (roleFilter) {
        conditions.push('role = ?');
        params.push(roleFilter);
      }
      if (statusFilter === 'Active' || statusFilter === 'Inactive') {
        conditions.push('status = ?');
        params.push(statusFilter);
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const rows = db.prepare(`SELECT * FROM staff ${whereSql} ORDER BY id ASC`).all(...params) as Array<Record<string, unknown>>;

      const showSalary =
        hasPermission(req.authUser, 'staff_payments') ||
        hasPermission(req.authUser, 'finance') ||
        hasPermission(req.authUser, 'dashboard_finance');
      const staff = rows.map((row) => (showSalary ? row : { ...row, monthly_salary: null }));
      res.json({ staff });
    }
  );

  router.get('/staff/next-id', requireAuth, requireAdminOrDirector, (_req, res) => {
    res.json({ staff_id: generateNextStaffId(db) });
  });

  router.post('/staff/upload', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const { kind, dataBase64 } = req.body ?? {};
    if (kind !== 'photo' && kind !== 'pdf') {
      res.status(400).json({ error: 'Upload kind must be photo or pdf.' });
      return;
    }
    if (typeof dataBase64 !== 'string' || dataBase64.length === 0) {
      res.status(400).json({ error: 'File data is required.' });
      return;
    }

    const cleanedBase64 = dataBase64.includes(',') ? dataBase64.split(',').pop() || '' : dataBase64;
    const buffer = Buffer.from(cleanedBase64, 'base64');

    if (kind === 'photo') {
      if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
        res.status(400).json({ error: 'Passport photo must be under 3 MB.' });
        return;
      }
      let ext = '';
      if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        ext = 'jpg';
      } else if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
        ext = 'png';
      } else if (
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      ) {
        ext = 'webp';
      } else {
        res.status(400).json({ error: 'Passport photo must be a valid JPEG, PNG, or WebP image.' });
        return;
      }

      const targetDir = path.join(UPLOADS_ROOT, 'photos');
      fs.mkdirSync(targetDir, { recursive: true });
      const fileName = `photo_${crypto.randomUUID()}.${ext}`;
      fs.writeFileSync(path.join(targetDir, fileName), buffer);
      res.status(201).json({ path: `/api/uploads/photos/${fileName}` });
      return;
    }

    // Qualification PDF
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Qualification PDF must be under 5 MB.' });
      return;
    }
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      res.status(400).json({ error: 'Qualification file must be a valid PDF document.' });
      return;
    }

    const targetDir = path.join(UPLOADS_ROOT, 'qualifications');
    fs.mkdirSync(targetDir, { recursive: true });
    const fileName = `qual_${crypto.randomUUID()}.pdf`;
    fs.writeFileSync(path.join(targetDir, fileName), buffer);
    res.status(201).json({ path: `/api/uploads/qualifications/${fileName}` });
  });

  router.get('/uploads/:folder/:filename', requireAuth, (req, res) => {
    const folder = req.params.folder;
    const filename = req.params.filename;
    if (folder !== 'photos' && folder !== 'student_photos' && folder !== 'qualifications') {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|pdf)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }

    const baseDir = path.resolve(UPLOADS_ROOT, folder);
    const resolvedPath = path.resolve(baseDir, filename);
    if (!resolvedPath.startsWith(baseDir + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const ext = path.extname(filename).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.pdf': 'application/pdf',
    };
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.sendFile(resolvedPath);
  });

  router.post('/staff', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const {
      staff_id,
      full_name,
      nin,
      role,
      assigned_class_subjects,
      qualification,
      qualification_pdf,
      passport_photo,
      phone_number,
      email,
      monthly_salary,
      status,
    } = req.body ?? {};
    const isOfflineSync = req.headers['x-offline-sync'] === '1';
    const rawStaffId = typeof staff_id === 'string' ? staff_id.trim() : '';
    let cleanStaffId =
      !rawStaffId || rawStaffId.toUpperCase() === 'AUTO' || rawStaffId.startsWith('STF-OFF-')
        ? generateNextStaffId(db)
        : rawStaffId;
    if (isOfflineSync && db.prepare('SELECT 1 FROM staff WHERE staff_id = ?').get(cleanStaffId)) {
      cleanStaffId = generateNextStaffId(db);
    }

    const cleanFullName = typeof full_name === 'string' ? full_name.trim() : '';
    const cleanPhone = typeof phone_number === 'string' ? phone_number.trim() : '';
    const cleanNin = typeof nin === 'string' ? nin.trim().toUpperCase().slice(0, 40) : '';
    if (!cleanStaffId || !cleanFullName || !role || !cleanPhone) {
      res.status(400).json({ error: 'Staff Code, full name, role, and phone number are required.' });
      return;
    }
    if (!['Teacher', 'Bursar', 'Administrator', 'Support Staff'].includes(role)) {
      res.status(400).json({ error: 'Invalid staff role.' });
      return;
    }

    const safePhoto = persistPhotoIfInline(passport_photo, 'photos');
    const safePdf =
      typeof qualification_pdf === 'string' && /^\/api\/uploads\/qualifications\/[a-zA-Z0-9_-]+\.pdf$/.test(qualification_pdf)
        ? qualification_pdf
        : null;

    try {
      const salary = Math.max(0, Math.round(Number(monthly_salary) || 0));
      const result = db
        .prepare(
          `INSERT INTO staff (staff_id, full_name, nin, role, assigned_class_subjects, qualification, qualification_pdf, passport_photo, phone_number, email, monthly_salary, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          cleanStaffId,
          cleanFullName,
          cleanNin,
          role,
          String(assigned_class_subjects || '').trim(),
          String(qualification || '').trim(),
          safePdf,
          safePhoto,
          cleanPhone,
          String(email || '').trim(),
          salary,
          status === 'Inactive' ? 'Inactive' : 'Active'
        );

      const newId = Number(result.lastInsertRowid);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_STAFF',
        module: 'staff',
        target_id: String(newId),
        details: `Added staff member ${cleanFullName} (${cleanStaffId}, ${role}).`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'New Staff Registered',
        message: `${req.authUser!.full_name} registered ${cleanFullName} (${cleanStaffId}, ${role}).`,
        category: 'Staff',
        entity_type: 'staff',
        target_id: String(newId),
        actor_name: req.authUser!.full_name,
      });

      const created = db.prepare('SELECT * FROM staff WHERE id = ?').get(newId);
      res.status(201).json({ staffMember: created });
    } catch {
      res.status(409).json({ error: `Staff ID "${cleanStaffId}" already exists.` });
    }
  });

  router.put('/staff/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM staff WHERE id = ?').get(id) as
      | {
          id: number;
          staff_id: string;
          full_name: string;
          nin?: string;
          role: string;
          assigned_class_subjects: string;
          qualification: string;
          qualification_pdf: string | null;
          passport_photo: string | null;
          phone_number: string;
          email: string;
          monthly_salary: number;
          status: string;
        }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }

    const {
      staff_id,
      full_name,
      nin,
      role,
      assigned_class_subjects,
      qualification,
      qualification_pdf,
      passport_photo,
      phone_number,
      email,
      monthly_salary,
      status,
    } = req.body ?? {};

    const nextStaffId = staff_id !== undefined ? String(staff_id).trim() : existing.staff_id;
    const nextFullName = full_name !== undefined ? String(full_name).trim() : existing.full_name;
    const nextNin = nin !== undefined ? String(nin || '').trim().toUpperCase().slice(0, 40) : String(existing.nin || '');
    const nextRole = role !== undefined ? String(role) : existing.role;
    const nextPhone = phone_number !== undefined ? String(phone_number).trim() : existing.phone_number;

    if (!nextStaffId || !nextFullName || !nextRole || !nextPhone) {
      res.status(400).json({ error: 'Staff Code, full name, role, and phone number are required.' });
      return;
    }

    const pdfPattern = /^\/api\/uploads\/qualifications\/[a-zA-Z0-9_-]+\.pdf$/;

    const safePhoto =
      passport_photo === undefined
        ? existing.passport_photo
        : passport_photo === null || passport_photo === ''
          ? null
          : persistPhotoIfInline(passport_photo, 'photos') ?? existing.passport_photo;

    const safePdf =
      qualification_pdf === undefined
        ? existing.qualification_pdf
        : qualification_pdf === null || qualification_pdf === ''
          ? null
          : typeof qualification_pdf === 'string' && pdfPattern.test(qualification_pdf)
            ? qualification_pdf
            : existing.qualification_pdf;

    try {
      const salary =
        monthly_salary !== undefined
          ? Math.max(0, Math.round(Number(monthly_salary) || 0))
          : Number(existing.monthly_salary || 0);
      const nextAssigned =
        assigned_class_subjects !== undefined ? String(assigned_class_subjects || '').trim() : existing.assigned_class_subjects;
      const nextQual = qualification !== undefined ? String(qualification || '').trim() : existing.qualification;
      const nextEmail = email !== undefined ? String(email || '').trim() : existing.email;
      const nextStatus = status === 'Inactive' || status === 'Active' ? status : existing.status;

      db.prepare(
        `UPDATE staff
         SET staff_id = ?, full_name = ?, nin = ?, role = ?, assigned_class_subjects = ?, qualification = ?, qualification_pdf = ?, passport_photo = ?, phone_number = ?, email = ?, monthly_salary = ?, status = ?
         WHERE id = ?`
      ).run(
        nextStaffId,
        nextFullName,
        nextNin,
        nextRole,
        nextAssigned,
        nextQual,
        safePdf,
        safePhoto,
        nextPhone,
        nextEmail,
        salary,
        nextStatus,
        id
      );

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'UPDATE_STAFF',
        module: 'staff',
        target_id: String(id),
        details: `Updated staff profile for ${nextFullName} (${nextStaffId}).`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Staff Profile Updated',
        message: `${req.authUser!.full_name} updated ${nextFullName} (${nextStaffId}).`,
        category: 'Staff',
        entity_type: 'staff',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });

      const updated = db.prepare('SELECT * FROM staff WHERE id = ?').get(id);
      res.json({ staffMember: updated });
    } catch {
      res.status(409).json({ error: 'Duplicate Staff ID or invalid values.' });
    }
  });

  router.delete('/staff/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM staff WHERE id = ?').get(id) as
      | { id: number; full_name: string; staff_id: string; role: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }

    const classIds = (db.prepare('SELECT id FROM classes WHERE class_teacher_id = ?').all(id) as Array<{ id: number }>).map(
      (c) => c.id
    );
    const staffPayments = db.prepare('SELECT * FROM staff_payments WHERE staff_id = ?').all(id);
    const subjectAssignments = db.prepare('SELECT * FROM subject_assignments WHERE staff_id = ?').all(id);

    db.exec('BEGIN');
    try {
      archiveToRecycleBin({
        entityType: 'staff',
        entityId: id,
        displayName: `${existing.full_name} (${existing.staff_id})`,
        summary: `${existing.role} record with ${staffPayments.length} salary voucher(s).`,
        payload: {
          staff: existing,
          classIds,
          staffPayments,
          subjectAssignments,
        },
        user: req.authUser!,
      });

      db.prepare('DELETE FROM staff WHERE id = ?').run(id);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'DELETE_STAFF',
        module: 'staff',
        target_id: String(id),
        details: `Removed staff record ${existing.full_name} (${existing.staff_id}) -> moved to Recycle Bin.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Staff Member Deleted',
        message: `${req.authUser!.full_name} deleted ${existing.full_name} (${existing.staff_id}) to Recycle Bin.`,
        category: 'Staff',
        entity_type: 'staff',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete staff member.' });
    }
  });

  // ---------------- FINANCE PAYMENTS (PERMISSION-GATED) ----------------

  router.get('/finance', requireAuth, requirePermission('finance'), (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const classId = req.query.class_id ? Number(req.query.class_id) : null;
    const method = typeof req.query.method === 'string' ? req.query.method.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (search) {
      conditions.push('(fp.receipt_number LIKE ? OR s.full_name LIKE ? OR s.admission_number LIKE ?)');
      const term = `%${search}%`;
      params.push(term, term, term);
    }
    if (classId && Number.isInteger(classId)) {
      conditions.push('s.class_id = ?');
      params.push(classId);
    }
    if (method && ['Cash', 'Mobile Money', 'Bank Deposit'].includes(method)) {
      conditions.push('fp.payment_method = ?');
      params.push(method);
    }
    if (category && VALID_PAYMENT_CATEGORIES.has(category)) {
      conditions.push("COALESCE(fp.payment_category, 'Tuition Fees') = ?");
      params.push(category);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rawPayments = db
      .prepare(
        `SELECT fp.*, s.full_name AS student_name, s.admission_number,
                s.fee_balance AS student_balance,
                ${STUDENT_TOTAL_FEE_SQL} AS termly_fee,
                (${STUDENT_CYCLE_PAID_SQL}) AS total_paid,
                TRIM(c.class_name || ' ' || c.stream) AS class_label
         FROM finance_payments fp
         JOIN students s ON s.id = fp.student_id
         JOIN classes c ON c.id = s.class_id
         ${whereSql}
         ORDER BY fp.payment_date DESC, fp.id DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const payments = rawPayments.map((p) => ({
      ...p,
      payment_category: normalizePaymentCategory(p.payment_category),
      account_name: getAccountNameForCategory(p.payment_category as string | undefined),
    }));

    const totalsRow = db
      .prepare(
        `SELECT COALESCE(SUM(amount_paid), 0) AS total_collected,
                COUNT(*) AS receipt_count
         FROM finance_payments`
      )
      .get() as { total_collected: number; receipt_count: number };

    const catRows = db
      .prepare(
        `SELECT COALESCE(payment_category, 'Tuition Fees') AS category,
                COUNT(*) AS tx_count,
                COALESCE(SUM(amount_paid), 0) AS total
         FROM finance_payments
         GROUP BY COALESCE(payment_category, 'Tuition Fees')`
      )
      .all() as Array<{ category: string; tx_count: number; total: number }>;

    const catMap = new Map<string, { tx_count: number; total: number }>();
    for (const r of catRows) {
      catMap.set(r.category, { tx_count: Number(r.tx_count || 0), total: Number(r.total || 0) });
    }

    const byCategory: DashboardRevenueCategoryItem[] = PAYMENT_ACCOUNT_META.map((meta) => {
      const hit = catMap.get(meta.category);
      return {
        category: meta.category,
        account_name: meta.accountName,
        tx_count: hit?.tx_count ?? 0,
        total: hit?.total ?? 0,
        affects_fee_balance: meta.affectsFeeBalance,
      };
    });

    const totalFeeAccountCollected = byCategory
      .filter((c) => c.affects_fee_balance)
      .reduce((acc, c) => acc + c.total, 0);

    const totalExpectedFees = (
      db
        .prepare(
          `SELECT COALESCE(SUM(${STUDENT_TOTAL_FEE_SQL}), 0) AS total
           FROM students s
           JOIN classes c ON c.id = s.class_id
           WHERE s.status = 'Active'`
        )
        .get() as { total: number }
    ).total;

    const totalOutstandingFees = (
      db.prepare("SELECT COALESCE(SUM(fee_balance), 0) AS total FROM students WHERE status = 'Active'").get() as {
        total: number;
      }
    ).total;

    res.json({
      payments,
      summary: {
        total_collected: totalsRow.total_collected,
        total_fee_account_collected: totalFeeAccountCollected,
        total_expected_fees: totalExpectedFees,
        total_outstanding_fees: totalOutstandingFees,
        receipt_count: totalsRow.receipt_count,
        by_category: byCategory,
      },
    });
  });

  router.post('/finance', requireAuth, requirePermission('finance'), (req: AuthenticatedRequest, res) => {
    const {
      receipt_number,
      student_id,
      term_year,
      payment_category,
      amount_paid,
      payment_method,
      payment_date,
      notes,
    } = req.body ?? {};
    const sid = Number(student_id);
    const amount = Math.round(Number(amount_paid) || 0);
    const category = normalizePaymentCategory(payment_category);
    const accountName = getAccountNameForCategory(category);
    const isOfflineSync = req.headers['x-offline-sync'] === '1';

    if (!receipt_number || !Number.isInteger(sid) || amount <= 0 || !term_year) {
      res.status(400).json({ error: 'Receipt number, valid student, term, and positive UGX amount are required.' });
      return;
    }
    if (!['Cash', 'Mobile Money', 'Bank Deposit'].includes(payment_method)) {
      res.status(400).json({ error: 'Payment method must be Cash, Mobile Money, or Bank Deposit.' });
      return;
    }

    const student = db.prepare('SELECT id, full_name, admission_number FROM students WHERE id = ?').get(sid) as
      | { id: number; full_name: string; admission_number: string }
      | undefined;
    if (!student) {
      res.status(404).json({ error: 'Selected student not found.' });
      return;
    }

    let finalReceipt = String(receipt_number).trim();
    if (
      finalReceipt.toUpperCase() === 'AUTO' ||
      finalReceipt.startsWith('HIPS-OFF-') ||
      (isOfflineSync && db.prepare('SELECT 1 FROM finance_payments WHERE receipt_number = ?').get(finalReceipt))
    ) {
      finalReceipt = generateNextReceiptNumber(db);
    }

    db.exec('BEGIN');
    try {
      const result = db
        .prepare(
          `INSERT INTO finance_payments (receipt_number, student_id, term_year, payment_category, amount_paid, payment_method, payment_date, recorded_by, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          finalReceipt,
          sid,
          String(term_year).trim(),
          category,
          amount,
          payment_method,
          String(payment_date || getKampalaDateAndTime().date),
          req.authUser!.full_name,
          String(notes || '').trim()
        );

      const newBalance = recalculateStudentBalance(db, sid);
      const newId = Number(result.lastInsertRowid);

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'RECORD_PAYMENT',
        module: 'finance',
        target_id: finalReceipt,
        details: `Recorded UGX ${amount.toLocaleString('en-UG')} to ${accountName} (${payment_method}) for ${student.full_name} [${student.admission_number}]. Remaining balance: UGX ${newBalance.toLocaleString('en-UG')}.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: `Fee Payment (${category})`,
        message: `${req.authUser!.full_name} recorded UGX ${amount.toLocaleString('en-UG')} (${finalReceipt}) for ${student.full_name}.`,
        category: 'Finance',
        entity_type: 'payment',
        target_id: String(newId),
        actor_name: req.authUser!.full_name,
      });

      db.exec('COMMIT');

      const created = db
        .prepare(
          `SELECT fp.*, s.full_name AS student_name, s.admission_number, s.fee_balance AS student_balance,
                  ${STUDENT_TOTAL_FEE_SQL} AS termly_fee,
                  (${STUDENT_CYCLE_PAID_SQL}) AS total_paid,
                  TRIM(c.class_name || ' ' || c.stream) AS class_label
           FROM finance_payments fp
           JOIN students s ON s.id = fp.student_id
           JOIN classes c ON c.id = s.class_id
           WHERE fp.id = ?`
        )
        .get(newId) as Record<string, unknown>;
      res.status(201).json({
        payment: { ...created, account_name: getAccountNameForCategory(created.payment_category as string | undefined) },
      });
    } catch {
      db.exec('ROLLBACK');
      res.status(409).json({ error: `Receipt number "${finalReceipt}" already exists.` });
    }
  });

  router.put('/finance/:id', requireAuth, requirePermission('finance'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM finance_payments WHERE id = ?').get(id) as
      | { id: number; student_id: number; receipt_number: string; payment_category?: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Payment receipt not found.' });
      return;
    }

    const {
      receipt_number,
      student_id,
      term_year,
      payment_category,
      amount_paid,
      payment_method,
      payment_date,
      notes,
    } = req.body ?? {};
    const sid = Number(student_id ?? existing.student_id);
    const amount = Math.round(Number(amount_paid) || 0);
    const category = normalizePaymentCategory(payment_category ?? existing.payment_category);
    if (!receipt_number || amount <= 0 || !['Cash', 'Mobile Money', 'Bank Deposit'].includes(payment_method)) {
      res.status(400).json({ error: 'Invalid payment fields.' });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE finance_payments
         SET receipt_number = ?, student_id = ?, term_year = ?, payment_category = ?, amount_paid = ?, payment_method = ?, payment_date = ?, notes = ?
         WHERE id = ?`
      ).run(
        String(receipt_number).trim(),
        sid,
        String(term_year || 'Term 1 2027').trim(),
        category,
        amount,
        payment_method,
        String(payment_date || getKampalaDateAndTime().date),
        String(notes || '').trim(),
        id
      );

      recalculateStudentBalance(db, existing.student_id);
      if (sid !== existing.student_id) {
        recalculateStudentBalance(db, sid);
      }

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'UPDATE_PAYMENT',
        module: 'finance',
        target_id: String(receipt_number).trim(),
        details: `Updated receipt ${String(receipt_number).trim()} (${getAccountNameForCategory(category)}) to UGX ${amount.toLocaleString('en-UG')}.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Payment Receipt Updated',
        message: `${req.authUser!.full_name} updated receipt ${String(receipt_number).trim()} to UGX ${amount.toLocaleString('en-UG')}.`,
        category: 'Finance',
        entity_type: 'payment',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });

      db.exec('COMMIT');

      const updated = db
        .prepare(
          `SELECT fp.*, s.full_name AS student_name, s.admission_number, s.fee_balance AS student_balance,
                  ${STUDENT_TOTAL_FEE_SQL} AS termly_fee,
                  (${STUDENT_CYCLE_PAID_SQL}) AS total_paid,
                  TRIM(c.class_name || ' ' || c.stream) AS class_label
           FROM finance_payments fp
           JOIN students s ON s.id = fp.student_id
           JOIN classes c ON c.id = s.class_id
           WHERE fp.id = ?`
        )
        .get(id) as Record<string, unknown>;
      res.json({
        payment: { ...updated, account_name: getAccountNameForCategory(updated.payment_category as string | undefined) },
      });
    } catch {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'Duplicate receipt number or invalid student.' });
    }
  });

  router.delete('/finance/:id', requireAuth, requirePermission('finance'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM finance_payments WHERE id = ?').get(id) as
      | { id: number; student_id: number; receipt_number: string; amount_paid: number; payment_category?: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Payment receipt not found.' });
      return;
    }

    const stu = db.prepare('SELECT full_name FROM students WHERE id = ?').get(existing.student_id) as
      | { full_name: string }
      | undefined;

    db.exec('BEGIN');
    try {
      archiveToRecycleBin({
        entityType: 'payment',
        entityId: id,
        displayName: `${existing.receipt_number} — ${stu?.full_name || 'Student'}`,
        summary: `UGX ${Number(existing.amount_paid).toLocaleString('en-UG')} (${existing.payment_category || 'Tuition Fees'})`,
        payload: { payment: existing },
        user: req.authUser!,
      });
      db.prepare('DELETE FROM finance_payments WHERE id = ?').run(id);
      recalculateStudentBalance(db, existing.student_id);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'DELETE_PAYMENT',
        module: 'finance',
        target_id: existing.receipt_number,
        details: `Voided receipt ${existing.receipt_number} (UGX ${existing.amount_paid.toLocaleString('en-UG')}) -> moved to Recycle Bin.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Payment Receipt Voided',
        message: `${req.authUser!.full_name} voided receipt ${existing.receipt_number} (UGX ${existing.amount_paid.toLocaleString('en-UG')}) to Recycle Bin.`,
        category: 'Finance',
        entity_type: 'payment',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete payment record.' });
    }
  });

  // ---------------- EXPENSES (PERMISSION-GATED) ----------------

  router.get('/expenses', requireAuth, requirePermission('expenses'), (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';

    const conditions: string[] = [];
    const params: string[] = [];

    if (search) {
      conditions.push('(title LIKE ? OR expense_code LIKE ? OR approved_by LIKE ? OR notes LIKE ?)');
      const term = `%${search}%`;
      params.push(term, term, term, term);
    }
    if (category) {
      conditions.push('category = ?');
      params.push(category);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const expenses = db.prepare(`SELECT * FROM expenses ${whereSql} ORDER BY expense_date DESC, id DESC`).all(...params);
    res.json({ expenses });
  });

  router.post('/expenses', requireAuth, requirePermission('expenses'), (req: AuthenticatedRequest, res) => {
    const { expense_code, title, category, amount, expense_date, approved_by, notes } = req.body ?? {};
    const validCategories = ['Salaries', 'Utilities', 'Food & Kitchen', 'Stationery', 'Maintenance', 'Other'];
    const amt = Math.round(Number(amount) || 0);
    const isOfflineSync = req.headers['x-offline-sync'] === '1';

    if (!expense_code || !title || !validCategories.includes(category) || amt <= 0) {
      res.status(400).json({ error: 'Expense ID, title, valid category, and positive UGX amount are required.' });
      return;
    }

    let finalExpenseCode = String(expense_code).trim();
    if (
      finalExpenseCode.toUpperCase() === 'AUTO' ||
      finalExpenseCode.startsWith('EXP-OFF-') ||
      (isOfflineSync && db.prepare('SELECT 1 FROM expenses WHERE expense_code = ?').get(finalExpenseCode))
    ) {
      finalExpenseCode = generateNextExpenseCode(db);
    }

    try {
      const result = db
        .prepare(
          `INSERT INTO expenses (expense_code, title, category, amount, expense_date, approved_by, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          finalExpenseCode,
          String(title).trim(),
          category,
          amt,
          String(expense_date || getKampalaDateAndTime().date),
          String(approved_by || req.authUser!.full_name).trim(),
          String(notes || '').trim()
        );

      const newId = Number(result.lastInsertRowid);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_EXPENSE',
        module: 'expenses',
        target_id: finalExpenseCode,
        details: `Logged expense "${String(title).trim()}" (${category}) for UGX ${amt.toLocaleString('en-UG')}.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'School Expense Logged',
        message: `${req.authUser!.full_name} logged "${String(title).trim()}" (${category}) for UGX ${amt.toLocaleString('en-UG')}.`,
        category: 'Expenses',
        entity_type: 'expense',
        target_id: String(newId),
        actor_name: req.authUser!.full_name,
      });

      const created = db.prepare('SELECT * FROM expenses WHERE id = ?').get(newId);
      res.status(201).json({ expense: created });
    } catch {
      res.status(409).json({ error: `Expense code "${finalExpenseCode}" already exists.` });
    }
  });

  router.put('/expenses/:id', requireAuth, requirePermission('expenses'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }

    const { expense_code, title, category, amount, expense_date, approved_by, notes } = req.body ?? {};
    const validCategories = ['Salaries', 'Utilities', 'Food & Kitchen', 'Stationery', 'Maintenance', 'Other'];
    const amt = Math.round(Number(amount) || 0);
    if (!expense_code || !title || !validCategories.includes(category) || amt <= 0) {
      res.status(400).json({ error: 'Invalid expense fields.' });
      return;
    }

    try {
      db.prepare(
        `UPDATE expenses
         SET expense_code = ?, title = ?, category = ?, amount = ?, expense_date = ?, approved_by = ?, notes = ?
         WHERE id = ?`
      ).run(
        String(expense_code).trim(),
        String(title).trim(),
        category,
        amt,
        String(expense_date || getKampalaDateAndTime().date),
        String(approved_by || req.authUser!.full_name).trim(),
        String(notes || '').trim(),
        id
      );

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'UPDATE_EXPENSE',
        module: 'expenses',
        target_id: String(expense_code).trim(),
        details: `Updated expense "${String(title).trim()}" to UGX ${amt.toLocaleString('en-UG')}.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Expense Updated',
        message: `${req.authUser!.full_name} updated expense "${String(title).trim()}" to UGX ${amt.toLocaleString('en-UG')}.`,
        category: 'Expenses',
        entity_type: 'expense',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });

      const updated = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
      res.json({ expense: updated });
    } catch {
      res.status(409).json({ error: 'Duplicate expense code.' });
    }
  });

  router.delete('/expenses/:id', requireAuth, requirePermission('expenses'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id) as
      | { id: number; expense_code: string; title: string; amount: number; category: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }

    db.exec('BEGIN');
    try {
      archiveToRecycleBin({
        entityType: 'expense',
        entityId: id,
        displayName: `${existing.expense_code} — ${existing.title}`,
        summary: `UGX ${Number(existing.amount).toLocaleString('en-UG')} (${existing.category})`,
        payload: { expense: existing },
        user: req.authUser!,
      });
      db.prepare('DELETE FROM expenses WHERE id = ?').run(id);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'DELETE_EXPENSE',
        module: 'expenses',
        target_id: existing.expense_code,
        details: `Deleted expense ${existing.expense_code} (${existing.title}, UGX ${existing.amount.toLocaleString('en-UG')}) -> moved to Recycle Bin.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Expense Deleted',
        message: `${req.authUser!.full_name} deleted expense ${existing.expense_code} (${existing.title}) to Recycle Bin.`,
        category: 'Expenses',
        entity_type: 'expense',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete expense.' });
    }
  });

  // ---------------- ACADEMICS & P7 UNEB PLE MARK LISTS ----------------

  router.get('/academics', requireAuth, requirePermission(['academics', 'report_cards']), (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const classId = req.query.class_id ? Number(req.query.class_id) : null;
    const p7Only = req.query.p7_only === 'true';
    const examName = typeof req.query.exam_name === 'string' ? req.query.exam_name.trim() : '';

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (search) {
      conditions.push('(s.full_name LIKE ? OR s.admission_number LIKE ?)');
      const term = `%${search}%`;
      params.push(term, term);
    }
    if (classId && Number.isInteger(classId)) {
      conditions.push('s.class_id = ?');
      params.push(classId);
    }
    if (p7Only) {
      conditions.push("c.class_name = 'P7'");
    }
    if (examName) {
      conditions.push('am.exam_name = ?');
      params.push(examName);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const marks = db
      .prepare(
        `SELECT am.*, s.full_name AS student_name, s.admission_number,
                TRIM(c.class_name || ' ' || c.stream) AS class_label
         FROM academic_marks am
         JOIN students s ON s.id = am.student_id
         JOIN classes c ON c.id = s.class_id
         ${whereSql}
         ORDER BY am.aggregate_score ASC, am.total_marks DESC, s.full_name ASC`
      )
      .all(...params);

    res.json({ marks });
  });

  const syncReportCardCoreSubjects = (
    studentId: number,
    termYear: string,
    scores: {
      midEng: number;
      midMath: number;
      midSci: number;
      midSst: number;
      endEng: number;
      endMath: number;
      endSci: number;
      endSst: number;
    }
  ) => {
    const card = db
      .prepare('SELECT id FROM report_cards WHERE student_id = ? AND term_year = ?')
      .get(studentId, termYear) as { id: number } | undefined;
    if (!card) return;
    const stuRow = db
      .prepare("SELECT TRIM(c.class_name || ' ' || c.stream) AS class_label FROM students s JOIN classes c ON c.id = s.class_id WHERE s.id = ?")
      .get(studentId) as { class_label: string } | undefined;
    const eligible = stuRow ? isUpperPrimaryEligible(stuRow.class_label) : false;

    const pairs: Array<{ code: string; mid: number; end: number }> = [
      { code: 'ENG', mid: scores.midEng, end: scores.endEng },
      { code: 'MTC', mid: scores.midMath, end: scores.endMath },
      { code: 'SCI', mid: scores.midSci, end: scores.endSci },
      { code: 'SST', mid: scores.midSst, end: scores.endSst },
    ];
    const updStmt = db.prepare(
      `UPDATE report_card_subjects
       SET mid_term_score = ?, end_term_score = ?, total_score = ?, grade = ?, teacher_remark = ?
       WHERE report_card_id = ? AND UPPER(subject_code) = ?`
    );
    for (const p of pairs) {
      const total = Math.max(0, Math.min(100, p.mid + p.end));
      const grade = eligible && total > 0 ? scoreToPleGrade(total).code : '';
      const remark = total > 0 ? defaultTeacherRemark(total) : 'Awaiting marks';
      updStmt.run(p.mid, p.end, total, grade, remark, card.id, p.code);
    }
  };

  router.post('/academics', requireAuth, requirePermission('academics'), (req: AuthenticatedRequest, res) => {
    const {
      student_id,
      term_year,
      exam_name,
      entry_phase,
      english_score,
      math_score,
      science_score,
      sst_score,
      mid_english,
      mid_math,
      mid_science,
      mid_sst,
      end_english,
      end_math,
      end_science,
      end_sst,
    } = req.body ?? {};
    const sid = Number(student_id);

    if (!Number.isInteger(sid) || !term_year || !exam_name) {
      res.status(400).json({ error: 'Valid student, term, and assessment name are required.' });
      return;
    }

    const student = db.prepare('SELECT id, full_name, admission_number FROM students WHERE id = ?').get(sid) as
      | { id: number; full_name: string; admission_number: string }
      | undefined;
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const cleanTerm = String(term_year).trim();
    const cleanExam = String(exam_name).trim();
    const existingRow = db
      .prepare('SELECT * FROM academic_marks WHERE student_id = ? AND term_year = ? AND exam_name = ?')
      .get(sid, cleanTerm, cleanExam) as
      | {
          mid_english?: number;
          mid_math?: number;
          mid_science?: number;
          mid_sst?: number;
          end_english?: number;
          end_math?: number;
          end_science?: number;
          end_sst?: number;
          mid_term_saved?: number;
          end_term_saved?: number;
        }
      | undefined;

    const phase =
      entry_phase === 'mid_term' || entry_phase === 'end_term' || entry_phase === 'combined'
        ? entry_phase
        : mid_english !== undefined && end_english === undefined
          ? 'mid_term'
          : end_english !== undefined && mid_english === undefined
            ? 'end_term'
            : 'combined';

    let midEng = Number(existingRow?.mid_english ?? 0);
    let midMath = Number(existingRow?.mid_math ?? 0);
    let midSci = Number(existingRow?.mid_science ?? 0);
    let midSst = Number(existingRow?.mid_sst ?? 0);
    let endEng = Number(existingRow?.end_english ?? 0);
    let endMath = Number(existingRow?.end_math ?? 0);
    let endSci = Number(existingRow?.end_science ?? 0);
    let endSst = Number(existingRow?.end_sst ?? 0);
    let midSaved = existingRow?.mid_term_saved ? 1 : 0;
    let endSaved = existingRow?.end_term_saved ? 1 : 0;

    if (phase === 'mid_term') {
      const mE = Math.round(Number(mid_english ?? english_score));
      const mM = Math.round(Number(mid_math ?? math_score));
      const mSc = Math.round(Number(mid_science ?? science_score));
      const mSs = Math.round(Number(mid_sst ?? sst_score));
      if ([mE, mM, mSc, mSs].some((v) => Number.isNaN(v) || v < 0 || v > 40)) {
        res.status(400).json({ error: 'Mid-Term marks must be between 0 and 40 for every subject.' });
        return;
      }
      midEng = mE;
      midMath = mM;
      midSci = mSc;
      midSst = mSs;
      midSaved = 1;
    } else if (phase === 'end_term') {
      const eE = Math.round(Number(end_english ?? english_score));
      const eM = Math.round(Number(end_math ?? math_score));
      const eSc = Math.round(Number(end_science ?? science_score));
      const eSs = Math.round(Number(end_sst ?? sst_score));
      if ([eE, eM, eSc, eSs].some((v) => Number.isNaN(v) || v < 0 || v > 60)) {
        res.status(400).json({ error: 'End-of-Term marks must be between 0 and 60 for every subject.' });
        return;
      }
      endEng = eE;
      endMath = eM;
      endSci = eSc;
      endSst = eSs;
      endSaved = 1;
    } else {
      const hasExplicitParts =
        mid_english !== undefined || mid_math !== undefined || end_english !== undefined || end_math !== undefined;
      if (hasExplicitParts) {
        midEng = Math.max(0, Math.min(40, Math.round(Number(mid_english ?? 0))));
        midMath = Math.max(0, Math.min(40, Math.round(Number(mid_math ?? 0))));
        midSci = Math.max(0, Math.min(40, Math.round(Number(mid_science ?? 0))));
        midSst = Math.max(0, Math.min(40, Math.round(Number(mid_sst ?? 0))));
        endEng = Math.max(0, Math.min(60, Math.round(Number(end_english ?? 0))));
        endMath = Math.max(0, Math.min(60, Math.round(Number(end_math ?? 0))));
        endSci = Math.max(0, Math.min(60, Math.round(Number(end_science ?? 0))));
        endSst = Math.max(0, Math.min(60, Math.round(Number(end_sst ?? 0))));
        midSaved = 1;
        endSaved = 1;
      } else {
        const eng = Number(english_score);
        const math = Number(math_score);
        const sci = Number(science_score);
        const sst = Number(sst_score);
        if ([eng, math, sci, sst].some((v) => Number.isNaN(v) || v < 0 || v > 100)) {
          res.status(400).json({ error: 'Valid 0-100 subject marks are required.' });
          return;
        }
        midEng = Math.min(40, Math.round(eng * 0.4));
        midMath = Math.min(40, Math.round(math * 0.4));
        midSci = Math.min(40, Math.round(sci * 0.4));
        midSst = Math.min(40, Math.round(sst * 0.4));
        endEng = Math.max(0, Math.min(60, Math.round(eng) - midEng));
        endMath = Math.max(0, Math.min(60, Math.round(math) - midMath));
        endSci = Math.max(0, Math.min(60, Math.round(sci) - midSci));
        endSst = Math.max(0, Math.min(60, Math.round(sst) - midSst));
        midSaved = 1;
        endSaved = 1;
      }
    }

    const totalEng = Math.max(0, Math.min(100, midEng + endEng));
    const totalMath = Math.max(0, Math.min(100, midMath + endMath));
    const totalSci = Math.max(0, Math.min(100, midSci + endSci));
    const totalSst = Math.max(0, Math.min(100, midSst + endSst));
    const ple = calculatePleResults(totalEng, totalMath, totalSci, totalSst);

    db.prepare(
      `INSERT INTO academic_marks (
         student_id, term_year, exam_name,
         mid_english, mid_math, mid_science, mid_sst,
         end_english, end_math, end_science, end_sst,
         mid_term_saved, end_term_saved,
         english_score, math_score, science_score, sst_score,
         english_grade, math_grade, science_grade, sst_grade,
         total_marks, aggregate_score, division, recorded_by, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(student_id, term_year, exam_name) DO UPDATE SET
         mid_english = excluded.mid_english,
         mid_math = excluded.mid_math,
         mid_science = excluded.mid_science,
         mid_sst = excluded.mid_sst,
         end_english = excluded.end_english,
         end_math = excluded.end_math,
         end_science = excluded.end_science,
         end_sst = excluded.end_sst,
         mid_term_saved = excluded.mid_term_saved,
         end_term_saved = excluded.end_term_saved,
         english_score = excluded.english_score,
         math_score = excluded.math_score,
         science_score = excluded.science_score,
         sst_score = excluded.sst_score,
         english_grade = excluded.english_grade,
         math_grade = excluded.math_grade,
         science_grade = excluded.science_grade,
         sst_grade = excluded.sst_grade,
         total_marks = excluded.total_marks,
         aggregate_score = excluded.aggregate_score,
         division = excluded.division,
         recorded_by = excluded.recorded_by,
         updated_at = datetime('now')`
    ).run(
      sid,
      cleanTerm,
      cleanExam,
      midEng,
      midMath,
      midSci,
      midSst,
      endEng,
      endMath,
      endSci,
      endSst,
      midSaved,
      endSaved,
      totalEng,
      totalMath,
      totalSci,
      totalSst,
      ple.english_grade,
      ple.math_grade,
      ple.science_grade,
      ple.sst_grade,
      ple.total_marks,
      ple.aggregate_score,
      ple.division,
      req.authUser!.full_name
    );

    syncReportCardCoreSubjects(sid, cleanTerm, {
      midEng,
      midMath,
      midSci,
      midSst,
      endEng,
      endMath,
      endSci,
      endSst,
    });

    const phaseLabel =
      phase === 'mid_term' ? 'Mid-Term (/40)' : phase === 'end_term' ? 'End-of-Term (/60)' : 'Combined (/100)';

    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'UPSERT_MARKS',
      module: 'academics',
      target_id: student.admission_number,
      details: `Saved ${phaseLabel} marks for ${student.full_name} (${cleanExam}, ${cleanTerm}): Total ${ple.total_marks}/400, Agg ${ple.aggregate_score} (${ple.division}).`,
      ip_address: getClientIp(req),
    });
    recordTransactionNotification(db, {
      title: `${phaseLabel} Marks Saved`,
      message: `${req.authUser!.full_name} entered ${phaseLabel} marks for ${student.full_name} (${cleanTerm}).`,
      category: 'Academics',
      entity_type: 'academic_mark',
      target_id: student.admission_number,
      actor_name: req.authUser!.full_name,
    });

    const saved = db
      .prepare(
        `SELECT am.*, s.full_name AS student_name, s.admission_number,
                TRIM(c.class_name || ' ' || c.stream) AS class_label
         FROM academic_marks am
         JOIN students s ON s.id = am.student_id
         JOIN classes c ON c.id = s.class_id
         WHERE am.student_id = ? AND am.term_year = ? AND am.exam_name = ?`
      )
      .get(sid, cleanTerm, cleanExam);

    res.status(201).json({ mark: saved });
  });

  router.put('/academics/:id', requireAuth, requirePermission('academics'), (req: AuthenticatedRequest, res, next) => {
    if (!/^\d+$/.test(String(req.params.id))) {
      next();
      return;
    }
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM academic_marks WHERE id = ?').get(id) as
      | {
          id: number;
          student_id: number;
          term_year: string;
          exam_name: string;
          mid_english?: number;
          mid_math?: number;
          mid_science?: number;
          mid_sst?: number;
          end_english?: number;
          end_math?: number;
          end_science?: number;
          end_sst?: number;
          mid_term_saved?: number;
          end_term_saved?: number;
        }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Exam record not found.' });
      return;
    }

    const {
      term_year,
      exam_name,
      entry_phase,
      english_score,
      math_score,
      science_score,
      sst_score,
      mid_english,
      mid_math,
      mid_science,
      mid_sst,
      end_english,
      end_math,
      end_science,
      end_sst,
    } = req.body ?? {};

    let midEng = Number(existing.mid_english ?? 0);
    let midMath = Number(existing.mid_math ?? 0);
    let midSci = Number(existing.mid_science ?? 0);
    let midSst = Number(existing.mid_sst ?? 0);
    let endEng = Number(existing.end_english ?? 0);
    let endMath = Number(existing.end_math ?? 0);
    let endSci = Number(existing.end_science ?? 0);
    let endSst = Number(existing.end_sst ?? 0);
    let midSaved = existing.mid_term_saved ? 1 : 0;
    let endSaved = existing.end_term_saved ? 1 : 0;

    if (entry_phase === 'mid_term') {
      const mE = Math.round(Number(mid_english ?? english_score));
      const mM = Math.round(Number(mid_math ?? math_score));
      const mSc = Math.round(Number(mid_science ?? science_score));
      const mSs = Math.round(Number(mid_sst ?? sst_score));
      if ([mE, mM, mSc, mSs].some((v) => Number.isNaN(v) || v < 0 || v > 40)) {
        res.status(400).json({ error: 'Mid-Term marks must be between 0 and 40.' });
        return;
      }
      midEng = mE;
      midMath = mM;
      midSci = mSc;
      midSst = mSs;
      midSaved = 1;
    } else if (entry_phase === 'end_term') {
      const eE = Math.round(Number(end_english ?? english_score));
      const eM = Math.round(Number(end_math ?? math_score));
      const eSc = Math.round(Number(end_science ?? science_score));
      const eSs = Math.round(Number(end_sst ?? sst_score));
      if ([eE, eM, eSc, eSs].some((v) => Number.isNaN(v) || v < 0 || v > 60)) {
        res.status(400).json({ error: 'End-of-Term marks must be between 0 and 60.' });
        return;
      }
      endEng = eE;
      endMath = eM;
      endSci = eSc;
      endSst = eSs;
      endSaved = 1;
    } else if (mid_english !== undefined || end_english !== undefined) {
      midEng = Math.max(0, Math.min(40, Math.round(Number(mid_english ?? midEng))));
      midMath = Math.max(0, Math.min(40, Math.round(Number(mid_math ?? midMath))));
      midSci = Math.max(0, Math.min(40, Math.round(Number(mid_science ?? midSci))));
      midSst = Math.max(0, Math.min(40, Math.round(Number(mid_sst ?? midSst))));
      endEng = Math.max(0, Math.min(60, Math.round(Number(end_english ?? endEng))));
      endMath = Math.max(0, Math.min(60, Math.round(Number(end_math ?? endMath))));
      endSci = Math.max(0, Math.min(60, Math.round(Number(end_science ?? endSci))));
      endSst = Math.max(0, Math.min(60, Math.round(Number(end_sst ?? endSst))));
      midSaved = 1;
      endSaved = 1;
    } else {
      const eng = Number(english_score);
      const math = Number(math_score);
      const sci = Number(science_score);
      const sst = Number(sst_score);
      if ([eng, math, sci, sst].some((v) => Number.isNaN(v) || v < 0 || v > 100)) {
        res.status(400).json({ error: 'All subject scores must be between 0 and 100.' });
        return;
      }
      midEng = Math.min(40, Math.round(eng * 0.4));
      midMath = Math.min(40, Math.round(math * 0.4));
      midSci = Math.min(40, Math.round(sci * 0.4));
      midSst = Math.min(40, Math.round(sst * 0.4));
      endEng = Math.max(0, Math.min(60, Math.round(eng) - midEng));
      endMath = Math.max(0, Math.min(60, Math.round(math) - midMath));
      endSci = Math.max(0, Math.min(60, Math.round(sci) - midSci));
      endSst = Math.max(0, Math.min(60, Math.round(sst) - midSst));
      midSaved = 1;
      endSaved = 1;
    }

    const totalEng = Math.max(0, Math.min(100, midEng + endEng));
    const totalMath = Math.max(0, Math.min(100, midMath + endMath));
    const totalSci = Math.max(0, Math.min(100, midSci + endSci));
    const totalSst = Math.max(0, Math.min(100, midSst + endSst));
    const ple = calculatePleResults(totalEng, totalMath, totalSci, totalSst);
    const nextTerm = String(term_year || existing.term_year).trim();
    const nextExam = String(exam_name || existing.exam_name).trim();

    db.prepare(
      `UPDATE academic_marks
       SET term_year = ?, exam_name = ?,
           mid_english = ?, mid_math = ?, mid_science = ?, mid_sst = ?,
           end_english = ?, end_math = ?, end_science = ?, end_sst = ?,
           mid_term_saved = ?, end_term_saved = ?,
           english_score = ?, math_score = ?, science_score = ?, sst_score = ?,
           english_grade = ?, math_grade = ?, science_grade = ?, sst_grade = ?,
           total_marks = ?, aggregate_score = ?, division = ?,
           recorded_by = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextTerm,
      nextExam,
      midEng,
      midMath,
      midSci,
      midSst,
      endEng,
      endMath,
      endSci,
      endSst,
      midSaved,
      endSaved,
      totalEng,
      totalMath,
      totalSci,
      totalSst,
      ple.english_grade,
      ple.math_grade,
      ple.science_grade,
      ple.sst_grade,
      ple.total_marks,
      ple.aggregate_score,
      ple.division,
      req.authUser!.full_name,
      id
    );

    syncReportCardCoreSubjects(existing.student_id, nextTerm, {
      midEng,
      midMath,
      midSci,
      midSst,
      endEng,
      endMath,
      endSci,
      endSst,
    });

    const student = db.prepare('SELECT full_name, admission_number FROM students WHERE id = ?').get(existing.student_id) as {
      full_name: string;
      admission_number: string;
    };

    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'UPDATE_MARKS',
      module: 'academics',
      target_id: student.admission_number,
      details: `Updated marks for ${student.full_name} (Mid/40 + EOT/60): Agg ${ple.aggregate_score} (${ple.division}).`,
      ip_address: getClientIp(req),
    });
    recordTransactionNotification(db, {
      title: 'Academic Marks Updated',
      message: `${req.authUser!.full_name} updated marks for ${student.full_name} (${nextTerm}).`,
      category: 'Academics',
      entity_type: 'academic_mark',
      target_id: String(id),
      actor_name: req.authUser!.full_name,
    });

    const updated = db
      .prepare(
        `SELECT am.*, s.full_name AS student_name, s.admission_number,
                TRIM(c.class_name || ' ' || c.stream) AS class_label
         FROM academic_marks am
         JOIN students s ON s.id = am.student_id
         JOIN classes c ON c.id = s.class_id
         WHERE am.id = ?`
      )
      .get(id);
    res.json({ mark: updated });
  });

  router.delete('/academics/:id', requireAuth, requirePermission('academics'), (req: AuthenticatedRequest, res, next) => {
    if (!/^\d+$/.test(String(req.params.id))) {
      next();
      return;
    }
    const id = Number(req.params.id);
    const existing = db
      .prepare(
        `SELECT am.*, s.full_name, s.admission_number
         FROM academic_marks am JOIN students s ON s.id = am.student_id WHERE am.id = ?`
      )
      .get(id) as
      | { id: number; full_name: string; admission_number: string; exam_name: string; term_year: string; total_marks: number }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Exam record not found.' });
      return;
    }

    const rawMark = db.prepare('SELECT * FROM academic_marks WHERE id = ?').get(id);
    db.exec('BEGIN');
    try {
      archiveToRecycleBin({
        entityType: 'academic_mark',
        entityId: id,
        displayName: `${existing.full_name} — ${existing.exam_name}`,
        summary: `${existing.term_year} (Total ${existing.total_marks}/400)`,
        payload: { mark: rawMark },
        user: req.authUser!,
      });
      db.prepare('DELETE FROM academic_marks WHERE id = ?').run(id);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'DELETE_MARKS',
        module: 'academics',
        target_id: existing.admission_number,
        details: `Removed ${existing.exam_name} marks for ${existing.full_name} -> moved to Recycle Bin.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Academic Marks Deleted',
        message: `${req.authUser!.full_name} deleted ${existing.exam_name} marks for ${existing.full_name} to Recycle Bin.`,
        category: 'Academics',
        entity_type: 'academic_mark',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete exam record.' });
    }
  });

  // ---------------- REPORTS ----------------

  router.get('/reports/fee-defaulters', requireAuth, requirePermission('reports_finance'), (req, res) => {
    const classId = req.query.class_id ? Number(req.query.class_id) : null;
    const statusFilter = typeof req.query.balance_status === 'string' ? req.query.balance_status : 'all';

    const conditions: string[] = ["s.status = 'Active'"];
    const params: number[] = [];

    if (classId && Number.isInteger(classId)) {
      conditions.push('s.class_id = ?');
      params.push(classId);
    }
    if (statusFilter === 'pending') {
      conditions.push('s.fee_balance > 0');
    } else if (statusFilter === 'cleared') {
      conditions.push('s.fee_balance = 0');
    }

    const rows = db
      .prepare(
        `SELECT s.id, s.admission_number, s.full_name, s.guardian_name, s.guardian_phone,
                TRIM(c.class_name || ' ' || c.stream) AS class_label,
                COALESCE(s.section_type, 'Day') AS section_type,
                s.custom_fee,
                COALESCE(s.arrears_balance, 0) AS arrears_balance,
                COALESCE(s.fee_notes, '') AS fee_notes,
                ${STUDENT_CURRENT_TERM_FEE_SQL} AS current_term_fee,
                ${STUDENT_TOTAL_FEE_SQL} AS termly_fee,
                (${STUDENT_CYCLE_PAID_SQL}) AS total_paid,
                s.fee_balance
         FROM students s
         JOIN classes c ON c.id = s.class_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY s.fee_balance DESC, c.id DESC, s.full_name ASC`
      )
      .all(...params);

    res.json({ rows });
  });

  router.get('/reports/financial-statement', requireAuth, requirePermission('reports_finance'), (_req, res) => {
    const incomeByMethod = db
      .prepare(
        `SELECT payment_method, COUNT(*) AS tx_count, COALESCE(SUM(amount_paid), 0) AS total
         FROM finance_payments
         GROUP BY payment_method
         ORDER BY total DESC`
      )
      .all();

    const rawByCategory = db
      .prepare(
        `SELECT COALESCE(payment_category, 'Tuition Fees') AS payment_category,
                COUNT(*) AS tx_count,
                COALESCE(SUM(amount_paid), 0) AS total
         FROM finance_payments
         GROUP BY COALESCE(payment_category, 'Tuition Fees')
         ORDER BY total DESC`
      )
      .all() as Array<{ payment_category: string; tx_count: number; total: number }>;

    const incomeByCategory = rawByCategory.map((c) => ({
      ...c,
      account_name: getAccountNameForCategory(c.payment_category),
    }));

    const incomeByClass = db
      .prepare(
        `SELECT TRIM(c.class_name || ' ' || c.stream) AS class_label,
                COALESCE(SUM(fp.amount_paid), 0) AS collected,
                COALESCE(SUM(DISTINCT c.termly_tuition_fee), 0) AS class_fee
         FROM classes c
         LEFT JOIN students s ON s.class_id = c.id AND s.status = 'Active'
         LEFT JOIN finance_payments fp ON fp.student_id = s.id
         GROUP BY c.id
         HAVING COUNT(s.id) > 0 OR COALESCE(SUM(fp.amount_paid), 0) > 0
         ORDER BY collected DESC`
      )
      .all();

    const expensesByCategory = db
      .prepare(
        `SELECT category, COUNT(*) AS item_count, COALESCE(SUM(amount), 0) AS total
         FROM expenses
         GROUP BY category
         ORDER BY total DESC`
      )
      .all();

    const totalIncome = (db.prepare('SELECT COALESCE(SUM(amount_paid), 0) AS total FROM finance_payments').get() as { total: number }).total;
    const totalExpenses = (db.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM expenses').get() as { total: number }).total;
    const totalExpectedFees = (
      db
        .prepare(
          `SELECT COALESCE(SUM(${STUDENT_TOTAL_FEE_SQL}), 0) AS total
           FROM students s JOIN classes c ON c.id = s.class_id WHERE s.status = 'Active'`
        )
        .get() as { total: number }
    ).total;

    res.json({
      total_income: totalIncome,
      total_expected_fees: totalExpectedFees,
      total_expenses: totalExpenses,
      net_surplus: totalIncome - totalExpenses,
      income_by_method: incomeByMethod,
      income_by_category: incomeByCategory,
      income_by_class: incomeByClass,
      expenses_by_category: expensesByCategory,
    });
  });

  router.get('/reports/academic-broadsheet', requireAuth, requirePermission(['academics', 'report_cards']), (req, res) => {
    const classId = req.query.class_id ? Number(req.query.class_id) : null;
    const p7Only = req.query.p7_only === 'true';

    const conditions: string[] = [];
    const params: number[] = [];

    if (classId && Number.isInteger(classId)) {
      conditions.push('s.class_id = ?');
      params.push(classId);
    }
    if (p7Only) {
      conditions.push("c.class_name = 'P7'");
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT am.*, s.full_name AS student_name, s.admission_number,
                TRIM(c.class_name || ' ' || c.stream) AS class_label
         FROM academic_marks am
         JOIN students s ON s.id = am.student_id
         JOIN classes c ON c.id = s.class_id
         ${whereSql}
         ORDER BY am.aggregate_score ASC, am.total_marks DESC`
      )
      .all(...params) as Array<{ division: string; aggregate_score: number; total_marks: number }>;

    const divisionSummary = {
      'Division 1': rows.filter((r) => r.division === 'Division 1').length,
      'Division 2': rows.filter((r) => r.division === 'Division 2').length,
      'Division 3': rows.filter((r) => r.division === 'Division 3').length,
      'Division 4': rows.filter((r) => r.division === 'Division 4').length,
      'Division U': rows.filter((r) => r.division === 'Division U').length,
    };

    res.json({ rows, division_summary: divisionSummary });
  });

  // ---------------- ACTIVITY & AUDIT LOGS ----------------

  router.get('/logs', requireAuth, requirePermission('users'), (req, res) => {
    const moduleFilter = typeof req.query.module === 'string' ? req.query.module.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions: string[] = [];
    const params: string[] = [];

    if (moduleFilter) {
      conditions.push('module = ?');
      params.push(moduleFilter);
    }
    if (search) {
      conditions.push('(username LIKE ? OR action LIKE ? OR details LIKE ? OR target_id LIKE ?)');
      const term = `%${search}%`;
      params.push(term, term, term, term);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const logs = db
      .prepare(`SELECT * FROM activity_logs ${whereSql} ORDER BY id DESC LIMIT 200`)
      .all(...params);

    res.json({ logs });
  });

  // ---------------- FINANCE SETUP (ACADEMIC YEARS, TERMS, CATEGORIES, STRUCTURES, ASSIGN) ----------------

  router.get('/finance/academic-years', requireAuth, requirePermission('finance'), (_req, res) => {
    const academicYears = db.prepare('SELECT * FROM academic_years ORDER BY year_name DESC').all();
    res.json({ academicYears });
  });

  router.post('/finance/academic-years', requireAuth, requirePermission('finance'), (req: AuthenticatedRequest, res) => {
    const { year_name, status } = req.body ?? {};
    const clean = typeof year_name === 'string' ? year_name.trim() : '';
    if (!clean) {
      res.status(400).json({ error: 'Academic year name is required.' });
      return;
    }
    const nextStatus = status === 'Inactive' ? 'Inactive' : 'Active';
    try {
      if (nextStatus === 'Active') {
        db.exec("UPDATE academic_years SET status = 'Inactive'");
      }
      const result = db.prepare('INSERT INTO academic_years (year_name, status) VALUES (?, ?)').run(clean, nextStatus);
      const created = db.prepare('SELECT * FROM academic_years WHERE id = ?').get(Number(result.lastInsertRowid));
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_ACADEMIC_YEAR',
        module: 'finance',
        target_id: clean,
        details: `Added academic year ${clean} (${nextStatus}).`,
        ip_address: getClientIp(req),
      });
      res.status(201).json({ academicYear: created });
    } catch {
      res.status(409).json({ error: `Academic year "${clean}" already exists.` });
    }
  });

  router.put('/finance/academic-years/:id', requireAuth, requirePermission('finance'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const { year_name, status } = req.body ?? {};
    const existing = db.prepare('SELECT * FROM academic_years WHERE id = ?').get(id) as
      | { id: number; year_name: string; status: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Academic year not found.' });
      return;
    }
    const clean = typeof year_name === 'string' && year_name.trim() ? year_name.trim() : existing.year_name;
    const nextStatus = status === 'Inactive' ? 'Inactive' : 'Active';
    try {
      if (nextStatus === 'Active') {
        db.exec("UPDATE academic_years SET status = 'Inactive'");
      }
      db.prepare('UPDATE academic_years SET year_name = ?, status = ? WHERE id = ?').run(clean, nextStatus, id);
      const updated = db.prepare('SELECT * FROM academic_years WHERE id = ?').get(id);
      res.json({ academicYear: updated });
    } catch {
      res.status(409).json({ error: 'Duplicate academic year.' });
    }
  });

  router.delete('/finance/academic-years/:id', requireAuth, requireAdminOrDirector, (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM academic_years WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  router.get('/finance/terms', requireAuth, (_req, res) => {
    const terms = db.prepare('SELECT * FROM school_terms ORDER BY academic_year DESC, id ASC').all();
    res.json({ terms });
  });

  router.post('/finance/terms', requireAuth, requirePermission('finance'), (req: AuthenticatedRequest, res) => {
    const { term_name, academic_year, start_date, end_date, status } = req.body ?? {};
    const cleanTerm = typeof term_name === 'string' ? term_name.trim() : '';
    const cleanYear = typeof academic_year === 'string' ? academic_year.trim() : '';
    if (!cleanTerm || !cleanYear || !start_date || !end_date) {
      res.status(400).json({ error: 'Term name, academic year, start date, and end date are required.' });
      return;
    }
    const nextStatus = status === 'Inactive' ? 'Inactive' : 'Active';
    try {
      if (nextStatus === 'Active') {
        db.exec("UPDATE school_terms SET status = 'Inactive'");
      }
      const result = db
        .prepare('INSERT INTO school_terms (term_name, academic_year, start_date, end_date, status) VALUES (?, ?, ?, ?, ?)')
        .run(cleanTerm, cleanYear, String(start_date), String(end_date), nextStatus);
      const created = db.prepare('SELECT * FROM school_terms WHERE id = ?').get(Number(result.lastInsertRowid));
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_TERM',
        module: 'finance',
        target_id: `${cleanTerm} ${cleanYear}`,
        details: `Created term ${cleanTerm} ${cleanYear} (${start_date} to ${end_date}).`,
        ip_address: getClientIp(req),
      });
      res.status(201).json({ term: created });
    } catch {
      res.status(409).json({ error: `${cleanTerm} ${cleanYear} already exists.` });
    }
  });

  router.put('/finance/terms/:id', requireAuth, requirePermission('finance'), (req, res) => {
    const id = Number(req.params.id);
    const { term_name, academic_year, start_date, end_date, status } = req.body ?? {};
    const existing = db.prepare('SELECT * FROM school_terms WHERE id = ?').get(id) as
      | { id: number; term_name: string; academic_year: string; start_date: string; end_date: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Term not found.' });
      return;
    }
    const nextStatus = status === 'Inactive' ? 'Inactive' : 'Active';
    try {
      if (nextStatus === 'Active') {
        db.exec("UPDATE school_terms SET status = 'Inactive'");
      }
      db.prepare('UPDATE school_terms SET term_name = ?, academic_year = ?, start_date = ?, end_date = ?, status = ? WHERE id = ?').run(
        String(term_name || existing.term_name).trim(),
        String(academic_year || existing.academic_year).trim(),
        String(start_date || existing.start_date),
        String(end_date || existing.end_date),
        nextStatus,
        id
      );
      res.json({ term: db.prepare('SELECT * FROM school_terms WHERE id = ?').get(id) });
    } catch {
      res.status(409).json({ error: 'Duplicate term/year combination.' });
    }
  });

  router.delete('/finance/terms/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM school_terms WHERE id = ?').get(id) as
      | { id: number; term_name: string; academic_year: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Term not found.' });
      return;
    }
    db.exec('BEGIN');
    try {
      archiveToRecycleBin({
        entityType: 'school_term',
        entityId: id,
        displayName: `${existing.term_name} ${existing.academic_year}`,
        summary: 'School term configuration',
        payload: { term: existing },
        user: req.authUser!,
      });
      db.prepare('DELETE FROM school_terms WHERE id = ?').run(id);
      recordTransactionNotification(db, {
        title: 'School Term Deleted',
        message: `${req.authUser!.full_name} deleted ${existing.term_name} ${existing.academic_year} to Recycle Bin.`,
        category: 'Finance',
        entity_type: 'school_term',
        target_id: String(id),
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete term.' });
    }
  });

  router.get('/finance/fee-categories', requireAuth, requirePermission('finance'), (_req, res) => {
    const categories = db.prepare('SELECT * FROM fee_categories ORDER BY id ASC').all();
    res.json({ categories });
  });

  router.post('/finance/fee-categories', requireAuth, requirePermission('finance'), (req: AuthenticatedRequest, res) => {
    const { name, description, default_amount, status } = req.body ?? {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const amount = Math.max(0, Math.round(Number(default_amount) || 0));
    if (!cleanName) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    try {
      const result = db
        .prepare('INSERT INTO fee_categories (name, description, default_amount, status) VALUES (?, ?, ?, ?)')
        .run(cleanName, String(description || '').trim(), amount, status === 'Inactive' ? 'Inactive' : 'Active');
      const created = db.prepare('SELECT * FROM fee_categories WHERE id = ?').get(Number(result.lastInsertRowid));
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_FEE_CATEGORY',
        module: 'finance',
        target_id: cleanName,
        details: `Created fee category "${cleanName}" (Default: UGX ${amount.toLocaleString('en-UG')}).`,
        ip_address: getClientIp(req),
      });
      res.status(201).json({ category: created });
    } catch {
      res.status(409).json({ error: `Fee category "${cleanName}" already exists.` });
    }
  });

  router.put('/finance/fee-categories/:id', requireAuth, requirePermission('finance'), (req, res) => {
    const id = Number(req.params.id);
    const { name, description, default_amount, status } = req.body ?? {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    try {
      db.prepare('UPDATE fee_categories SET name = ?, description = ?, default_amount = ?, status = ? WHERE id = ?').run(
        cleanName,
        String(description || '').trim(),
        Math.max(0, Math.round(Number(default_amount) || 0)),
        status === 'Inactive' ? 'Inactive' : 'Active',
        id
      );
      res.json({ category: db.prepare('SELECT * FROM fee_categories WHERE id = ?').get(id) });
    } catch {
      res.status(409).json({ error: 'Duplicate fee category name.' });
    }
  });

  router.delete('/finance/fee-categories/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM fee_categories WHERE id = ?').get(id) as
      | { id: number; name: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Fee category not found.' });
      return;
    }
    db.exec('BEGIN');
    try {
      archiveToRecycleBin({
        entityType: 'fee_category',
        entityId: id,
        displayName: existing.name,
        summary: 'Fee category configuration',
        payload: { category: existing },
        user: req.authUser!,
      });
      db.prepare('DELETE FROM fee_categories WHERE id = ?').run(id);
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete fee category.' });
    }
  });

  router.get('/finance/fee-structures', requireAuth, requirePermission('finance'), (_req, res) => {
    const structures = db
      .prepare(
        `SELECT fs.*, TRIM(c.class_name || ' ' || c.stream) AS class_label, fc.name AS category_name
         FROM fee_structures fs
         JOIN classes c ON c.id = fs.class_id
         JOIN fee_categories fc ON fc.id = fs.fee_category_id
         ORDER BY c.id ASC, fc.id ASC`
      )
      .all();
    res.json({ structures });
  });

  router.post('/finance/fee-structures', requireAuth, requirePermission('finance'), (req: AuthenticatedRequest, res) => {
    const { class_id, fee_category_id, term_year, amount } = req.body ?? {};
    const cid = Number(class_id);
    const fcid = Number(fee_category_id);
    const amt = Math.max(0, Math.round(Number(amount) || 0));
    const cleanTerm = typeof term_year === 'string' ? term_year.trim() : '';

    if (!Number.isInteger(cid) || !Number.isInteger(fcid) || !cleanTerm) {
      res.status(400).json({ error: 'Class, fee category, term, and amount are required.' });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO fee_structures (class_id, fee_category_id, term_year, amount)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(class_id, fee_category_id, term_year) DO UPDATE SET amount = excluded.amount`
      ).run(cid, fcid, cleanTerm, amt);

      const cat = db.prepare('SELECT name FROM fee_categories WHERE id = ?').get(fcid) as { name: string } | undefined;
      if (cat?.name === 'Day Section Tuition' || cat?.name === 'Tuition Fees') {
        db.prepare('UPDATE classes SET termly_tuition_fee = ? WHERE id = ?').run(amt, cid);
        recalculateClassBalances(db, cid);
      } else if (cat?.name === 'Boarding Section Tuition') {
        db.prepare('UPDATE classes SET boarding_tuition_fee = ? WHERE id = ?').run(amt, cid);
        recalculateClassBalances(db, cid);
      }

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'UPSERT_FEE_STRUCTURE',
        module: 'finance',
        target_id: `${cid}-${fcid}`,
        details: `Updated fee structure (${cleanTerm}) for class #${cid}: UGX ${amt.toLocaleString('en-UG')}.`,
        ip_address: getClientIp(req),
      });
      db.exec('COMMIT');

      const saved = db
        .prepare(
          `SELECT fs.*, TRIM(c.class_name || ' ' || c.stream) AS class_label, fc.name AS category_name
           FROM fee_structures fs
           JOIN classes c ON c.id = fs.class_id
           JOIN fee_categories fc ON fc.id = fs.fee_category_id
           WHERE fs.class_id = ? AND fs.fee_category_id = ? AND fs.term_year = ?`
        )
        .get(cid, fcid, cleanTerm);
      res.status(201).json({ structure: saved });
    } catch {
      db.exec('ROLLBACK');
      res.status(400).json({ error: 'Failed to save fee structure.' });
    }
  });

  router.delete('/finance/fee-structures/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM fee_structures WHERE id = ?').get(id) as
      | { id: number; term_year: string; amount: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Fee structure not found.' });
      return;
    }
    db.exec('BEGIN');
    try {
      archiveToRecycleBin({
        entityType: 'fee_structure',
        entityId: id,
        displayName: `Fee Structure (${existing.term_year})`,
        summary: `Amount UGX ${Number(existing.amount).toLocaleString('en-UG')}`,
        payload: { structure: existing },
        user: req.authUser!,
      });
      db.prepare('DELETE FROM fee_structures WHERE id = ?').run(id);
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete fee structure.' });
    }
  });

  router.post('/finance/assign-fees', requireAuth, requirePermission('finance'), (req: AuthenticatedRequest, res) => {
    const { class_id, termly_tuition_fee, boarding_tuition_fee, student_ids } = req.body ?? {};
    const cid = Number(class_id);
    const fee = Math.max(0, Math.round(Number(termly_tuition_fee) || 0));
    const boardingFee =
      boarding_tuition_fee !== undefined ? Math.max(0, Math.round(Number(boarding_tuition_fee) || 0)) : null;

    if (!Number.isInteger(cid)) {
      res.status(400).json({ error: 'Valid class is required.' });
      return;
    }

    const cls = db.prepare('SELECT id, class_name, stream, boarding_tuition_fee FROM classes WHERE id = ?').get(cid) as
      | { id: number; class_name: string; stream: string; boarding_tuition_fee: number }
      | undefined;
    if (!cls) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }

    db.exec('BEGIN');
    try {
      const nextBoarding = boardingFee !== null ? boardingFee : cls.boarding_tuition_fee;
      db.prepare('UPDATE classes SET termly_tuition_fee = ?, boarding_tuition_fee = ? WHERE id = ?').run(fee, nextBoarding, cid);
      const targetIds: number[] = Array.isArray(student_ids) && student_ids.length > 0
        ? student_ids.map(Number).filter(Number.isInteger)
        : (db.prepare('SELECT id FROM students WHERE class_id = ?').all(cid) as Array<{ id: number }>).map((s) => s.id);

      for (const sid of targetIds) {
        recalculateStudentBalance(db, sid);
      }

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'ASSIGN_FEES',
        module: 'finance',
        target_id: String(cid),
        details: `Assigned fee (Day: UGX ${fee.toLocaleString('en-UG')}, Boarding: UGX ${nextBoarding.toLocaleString('en-UG')}) to ${targetIds.length} student(s) in ${cls.class_name} ${cls.stream}.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Class Fees Assigned',
        message: `${req.authUser!.full_name} updated tuition fees for ${cls.class_name} ${cls.stream} (${targetIds.length} learners).`,
        category: 'Finance',
        entity_type: 'class',
        target_id: String(cid),
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');
      res.json({ updated_count: targetIds.length });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to assign fees.' });
    }
  });

  router.get('/finance/term-rollovers', requireAuth, requirePermission('finance'), (_req, res) => {
    const rollovers = db.prepare('SELECT * FROM term_rollovers ORDER BY id DESC LIMIT 50').all();
    res.json({ rollovers });
  });

  router.post('/finance/advance-term', requireAuth, requirePermission('finance'), (req: AuthenticatedRequest, res) => {
    const { target_term_id, term_label, clear_custom_fee } = req.body ?? {};

    let resolvedLabel = typeof term_label === 'string' && term_label.trim() ? term_label.trim() : '';
    const tid = target_term_id ? Number(target_term_id) : null;

    db.exec('BEGIN');
    try {
      if (tid && Number.isInteger(tid)) {
        const termRow = db
          .prepare('SELECT id, term_name, academic_year FROM school_terms WHERE id = ?')
          .get(tid) as { id: number; term_name: string; academic_year: string } | undefined;
        if (!termRow) {
          db.exec('ROLLBACK');
          res.status(404).json({ error: 'Target term not found.' });
          return;
        }
        db.exec("UPDATE school_terms SET status = 'Inactive'");
        db.prepare("UPDATE school_terms SET status = 'Active' WHERE id = ?").run(tid);
        if (!resolvedLabel) {
          resolvedLabel = `${termRow.term_name} ${termRow.academic_year}`;
        }
      }

      if (!resolvedLabel) {
        const activeTerm = db
          .prepare("SELECT term_name, academic_year FROM school_terms WHERE status = 'Active' ORDER BY id DESC LIMIT 1")
          .get() as { term_name: string; academic_year: string } | undefined;
        resolvedLabel = activeTerm ? `${activeTerm.term_name} ${activeTerm.academic_year}` : 'Next Term 2027';
      }

      const activeStudents = db
        .prepare("SELECT id FROM students WHERE status = 'Active'")
        .all() as Array<{ id: number }>;

      let totalCarriedArrears = 0;
      let newExpectedTotal = 0;
      for (const stu of activeStudents) {
        const { arrearsCarried } = rollForwardStudentAccount(db, stu.id, {
          clearCustomFee: Boolean(clear_custom_fee),
        });
        totalCarriedArrears += arrearsCarried;
        newExpectedTotal += recalculateStudentBalance(db, stu.id);
      }

      const rollRes = db
        .prepare(
          `INSERT INTO term_rollovers (term_year, rolled_students, total_arrears_carried, total_new_fees_demanded, executed_by)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          resolvedLabel,
          activeStudents.length,
          totalCarriedArrears,
          newExpectedTotal,
          req.authUser!.full_name
        );

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'ADVANCE_TERM_ROLLOVER',
        module: 'finance',
        target_id: resolvedLabel,
        details: `Rolled over ${activeStudents.length} active student(s) to ${resolvedLabel}. Arrears carried: UGX ${totalCarriedArrears.toLocaleString('en-UG')}. New expected fee total: UGX ${newExpectedTotal.toLocaleString('en-UG')}.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Next Term Fee Rollover',
        message: `${req.authUser!.full_name} rolled ${activeStudents.length} active students into ${resolvedLabel}.`,
        category: 'Finance',
        entity_type: 'term_rollover',
        target_id: resolvedLabel,
        actor_name: req.authUser!.full_name,
      });

      db.exec('COMMIT');

      const rollover = db.prepare('SELECT * FROM term_rollovers WHERE id = ?').get(Number(rollRes.lastInsertRowid));
      res.status(201).json({
        rollover,
        students_rolled: activeStudents.length,
        total_carried_arrears: totalCarriedArrears,
        new_expected_total: newExpectedTotal,
      });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to roll student balances into the next term.' });
    }
  });

  // ---------------- EXTENDED FINANCE & EXPENSE REPORTS ----------------

  router.get('/reports/finance-collection', requireAuth, requirePermission('reports_finance'), (req, res) => {
    const mode = typeof req.query.mode === 'string' ? req.query.mode : 'daily';
    const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : new Date().toISOString().slice(0, 10);
    const termYear = typeof req.query.term_year === 'string' && req.query.term_year ? req.query.term_year : 'Term 1 2027';
    const year = typeof req.query.year === 'string' && req.query.year ? req.query.year : '2027';
    const category = typeof req.query.payment_category === 'string' ? req.query.payment_category.trim() : '';

    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (mode === 'daily') {
      clauses.push('fp.payment_date = ?');
      params.push(date);
    } else if (mode === 'term') {
      clauses.push('fp.term_year = ?');
      params.push(termYear);
    } else {
      clauses.push("(strftime('%Y', fp.payment_date) = ? OR fp.term_year LIKE ?)");
      params.push(year, `%${year}%`);
    }

    if (category && VALID_PAYMENT_CATEGORIES.has(category)) {
      clauses.push("COALESCE(fp.payment_category, 'Tuition Fees') = ?");
      params.push(category);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rawRows = db
      .prepare(
        `SELECT fp.*, s.full_name AS student_name, s.admission_number,
                TRIM(c.class_name || ' ' || c.stream) AS class_label
         FROM finance_payments fp
         JOIN students s ON s.id = fp.student_id
         JOIN classes c ON c.id = s.class_id
         ${whereSql}
         ORDER BY fp.payment_date DESC, fp.id DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const rows = rawRows.map((r) => ({
      ...r,
      account_name: getAccountNameForCategory(r.payment_category as string | undefined),
    }));

    const totalCollected = (rawRows as Array<{ amount_paid: number }>).reduce((acc, r) => acc + r.amount_paid, 0);
    res.json({ rows, total_collected: totalCollected });
  });

  router.get('/reports/expenses-summary', requireAuth, requirePermission('expenses'), (req, res) => {
    const mode = typeof req.query.mode === 'string' ? req.query.mode : 'daily';
    const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : new Date().toISOString().slice(0, 10);
    const termYear = typeof req.query.term_year === 'string' && req.query.term_year ? req.query.term_year : 'Term 1 2027';
    const year = typeof req.query.year === 'string' && req.query.year ? req.query.year : '2027';

    let rows: unknown[] = [];
    if (mode === 'daily') {
      rows = db.prepare('SELECT * FROM expenses WHERE expense_date = ? ORDER BY expense_date DESC, id DESC').all(date);
    } else if (mode === 'term') {
      const termParts = termYear.split(' ');
      const tName = termParts.slice(0, 2).join(' ');
      const tYear = termParts[2] || year;
      const termRow = db
        .prepare('SELECT start_date, end_date FROM school_terms WHERE term_name = ? AND academic_year = ?')
        .get(tName, tYear) as { start_date: string; end_date: string } | undefined;
      if (termRow) {
        rows = db
          .prepare('SELECT * FROM expenses WHERE expense_date BETWEEN ? AND ? ORDER BY expense_date DESC, id DESC')
          .all(termRow.start_date, termRow.end_date);
      } else {
        rows = db
          .prepare("SELECT * FROM expenses WHERE strftime('%Y', expense_date) = ? ORDER BY expense_date DESC, id DESC")
          .all(tYear);
      }
    } else {
      rows = db
        .prepare("SELECT * FROM expenses WHERE strftime('%Y', expense_date) = ? ORDER BY expense_date DESC, id DESC")
        .all(year);
    }

    const totalExpenses = (rows as Array<{ amount: number }>).reduce((acc, r) => acc + r.amount, 0);
    res.json({ rows, total_expenses: totalExpenses });
  });

  // ---------------- SUBJECTS, ASSIGNMENTS & STUDENT PROMOTION ----------------

  router.get('/academics/subjects', requireAuth, requirePermission(['academics', 'report_cards']), (_req, res) => {
    const subjects = db.prepare('SELECT * FROM subjects ORDER BY is_ple_core DESC, name ASC').all();
    res.json({ subjects });
  });

  router.post('/academics/subjects', requireAuth, requirePermission('academics'), (req: AuthenticatedRequest, res) => {
    const { code, name, is_ple_core, status } = req.body ?? {};
    const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanCode || !cleanName) {
      res.status(400).json({ error: 'Subject code and name are required.' });
      return;
    }
    try {
      const result = db
        .prepare('INSERT INTO subjects (code, name, is_ple_core, status) VALUES (?, ?, ?, ?)')
        .run(cleanCode, cleanName, is_ple_core ? 1 : 0, status === 'Inactive' ? 'Inactive' : 'Active');
      const created = db.prepare('SELECT * FROM subjects WHERE id = ?').get(Number(result.lastInsertRowid));
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_SUBJECT',
        module: 'academics',
        target_id: cleanCode,
        details: `Added subject ${cleanName} (${cleanCode}).`,
        ip_address: getClientIp(req),
      });
      res.status(201).json({ subject: created });
    } catch {
      res.status(409).json({ error: `Subject "${cleanCode}" or "${cleanName}" already exists.` });
    }
  });

  router.put('/academics/subjects/:id', requireAuth, requirePermission('academics'), (req, res) => {
    const id = Number(req.params.id);
    const { code, name, is_ple_core, status } = req.body ?? {};
    const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanCode || !cleanName) {
      res.status(400).json({ error: 'Subject code and name are required.' });
      return;
    }
    try {
      db.prepare('UPDATE subjects SET code = ?, name = ?, is_ple_core = ?, status = ? WHERE id = ?').run(
        cleanCode,
        cleanName,
        is_ple_core ? 1 : 0,
        status === 'Inactive' ? 'Inactive' : 'Active',
        id
      );
      res.json({ subject: db.prepare('SELECT * FROM subjects WHERE id = ?').get(id) });
    } catch {
      res.status(409).json({ error: 'Duplicate subject code or name.' });
    }
  });

  router.delete('/academics/subjects/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM subjects WHERE id = ?').get(id) as
      | { id: number; code: string; name: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    db.exec('BEGIN');
    try {
      archiveToRecycleBin({
        entityType: 'subject',
        entityId: id,
        displayName: `${existing.name} (${existing.code})`,
        summary: 'Curriculum subject',
        payload: { subject: existing },
        user: req.authUser!,
      });
      db.prepare('DELETE FROM subjects WHERE id = ?').run(id);
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete subject.' });
    }
  });

  router.get('/academics/subject-assignments', requireAuth, requirePermission(['academics', 'report_cards']), (_req, res) => {
    const assignments = db
      .prepare(
        `SELECT sa.id, sa.subject_id, sub.code AS subject_code, sub.name AS subject_name,
                sa.class_id, TRIM(c.class_name || ' ' || c.stream) AS class_label,
                sa.staff_id, st.full_name AS teacher_name
         FROM subject_assignments sa
         JOIN subjects sub ON sub.id = sa.subject_id
         JOIN classes c ON c.id = sa.class_id
         LEFT JOIN staff st ON st.id = sa.staff_id
         ORDER BY c.id ASC, sub.name ASC`
      )
      .all();
    res.json({ assignments });
  });

  router.post('/academics/subject-assignments', requireAuth, requirePermission('academics'), (req: AuthenticatedRequest, res) => {
    const { subject_id, class_id, staff_id } = req.body ?? {};
    const subId = Number(subject_id);
    const clsId = Number(class_id);
    const stfId = staff_id ? Number(staff_id) : null;
    if (!Number.isInteger(subId) || !Number.isInteger(clsId)) {
      res.status(400).json({ error: 'Subject and class are required.' });
      return;
    }
    db.prepare(
      `INSERT INTO subject_assignments (subject_id, class_id, staff_id)
       VALUES (?, ?, ?)
       ON CONFLICT(subject_id, class_id) DO UPDATE SET staff_id = excluded.staff_id`
    ).run(subId, clsId, stfId);

    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'ASSIGN_SUBJECT',
      module: 'academics',
      target_id: `${clsId}-${subId}`,
      details: `Assigned subject #${subId} to class #${clsId}.`,
      ip_address: getClientIp(req),
    });

    const saved = db
      .prepare(
        `SELECT sa.id, sa.subject_id, sub.code AS subject_code, sub.name AS subject_name,
                sa.class_id, TRIM(c.class_name || ' ' || c.stream) AS class_label,
                sa.staff_id, st.full_name AS teacher_name
         FROM subject_assignments sa
         JOIN subjects sub ON sub.id = sa.subject_id
         JOIN classes c ON c.id = sa.class_id
         LEFT JOIN staff st ON st.id = sa.staff_id
         WHERE sa.subject_id = ? AND sa.class_id = ?`
      )
      .get(subId, clsId);
    res.status(201).json({ assignment: saved });
  });

  router.delete('/academics/subject-assignments/:id', requireAuth, requirePermission('academics'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM subject_assignments WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Subject assignment not found.' });
      return;
    }
    db.exec('BEGIN');
    try {
      archiveToRecycleBin({
        entityType: 'subject_assignment',
        entityId: id,
        displayName: `Subject Assignment #${id}`,
        summary: 'Teacher subject allocation',
        payload: { assignment: existing },
        user: req.authUser!,
      });
      db.prepare('DELETE FROM subject_assignments WHERE id = ?').run(id);
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to remove subject assignment.' });
    }
  });

  router.post('/academics/promote', requireAuth, requirePermission('academics'), (req: AuthenticatedRequest, res) => {
    const { student_ids, target_class_id, carry_forward_balance, preserve_custom_fee } = req.body ?? {};
    const targetId = Number(target_class_id);
    if (!Array.isArray(student_ids) || student_ids.length === 0 || !Number.isInteger(targetId)) {
      res.status(400).json({ error: 'Select at least one student and a target class.' });
      return;
    }

    const targetClass = db.prepare('SELECT id, class_name, stream FROM classes WHERE id = ?').get(targetId) as
      | { id: number; class_name: string; stream: string }
      | undefined;
    if (!targetClass) {
      res.status(404).json({ error: 'Target class not found.' });
      return;
    }

    const shouldCarryForward = carry_forward_balance !== false;
    const shouldKeepCustomFee = Boolean(preserve_custom_fee);
    const ids = student_ids.map(Number).filter(Number.isInteger);
    db.exec('BEGIN');
    try {
      const selectStuStmt = db.prepare('SELECT id_issued_year FROM students WHERE id = ?');
      const updateStmt = db.prepare('UPDATE students SET class_id = ?, id_valid_until_year = ? WHERE id = ?');
      let totalArrearsCarried = 0;
      for (const sid of ids) {
        if (shouldCarryForward) {
          const carried = rollForwardStudentAccount(db, sid, { clearCustomFee: !shouldKeepCustomFee });
          totalArrearsCarried += carried.arrearsCarried;
        }
        const row = selectStuStmt.get(sid) as { id_issued_year?: number } | undefined;
        const issuedYr = row?.id_issued_year || new Date().getFullYear();
        const validUntil = computeStudentIdValidity(`${targetClass.class_name} ${targetClass.stream}`, issuedYr).validUntilYear;
        updateStmt.run(targetId, validUntil, sid);
        recalculateStudentBalance(db, sid);
      }

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'PROMOTE_STUDENTS',
        module: 'academics',
        target_id: String(targetId),
        details: `Promoted ${ids.length} student(s) to ${targetClass.class_name} ${targetClass.stream}${shouldCarryForward ? ` (carried forward UGX ${totalArrearsCarried.toLocaleString('en-UG')} arrears + new class fees)` : ''}.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Students Promoted',
        message: `${req.authUser!.full_name} promoted ${ids.length} learner(s) to ${targetClass.class_name} ${targetClass.stream}.`,
        category: 'Academics',
        entity_type: 'class',
        target_id: String(targetId),
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');
      res.json({
        promoted_count: ids.length,
        target_class: `${targetClass.class_name} ${targetClass.stream}`.trim(),
        arrears_carried: totalArrearsCarried,
      });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to promote students.' });
    }
  });

  // ---------------- END-OF-TERM REPORT CARDS (MID 40% + EOT 60%) ----------------

  const buildReportCardResponse = (
    studentId: number,
    termYear: string,
    user: AuthUser
  ): StudentReportCardResponse | null => {
    const studentRow = db
      .prepare(
        `SELECT s.id, s.admission_number, s.full_name, s.gender, s.date_of_birth,
                s.class_id, TRIM(c.class_name || ' ' || c.stream) AS class_label,
                COALESCE(s.section_type, 'Day') AS section_type,
                s.include_lunch, s.include_uniform, s.include_admission,
                s.custom_fee, COALESCE(s.arrears_balance, 0) AS arrears_balance, COALESCE(s.fee_notes, '') AS fee_notes,
                s.guardian_name, s.guardian_phone, s.admission_date, s.passport_photo,
                s.fee_balance, s.status,
                ${STUDENT_CURRENT_TERM_FEE_SQL} AS current_term_fee,
                ${STUDENT_TOTAL_FEE_SQL} AS termly_fee,
                (${STUDENT_CYCLE_PAID_SQL}) AS total_paid,
                st.full_name AS class_teacher_name,
                (SELECT COUNT(*) FROM students s2 WHERE s2.class_id = s.class_id AND s2.status = 'Active') AS class_size
         FROM students s
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN staff st ON st.id = c.class_teacher_id
         WHERE s.id = ?`
      )
      .get(studentId) as
      | (Student & { class_teacher_name: string | null; class_size: number })
      | undefined;

    if (!studentRow) return null;

    const showFees = hasPermission(user, 'finance') || hasPermission(user, 'dashboard_finance');
    const student: Student = {
      id: studentRow.id,
      admission_number: studentRow.admission_number,
      full_name: studentRow.full_name,
      gender: studentRow.gender,
      date_of_birth: studentRow.date_of_birth,
      class_id: studentRow.class_id,
      class_label: studentRow.class_label,
      section_type: studentRow.section_type,
      guardian_name: studentRow.guardian_name,
      guardian_phone: studentRow.guardian_phone,
      admission_date: studentRow.admission_date,
      passport_photo: studentRow.passport_photo,
      fee_balance: showFees ? studentRow.fee_balance : 0,
      total_paid: showFees ? studentRow.total_paid : 0,
      termly_fee: showFees ? studentRow.termly_fee : 0,
      current_term_fee: showFees ? studentRow.current_term_fee : 0,
      custom_fee: showFees ? studentRow.custom_fee : null,
      arrears_balance: showFees ? studentRow.arrears_balance : 0,
      fee_notes: showFees ? studentRow.fee_notes : '',
      status: studentRow.status,
    };

    const eligible = isUpperPrimaryEligible(student.class_label);
    const savedCard = db
      .prepare('SELECT * FROM report_cards WHERE student_id = ? AND term_year = ?')
      .get(studentId, termYear) as StudentReportCard | undefined;

    let subjects: ReportCardSubjectRow[] = [];
    if (savedCard) {
      const savedSubs = db
        .prepare('SELECT * FROM report_card_subjects WHERE report_card_id = ? ORDER BY sort_order ASC, id ASC')
        .all(savedCard.id) as unknown as ReportCardSubjectRow[];
      subjects = savedSubs.map((sub) => {
        const mid = Math.max(0, Math.min(40, Math.round(Number(sub.mid_term_score) || 0)));
        const eot = Math.max(0, Math.min(60, Math.round(Number(sub.end_term_score) || 0)));
        const total = Math.max(0, Math.min(100, mid + eot));
        return {
          ...sub,
          mid_term_score: mid,
          end_term_score: eot,
          total_score: total,
          grade: eligible ? scoreToPleGrade(total).code : '',
        };
      });
    } else {
      const termExams = db
        .prepare(
          `SELECT english_score, math_score, science_score, sst_score,
                  mid_english, mid_math, mid_science, mid_sst,
                  end_english, end_math, end_science, end_sst,
                  mid_term_saved, end_term_saved
           FROM academic_marks
           WHERE student_id = ? AND term_year = ?
           ORDER BY updated_at DESC, id DESC`
        )
        .all(studentId, termYear) as Array<{
        english_score: number;
        math_score: number;
        science_score: number;
        sst_score: number;
        mid_english?: number;
        mid_math?: number;
        mid_science?: number;
        mid_sst?: number;
        end_english?: number;
        end_math?: number;
        end_science?: number;
        end_sst?: number;
        mid_term_saved?: number;
        end_term_saved?: number;
      }>;

      const latestExam = termExams[0];
      const latestMid = termExams.find((r) => r.mid_term_saved) ?? latestExam;
      const latestEnd = termExams.find((r) => r.end_term_saved) ?? latestExam;

      const activeSubjects = db
        .prepare("SELECT code, name, is_ple_core FROM subjects WHERE status = 'Active' ORDER BY is_ple_core DESC, id ASC")
        .all() as Array<{ code: string; name: string; is_ple_core: number }>;

      const partByCode: Record<string, { mid: number; eot: number }> = latestExam
        ? {
            ENG: {
              mid: latestMid?.mid_term_saved ? Number(latestMid.mid_english || 0) : Math.min(40, Math.round((latestExam.english_score || 0) * 0.4)),
              eot: latestEnd?.end_term_saved ? Number(latestEnd.end_english || 0) : Math.max(0, Math.min(60, (latestExam.english_score || 0) - Math.min(40, Math.round((latestExam.english_score || 0) * 0.4)))),
            },
            MTC: {
              mid: latestMid?.mid_term_saved ? Number(latestMid.mid_math || 0) : Math.min(40, Math.round((latestExam.math_score || 0) * 0.4)),
              eot: latestEnd?.end_term_saved ? Number(latestEnd.end_math || 0) : Math.max(0, Math.min(60, (latestExam.math_score || 0) - Math.min(40, Math.round((latestExam.math_score || 0) * 0.4)))),
            },
            SCI: {
              mid: latestMid?.mid_term_saved ? Number(latestMid.mid_science || 0) : Math.min(40, Math.round((latestExam.science_score || 0) * 0.4)),
              eot: latestEnd?.end_term_saved ? Number(latestEnd.end_science || 0) : Math.max(0, Math.min(60, (latestExam.science_score || 0) - Math.min(40, Math.round((latestExam.science_score || 0) * 0.4)))),
            },
            SST: {
              mid: latestMid?.mid_term_saved ? Number(latestMid.mid_sst || 0) : Math.min(40, Math.round((latestExam.sst_score || 0) * 0.4)),
              eot: latestEnd?.end_term_saved ? Number(latestEnd.end_sst || 0) : Math.max(0, Math.min(60, (latestExam.sst_score || 0) - Math.min(40, Math.round((latestExam.sst_score || 0) * 0.4)))),
            },
          }
        : {};

      const baseRows =
        activeSubjects.length > 0
          ? activeSubjects
          : [
              { code: 'ENG', name: 'English Language', is_ple_core: 1 },
              { code: 'MTC', name: 'Mathematics', is_ple_core: 1 },
              { code: 'SCI', name: 'Integrated Science', is_ple_core: 1 },
              { code: 'SST', name: 'Social Studies', is_ple_core: 1 },
              { code: 'IRE', name: 'Islamic Religious Education', is_ple_core: 0 },
            ];

      subjects = baseRows.map((sub, idx) => {
        const hit = partByCode[sub.code];
        const mid = hit ? Math.max(0, Math.min(40, Math.round(hit.mid))) : 0;
        const eot = hit ? Math.max(0, Math.min(60, Math.round(hit.eot))) : 0;
        const total = Math.max(0, Math.min(100, mid + eot));
        return {
          subject_code: sub.code,
          subject_name: sub.name,
          is_ple_core: sub.is_ple_core ? 1 : 0,
          mid_term_score: mid,
          end_term_score: eot,
          total_score: total,
          grade: eligible && (total > 0 || Boolean(latestExam)) ? scoreToPleGrade(total).code : '',
          teacher_remark: total > 0 ? defaultTeacherRemark(total) : 'Enter marks',
          teacher_initials: '',
          sort_order: idx + 1,
        };
      });
    }

    const totalMarks = subjects.reduce((sum, s) => sum + s.total_score, 0);
    const maxMarks = subjects.length * 100;
    const averageScore = subjects.length > 0 ? Math.round((totalMarks / subjects.length) * 10) / 10 : 0;

    let aggregateScore: number | null = null;
    let division: string | null = null;
    if (eligible) {
      const findCore = (code: string, fallbackName: RegExp) =>
        subjects.find((s) => s.subject_code.toUpperCase() === code || fallbackName.test(s.subject_name))?.total_score ?? 0;
      const ple = calculatePleResults(
        findCore('ENG', /english/i),
        findCore('MTC', /math/i),
        findCore('SCI', /science/i),
        findCore('SST', /social/i)
      );
      aggregateScore = ple.aggregate_score;
      division = ple.division;
    }

    const reportCard: StudentReportCard = savedCard ?? {
      id: 0,
      student_id: studentId,
      term_year: termYear,
      class_teacher_comment: 'Steady progress this term. Keep revising daily.',
      class_teacher_name: studentRow.class_teacher_name || 'Class Teacher',
      headteacher_comment: eligible
        ? 'Focused candidate. Continue working closely with teachers toward UNEB PLE.'
        : 'Promising term performance. Prepare well for next term.',
      headteacher_name: 'Mr. Ssemakula David',
      next_term_begins: '2027-05-24',
      class_position: `— / ${studentRow.class_size || 1}`,
      conduct: 'Good',
      updated_by: 'System',
      updated_at: new Date().toISOString(),
    };

    return {
      student,
      class_teacher_name: studentRow.class_teacher_name ?? null,
      class_size: studentRow.class_size || 0,
      eligible_for_ple_grading: eligible,
      report_card: reportCard,
      subjects,
      summary: {
        total_marks: totalMarks,
        max_marks: maxMarks,
        average_score: averageScore,
        aggregate_score: aggregateScore,
        division,
      },
    };
  };

  router.get('/academics/report-card', requireAuth, requirePermission(['report_cards', 'academics']), (req: AuthenticatedRequest, res) => {
    const studentId = Number(req.query.student_id);
    const termYear = typeof req.query.term_year === 'string' && req.query.term_year.trim()
      ? req.query.term_year.trim()
      : 'Term 1 2027';

    if (!Number.isInteger(studentId) || studentId <= 0) {
      res.status(400).json({ error: 'Valid student_id is required.' });
      return;
    }

    const payload = buildReportCardResponse(studentId, termYear, req.authUser!);
    if (!payload) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    res.json(payload);
  });

  router.put('/academics/report-card', requireAuth, requirePermission('report_cards'), (req: AuthenticatedRequest, res) => {
    const {
      student_id,
      term_year,
      class_teacher_comment,
      class_teacher_name,
      headteacher_comment,
      headteacher_name,
      next_term_begins,
      class_position,
      conduct,
      subjects,
    } = req.body ?? {};

    const studentId = Number(student_id);
    const cleanTerm = typeof term_year === 'string' && term_year.trim() ? term_year.trim() : 'Term 1 2027';
    if (!Number.isInteger(studentId) || studentId <= 0) {
      res.status(400).json({ error: 'Valid student_id is required.' });
      return;
    }
    if (!Array.isArray(subjects) || subjects.length === 0) {
      res.status(400).json({ error: 'At least one subject row is required.' });
      return;
    }

    const studentRow = db
      .prepare(
        `SELECT s.id, s.full_name, TRIM(c.class_name || ' ' || c.stream) AS class_label
         FROM students s JOIN classes c ON c.id = s.class_id
         WHERE s.id = ?`
      )
      .get(studentId) as { id: number; full_name: string; class_label: string } | undefined;

    if (!studentRow) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const eligible = isUpperPrimaryEligible(studentRow.class_label);

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO report_cards (
           student_id, term_year, class_teacher_comment, class_teacher_name,
           headteacher_comment, headteacher_name, next_term_begins, class_position, conduct, updated_by, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(student_id, term_year) DO UPDATE SET
           class_teacher_comment = excluded.class_teacher_comment,
           class_teacher_name = excluded.class_teacher_name,
           headteacher_comment = excluded.headteacher_comment,
           headteacher_name = excluded.headteacher_name,
           next_term_begins = excluded.next_term_begins,
           class_position = excluded.class_position,
           conduct = excluded.conduct,
           updated_by = excluded.updated_by,
           updated_at = datetime('now')`
      ).run(
        studentId,
        cleanTerm,
        typeof class_teacher_comment === 'string' ? class_teacher_comment.trim() : '',
        typeof class_teacher_name === 'string' ? class_teacher_name.trim() : 'Class Teacher',
        typeof headteacher_comment === 'string' ? headteacher_comment.trim() : '',
        typeof headteacher_name === 'string' ? headteacher_name.trim() : 'Mr. Ssemakula David',
        typeof next_term_begins === 'string' ? next_term_begins.trim() : '',
        typeof class_position === 'string' ? class_position.trim() : '',
        typeof conduct === 'string' ? conduct.trim() : 'Good',
        req.authUser!.username
      );

      const cardRow = db
        .prepare('SELECT id FROM report_cards WHERE student_id = ? AND term_year = ?')
        .get(studentId, cleanTerm) as { id: number };

      db.prepare('DELETE FROM report_card_subjects WHERE report_card_id = ?').run(cardRow.id);

      const insertSub = db.prepare(
        `INSERT INTO report_card_subjects (
           report_card_id, subject_code, subject_name, is_ple_core,
           mid_term_score, end_term_score, total_score, grade, teacher_remark, teacher_initials, sort_order
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      subjects.forEach((rawSub: Record<string, unknown>, idx: number) => {
        const subName = typeof rawSub.subject_name === 'string' ? rawSub.subject_name.trim() : `Subject ${idx + 1}`;
        const subCode = typeof rawSub.subject_code === 'string' && rawSub.subject_code.trim()
          ? rawSub.subject_code.trim().toUpperCase().slice(0, 10)
          : subName.slice(0, 3).toUpperCase();
        const mid = Math.max(0, Math.min(40, Math.round(Number(rawSub.mid_term_score) || 0)));
        const eot = Math.max(0, Math.min(60, Math.round(Number(rawSub.end_term_score) || 0)));
        const total = Math.max(0, Math.min(100, mid + eot));
        const isCore = rawSub.is_ple_core ? 1 : 0;
        const grade = eligible ? scoreToPleGrade(total).code : '';
        const remark =
          typeof rawSub.teacher_remark === 'string' && rawSub.teacher_remark.trim()
            ? rawSub.teacher_remark.trim()
            : defaultTeacherRemark(total);
        const initials = typeof rawSub.teacher_initials === 'string' ? rawSub.teacher_initials.trim().slice(0, 8) : '';

        insertSub.run(cardRow.id, subCode, subName, isCore, mid, eot, total, grade, remark, initials, idx + 1);
      });

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'SAVE_REPORT_CARD',
        module: 'academics',
        target_id: `${studentId}-${cleanTerm}`,
        details: `Saved End-of-Term report card (40%/60%) for ${studentRow.full_name} (${studentRow.class_label}, ${cleanTerm}).`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Report Card Saved',
        message: `${req.authUser!.full_name} saved End-of-Term report card for ${studentRow.full_name} (${cleanTerm}).`,
        category: 'Academics',
        entity_type: 'report_card',
        target_id: `${studentId}-${cleanTerm}`,
        actor_name: req.authUser!.full_name,
      });

      db.exec('COMMIT');

      const updated = buildReportCardResponse(studentId, cleanTerm, req.authUser!);
      res.json(updated);
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to save report card.' });
    }
  });

  // ---------------- STAFF PAYMENTS & DEMAND REPORT ----------------

  const generateNextStaffVoucher = (): string => {
    const year = new Date().getFullYear();
    const prefix = `SPV-${year}-`;
    const rows = db
      .prepare('SELECT voucher_number FROM staff_payments WHERE voucher_number LIKE ?')
      .all(`${prefix}%`) as Array<{ voucher_number: string }>;
    let maxNum = 0;
    for (const r of rows) {
      const n = Number.parseInt(r.voucher_number.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
    return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
  };

  router.get('/staff-payments', requireAuth, requirePermission('staff_payments'), (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const month = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    const staffId = req.query.staff_id ? Number(req.query.staff_id) : 0;

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (search) {
      conditions.push('(LOWER(sp.voucher_number) LIKE ? OR LOWER(st.full_name) LIKE ? OR LOWER(st.staff_id) LIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (month && month !== 'ALL') {
      conditions.push('sp.payment_month = ?');
      params.push(month);
    }
    if (Number.isInteger(staffId) && staffId > 0) {
      conditions.push('sp.staff_id = ?');
      params.push(staffId);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const payments = db
      .prepare(
        `SELECT sp.*, st.staff_id AS staff_code, st.full_name AS staff_name, st.role AS staff_role,
                COALESCE(st.monthly_salary, 0) AS monthly_salary
         FROM staff_payments sp
         JOIN staff st ON st.id = sp.staff_id
         ${where}
         ORDER BY sp.payment_date DESC, sp.id DESC`
      )
      .all(...params) as unknown as StaffPayment[];

    const totalDemanded = payments.reduce((sum, p) => sum + Number(p.demanded_amount || 0), 0);
    const totalPaid = payments.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0);
    const totalBalance = payments.reduce((sum, p) => sum + Number(p.balance_demanded || 0), 0);

    res.json({
      payments,
      next_voucher_number: generateNextStaffVoucher(),
      summary: {
        total_demanded: totalDemanded,
        total_paid: totalPaid,
        total_balance: totalBalance,
      },
    });
  });

  router.get('/staff-payments/demand-report', requireAuth, requirePermission('staff_payments'), (req, res) => {
    const month = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';

    const conditions: string[] = ["st.status = 'Active'"];
    const params: Array<string | number> = [];

    if (search) {
      conditions.push('(LOWER(st.full_name) LIKE ? OR LOWER(st.staff_id) LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }
    if (roleFilter && roleFilter !== 'ALL') {
      conditions.push('st.role = ?');
      params.push(roleFilter);
    }

    const staffList = db
      .prepare(
        `SELECT st.id, st.staff_id, st.full_name, st.role, st.phone_number, COALESCE(st.monthly_salary, 0) AS monthly_salary
         FROM staff st
         WHERE ${conditions.join(' AND ')}
         ORDER BY st.id ASC`
      )
      .all(...params) as Array<{
      id: number;
      staff_id: string;
      full_name: string;
      role: string;
      phone_number: string;
      monthly_salary: number;
    }>;

    const paymentQuery =
      month && month !== 'ALL'
        ? db
            .prepare(
              `SELECT staff_id,
                      MAX(demanded_amount) AS max_demanded,
                      COALESCE(SUM(amount_paid), 0) AS total_paid
               FROM staff_payments
               WHERE payment_month = ?
               GROUP BY staff_id`
            )
            .all(month)
        : db
            .prepare(
              `SELECT staff_id,
                      COALESCE(SUM(demanded_amount), 0) AS max_demanded,
                      COALESCE(SUM(amount_paid), 0) AS total_paid
               FROM staff_payments
               GROUP BY staff_id`
            )
            .all();

    const payMap = new Map<number, { max_demanded: number; total_paid: number }>();
    for (const r of paymentQuery as Array<{ staff_id: number; max_demanded: number; total_paid: number }>) {
      payMap.set(r.staff_id, {
        max_demanded: Number(r.max_demanded || 0),
        total_paid: Number(r.total_paid || 0),
      });
    }

    const rows: StaffPaymentDemandSummary[] = staffList.map((st) => {
      const rec = payMap.get(st.id);
      const baseSalary = Number(st.monthly_salary || 0);
      const totalDemanded =
        month && month !== 'ALL'
          ? rec && rec.max_demanded > 0
            ? rec.max_demanded
            : baseSalary
          : rec && rec.max_demanded > 0
            ? rec.max_demanded
            : baseSalary;
      const totalPaid = rec ? rec.total_paid : 0;
      const balanceDemanded = Math.max(0, totalDemanded - totalPaid);
      const status: StaffPaymentDemandSummary['status'] =
        balanceDemanded <= 0 && totalDemanded > 0
          ? 'Cleared'
          : totalPaid > 0
            ? 'Partial'
            : 'Unpaid';

      return {
        staff_id: st.id,
        staff_code: st.staff_id,
        full_name: st.full_name,
        role: st.role,
        phone_number: st.phone_number,
        monthly_salary: baseSalary,
        total_demanded: totalDemanded,
        total_paid: totalPaid,
        balance_demanded: balanceDemanded,
        status,
      };
    });

    res.json({
      rows,
      summary: {
        staff_count: rows.length,
        total_demanded: rows.reduce((s, r) => s + r.total_demanded, 0),
        total_paid: rows.reduce((s, r) => s + r.total_paid, 0),
        total_balance: rows.reduce((s, r) => s + r.balance_demanded, 0),
      },
    });
  });

  router.post('/staff-payments', requireAuth, requirePermission('staff_payments'), (req: AuthenticatedRequest, res) => {
    const {
      voucher_number,
      staff_id,
      payment_month,
      demanded_amount,
      amount_paid,
      payment_method,
      payment_date,
      notes,
    } = req.body ?? {};

    const stfId = Number(staff_id);
    const demanded = Math.round(Number(demanded_amount));
    const paid = Math.round(Number(amount_paid));
    const cleanMonth = typeof payment_month === 'string' && payment_month.trim() ? payment_month.trim() : 'June 2026';
    const cleanDate =
      typeof payment_date === 'string' && payment_date.trim() ? payment_date.trim() : getKampalaDateAndTime().date;
    const validMethods = ['Cash', 'Mobile Money', 'Bank Transfer'];
    const method = validMethods.includes(String(payment_method)) ? String(payment_method) : 'Cash';

    if (!Number.isInteger(stfId) || stfId <= 0) {
      res.status(400).json({ error: 'Please select a staff member.' });
      return;
    }
    if (!Number.isFinite(demanded) || demanded < 0 || !Number.isFinite(paid) || paid <= 0) {
      res.status(400).json({ error: 'Enter valid UGX amounts for demanded and paid amounts.' });
      return;
    }

    const staffMember = db
      .prepare('SELECT id, staff_id, full_name, role, COALESCE(monthly_salary, 0) AS monthly_salary FROM staff WHERE id = ?')
      .get(stfId) as { id: number; staff_id: string; full_name: string; role: string; monthly_salary: number } | undefined;

    if (!staffMember) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }

    const isOfflineSync = req.headers['x-offline-sync'] === '1';
    let voucher =
      typeof voucher_number === 'string' && voucher_number.trim()
        ? voucher_number.trim().toUpperCase()
        : generateNextStaffVoucher();

    if (isOfflineSync) {
      const conflict = db.prepare('SELECT id FROM staff_payments WHERE voucher_number = ?').get(voucher);
      if (conflict) voucher = generateNextStaffVoucher();
    }

    // Calculate cumulative paid for this staff member in this month to show true remaining balance
    const prevPaidRow = db
      .prepare('SELECT COALESCE(SUM(amount_paid), 0) AS prev_paid FROM staff_payments WHERE staff_id = ? AND payment_month = ?')
      .get(stfId, cleanMonth) as { prev_paid: number };
    const balanceDemanded = Math.max(0, demanded - (Number(prevPaidRow.prev_paid || 0) + paid));

    try {
      const insertRes = db
        .prepare(
          `INSERT INTO staff_payments (
             voucher_number, staff_id, payment_month, demanded_amount, amount_paid, balance_demanded,
             payment_method, payment_date, paid_by, notes
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          voucher,
          stfId,
          cleanMonth,
          demanded,
          paid,
          balanceDemanded,
          method,
          cleanDate,
          req.authUser!.full_name,
          typeof notes === 'string' ? notes.trim() : ''
        );

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_STAFF_PAYMENT',
        module: 'staff_payments',
        target_id: voucher,
        details: `Paid UGX ${paid.toLocaleString('en-UG')} to ${staffMember.full_name} (${cleanMonth}, voucher ${voucher}).`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Staff Salary Payment',
        message: `${req.authUser!.full_name} paid UGX ${paid.toLocaleString('en-UG')} to ${staffMember.full_name} (${cleanMonth}, ${voucher}).`,
        category: 'Payroll',
        entity_type: 'staff_payment',
        target_id: voucher,
        actor_name: req.authUser!.full_name,
      });

      const created = db
        .prepare(
          `SELECT sp.*, st.staff_id AS staff_code, st.full_name AS staff_name, st.role AS staff_role,
                  COALESCE(st.monthly_salary, 0) AS monthly_salary
           FROM staff_payments sp
           JOIN staff st ON st.id = sp.staff_id
           WHERE sp.id = ?`
        )
        .get(Number(insertRes.lastInsertRowid)) as unknown as StaffPayment;

      res.status(201).json({ payment: created });
    } catch {
      res.status(409).json({ error: 'Duplicate voucher number. Please regenerate voucher number.' });
    }
  });

  router.put('/staff-payments/:id', requireAuth, requirePermission('staff_payments'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid payment ID.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM staff_payments WHERE id = ?').get(id) as StaffPayment | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Staff payment voucher not found.' });
      return;
    }

    const { payment_month, demanded_amount, amount_paid, payment_method, payment_date, notes } = req.body ?? {};
    const demanded = Math.round(Number(demanded_amount ?? existing.demanded_amount));
    const paid = Math.round(Number(amount_paid ?? existing.amount_paid));
    if (!Number.isFinite(demanded) || demanded < 0 || !Number.isFinite(paid) || paid <= 0) {
      res.status(400).json({ error: 'Valid positive amounts are required.' });
      return;
    }
    const validMethods = ['Cash', 'Mobile Money', 'Bank Transfer'];
    const method = validMethods.includes(String(payment_method)) ? String(payment_method) : existing.payment_method;
    const cleanMonth =
      typeof payment_month === 'string' && payment_month.trim() ? payment_month.trim() : existing.payment_month;
    const cleanDate =
      typeof payment_date === 'string' && payment_date.trim() ? payment_date.trim() : existing.payment_date;
    const balance = Math.max(0, demanded - paid);

    db.prepare(
      `UPDATE staff_payments
       SET payment_month = ?, demanded_amount = ?, amount_paid = ?, balance_demanded = ?,
           payment_method = ?, payment_date = ?, notes = ?
       WHERE id = ?`
    ).run(
      cleanMonth,
      demanded,
      paid,
      balance,
      method,
      cleanDate,
      typeof notes === 'string' ? notes.trim() : existing.notes,
      id
    );

    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'UPDATE_STAFF_PAYMENT',
      module: 'staff_payments',
      target_id: existing.voucher_number,
      details: `Updated staff payment voucher ${existing.voucher_number} to UGX ${paid.toLocaleString('en-UG')}.`,
      ip_address: getClientIp(req),
    });
    recordTransactionNotification(db, {
      title: 'Staff Voucher Updated',
      message: `${req.authUser!.full_name} updated staff voucher ${existing.voucher_number} to UGX ${paid.toLocaleString('en-UG')}.`,
      category: 'Payroll',
      entity_type: 'staff_payment',
      target_id: existing.voucher_number,
      actor_name: req.authUser!.full_name,
    });

    const updated = db
      .prepare(
        `SELECT sp.*, st.staff_id AS staff_code, st.full_name AS staff_name, st.role AS staff_role,
                COALESCE(st.monthly_salary, 0) AS monthly_salary
         FROM staff_payments sp
         JOIN staff st ON st.id = sp.staff_id
         WHERE sp.id = ?`
      )
      .get(id) as unknown as StaffPayment;
    res.json({ payment: updated });
  });

  router.delete('/staff-payments/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM staff_payments WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Staff payment voucher not found.' });
      return;
    }
    const voucherNo = String(existing.voucher_number || `SPV-${id}`);
    archiveToRecycleBin({
      entityType: 'staff_payment',
      entityId: id,
      displayName: `Staff Voucher ${voucherNo}`,
      summary: `Month: ${String(existing.payment_month || '')} • Paid UGX ${Number(existing.amount_paid || 0).toLocaleString('en-UG')}`,
      payload: { payment: existing },
      user: req.authUser!,
    });
    db.prepare('DELETE FROM staff_payments WHERE id = ?').run(id);
    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'DELETE_STAFF_PAYMENT',
      module: 'staff_payments',
      target_id: voucherNo,
      details: `Moved staff payment voucher ${voucherNo} to Recycle Bin.`,
      ip_address: getClientIp(req),
    });
    recordTransactionNotification(db, {
      title: 'Staff Voucher Moved to Recycle Bin',
      message: `${req.authUser!.full_name} deleted staff payment voucher ${voucherNo}.`,
      category: 'Payroll',
      entity_type: 'staff_payment',
      target_id: voucherNo,
      actor_name: req.authUser!.full_name,
    });
    res.json({ ok: true });
  });

  // ---------------- ATTENDANCE MODULE (TEACHERS AUTO TIME & STUDENTS CLASS ROLL CALL) ----------------

  router.get('/attendance/teachers', requireAuth, requirePermission('attendance_teachers'), (req, res) => {
    const serverNow = getKampalaDateAndTime();
    const targetDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date.trim())
        ? req.query.date.trim()
        : serverNow.date;

    const staffList = db
      .prepare(
        `SELECT st.id AS staff_id, st.staff_id AS staff_code, st.full_name, st.role, st.assigned_class_subjects,
                ta.id AS attendance_id, ta.arrival_time, ta.departure_time, ta.status AS raw_status, ta.notes, ta.recorded_by
         FROM staff st
         LEFT JOIN teacher_attendance ta ON ta.staff_id = st.id AND ta.attendance_date = ?
         WHERE st.status = 'Active'
         ORDER BY CASE WHEN st.role = 'Teacher' THEN 0 ELSE 1 END, st.id ASC`
      )
      .all(targetDate) as Array<{
      staff_id: number;
      staff_code: string;
      full_name: string;
      role: string;
      assigned_class_subjects: string;
      attendance_id: number | null;
      arrival_time: string | null;
      departure_time: string | null;
      raw_status: 'Present' | 'Late' | 'Half Day' | 'Absent' | null;
      notes: string | null;
      recorded_by: string | null;
    }>;

    const records: TeacherAttendanceRecord[] = staffList.map((row) => ({
      id: row.attendance_id ?? null,
      staff_id: row.staff_id,
      staff_code: row.staff_code,
      full_name: row.full_name,
      role: row.role,
      assigned_class_subjects: row.assigned_class_subjects,
      attendance_date: targetDate,
      arrival_time: row.arrival_time ?? null,
      departure_time: row.departure_time ?? null,
      status: row.raw_status ?? 'Not Signed In',
      notes: row.notes ?? '',
      recorded_by: row.recorded_by ?? '',
    }));

    const signedIn = records.filter((r) => Boolean(r.arrival_time)).length;
    const lateCount = records.filter((r) => r.status === 'Late').length;
    const signedOut = records.filter((r) => Boolean(r.departure_time)).length;
    const absentCount = records.filter((r) => r.status === 'Absent').length;

    res.json({
      records,
      server_date: serverNow.date,
      server_time: serverNow.time,
      selected_date: targetDate,
      summary: {
        total_staff: records.length,
        signed_in: signedIn,
        late: lateCount,
        signed_out: signedOut,
        absent: absentCount,
      },
    });
  });

  router.post(
    '/attendance/teachers/arrival',
    requireAuth,
    requirePermission('attendance_teachers'),
    (req: AuthenticatedRequest, res) => {
      const staffId = Number(req.body?.staff_id);
      if (!Number.isInteger(staffId) || staffId <= 0) {
        res.status(400).json({ error: 'Valid staff_id is required.' });
        return;
      }

      const staffRow = db.prepare('SELECT id, staff_id, full_name FROM staff WHERE id = ?').get(staffId) as
        | { id: number; staff_id: string; full_name: string }
        | undefined;
      if (!staffRow) {
        res.status(404).json({ error: 'Staff record not found.' });
        return;
      }

      const { date: serverDate, time: serverTime } = getKampalaDateAndTime();
      const targetDate =
        typeof req.body?.attendance_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.attendance_date.trim())
          ? req.body.attendance_date.trim()
          : serverDate;

      const existing = db
        .prepare('SELECT id, arrival_time FROM teacher_attendance WHERE staff_id = ? AND attendance_date = ?')
        .get(staffId, targetDate) as { id: number; arrival_time: string | null } | undefined;

      if (existing?.arrival_time) {
        res.status(409).json({
          error: `${staffRow.full_name} already signed in at ${existing.arrival_time}.`,
        });
        return;
      }

      const status: 'Present' | 'Late' = serverTime > '08:00:00' ? 'Late' : 'Present';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

      db.prepare(
        `INSERT INTO teacher_attendance (staff_id, attendance_date, arrival_time, status, notes, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(staff_id, attendance_date) DO UPDATE SET
           arrival_time = excluded.arrival_time,
           status = excluded.status,
           notes = CASE WHEN excluded.notes <> '' THEN excluded.notes ELSE teacher_attendance.notes END,
           recorded_by = excluded.recorded_by`
      ).run(staffId, targetDate, serverTime, status, notes, req.authUser!.full_name);

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'TEACHER_ARRIVAL',
        module: 'attendance',
        target_id: staffRow.staff_id,
        details: `${staffRow.full_name} clocked in automatically at ${serverTime} (${status}) on ${targetDate}.`,
        ip_address: getClientIp(req),
      });

      res.json({ ok: true, arrival_time: serverTime, status, attendance_date: targetDate });
    }
  );

  router.post(
    '/attendance/teachers/departure',
    requireAuth,
    requirePermission('attendance_teachers'),
    (req: AuthenticatedRequest, res) => {
      const staffId = Number(req.body?.staff_id);
      if (!Number.isInteger(staffId) || staffId <= 0) {
        res.status(400).json({ error: 'Valid staff_id is required.' });
        return;
      }

      const staffRow = db.prepare('SELECT id, staff_id, full_name FROM staff WHERE id = ?').get(staffId) as
        | { id: number; staff_id: string; full_name: string }
        | undefined;
      if (!staffRow) {
        res.status(404).json({ error: 'Staff record not found.' });
        return;
      }

      const { date: serverDate, time: serverTime } = getKampalaDateAndTime();
      const targetDate =
        typeof req.body?.attendance_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.attendance_date.trim())
          ? req.body.attendance_date.trim()
          : serverDate;

      const existing = db
        .prepare('SELECT id, arrival_time, departure_time FROM teacher_attendance WHERE staff_id = ? AND attendance_date = ?')
        .get(staffId, targetDate) as { id: number; arrival_time: string | null; departure_time: string | null } | undefined;

      if (!existing || !existing.arrival_time) {
        res.status(400).json({ error: `${staffRow.full_name} must record Arrival Time before Departure Time.` });
        return;
      }
      if (existing.departure_time) {
        res.status(409).json({
          error: `${staffRow.full_name} already signed out at ${existing.departure_time}.`,
        });
        return;
      }

      db.prepare('UPDATE teacher_attendance SET departure_time = ?, recorded_by = ? WHERE id = ?').run(
        serverTime,
        req.authUser!.full_name,
        existing.id
      );

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'TEACHER_DEPARTURE',
        module: 'attendance',
        target_id: staffRow.staff_id,
        details: `${staffRow.full_name} clocked out automatically at ${serverTime} on ${targetDate}.`,
        ip_address: getClientIp(req),
      });

      res.json({ ok: true, departure_time: serverTime, attendance_date: targetDate });
    }
  );

  router.post('/attendance/teachers/absent', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const staffId = Number(req.body?.staff_id);
    const { date: serverDate } = getKampalaDateAndTime();
    const targetDate =
      typeof req.body?.attendance_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.attendance_date.trim())
        ? req.body.attendance_date.trim()
        : serverDate;

    const staffRow = db.prepare('SELECT id, staff_id, full_name FROM staff WHERE id = ?').get(staffId) as
      | { id: number; staff_id: string; full_name: string }
      | undefined;
    if (!staffRow) {
      res.status(404).json({ error: 'Staff record not found.' });
      return;
    }

    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : 'Marked absent by Administration';

    db.prepare(
      `INSERT INTO teacher_attendance (staff_id, attendance_date, arrival_time, departure_time, status, notes, recorded_by)
       VALUES (?, ?, NULL, NULL, 'Absent', ?, ?)
       ON CONFLICT(staff_id, attendance_date) DO UPDATE SET
         arrival_time = NULL,
         departure_time = NULL,
         status = 'Absent',
         notes = excluded.notes,
         recorded_by = excluded.recorded_by`
    ).run(staffId, targetDate, notes, req.authUser!.full_name);

    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'TEACHER_ABSENT',
      module: 'attendance',
      target_id: staffRow.staff_id,
      details: `Marked ${staffRow.full_name} Absent on ${targetDate}.`,
      ip_address: getClientIp(req),
    });

    res.json({ ok: true });
  });

  router.get('/attendance/students', requireAuth, requirePermission('attendance_students'), (req, res) => {
    const classId = Number(req.query.class_id);
    const serverNow = getKampalaDateAndTime();
    const targetDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date.trim())
        ? req.query.date.trim()
        : serverNow.date;

    const targetClass = Number.isInteger(classId) && classId > 0
      ? (db
          .prepare(
            `SELECT c.id, TRIM(c.class_name || ' ' || c.stream) AS class_label,
                    COALESCE(st.full_name, 'Not Assigned') AS class_teacher_name
             FROM classes c
             LEFT JOIN staff st ON st.id = c.class_teacher_id
             WHERE c.id = ?`
          )
          .get(classId) as { id: number; class_label: string; class_teacher_name: string } | undefined)
      : (db
          .prepare(
            `SELECT c.id, TRIM(c.class_name || ' ' || c.stream) AS class_label,
                    COALESCE(st.full_name, 'Not Assigned') AS class_teacher_name
             FROM classes c
             LEFT JOIN staff st ON st.id = c.class_teacher_id
             ORDER BY c.id DESC
             LIMIT 1`
          )
          .get() as { id: number; class_label: string; class_teacher_name: string } | undefined);

    if (!targetClass) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }

    const students = db
      .prepare(
        `SELECT s.id AS student_id, s.admission_number, s.full_name, s.gender, s.class_id,
                TRIM(c.class_name || ' ' || c.stream) AS class_label,
                sa.id AS attendance_id, sa.status AS raw_status, sa.marked_at, sa.marked_by, sa.remarks
         FROM students s
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN student_attendance sa ON sa.student_id = s.id AND sa.attendance_date = ?
         WHERE s.class_id = ? AND s.status = 'Active'
         ORDER BY s.full_name ASC`
      )
      .all(targetDate, targetClass.id) as Array<{
      student_id: number;
      admission_number: string;
      full_name: string;
      gender: 'Male' | 'Female';
      class_id: number;
      class_label: string;
      attendance_id: number | null;
      raw_status: 'Present' | 'Absent' | 'Late' | 'Excused' | null;
      marked_at: string | null;
      marked_by: string | null;
      remarks: string | null;
    }>;

    const records: StudentAttendanceRecord[] = students.map((row) => ({
      id: row.attendance_id ?? null,
      student_id: row.student_id,
      admission_number: row.admission_number,
      full_name: row.full_name,
      gender: row.gender,
      class_id: row.class_id,
      class_label: row.class_label,
      attendance_date: targetDate,
      status: row.raw_status ?? 'Present',
      marked_at: row.marked_at ?? null,
      marked_by: row.marked_by ?? targetClass.class_teacher_name,
      remarks: row.remarks ?? '',
    }));

    const presentCount = records.filter((r) => r.status === 'Present').length;
    const absentCount = records.filter((r) => r.status === 'Absent').length;
    const lateCount = records.filter((r) => r.status === 'Late').length;
    const excusedCount = records.filter((r) => r.status === 'Excused').length;

    res.json({
      class_info: targetClass,
      selected_date: targetDate,
      server_date: serverNow.date,
      server_time: serverNow.time,
      records,
      already_marked: students.some((s) => s.attendance_id !== null),
      summary: {
        total_students: records.length,
        present: presentCount,
        absent: absentCount,
        late: lateCount,
        excused: excusedCount,
      },
    });
  });

  router.post('/attendance/students', requireAuth, requirePermission('attendance_students'), (req: AuthenticatedRequest, res) => {
    const classId = Number(req.body?.class_id);
    const records = req.body?.records;
    const serverNow = getKampalaDateAndTime();
    const targetDate =
      typeof req.body?.attendance_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.attendance_date.trim())
        ? req.body.attendance_date.trim()
        : serverNow.date;

    if (!Number.isInteger(classId) || classId <= 0 || !Array.isArray(records)) {
      res.status(400).json({ error: 'Valid class_id and student attendance records are required.' });
      return;
    }

    const classRow = db
      .prepare("SELECT id, TRIM(class_name || ' ' || stream) AS class_label FROM classes WHERE id = ?")
      .get(classId) as { id: number; class_label: string } | undefined;
    if (!classRow) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }

    const validStatuses = new Set(['Present', 'Absent', 'Late', 'Excused']);
    const upsert = db.prepare(
      `INSERT INTO student_attendance (student_id, class_id, attendance_date, status, marked_at, marked_by, remarks)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, attendance_date) DO UPDATE SET
         class_id = excluded.class_id,
         status = excluded.status,
         marked_at = excluded.marked_at,
         marked_by = excluded.marked_by,
         remarks = excluded.remarks`
    );

    db.exec('BEGIN');
    try {
      for (const item of records as Array<{ student_id: number; status: string; remarks?: string }>) {
        const sid = Number(item.student_id);
        if (!Number.isInteger(sid) || sid <= 0) continue;
        const status = validStatuses.has(item.status) ? item.status : 'Present';
        const remarks = typeof item.remarks === 'string' ? item.remarks.trim() : '';
        upsert.run(sid, classId, targetDate, status, serverNow.time, req.authUser!.full_name, remarks);
      }

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'MARK_CLASS_ATTENDANCE',
        module: 'attendance',
        target_id: `${classRow.class_label}-${targetDate}`,
        details: `Recorded class attendance for ${classRow.class_label} (${records.length} pupils) on ${targetDate} at ${serverNow.time}.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Class Roll Call Saved',
        message: `${req.authUser!.full_name} saved ${classRow.class_label} attendance (${records.length} pupils) for ${targetDate}.`,
        category: 'Attendance',
        entity_type: 'attendance',
        target_id: `${classRow.class_label}-${targetDate}`,
        actor_name: req.authUser!.full_name,
      });
      db.exec('COMMIT');
      res.json({ ok: true, marked_at: serverNow.time, attendance_date: targetDate });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to save class attendance.' });
    }
  });

  // ---------------- FULL SYSTEM MANUAL PDF DOWNLOAD ----------------

  router.get('/app/download-manual', (_req, res) => {
    const pdfBytes = buildSystemManualPdfBytes();
    const buf = Buffer.from(pdfBytes);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="HANNA_SMS_Full_System_Manual.pdf"');
    res.setHeader('Content-Length', String(buf.length));
    res.send(buf);
  });

  // ---------------- APP DOWNLOAD (XAMPP PHP BUNDLE) ----------------

  router.get('/app/download-xampp', (_req, res) => {
    const xamppDir = path.resolve(process.cwd(), 'xampp_php');
    if (!fs.existsSync(xamppDir)) {
      res.status(404).json({ error: 'XAMPP PHP bundle not found.' });
      return;
    }

    const entries: Array<{ name: string; data: Buffer }> = [];
    const walk = (dir: string, prefix: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(full, rel);
        } else if (entry.isFile()) {
          entries.push({ name: `hanna_sms/${rel}`, data: fs.readFileSync(full) });
        }
      }
    };
    walk(xamppDir, '');

    const localParts: Buffer[] = [];
    const centralParts: Buffer[] = [];
    let offset = 0;

    for (const item of entries) {
      const nameBuf = Buffer.from(item.name, 'utf8');
      const crc = zlib.crc32(item.data) >>> 0;
      const compressed = zlib.deflateRawSync(item.data);

      const localHeader = Buffer.alloc(30);
      localHeader.writeUInt32LE(0x04034b50, 0);
      localHeader.writeUInt16LE(20, 4);
      localHeader.writeUInt16LE(0x0800, 6);
      localHeader.writeUInt16LE(8, 8);
      localHeader.writeUInt16LE(0, 10);
      localHeader.writeUInt16LE(0, 12);
      localHeader.writeUInt32LE(crc, 14);
      localHeader.writeUInt32LE(compressed.length, 18);
      localHeader.writeUInt32LE(item.data.length, 22);
      localHeader.writeUInt16LE(nameBuf.length, 26);
      localHeader.writeUInt16LE(0, 28);

      localParts.push(localHeader, nameBuf, compressed);

      const centralHeader = Buffer.alloc(46);
      centralHeader.writeUInt32LE(0x02014b50, 0);
      centralHeader.writeUInt16LE(20, 4);
      centralHeader.writeUInt16LE(20, 6);
      centralHeader.writeUInt16LE(0x0800, 8);
      centralHeader.writeUInt16LE(8, 10);
      centralHeader.writeUInt16LE(0, 12);
      centralHeader.writeUInt16LE(0, 14);
      centralHeader.writeUInt32LE(crc, 16);
      centralHeader.writeUInt32LE(compressed.length, 20);
      centralHeader.writeUInt32LE(item.data.length, 24);
      centralHeader.writeUInt16LE(nameBuf.length, 28);
      centralHeader.writeUInt16LE(0, 30);
      centralHeader.writeUInt16LE(0, 32);
      centralHeader.writeUInt16LE(0, 34);
      centralHeader.writeUInt16LE(0, 36);
      centralHeader.writeUInt32LE(0, 38);
      centralHeader.writeUInt32LE(offset, 42);

      centralParts.push(centralHeader, nameBuf);
      offset += localHeader.length + nameBuf.length + compressed.length;
    }

    const centralDir = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralDir.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    const zipBuffer = Buffer.concat([...localParts, centralDir, eocd]);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="hanna-sms-xampp.zip"');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
  });

  // ---------------- LIVE ONLINE CHAT (STAFF & PARENTS) ----------------

  const resolveOptionalChatStaff = (authHeader?: string): AuthUser | null => {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const decoded = verifyAuthToken(token);
    if (!decoded) return null;

    if (decoded.id > 0) {
      const row = db
        .prepare('SELECT id, username, full_name, role, assigned_class, permissions, status FROM users WHERE id = ?')
        .get(decoded.id) as
        | {
            id: number;
            username: string;
            full_name: string;
            role: UserRole;
            assigned_class: string | null;
            permissions: string | null;
            status: 'Active' | 'Inactive';
          }
        | undefined;
      if (!row || row.status !== 'Active') return null;
      const liveUser: AuthUser = {
        id: row.id,
        username: row.username,
        full_name: row.full_name,
        role: row.role,
        assigned_class: row.assigned_class,
        status: row.status,
        permissions: normalizePermissions(row.permissions, row.role),
      };
      return hasPermission(liveUser, 'chat') ? liveUser : null;
    }

    const fallback: AuthUser = {
      ...decoded,
      permissions: normalizePermissions(decoded.permissions, decoded.role),
    };
    return hasPermission(fallback, 'chat') ? fallback : null;
  };

  const validChatRooms = new Set<ChatRoomId>(['parents-desk', 'bursar-fees', 'staff-lounge']);

  router.get('/chat/messages', (req, res) => {
    const requestedRoom = (typeof req.query.room === 'string' ? req.query.room.trim() : 'parents-desk') as ChatRoomId;
    if (!validChatRooms.has(requestedRoom)) {
      res.status(400).json({ error: 'Invalid chat room.' });
      return;
    }

    const staffUser = resolveOptionalChatStaff(req.headers.authorization);
    if (requestedRoom === 'staff-lounge' && !staffUser) {
      res.status(403).json({ error: 'Staff authentication with chat permission is required for Staff Lounge.' });
      return;
    }

    const messages = db
      .prepare(
        `SELECT id, room_id, sender_type, sender_user_id, sender_name, sender_role, sender_phone, student_ref, message, created_at
         FROM chat_messages
         WHERE room_id = ?
         ORDER BY id DESC
         LIMIT 80`
      )
      .all(requestedRoom) as unknown as ChatMessage[];

    res.json({ room: requestedRoom, messages: messages.reverse() });
  });

  router.post('/chat/messages', (req, res) => {
    const { room_id, sender_name, sender_phone, student_ref, message } = req.body ?? {};
    const roomId = (typeof room_id === 'string' ? room_id.trim() : 'parents-desk') as ChatRoomId;
    if (!validChatRooms.has(roomId)) {
      res.status(400).json({ error: 'Invalid chat room.' });
      return;
    }

    const staffUser = resolveOptionalChatStaff(req.headers.authorization);
    if (roomId === 'staff-lounge' && !staffUser) {
      res.status(403).json({ error: 'Only authenticated staff members can post in Staff Lounge.' });
      return;
    }

    const text = typeof message === 'string' ? message.trim().slice(0, 1000) : '';
    if (!text) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }

    const staffRoleMap: Record<UserRole, string> = {
      admin: 'Headteacher / Admin',
      director: 'School Director',
      bursar: 'School Bursar',
      teacher: 'Class Teacher',
    };

    const cleanParentName = typeof sender_name === 'string' ? sender_name.trim().slice(0, 60) : '';
    if (!staffUser && cleanParentName.length < 2) {
      res.status(400).json({ error: 'Please provide your name before sending a message.' });
      return;
    }

    const finalSenderType: 'staff' | 'parent' = staffUser ? 'staff' : 'parent';
    const finalSenderName = staffUser ? staffUser.full_name : cleanParentName;
    const finalSenderRole = staffUser ? staffRoleMap[staffUser.role] : 'Parent / Guardian';
    const finalPhone = !staffUser && typeof sender_phone === 'string' ? sender_phone.trim().slice(0, 25) : '';
    const finalStudentRef = !staffUser && typeof student_ref === 'string' ? student_ref.trim().slice(0, 60) : '';

    const insertRes = db
      .prepare(
        `INSERT INTO chat_messages (room_id, sender_type, sender_user_id, sender_name, sender_role, sender_phone, student_ref, message)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        roomId,
        finalSenderType,
        staffUser?.id || null,
        finalSenderName,
        finalSenderRole,
        finalPhone,
        finalStudentRef,
        text
      );

    const saved = db
      .prepare('SELECT * FROM chat_messages WHERE id = ?')
      .get(Number(insertRes.lastInsertRowid)) as unknown as ChatMessage;

    broadcastChatMessage(saved);
    res.status(201).json({ message: saved });
  });

  router.delete('/chat/messages/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid chat message ID.' });
      return;
    }
    const existing = db.prepare('SELECT id, room_id FROM chat_messages WHERE id = ?').get(id) as
      | { id: number; room_id: ChatRoomId }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    db.prepare('DELETE FROM chat_messages WHERE id = ?').run(id);
    broadcastChatDelete(existing.id, existing.room_id);
    res.json({ ok: true });
  });

  // ---------------- ADMIN WEBSITE MEDIA & IMAGES MANAGER ----------------

  const parseMediaImageBase64 = (
    dataBase64: string
  ): { ext: string; buffer: Buffer } | { error: string } => {
    const match = /^data:image\/(jpeg|jpg|png|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/.exec(
      dataBase64.trim()
    );
    if (!match) {
      return { error: 'Only JPEG, PNG, WebP, or SVG images are supported.' };
    }
    const rawExt = match[1].toLowerCase();
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt === 'svg+xml' ? 'svg' : rawExt;
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 5 * 1024 * 1024) {
      return { error: 'Image must be smaller than 5 MB.' };
    }
    return { ext, buffer };
  };

  const writeWebsiteMediaFile = (
    folder: 'root' | 'staff' | 'students',
    filename: string,
    buffer: Buffer
  ): string => {
    const safeName = path.basename(filename);
    const sub = folder === 'staff' ? 'staff' : folder === 'students' ? 'students' : '';
    const liveDir = sub
      ? path.join(UPLOADS_ROOT, 'website_media', sub)
      : path.join(UPLOADS_ROOT, 'website_media');
    fs.mkdirSync(liveDir, { recursive: true });
    fs.writeFileSync(path.join(liveDir, safeName), buffer);

    try {
      const publicDir = sub
        ? path.resolve(process.cwd(), 'public', 'assets', 'images', sub)
        : path.resolve(process.cwd(), 'public', 'assets', 'images');
      fs.mkdirSync(publicDir, { recursive: true });
      fs.writeFileSync(path.join(publicDir, safeName), buffer);
    } catch {
      // Ignore if public folder is read-only in some environments; liveDir always serves
    }

    const relUrl = sub ? `/assets/images/${sub}/${safeName}` : `/assets/images/${safeName}`;
    return `${relUrl}?v=${Date.now()}`;
  };

  router.get('/website-media', requireAuth, requireAdminOrDirector, (_req, res) => {
    const media = db.prepare('SELECT * FROM website_media ORDER BY id ASC').all();
    res.json({ media });
  });

  router.post('/website-media/replace', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const { slot_key, dataBase64, title, caption, category } = req.body ?? {};
    const cleanSlot = typeof slot_key === 'string' ? slot_key.trim() : '';
    if (!cleanSlot) {
      res.status(400).json({ error: 'Target image slot_key is required.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM website_media WHERE slot_key = ?').get(cleanSlot) as
      | {
          id: number;
          slot_key: string;
          folder: 'root' | 'staff' | 'students';
          filename: string;
          default_url: string;
          file_url: string;
          title: string;
          caption: string;
          category: 'Campus' | 'Pupils' | 'Classrooms' | 'Sports & Masjid';
          is_custom: number;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Website image slot not found.' });
      return;
    }

    let nextFilename = existing.filename;
    let nextUrl = existing.file_url;

    if (typeof dataBase64 === 'string' && dataBase64.trim().length > 0) {
      const parsed = parseMediaImageBase64(dataBase64);
      if ('error' in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const cleanDefaultUrl = existing.default_url.split('?')[0];
      const baseWithoutExt = existing.slot_key.replace(/[^a-zA-Z0-9_-]/g, '_');
      const originalExt = path.extname(cleanDefaultUrl).replace('.', '').toLowerCase();
      nextFilename =
        originalExt === parsed.ext
          ? path.basename(cleanDefaultUrl)
          : `${baseWithoutExt}_live.${parsed.ext}`;
      nextUrl = writeWebsiteMediaFile(existing.folder, nextFilename, parsed.buffer);
    }

    const nextTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : existing.title;
    const nextCaption = typeof caption === 'string' ? caption.trim().slice(0, 260) : existing.caption;
    const validCategories = ['Campus', 'Pupils', 'Classrooms', 'Sports & Masjid'];
    const nextCategory =
      typeof category === 'string' && validCategories.includes(category) ? category : existing.category;

    db.prepare(
      `UPDATE website_media
       SET filename = ?, file_url = ?, title = ?, caption = ?, category = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextFilename, nextUrl, nextTitle, nextCaption, nextCategory, existing.id);

    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'UPDATE_WEBSITE_MEDIA',
      module: 'users',
      target_id: String(existing.id),
      details: `Updated live website image "${existing.slot_key}" -> ${nextFilename}`,
      ip_address: getClientIp(req),
    });
    recordTransactionNotification(db, {
      title: 'Website Image Updated',
      message: `${req.authUser!.full_name} updated live website image "${nextTitle}".`,
      category: 'Website',
      entity_type: 'website_media',
      target_id: String(existing.id),
      actor_name: req.authUser!.full_name,
    });

    const updated = db.prepare('SELECT * FROM website_media WHERE id = ?').get(existing.id);
    res.json({ item: updated, message: `Updated ${existing.title} live on the school website.` });
  });

  router.post('/website-media/add', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const { folder, title, caption, category, filename, dataBase64 } = req.body ?? {};
    if (typeof dataBase64 !== 'string' || !dataBase64.trim()) {
      res.status(400).json({ error: 'Please select an image file to upload.' });
      return;
    }
    const parsed = parseMediaImageBase64(dataBase64);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const safeFolder: 'root' | 'staff' | 'students' =
      folder === 'staff' || folder === 'students' ? folder : 'root';
    const validCategories = ['Campus', 'Pupils', 'Classrooms', 'Sports & Masjid'];
    const safeCategory =
      typeof category === 'string' && validCategories.includes(category) ? category : 'Campus';

    const cleanTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : 'Campus Photo';
    const cleanCaption = typeof caption === 'string' ? caption.trim().slice(0, 260) : 'Uploaded to school gallery.';
    const rawName = typeof filename === 'string' && filename.trim()
      ? filename.trim().replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase().slice(0, 40)
      : 'gallery';
    const suffix = `${Date.now().toString(36)}`;
    const targetFile = `${rawName || 'photo'}_${suffix}.${parsed.ext}`;
    const slotKey = `custom_${suffix}_${crypto.randomInt(100, 999)}`;
    const liveUrl = writeWebsiteMediaFile(safeFolder, targetFile, parsed.buffer);

    const ins = db
      .prepare(
        `INSERT INTO website_media (slot_key, folder, filename, default_url, file_url, title, caption, category, is_custom)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(slotKey, safeFolder, targetFile, liveUrl, liveUrl, cleanTitle, cleanCaption, safeCategory);

    const createdId = Number(ins.lastInsertRowid);
    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'ADD_WEBSITE_MEDIA',
      module: 'users',
      target_id: String(createdId),
      details: `Added live website image "${targetFile}" into ${safeFolder}`,
      ip_address: getClientIp(req),
    });
    recordTransactionNotification(db, {
      title: 'Website Gallery Photo Added',
      message: `${req.authUser!.full_name} published new gallery photo "${cleanTitle}".`,
      category: 'Website',
      entity_type: 'website_media',
      target_id: String(createdId),
      actor_name: req.authUser!.full_name,
    });

    const created = db.prepare('SELECT * FROM website_media WHERE id = ?').get(createdId);
    res.status(201).json({ item: created, message: `"${targetFile}" added and published live.` });
  });

  router.post('/website-media/:id/reset', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM website_media WHERE id = ?').get(id) as
      | { id: number; slot_key: string; folder: 'root' | 'staff' | 'students'; filename: string; default_url: string; is_custom: number; title?: string }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Media item not found.' });
      return;
    }

    const sub = existing.folder === 'staff' ? 'staff' : existing.folder === 'students' ? 'students' : '';
    const liveFile = sub
      ? path.join(UPLOADS_ROOT, 'website_media', sub, path.basename(existing.filename))
      : path.join(UPLOADS_ROOT, 'website_media', path.basename(existing.filename));
    if (fs.existsSync(liveFile)) {
      fs.unlinkSync(liveFile);
    }

    const defaultFilename = path.basename(existing.default_url);
    db.prepare(
      `UPDATE website_media
       SET filename = ?, file_url = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(defaultFilename, existing.default_url, existing.id);

    recordTransactionNotification(db, {
      title: 'Website Image Reset',
      message: `${req.authUser!.full_name} restored default photo for "${existing.title || existing.slot_key}".`,
      category: 'Website',
      entity_type: 'website_media',
      target_id: String(existing.id),
      actor_name: req.authUser!.full_name,
    });

    const updated = db.prepare('SELECT * FROM website_media WHERE id = ?').get(existing.id);
    res.json({ item: updated, message: 'Restored original bundled image.' });
  });

  router.delete('/website-media/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM website_media WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Media item not found.' });
      return;
    }
    if (Number(existing.is_custom) !== 1) {
      res.status(400).json({ error: 'Built-in website image slots cannot be deleted; use Replace Image or Reset.' });
      return;
    }

    archiveToRecycleBin({
      entityType: 'website_media',
      entityId: id,
      displayName: String(existing.title || existing.filename || `Media #${id}`),
      summary: `Folder: ${String(existing.folder || 'root')} • Category: ${String(existing.category || 'Campus')}`,
      payload: { media: existing },
      user: req.authUser!,
    });

    db.prepare('DELETE FROM website_media WHERE id = ?').run(id);
    recordTransactionNotification(db, {
      title: 'Website Photo Moved to Recycle Bin',
      message: `${req.authUser!.full_name} removed custom gallery photo "${String(existing.title || existing.filename)}".`,
      category: 'Website',
      entity_type: 'website_media',
      target_id: String(id),
      actor_name: req.authUser!.full_name,
    });
    res.json({ ok: true, message: 'Custom gallery photo moved to Recycle Bin.' });
  });

  // ---------------- TRANSACTION NOTIFICATIONS ----------------

  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const readerKey = req.authUser!.username || `user_${req.authUser!.id}`;
    const rows = db
      .prepare('SELECT id, title, message, category, entity_type, target_id, actor_name, read_by_json, created_at FROM notifications ORDER BY id DESC LIMIT 60')
      .all() as Array<{
      id: number;
      title: string;
      message: string;
      category: string;
      entity_type: string;
      target_id: string;
      actor_name: string;
      read_by_json: string;
      created_at: string;
    }>;

    const notifications = rows.map((row) => {
      let readList: string[] = [];
      try {
        const parsed = JSON.parse(row.read_by_json);
        if (Array.isArray(parsed)) readList = parsed.map(String);
      } catch {
        readList = [];
      }
      return {
        id: row.id,
        title: row.title,
        message: row.message,
        category: row.category,
        entity_type: row.entity_type,
        target_id: row.target_id,
        actor_name: row.actor_name,
        is_read: readList.includes(readerKey),
        created_at: row.created_at,
      };
    });

    const unread_count = notifications.filter((n) => !n.is_read).length;
    res.json({ notifications, unread_count });
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const readerKey = req.authUser!.username || `user_${req.authUser!.id}`;
    const row = db.prepare('SELECT id, read_by_json FROM notifications WHERE id = ?').get(id) as
      | { id: number; read_by_json: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    let readList: string[] = [];
    try {
      const parsed = JSON.parse(row.read_by_json);
      if (Array.isArray(parsed)) readList = parsed.map(String);
    } catch {
      readList = [];
    }
    if (!readList.includes(readerKey)) {
      readList.push(readerKey);
      db.prepare('UPDATE notifications SET read_by_json = ? WHERE id = ?').run(JSON.stringify(readList), id);
    }
    res.json({ ok: true });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    const readerKey = req.authUser!.username || `user_${req.authUser!.id}`;
    const rows = db
      .prepare('SELECT id, read_by_json FROM notifications ORDER BY id DESC LIMIT 120')
      .all() as Array<{ id: number; read_by_json: string }>;
    const upd = db.prepare('UPDATE notifications SET read_by_json = ? WHERE id = ?');
    for (const row of rows) {
      let readList: string[] = [];
      try {
        const parsed = JSON.parse(row.read_by_json);
        if (Array.isArray(parsed)) readList = parsed.map(String);
      } catch {
        readList = [];
      }
      if (!readList.includes(readerKey)) {
        readList.push(readerKey);
        upd.run(JSON.stringify(readList), row.id);
      }
    }
    res.json({ ok: true });
  });

  // ---------------- RECYCLE BIN (ADMIN & DIRECTOR ONLY) ----------------

  router.get('/recycle-bin', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    const entityType = typeof req.query.entity_type === 'string' ? req.query.entity_type.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const conditions: string[] = [];
    const params: string[] = [];
    if (entityType && entityType !== 'ALL') {
      conditions.push('entity_type = ?');
      params.push(entityType);
    }
    if (search) {
      conditions.push('(LOWER(display_name) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(deleted_by) LIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const items = db
      .prepare(
        `SELECT id, entity_type, entity_id, display_name, summary, deleted_by, deleted_by_role, deleted_at
         FROM recycle_bin
         ${where}
         ORDER BY datetime(deleted_at) DESC, id DESC`
      )
      .all(...params);

    res.json({ items });
  });

  router.post('/recycle-bin/:id/restore', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    if (!isRecycleBinAuthorized(req.authUser)) {
      res.status(403).json({ error: 'Only Admin or School Director can restore deleted records.' });
      return;
    }

    const binId = Number(req.params.id);
    const entry = db.prepare('SELECT * FROM recycle_bin WHERE id = ?').get(binId) as
      | {
          id: number;
          entity_type: RecycleBinEntityType;
          entity_id: number;
          display_name: string;
          summary: string;
          payload_json: string;
        }
      | undefined;

    if (!entry) {
      res.status(404).json({ error: 'Recycle Bin item not found.' });
      return;
    }

    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(entry.payload_json) as Record<string, unknown>;
    } catch {
      res.status(400).json({ error: 'Corrupted recycle bin snapshot cannot be restored.' });
      return;
    }

    const insertRecordFromRow = (table: string, row: Record<string, unknown>, omitColumns: string[] = []): number => {
      const keys = Object.keys(row).filter((k) => !omitColumns.includes(k));
      const colsSql = keys.join(', ');
      const placeholders = keys.map(() => '?').join(', ');
      const values = keys.map((k) => (row[k] === undefined ? null : (row[k] as string | number | null)));
      const info = db.prepare(`INSERT INTO ${table} (${colsSql}) VALUES (${placeholders})`).run(...values);
      return Number(info.lastInsertRowid);
    };

    db.exec('BEGIN');
    try {
      if (entry.entity_type === 'student') {
        const stu = (payload.student ?? {}) as Record<string, unknown>;
        const existingId = Number(stu.id || entry.entity_id);
        let fallbackClassId = Number(stu.class_id || 1);
        const classExists = db.prepare('SELECT id FROM classes WHERE id = ?').get(fallbackClassId) as { id: number } | undefined;
        if (!classExists) {
          const firstCls = db.prepare("SELECT id FROM classes WHERE class_name <> 'Unassigned' ORDER BY id ASC LIMIT 1").get() as { id: number } | undefined;
          if (firstCls) fallbackClassId = firstCls.id;
        }
        const stuWithClass: Record<string, unknown> = { ...stu, class_id: fallbackClassId };
        const idCollision = db.prepare('SELECT id FROM students WHERE id = ?').get(existingId);
        const admCollision = db.prepare('SELECT id FROM students WHERE admission_number = ?').get(String(stu.admission_number || ''));
        if (admCollision) {
          stuWithClass.admission_number = generateNextAdmissionNumber(db);
        }
        const targetStudentId = idCollision
          ? insertRecordFromRow('students', stuWithClass, ['id'])
          : insertRecordFromRow('students', stuWithClass, []);

        for (const p of (Array.isArray(payload.payments) ? payload.payments : []) as Array<Record<string, unknown>>) {
          const recCollision = db.prepare('SELECT id FROM finance_payments WHERE receipt_number = ?').get(String(p.receipt_number || ''));
          const receiptNo = recCollision ? generateNextReceiptNumber(db) : String(p.receipt_number || generateNextReceiptNumber(db));
          insertRecordFromRow('finance_payments', { ...p, student_id: targetStudentId, receipt_number: receiptNo }, ['id']);
        }
        for (const m of (Array.isArray(payload.marks) ? payload.marks : []) as Array<Record<string, unknown>>) {
          db.prepare('DELETE FROM academic_marks WHERE student_id = ? AND term_year = ? AND exam_name = ?').run(
            targetStudentId,
            String(m.term_year || ''),
            String(m.exam_name || '')
          );
          insertRecordFromRow('academic_marks', { ...m, student_id: targetStudentId }, ['id']);
        }
        const rcSubjects = (Array.isArray(payload.reportCardSubjects) ? payload.reportCardSubjects : []) as Array<Record<string, unknown>>;
        for (const rc of (Array.isArray(payload.reportCards) ? payload.reportCards : []) as Array<Record<string, unknown>>) {
          const oldCardId = Number(rc.id);
          const newCardId = insertRecordFromRow('report_cards', { ...rc, student_id: targetStudentId }, ['id']);
          for (const rcs of rcSubjects.filter((s) => Number(s.report_card_id) === oldCardId)) {
            insertRecordFromRow('report_card_subjects', { ...rcs, report_card_id: newCardId }, ['id']);
          }
        }
        for (const att of (Array.isArray(payload.attendance) ? payload.attendance : []) as Array<Record<string, unknown>>) {
          insertRecordFromRow('student_attendance', { ...att, student_id: targetStudentId, class_id: fallbackClassId }, ['id']);
        }
        recalculateStudentBalance(db, targetStudentId);
      } else if (entry.entity_type === 'staff') {
        const stf = (payload.staff ?? {}) as Record<string, unknown>;
        const idCollision = db.prepare('SELECT id FROM staff WHERE id = ?').get(Number(stf.id || entry.entity_id));
        const codeCollision = db.prepare('SELECT id FROM staff WHERE staff_id = ?').get(String(stf.staff_id || ''));
        const nextStaff = {
          ...stf,
          staff_id: codeCollision ? generateNextStaffId(db) : stf.staff_id,
        };
        const targetStaffId = idCollision
          ? insertRecordFromRow('staff', nextStaff, ['id'])
          : insertRecordFromRow('staff', nextStaff, []);

        for (const cid of (Array.isArray(payload.classIds) ? payload.classIds : []) as number[]) {
          db.prepare('UPDATE classes SET class_teacher_id = ? WHERE id = ? AND class_teacher_id IS NULL').run(targetStaffId, Number(cid));
        }
        for (const sp of (Array.isArray(payload.staffPayments) ? payload.staffPayments : []) as Array<Record<string, unknown>>) {
          const vCollision = db.prepare('SELECT id FROM staff_payments WHERE voucher_number = ?').get(String(sp.voucher_number || ''));
          insertRecordFromRow(
            'staff_payments',
            { ...sp, staff_id: targetStaffId, voucher_number: vCollision ? generateNextStaffVoucher() : sp.voucher_number },
            ['id']
          );
        }
        for (const sa of (Array.isArray(payload.subjectAssignments) ? payload.subjectAssignments : []) as Array<Record<string, unknown>>) {
          if (sa.subject_id && sa.class_id) {
            db.prepare('UPDATE subject_assignments SET staff_id = ? WHERE subject_id = ? AND class_id = ?').run(
              targetStaffId,
              Number(sa.subject_id),
              Number(sa.class_id)
            );
          }
        }
      } else if (entry.entity_type === 'class') {
        const cls = (payload.schoolClass ?? {}) as Record<string, unknown>;
        const dup = db
          .prepare('SELECT id FROM classes WHERE LOWER(class_name) = LOWER(?) AND LOWER(stream) = LOWER(?)')
          .get(String(cls.class_name || ''), String(cls.stream || '')) as { id: number } | undefined;
        let restoredClassId: number;
        if (dup) {
          restoredClassId = dup.id;
        } else {
          const idCollision = db.prepare('SELECT id FROM classes WHERE id = ?').get(Number(cls.id || entry.entity_id));
          restoredClassId = idCollision
            ? insertRecordFromRow('classes', cls, ['id'])
            : insertRecordFromRow('classes', cls, []);
        }
        for (const sid of (Array.isArray(payload.studentIds) ? payload.studentIds : []) as number[]) {
          db.prepare('UPDATE students SET class_id = ? WHERE id = ?').run(restoredClassId, Number(sid));
        }
        recalculateClassBalances(db, restoredClassId);
      } else if (entry.entity_type === 'payment') {
        const pay = (payload.payment ?? {}) as Record<string, unknown>;
        const stuExists = db.prepare('SELECT id FROM students WHERE id = ?').get(Number(pay.student_id));
        if (!stuExists) {
          db.exec('ROLLBACK');
          res.status(409).json({ error: 'Cannot restore fee receipt before restoring its student record first.' });
          return;
        }
        const recCollision = db.prepare('SELECT id FROM finance_payments WHERE receipt_number = ?').get(String(pay.receipt_number || ''));
        const idCollision = db.prepare('SELECT id FROM finance_payments WHERE id = ?').get(Number(pay.id || entry.entity_id));
        const cleanPay = { ...pay, receipt_number: recCollision ? generateNextReceiptNumber(db) : pay.receipt_number };
        if (idCollision) insertRecordFromRow('finance_payments', cleanPay, ['id']);
        else insertRecordFromRow('finance_payments', cleanPay, []);
        recalculateStudentBalance(db, Number(pay.student_id));
      } else if (entry.entity_type === 'expense') {
        const exp = (payload.expense ?? {}) as Record<string, unknown>;
        const codeCollision = db.prepare('SELECT id FROM expenses WHERE expense_code = ?').get(String(exp.expense_code || ''));
        const idCollision = db.prepare('SELECT id FROM expenses WHERE id = ?').get(Number(exp.id || entry.entity_id));
        const cleanExp = { ...exp, expense_code: codeCollision ? generateNextExpenseCode(db) : exp.expense_code };
        if (idCollision) insertRecordFromRow('expenses', cleanExp, ['id']);
        else insertRecordFromRow('expenses', cleanExp, []);
      } else if (entry.entity_type === 'staff_payment') {
        const sp = (payload.payment ?? {}) as Record<string, unknown>;
        const stfExists = db.prepare('SELECT id FROM staff WHERE id = ?').get(Number(sp.staff_id));
        if (!stfExists) {
          db.exec('ROLLBACK');
          res.status(409).json({ error: 'Cannot restore staff payment before restoring the staff member first.' });
          return;
        }
        const vCollision = db.prepare('SELECT id FROM staff_payments WHERE voucher_number = ?').get(String(sp.voucher_number || ''));
        const idCollision = db.prepare('SELECT id FROM staff_payments WHERE id = ?').get(Number(sp.id || entry.entity_id));
        const cleanSp = { ...sp, voucher_number: vCollision ? generateNextStaffVoucher() : sp.voucher_number };
        if (idCollision) insertRecordFromRow('staff_payments', cleanSp, ['id']);
        else insertRecordFromRow('staff_payments', cleanSp, []);
      } else if (entry.entity_type === 'academic_mark') {
        const mark = (payload.mark ?? {}) as Record<string, unknown>;
        const stuExists = db.prepare('SELECT id FROM students WHERE id = ?').get(Number(mark.student_id));
        if (!stuExists) {
          db.exec('ROLLBACK');
          res.status(409).json({ error: 'Cannot restore marks before restoring the student first.' });
          return;
        }
        db.prepare('DELETE FROM academic_marks WHERE student_id = ? AND term_year = ? AND exam_name = ?').run(
          Number(mark.student_id),
          String(mark.term_year || ''),
          String(mark.exam_name || '')
        );
        insertRecordFromRow('academic_marks', mark, ['id']);
      } else if (entry.entity_type === 'subject') {
        const sub = (payload.subject ?? {}) as Record<string, unknown>;
        const idCollision = db.prepare('SELECT id FROM subjects WHERE id = ?').get(Number(sub.id || entry.entity_id));
        const newSubId = idCollision
          ? insertRecordFromRow('subjects', sub, ['id'])
          : insertRecordFromRow('subjects', sub, []);
        for (const a of (Array.isArray(payload.assignments) ? payload.assignments : []) as Array<Record<string, unknown>>) {
          insertRecordFromRow('subject_assignments', { ...a, subject_id: newSubId }, ['id']);
        }
      } else if (entry.entity_type === 'subject_assignment') {
        const a = (payload.assignment ?? {}) as Record<string, unknown>;
        insertRecordFromRow('subject_assignments', a, ['id']);
      } else if (entry.entity_type === 'user') {
        const usr = (payload.user ?? {}) as Record<string, unknown>;
        const unameExists = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(String(usr.username || ''));
        if (unameExists) {
          db.exec('ROLLBACK');
          res.status(409).json({ error: `Username "${String(usr.username)}" already exists.` });
          return;
        }
        const idCollision = db.prepare('SELECT id FROM users WHERE id = ?').get(Number(usr.id || entry.entity_id));
        if (idCollision) insertRecordFromRow('users', usr, ['id']);
        else insertRecordFromRow('users', usr, []);
      } else if (entry.entity_type === 'website_media') {
        const media = (payload.media ?? {}) as Record<string, unknown>;
        insertRecordFromRow('website_media', media, ['id']);
      } else if (entry.entity_type === 'fee_category') {
        const cat = (payload.category ?? {}) as Record<string, unknown>;
        insertRecordFromRow('fee_categories', cat, ['id']);
      } else if (entry.entity_type === 'school_term') {
        const term = (payload.term ?? {}) as Record<string, unknown>;
        insertRecordFromRow('school_terms', { ...term, status: 'Inactive' }, ['id']);
      } else if (entry.entity_type === 'fee_structure') {
        const fsRow = (payload.structure ?? {}) as Record<string, unknown>;
        insertRecordFromRow('fee_structures', fsRow, ['id']);
      }

      db.prepare('DELETE FROM recycle_bin WHERE id = ?').run(binId);

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'RESTORE_RECYCLE_BIN',
        module: 'users',
        target_id: String(binId),
        details: `Restored ${entry.entity_type}: ${entry.display_name} from Recycle Bin.`,
        ip_address: getClientIp(req),
      });
      recordTransactionNotification(db, {
        title: 'Record Restored from Recycle Bin',
        message: `${req.authUser!.full_name} restored ${entry.display_name} (${entry.entity_type}).`,
        category: 'Recycle Bin',
        entity_type: entry.entity_type,
        target_id: String(entry.entity_id),
        actor_name: req.authUser!.full_name,
      });

      db.exec('COMMIT');
      res.json({ ok: true, restored_type: entry.entity_type, display_name: entry.display_name });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to restore item from Recycle Bin.' });
    }
  });

  router.delete('/recycle-bin/:id', requireAuth, requireAdminOrDirector, (req: AuthenticatedRequest, res) => {
    if (!isRecycleBinAuthorized(req.authUser)) {
      res.status(403).json({ error: 'Only Admin or School Director can permanently delete items.' });
      return;
    }

    const binId = Number(req.params.id);
    const entry = db.prepare('SELECT * FROM recycle_bin WHERE id = ?').get(binId) as
      | {
          id: number;
          entity_type: RecycleBinEntityType;
          display_name: string;
          payload_json: string;
        }
      | undefined;

    if (!entry) {
      res.status(404).json({ error: 'Recycle Bin item not found.' });
      return;
    }

    if (entry.entity_type === 'website_media') {
      try {
        const parsed = JSON.parse(entry.payload_json) as {
          media?: { folder?: 'root' | 'staff' | 'students'; filename?: string; is_custom?: number };
        };
        const m = parsed.media;
        if (m && Number(m.is_custom) === 1 && m.filename) {
          const sub = m.folder === 'staff' ? 'staff' : m.folder === 'students' ? 'students' : '';
          for (const baseRoot of [
            path.join(UPLOADS_ROOT, 'website_media'),
            path.resolve(process.cwd(), 'public', 'assets', 'images'),
          ]) {
            const target = sub
              ? path.join(baseRoot, sub, path.basename(m.filename))
              : path.join(baseRoot, path.basename(m.filename));
            if (fs.existsSync(target)) {
              try {
                fs.unlinkSync(target);
              } catch {
                /* ignore */
              }
            }
          }
        }
      } catch {
        /* ignore */
      }
    }

    db.prepare('DELETE FROM recycle_bin WHERE id = ?').run(binId);
    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'PURGE_RECYCLE_BIN',
      module: 'users',
      target_id: String(binId),
      details: `Permanently deleted ${entry.entity_type} "${entry.display_name}" from Recycle Bin.`,
      ip_address: getClientIp(req),
    });

    res.json({ ok: true });
  });

  return router;
}
