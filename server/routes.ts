import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import {
  getClientIp,
  hashPassword,
  requireAuth,
  requireRole,
  signAuthToken,
  verifyEnvAdminPasscode,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import {
  generateNextAdmissionNumber,
  getDb,
  recalculateClassBalances,
  recalculateStudentBalance,
  recordActivityLog,
} from './db.ts';
import { calculatePleResults } from '../src/shared/grading.ts';
import type { AuthUser, UserRole } from '../src/shared/types.ts';

export function createApiRouter(): Router {
  const router = Router();
  const db = getDb();
  const UPLOADS_ROOT = path.resolve(process.cwd(), 'data', 'uploads');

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
        `INSERT INTO users (username, full_name, role, password_hash, assigned_class, status)
         VALUES (?, ?, ?, ?, ?, 'Active')`
      );

      const adminResult = insertUser.run(
        cleanUsername,
        cleanFullName,
        'admin',
        hashPassword(adminPassword),
        'All Classes'
      );

      if (provisionStaffAccounts) {
        insertUser.run(
          'bursar',
          'Ms. Namukasa Esther',
          'bursar',
          hashPassword(bursarPassword),
          'Finance Office'
        );
        insertUser.run(
          'teacher',
          'Mrs. Nakato Grace',
          'teacher',
          hashPassword(teacherPassword),
          'P7 Blue'
        );
      }

      const authUser: AuthUser = {
        id: Number(adminResult.lastInsertRowid),
        username: cleanUsername,
        full_name: cleanFullName,
        role: 'admin',
        assigned_class: 'All Classes',
        status: 'Active',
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
      .prepare('SELECT id, username, full_name, role, password_hash, assigned_class, status FROM users WHERE username = ?')
      .get(cleanUsername) as
      | {
          id: number;
          username: string;
          full_name: string;
          role: UserRole;
          password_hash: string;
          assigned_class: string | null;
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

  // ---------------- PORTAL USER ACCOUNTS (ADMIN ONLY) ----------------

  router.get('/users', requireAuth, requireRole(['admin']), (_req, res) => {
    const users = db
      .prepare('SELECT id, username, full_name, role, assigned_class, status, created_at FROM users ORDER BY id ASC')
      .all();
    res.json({ users });
  });

  router.post('/users', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const { username, full_name, role, password, assigned_class } = req.body ?? {};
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
    if (!['admin', 'bursar', 'teacher'].includes(role)) {
      res.status(400).json({ error: 'Role must be admin, bursar, or teacher.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    try {
      const result = db
        .prepare(
          `INSERT INTO users (username, full_name, role, password_hash, assigned_class, status)
           VALUES (?, ?, ?, ?, ?, 'Active')`
        )
        .run(
          cleanUsername,
          cleanFullName,
          role,
          hashPassword(password),
          typeof assigned_class === 'string' ? assigned_class.trim() : null
        );

      const newId = Number(result.lastInsertRowid);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_USER',
        module: 'users',
        target_id: String(newId),
        details: `Created ${role} login account "${cleanUsername}" for ${cleanFullName}.`,
        ip_address: getClientIp(req),
      });

      const created = db
        .prepare('SELECT id, username, full_name, role, assigned_class, status, created_at FROM users WHERE id = ?')
        .get(newId);
      res.status(201).json({ user: created });
    } catch {
      res.status(409).json({ error: `Username "${cleanUsername}" already exists.` });
    }
  });

  router.patch('/users/:id', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const existing = db.prepare('SELECT id, username, role, status FROM users WHERE id = ?').get(id) as
      | { id: number; username: string; role: UserRole; status: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const { status, role, assigned_class, new_password } = req.body ?? {};
    const nextRole = ['admin', 'bursar', 'teacher'].includes(role) ? role : existing.role;
    const nextStatus = ['Active', 'Inactive'].includes(status) ? status : existing.status;

    if (id === req.authUser!.id && nextStatus === 'Inactive') {
      res.status(400).json({ error: 'You cannot deactivate your own active session account.' });
      return;
    }

    if (typeof new_password === 'string' && new_password.length > 0) {
      if (new_password.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }
      db.prepare('UPDATE users SET role = ?, status = ?, assigned_class = ?, password_hash = ? WHERE id = ?').run(
        nextRole,
        nextStatus,
        typeof assigned_class === 'string' ? assigned_class.trim() : null,
        hashPassword(new_password),
        id
      );
    } else {
      db.prepare('UPDATE users SET role = ?, status = ?, assigned_class = ? WHERE id = ?').run(
        nextRole,
        nextStatus,
        typeof assigned_class === 'string' ? assigned_class.trim() : null,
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
      details: `Updated account "${existing.username}" (Role: ${nextRole}, Status: ${nextStatus}${new_password ? ', Password reset' : ''}).`,
      ip_address: getClientIp(req),
    });

    const updated = db
      .prepare('SELECT id, username, full_name, role, assigned_class, status, created_at FROM users WHERE id = ?')
      .get(id);
    res.json({ user: updated });
  });

  // ---------------- DASHBOARD ----------------

  router.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const role = req.authUser!.role;
    const isFinanceAuthorized = role === 'admin' || role === 'bursar';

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

    const classEnrollment = db
      .prepare(
        `SELECT TRIM(c.class_name || ' ' || c.stream) AS class_label,
                COUNT(CASE WHEN s.status = 'Active' THEN 1 END) AS student_count,
                c.termly_tuition_fee
         FROM classes c
         LEFT JOIN students s ON s.class_id = c.id
         GROUP BY c.id
         ORDER BY c.id ASC`
      )
      .all();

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
    let totalExpenses: number | null = null;
    let netBalance: number | null = null;
    let clearedCount = 0;
    let pendingCount = 0;
    let recentPayments: unknown[] = [];
    let recentExpenses: unknown[] = [];

    if (isFinanceAuthorized) {
      totalFeesCollected = (db.prepare('SELECT COALESCE(SUM(amount_paid), 0) AS total FROM finance_payments').get() as { total: number }).total;
      totalExpenses = (db.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM expenses').get() as { total: number }).total;
      netBalance = totalFeesCollected - totalExpenses;

      clearedCount = (db.prepare("SELECT COUNT(*) AS count FROM students WHERE status = 'Active' AND fee_balance = 0").get() as { count: number }).count;
      pendingCount = (db.prepare("SELECT COUNT(*) AS count FROM students WHERE status = 'Active' AND fee_balance > 0").get() as { count: number }).count;

      recentPayments = db
        .prepare(
          `SELECT fp.*, s.full_name AS student_name, s.admission_number,
                  TRIM(c.class_name || ' ' || c.stream) AS class_label
           FROM finance_payments fp
           JOIN students s ON s.id = fp.student_id
           JOIN classes c ON c.id = s.class_id
           ORDER BY fp.payment_date DESC, fp.id DESC
           LIMIT 5`
        )
        .all();

      recentExpenses = db
        .prepare('SELECT * FROM expenses ORDER BY expense_date DESC, id DESC LIMIT 5')
        .all();
    }

    res.json({
      total_active_students: activeStudents,
      total_staff: totalStaff,
      total_fees_collected: totalFeesCollected,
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

  router.get('/students', requireAuth, (req: AuthenticatedRequest, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const classId = req.query.class_id ? Number(req.query.class_id) : null;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (search) {
      conditions.push('(s.full_name LIKE ? OR s.admission_number LIKE ? OR s.guardian_name LIKE ? OR s.guardian_phone LIKE ?)');
      const term = `%${search}%`;
      params.push(term, term, term, term);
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
    const isFinanceAuthorized = req.authUser?.role === 'admin' || req.authUser?.role === 'bursar';

    const rows = db
      .prepare(
        `SELECT s.*,
                TRIM(c.class_name || ' ' || c.stream) AS class_label,
                c.termly_tuition_fee AS termly_fee,
                COALESCE((SELECT SUM(fp.amount_paid) FROM finance_payments fp WHERE fp.student_id = s.id), 0) AS total_paid
         FROM students s
         JOIN classes c ON c.id = s.class_id
         ${whereSql}
         ORDER BY c.id DESC, s.full_name ASC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const students = rows.map((r) => {
      if (!isFinanceAuthorized) {
        return { ...r, fee_balance: 0, total_paid: 0, termly_fee: 0 };
      }
      return r;
    });

    res.json({ students });
  });

  router.get('/students/next-id', requireAuth, (_req, res) => {
    res.json({ admission_number: generateNextAdmissionNumber(db) });
  });

  router.post('/students/upload', requireAuth, requireRole(['admin', 'bursar']), (req: AuthenticatedRequest, res) => {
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

  router.get('/students/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    const isFinanceAuthorized = req.authUser!.role === 'admin' || req.authUser!.role === 'bursar';

    const student = db
      .prepare(
        `SELECT s.*,
                TRIM(c.class_name || ' ' || c.stream) AS class_label,
                c.termly_tuition_fee AS termly_fee,
                COALESCE((SELECT SUM(fp.amount_paid) FROM finance_payments fp WHERE fp.student_id = s.id), 0) AS total_paid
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

    const payments = isFinanceAuthorized
      ? db
          .prepare(
            `SELECT fp.*, s.full_name AS student_name, s.admission_number,
                    TRIM(c.class_name || ' ' || c.stream) AS class_label
             FROM finance_payments fp
             JOIN students s ON s.id = fp.student_id
             JOIN classes c ON c.id = s.class_id
             WHERE fp.student_id = ?
             ORDER BY fp.payment_date DESC, fp.id DESC`
          )
          .all(id)
      : [];

    res.json({
      student: isFinanceAuthorized ? student : { ...student, fee_balance: 0, total_paid: 0, termly_fee: 0 },
      payments,
      marks,
    });
  });

  router.post('/students', requireAuth, requireRole(['admin', 'bursar']), (req: AuthenticatedRequest, res) => {
    const {
      admission_number,
      full_name,
      gender,
      date_of_birth,
      class_id,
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

    const classRow = db.prepare('SELECT id, termly_tuition_fee FROM classes WHERE id = ?').get(Number(class_id)) as
      | { id: number; termly_tuition_fee: number }
      | undefined;
    if (!classRow) {
      res.status(400).json({ error: 'Selected class does not exist.' });
      return;
    }

    const rawAdm = typeof admission_number === 'string' ? admission_number.trim() : '';
    const finalAdmissionNumber =
      !rawAdm || rawAdm.toUpperCase() === 'AUTO' ? generateNextAdmissionNumber(db) : rawAdm;

    const safePhoto =
      typeof passport_photo === 'string' &&
      /^\/api\/uploads\/student_photos\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(passport_photo)
        ? passport_photo
        : null;

    try {
      const result = db
        .prepare(
          `INSERT INTO students (admission_number, full_name, gender, date_of_birth, class_id, guardian_name, guardian_phone, admission_date, passport_photo, fee_balance, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          finalAdmissionNumber,
          String(full_name).trim(),
          gender,
          String(date_of_birth || '2014-01-01'),
          classRow.id,
          String(guardian_name).trim(),
          String(guardian_phone).trim(),
          String(admission_date || new Date().toISOString().slice(0, 10)),
          safePhoto,
          classRow.termly_tuition_fee,
          status === 'Inactive' ? 'Inactive' : 'Active'
        );

      const newId = Number(result.lastInsertRowid);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_STUDENT',
        module: 'students',
        target_id: String(newId),
        details: `Registered student ${String(full_name).trim()} (${finalAdmissionNumber}).`,
        ip_address: getClientIp(req),
      });

      const created = db
        .prepare(
          `SELECT s.*, TRIM(c.class_name || ' ' || c.stream) AS class_label, c.termly_tuition_fee AS termly_fee, 0 AS total_paid
           FROM students s JOIN classes c ON c.id = s.class_id WHERE s.id = ?`
        )
        .get(newId);
      res.status(201).json({ student: created });
    } catch {
      res.status(409).json({ error: `Admission number "${finalAdmissionNumber}" is already assigned.` });
    }
  });

  router.put('/students/:id', requireAuth, requireRole(['admin', 'bursar']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const {
      admission_number,
      full_name,
      gender,
      date_of_birth,
      class_id,
      guardian_name,
      guardian_phone,
      admission_date,
      passport_photo,
      status,
    } = req.body ?? {};

    if (!full_name || !admission_number || !class_id || !guardian_name || !guardian_phone) {
      res.status(400).json({ error: 'All required student fields must be provided.' });
      return;
    }

    const safePhoto =
      typeof passport_photo === 'string' &&
      /^\/api\/uploads\/student_photos\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(passport_photo)
        ? passport_photo
        : null;

    try {
      db.prepare(
        `UPDATE students
         SET admission_number = ?, full_name = ?, gender = ?, date_of_birth = ?, class_id = ?,
             guardian_name = ?, guardian_phone = ?, admission_date = ?, passport_photo = ?, status = ?
         WHERE id = ?`
      ).run(
        String(admission_number).trim(),
        String(full_name).trim(),
        gender === 'Female' ? 'Female' : 'Male',
        String(date_of_birth || '2014-01-01'),
        Number(class_id),
        String(guardian_name).trim(),
        String(guardian_phone).trim(),
        String(admission_date || '2026-02-01'),
        safePhoto,
        status === 'Inactive' ? 'Inactive' : 'Active',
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
        details: `Updated student profile for ${String(full_name).trim()} (${String(admission_number).trim()}).`,
        ip_address: getClientIp(req),
      });

      const updated = db
        .prepare(
          `SELECT s.*, TRIM(c.class_name || ' ' || c.stream) AS class_label, c.termly_tuition_fee AS termly_fee,
                  COALESCE((SELECT SUM(fp.amount_paid) FROM finance_payments fp WHERE fp.student_id = s.id), 0) AS total_paid
           FROM students s JOIN classes c ON c.id = s.class_id WHERE s.id = ?`
        )
        .get(id);
      res.json({ student: updated });
    } catch {
      res.status(409).json({ error: 'Failed to update student (duplicate admission number or invalid class).' });
    }
  });

  router.delete('/students/:id', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, full_name, admission_number FROM students WHERE id = ?').get(id) as
      | { id: number; full_name: string; admission_number: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    db.prepare('DELETE FROM students WHERE id = ?').run(id);
    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'DELETE_STUDENT',
      module: 'students',
      target_id: String(id),
      details: `Removed student ${existing.full_name} (${existing.admission_number}).`,
      ip_address: getClientIp(req),
    });
    res.json({ ok: true });
  });

  // ---------------- CLASSES ----------------

  router.get('/classes', requireAuth, (_req, res) => {
    const classes = db
      .prepare(
        `SELECT c.id, c.class_name, c.stream,
                TRIM(c.class_name || ' ' || c.stream) AS full_label,
                c.class_teacher_id,
                st.full_name AS class_teacher_name,
                c.termly_tuition_fee,
                COUNT(CASE WHEN s.status = 'Active' THEN 1 END) AS student_count
         FROM classes c
         LEFT JOIN staff st ON st.id = c.class_teacher_id
         LEFT JOIN students s ON s.class_id = c.id
         GROUP BY c.id
         ORDER BY c.id ASC`
      )
      .all();
    res.json({ classes });
  });

  router.post('/classes', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const { class_name, stream, class_teacher_id, termly_tuition_fee } = req.body ?? {};
    const cleanName = typeof class_name === 'string' ? class_name.trim() : '';
    const cleanStream = typeof stream === 'string' ? stream.trim() : '';
    const fee = Math.max(0, Math.round(Number(termly_tuition_fee) || 0));

    if (!cleanName) {
      res.status(400).json({ error: 'Class name is required.' });
      return;
    }

    try {
      const result = db
        .prepare(
          `INSERT INTO classes (class_name, stream, class_teacher_id, termly_tuition_fee)
           VALUES (?, ?, ?, ?)`
        )
        .run(cleanName, cleanStream, class_teacher_id ? Number(class_teacher_id) : null, fee);

      const newId = Number(result.lastInsertRowid);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'CREATE_CLASS',
        module: 'classes',
        target_id: String(newId),
        details: `Created class ${cleanName} ${cleanStream} with tuition UGX ${fee.toLocaleString('en-UG')}.`,
        ip_address: getClientIp(req),
      });

      const created = db
        .prepare(
          `SELECT c.id, c.class_name, c.stream, TRIM(c.class_name || ' ' || c.stream) AS full_label,
                  c.class_teacher_id, st.full_name AS class_teacher_name, c.termly_tuition_fee, 0 AS student_count
           FROM classes c LEFT JOIN staff st ON st.id = c.class_teacher_id WHERE c.id = ?`
        )
        .get(newId);
      res.status(201).json({ schoolClass: created });
    } catch {
      res.status(409).json({ error: `Class "${cleanName} ${cleanStream}" already exists.` });
    }
  });

  router.put('/classes/:id', requireAuth, requireRole(['admin', 'bursar']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM classes WHERE id = ?').get(id) as
      | { id: number; class_name: string; stream: string; class_teacher_id: number | null; termly_tuition_fee: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }

    const { class_name, stream, class_teacher_id, termly_tuition_fee } = req.body ?? {};
    const fee = Math.max(0, Math.round(Number(termly_tuition_fee ?? existing.termly_tuition_fee)));

    // Bursar can update tuition fee, Admin can update full class metadata
    const nextName = req.authUser!.role === 'admin' && class_name ? String(class_name).trim() : existing.class_name;
    const nextStream = req.authUser!.role === 'admin' && stream !== undefined ? String(stream).trim() : existing.stream;
    const nextTeacher =
      req.authUser!.role === 'admin' && class_teacher_id !== undefined
        ? class_teacher_id
          ? Number(class_teacher_id)
          : null
        : existing.class_teacher_id;

    try {
      db.exec('BEGIN');
      db.prepare('UPDATE classes SET class_name = ?, stream = ?, class_teacher_id = ?, termly_tuition_fee = ? WHERE id = ?').run(
        nextName,
        nextStream,
        nextTeacher,
        fee,
        id
      );
      recalculateClassBalances(db, id);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'UPDATE_CLASS',
        module: 'classes',
        target_id: String(id),
        details: `Updated class ${nextName} ${nextStream} (Tuition: UGX ${fee.toLocaleString('en-UG')}).`,
        ip_address: getClientIp(req),
      });
      db.exec('COMMIT');

      const updated = db
        .prepare(
          `SELECT c.id, c.class_name, c.stream, TRIM(c.class_name || ' ' || c.stream) AS full_label,
                  c.class_teacher_id, st.full_name AS class_teacher_name, c.termly_tuition_fee,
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

  router.delete('/classes/:id', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, class_name, stream FROM classes WHERE id = ?').get(id) as
      | { id: number; class_name: string; stream: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }

    const enrolled = (db.prepare('SELECT COUNT(*) AS count FROM students WHERE class_id = ?').get(id) as { count: number }).count;
    if (enrolled > 0) {
      res.status(409).json({ error: `Cannot delete ${existing.class_name} ${existing.stream} while ${enrolled} student(s) are enrolled.` });
      return;
    }

    db.prepare('DELETE FROM classes WHERE id = ?').run(id);
    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'DELETE_CLASS',
      module: 'classes',
      target_id: String(id),
      details: `Deleted class ${existing.class_name} ${existing.stream}.`,
      ip_address: getClientIp(req),
    });
    res.json({ ok: true });
  });

  // ---------------- STAFF ----------------

  router.get('/staff', requireAuth, (req: AuthenticatedRequest, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const conditions: string[] = [];
    const params: string[] = [];

    if (search) {
      conditions.push('(full_name LIKE ? OR staff_id LIKE ? OR assigned_class_subjects LIKE ? OR qualification LIKE ? OR email LIKE ?)');
      const term = `%${search}%`;
      params.push(term, term, term, term, term);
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

    const hideSalary = req.authUser!.role === 'teacher';
    const staff = rows.map((row) => (hideSalary ? { ...row, monthly_salary: null } : row));
    res.json({ staff });
  });

  router.post('/staff/upload', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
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

  router.post('/staff', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const {
      staff_id,
      full_name,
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
    if (!staff_id || !full_name || !role || !phone_number || !email) {
      res.status(400).json({ error: 'Staff ID, full name, role, phone number, and email are required.' });
      return;
    }
    if (!['Teacher', 'Bursar', 'Administrator', 'Support Staff'].includes(role)) {
      res.status(400).json({ error: 'Invalid staff role.' });
      return;
    }

    const safePhoto =
      typeof passport_photo === 'string' && /^\/api\/uploads\/photos\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(passport_photo)
        ? passport_photo
        : null;
    const safePdf =
      typeof qualification_pdf === 'string' && /^\/api\/uploads\/qualifications\/[a-zA-Z0-9_-]+\.pdf$/.test(qualification_pdf)
        ? qualification_pdf
        : null;

    try {
      const salary = Math.max(0, Math.round(Number(monthly_salary) || 0));
      const result = db
        .prepare(
          `INSERT INTO staff (staff_id, full_name, role, assigned_class_subjects, qualification, qualification_pdf, passport_photo, phone_number, email, monthly_salary, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          String(staff_id).trim(),
          String(full_name).trim(),
          role,
          String(assigned_class_subjects || '').trim(),
          String(qualification || '').trim(),
          safePdf,
          safePhoto,
          String(phone_number).trim(),
          String(email).trim(),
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
        details: `Added staff member ${String(full_name).trim()} (${String(staff_id).trim()}, ${role}).`,
        ip_address: getClientIp(req),
      });

      const created = db.prepare('SELECT * FROM staff WHERE id = ?').get(newId);
      res.status(201).json({ staffMember: created });
    } catch {
      res.status(409).json({ error: `Staff ID "${staff_id}" already exists.` });
    }
  });

  router.put('/staff/:id', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM staff WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }

    const {
      staff_id,
      full_name,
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
    if (!staff_id || !full_name || !role || !phone_number || !email) {
      res.status(400).json({ error: 'Required staff fields missing.' });
      return;
    }

    const safePhoto =
      typeof passport_photo === 'string' && /^\/api\/uploads\/photos\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(passport_photo)
        ? passport_photo
        : null;
    const safePdf =
      typeof qualification_pdf === 'string' && /^\/api\/uploads\/qualifications\/[a-zA-Z0-9_-]+\.pdf$/.test(qualification_pdf)
        ? qualification_pdf
        : null;

    try {
      const salary = Math.max(0, Math.round(Number(monthly_salary) || 0));
      db.prepare(
        `UPDATE staff
         SET staff_id = ?, full_name = ?, role = ?, assigned_class_subjects = ?, qualification = ?, qualification_pdf = ?, passport_photo = ?, phone_number = ?, email = ?, monthly_salary = ?, status = ?
         WHERE id = ?`
      ).run(
        String(staff_id).trim(),
        String(full_name).trim(),
        role,
        String(assigned_class_subjects || '').trim(),
        String(qualification || '').trim(),
        safePdf,
        safePhoto,
        String(phone_number).trim(),
        String(email).trim(),
        salary,
        status === 'Inactive' ? 'Inactive' : 'Active',
        id
      );

      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'UPDATE_STAFF',
        module: 'staff',
        target_id: String(id),
        details: `Updated staff profile for ${String(full_name).trim()} (${String(staff_id).trim()}).`,
        ip_address: getClientIp(req),
      });

      const updated = db.prepare('SELECT * FROM staff WHERE id = ?').get(id);
      res.json({ staffMember: updated });
    } catch {
      res.status(409).json({ error: 'Duplicate Staff ID or invalid values.' });
    }
  });

  router.delete('/staff/:id', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, full_name, staff_id FROM staff WHERE id = ?').get(id) as
      | { id: number; full_name: string; staff_id: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }

    db.prepare('DELETE FROM staff WHERE id = ?').run(id);
    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'DELETE_STAFF',
      module: 'staff',
      target_id: String(id),
      details: `Removed staff record ${existing.full_name} (${existing.staff_id}).`,
      ip_address: getClientIp(req),
    });
    res.json({ ok: true });
  });

  // ---------------- FINANCE PAYMENTS (ADMIN & BURSAR ONLY) ----------------

  router.get('/finance', requireAuth, requireRole(['admin', 'bursar']), (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const classId = req.query.class_id ? Number(req.query.class_id) : null;
    const method = typeof req.query.method === 'string' ? req.query.method.trim() : '';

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

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const payments = db
      .prepare(
        `SELECT fp.*, s.full_name AS student_name, s.admission_number,
                s.fee_balance AS student_balance,
                TRIM(c.class_name || ' ' || c.stream) AS class_label
         FROM finance_payments fp
         JOIN students s ON s.id = fp.student_id
         JOIN classes c ON c.id = s.class_id
         ${whereSql}
         ORDER BY fp.payment_date DESC, fp.id DESC`
      )
      .all(...params);

    const summary = db
      .prepare(
        `SELECT COALESCE(SUM(amount_paid), 0) AS total_collected,
                COUNT(*) AS receipt_count
         FROM finance_payments`
      )
      .get();

    res.json({ payments, summary });
  });

  router.post('/finance', requireAuth, requireRole(['admin', 'bursar']), (req: AuthenticatedRequest, res) => {
    const { receipt_number, student_id, term_year, amount_paid, payment_method, payment_date, notes } = req.body ?? {};
    const sid = Number(student_id);
    const amount = Math.round(Number(amount_paid) || 0);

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

    db.exec('BEGIN');
    try {
      const result = db
        .prepare(
          `INSERT INTO finance_payments (receipt_number, student_id, term_year, amount_paid, payment_method, payment_date, recorded_by, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          String(receipt_number).trim(),
          sid,
          String(term_year).trim(),
          amount,
          payment_method,
          String(payment_date || new Date().toISOString().slice(0, 10)),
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
        target_id: String(receipt_number).trim(),
        details: `Recorded UGX ${amount.toLocaleString('en-UG')} (${payment_method}) for ${student.full_name} [${student.admission_number}]. Remaining balance: UGX ${newBalance.toLocaleString('en-UG')}.`,
        ip_address: getClientIp(req),
      });

      db.exec('COMMIT');

      const created = db
        .prepare(
          `SELECT fp.*, s.full_name AS student_name, s.admission_number, s.fee_balance AS student_balance,
                  TRIM(c.class_name || ' ' || c.stream) AS class_label
           FROM finance_payments fp
           JOIN students s ON s.id = fp.student_id
           JOIN classes c ON c.id = s.class_id
           WHERE fp.id = ?`
        )
        .get(newId);
      res.status(201).json({ payment: created });
    } catch {
      db.exec('ROLLBACK');
      res.status(409).json({ error: `Receipt number "${receipt_number}" already exists.` });
    }
  });

  router.put('/finance/:id', requireAuth, requireRole(['admin', 'bursar']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM finance_payments WHERE id = ?').get(id) as
      | { id: number; student_id: number; receipt_number: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Payment receipt not found.' });
      return;
    }

    const { receipt_number, student_id, term_year, amount_paid, payment_method, payment_date, notes } = req.body ?? {};
    const sid = Number(student_id ?? existing.student_id);
    const amount = Math.round(Number(amount_paid) || 0);
    if (!receipt_number || amount <= 0 || !['Cash', 'Mobile Money', 'Bank Deposit'].includes(payment_method)) {
      res.status(400).json({ error: 'Invalid payment fields.' });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE finance_payments
         SET receipt_number = ?, student_id = ?, term_year = ?, amount_paid = ?, payment_method = ?, payment_date = ?, notes = ?
         WHERE id = ?`
      ).run(
        String(receipt_number).trim(),
        sid,
        String(term_year || 'Term 2 2026').trim(),
        amount,
        payment_method,
        String(payment_date || new Date().toISOString().slice(0, 10)),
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
        details: `Updated fee receipt ${String(receipt_number).trim()} to UGX ${amount.toLocaleString('en-UG')}.`,
        ip_address: getClientIp(req),
      });

      db.exec('COMMIT');

      const updated = db
        .prepare(
          `SELECT fp.*, s.full_name AS student_name, s.admission_number, s.fee_balance AS student_balance,
                  TRIM(c.class_name || ' ' || c.stream) AS class_label
           FROM finance_payments fp
           JOIN students s ON s.id = fp.student_id
           JOIN classes c ON c.id = s.class_id
           WHERE fp.id = ?`
        )
        .get(id);
      res.json({ payment: updated });
    } catch {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'Duplicate receipt number or invalid student.' });
    }
  });

  router.delete('/finance/:id', requireAuth, requireRole(['admin', 'bursar']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, student_id, receipt_number, amount_paid FROM finance_payments WHERE id = ?').get(id) as
      | { id: number; student_id: number; receipt_number: string; amount_paid: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Payment receipt not found.' });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM finance_payments WHERE id = ?').run(id);
      recalculateStudentBalance(db, existing.student_id);
      recordActivityLog(db, {
        user_id: req.authUser!.id || null,
        username: req.authUser!.username,
        user_role: req.authUser!.role,
        action: 'DELETE_PAYMENT',
        module: 'finance',
        target_id: existing.receipt_number,
        details: `Voided receipt ${existing.receipt_number} (UGX ${existing.amount_paid.toLocaleString('en-UG')}).`,
        ip_address: getClientIp(req),
      });
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Failed to delete payment record.' });
    }
  });

  // ---------------- EXPENSES (ADMIN & BURSAR ONLY) ----------------

  router.get('/expenses', requireAuth, requireRole(['admin', 'bursar']), (req, res) => {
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

  router.post('/expenses', requireAuth, requireRole(['admin', 'bursar']), (req: AuthenticatedRequest, res) => {
    const { expense_code, title, category, amount, expense_date, approved_by, notes } = req.body ?? {};
    const validCategories = ['Salaries', 'Utilities', 'Food & Kitchen', 'Stationery', 'Maintenance', 'Other'];
    const amt = Math.round(Number(amount) || 0);

    if (!expense_code || !title || !validCategories.includes(category) || amt <= 0) {
      res.status(400).json({ error: 'Expense ID, title, valid category, and positive UGX amount are required.' });
      return;
    }

    try {
      const result = db
        .prepare(
          `INSERT INTO expenses (expense_code, title, category, amount, expense_date, approved_by, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          String(expense_code).trim(),
          String(title).trim(),
          category,
          amt,
          String(expense_date || new Date().toISOString().slice(0, 10)),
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
        target_id: String(expense_code).trim(),
        details: `Logged expense "${String(title).trim()}" (${category}) for UGX ${amt.toLocaleString('en-UG')}.`,
        ip_address: getClientIp(req),
      });

      const created = db.prepare('SELECT * FROM expenses WHERE id = ?').get(newId);
      res.status(201).json({ expense: created });
    } catch {
      res.status(409).json({ error: `Expense code "${expense_code}" already exists.` });
    }
  });

  router.put('/expenses/:id', requireAuth, requireRole(['admin', 'bursar']), (req: AuthenticatedRequest, res) => {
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
        String(expense_date || new Date().toISOString().slice(0, 10)),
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

      const updated = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
      res.json({ expense: updated });
    } catch {
      res.status(409).json({ error: 'Duplicate expense code.' });
    }
  });

  router.delete('/expenses/:id', requireAuth, requireRole(['admin', 'bursar']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, expense_code, title, amount FROM expenses WHERE id = ?').get(id) as
      | { id: number; expense_code: string; title: string; amount: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }

    db.prepare('DELETE FROM expenses WHERE id = ?').run(id);
    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'DELETE_EXPENSE',
      module: 'expenses',
      target_id: existing.expense_code,
      details: `Deleted expense ${existing.expense_code} (${existing.title}, UGX ${existing.amount.toLocaleString('en-UG')}).`,
      ip_address: getClientIp(req),
    });
    res.json({ ok: true });
  });

  // ---------------- ACADEMICS & P7 UNEB PLE MARK LISTS ----------------

  router.get('/academics', requireAuth, (req, res) => {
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

  router.post('/academics', requireAuth, requireRole(['admin', 'teacher']), (req: AuthenticatedRequest, res) => {
    const { student_id, term_year, exam_name, english_score, math_score, science_score, sst_score } = req.body ?? {};
    const sid = Number(student_id);
    const eng = Number(english_score);
    const math = Number(math_score);
    const sci = Number(science_score);
    const sst = Number(sst_score);

    if (
      !Number.isInteger(sid) ||
      !term_year ||
      !exam_name ||
      [eng, math, sci, sst].some((v) => Number.isNaN(v) || v < 0 || v > 100)
    ) {
      res.status(400).json({ error: 'Valid student, term, exam name, and 0-100 subject marks are required.' });
      return;
    }

    const student = db.prepare('SELECT id, full_name, admission_number FROM students WHERE id = ?').get(sid) as
      | { id: number; full_name: string; admission_number: string }
      | undefined;
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const ple = calculatePleResults(eng, math, sci, sst);
    const cleanTerm = String(term_year).trim();
    const cleanExam = String(exam_name).trim();

    db.prepare(
      `INSERT INTO academic_marks (
         student_id, term_year, exam_name,
         english_score, math_score, science_score, sst_score,
         english_grade, math_grade, science_grade, sst_grade,
         total_marks, aggregate_score, division, recorded_by, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(student_id, term_year, exam_name) DO UPDATE SET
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
      Math.round(eng),
      Math.round(math),
      Math.round(sci),
      Math.round(sst),
      ple.english_grade,
      ple.math_grade,
      ple.science_grade,
      ple.sst_grade,
      ple.total_marks,
      ple.aggregate_score,
      ple.division,
      req.authUser!.full_name
    );

    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'UPSERT_MARKS',
      module: 'academics',
      target_id: student.admission_number,
      details: `Saved ${cleanExam} (${cleanTerm}) marks for ${student.full_name}: Agg ${ple.aggregate_score} (${ple.division}).`,
      ip_address: getClientIp(req),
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

  router.put('/academics/:id', requireAuth, requireRole(['admin', 'teacher']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM academic_marks WHERE id = ?').get(id) as
      | { id: number; student_id: number; term_year: string; exam_name: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Exam record not found.' });
      return;
    }

    const { term_year, exam_name, english_score, math_score, science_score, sst_score } = req.body ?? {};
    const eng = Number(english_score);
    const math = Number(math_score);
    const sci = Number(science_score);
    const sst = Number(sst_score);

    if ([eng, math, sci, sst].some((v) => Number.isNaN(v) || v < 0 || v > 100)) {
      res.status(400).json({ error: 'All subject scores must be between 0 and 100.' });
      return;
    }

    const ple = calculatePleResults(eng, math, sci, sst);

    db.prepare(
      `UPDATE academic_marks
       SET term_year = ?, exam_name = ?,
           english_score = ?, math_score = ?, science_score = ?, sst_score = ?,
           english_grade = ?, math_grade = ?, science_grade = ?, sst_grade = ?,
           total_marks = ?, aggregate_score = ?, division = ?,
           recorded_by = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      String(term_year || existing.term_year).trim(),
      String(exam_name || existing.exam_name).trim(),
      Math.round(eng),
      Math.round(math),
      Math.round(sci),
      Math.round(sst),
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
      details: `Updated marks for ${student.full_name}: Agg ${ple.aggregate_score} (${ple.division}).`,
      ip_address: getClientIp(req),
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

  router.delete('/academics/:id', requireAuth, requireRole(['admin', 'teacher']), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare(
        `SELECT am.id, s.full_name, s.admission_number, am.exam_name
         FROM academic_marks am JOIN students s ON s.id = am.student_id WHERE am.id = ?`
      )
      .get(id) as { id: number; full_name: string; admission_number: string; exam_name: string } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Exam record not found.' });
      return;
    }

    db.prepare('DELETE FROM academic_marks WHERE id = ?').run(id);
    recordActivityLog(db, {
      user_id: req.authUser!.id || null,
      username: req.authUser!.username,
      user_role: req.authUser!.role,
      action: 'DELETE_MARKS',
      module: 'academics',
      target_id: existing.admission_number,
      details: `Removed ${existing.exam_name} marks for ${existing.full_name}.`,
      ip_address: getClientIp(req),
    });
    res.json({ ok: true });
  });

  // ---------------- REPORTS ----------------

  router.get('/reports/fee-defaulters', requireAuth, requireRole(['admin', 'bursar']), (req, res) => {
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
                c.termly_tuition_fee AS termly_fee,
                COALESCE((SELECT SUM(fp.amount_paid) FROM finance_payments fp WHERE fp.student_id = s.id), 0) AS total_paid,
                s.fee_balance
         FROM students s
         JOIN classes c ON c.id = s.class_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY s.fee_balance DESC, c.id DESC, s.full_name ASC`
      )
      .all(...params);

    res.json({ rows });
  });

  router.get('/reports/financial-statement', requireAuth, requireRole(['admin', 'bursar']), (_req, res) => {
    const incomeByMethod = db
      .prepare(
        `SELECT payment_method, COUNT(*) AS tx_count, COALESCE(SUM(amount_paid), 0) AS total
         FROM finance_payments
         GROUP BY payment_method
         ORDER BY total DESC`
      )
      .all();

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

    res.json({
      total_income: totalIncome,
      total_expenses: totalExpenses,
      net_surplus: totalIncome - totalExpenses,
      income_by_method: incomeByMethod,
      income_by_class: incomeByClass,
      expenses_by_category: expensesByCategory,
    });
  });

  router.get('/reports/academic-broadsheet', requireAuth, requireRole(['admin', 'teacher']), (req, res) => {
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

  // ---------------- ACTIVITY & AUDIT LOGS (ADMIN ONLY) ----------------

  router.get('/logs', requireAuth, requireRole(['admin']), (req, res) => {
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

  return router;
}
