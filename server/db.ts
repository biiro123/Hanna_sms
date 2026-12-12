import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  calculatePleResults,
  defaultTeacherRemark,
  isUpperPrimaryEligible,
  scoreToPleGrade,
} from '../src/shared/grading.ts';
import { computeStudentIdValidity } from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'hanna_sms.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  initSchema(db);
  seedDatabaseIfEmpty(db);
  ensure2027FeesStructure(db);
  ensureChatReady(db);

  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'director', 'bursar', 'teacher')),
      password_hash TEXT NOT NULL,
      assigned_class TEXT,
      permissions TEXT,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('Teacher', 'Bursar', 'Administrator', 'Support Staff')),
      assigned_class_subjects TEXT NOT NULL,
      qualification TEXT NOT NULL DEFAULT '',
      qualification_pdf TEXT,
      passport_photo TEXT,
      phone_number TEXT NOT NULL,
      email TEXT NOT NULL,
      monthly_salary INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_name TEXT NOT NULL,
      stream TEXT NOT NULL DEFAULT '',
      class_teacher_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      termly_tuition_fee INTEGER NOT NULL DEFAULT 0,
      boarding_tuition_fee INTEGER NOT NULL DEFAULT 400000,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(class_name, stream)
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admission_number TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female')),
      date_of_birth TEXT NOT NULL,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
      guardian_name TEXT NOT NULL,
      guardian_phone TEXT NOT NULL,
      admission_date TEXT NOT NULL,
      passport_photo TEXT,
      section_type TEXT NOT NULL DEFAULT 'Day',
      include_lunch INTEGER NOT NULL DEFAULT 0,
      include_uniform INTEGER NOT NULL DEFAULT 0,
      include_admission INTEGER NOT NULL DEFAULT 0,
      custom_fee INTEGER,
      arrears_balance INTEGER NOT NULL DEFAULT 0,
      payment_baseline_paid INTEGER NOT NULL DEFAULT 0,
      fee_notes TEXT NOT NULL DEFAULT '',
      fee_balance INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS finance_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_number TEXT NOT NULL UNIQUE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      term_year TEXT NOT NULL,
      payment_category TEXT NOT NULL DEFAULT 'Tuition Fees',
      amount_paid INTEGER NOT NULL CHECK (amount_paid > 0),
      payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'Mobile Money', 'Bank Deposit')),
      payment_date TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('Salaries', 'Utilities', 'Food & Kitchen', 'Stationery', 'Maintenance', 'Other')),
      amount INTEGER NOT NULL CHECK (amount > 0),
      expense_date TEXT NOT NULL,
      approved_by TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS academic_marks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      term_year TEXT NOT NULL,
      exam_name TEXT NOT NULL,
      english_score INTEGER NOT NULL CHECK (english_score BETWEEN 0 AND 100),
      math_score INTEGER NOT NULL CHECK (math_score BETWEEN 0 AND 100),
      science_score INTEGER NOT NULL CHECK (science_score BETWEEN 0 AND 100),
      sst_score INTEGER NOT NULL CHECK (sst_score BETWEEN 0 AND 100),
      english_grade TEXT NOT NULL,
      math_grade TEXT NOT NULL,
      science_grade TEXT NOT NULL,
      sst_grade TEXT NOT NULL,
      total_marks INTEGER NOT NULL,
      aggregate_score INTEGER NOT NULL,
      division TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, term_year, exam_name)
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      username TEXT NOT NULL,
      user_role TEXT NOT NULL,
      action TEXT NOT NULL,
      module TEXT NOT NULL,
      target_id TEXT,
      details TEXT NOT NULL,
      ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Idempotent migration for existing SQLite databases
  const staffCols = db.prepare('PRAGMA table_info(staff)').all() as Array<{ name: string }>;
  const colNames = new Set(staffCols.map((c) => c.name));
  if (!colNames.has('qualification')) {
    db.exec("ALTER TABLE staff ADD COLUMN qualification TEXT NOT NULL DEFAULT ''");
    db.exec("UPDATE staff SET qualification = 'Bachelor of Education (Primary)' WHERE role = 'Teacher' AND qualification = ''");
    db.exec("UPDATE staff SET qualification = 'Master of Education Leadership' WHERE role = 'Administrator' AND qualification = ''");
    db.exec("UPDATE staff SET qualification = 'Bachelor of Commerce (Accounting)' WHERE role = 'Bursar' AND qualification = ''");
    db.exec("UPDATE staff SET qualification = 'Certificate in Institutional Catering' WHERE role = 'Support Staff' AND qualification = ''");
  }
  if (!colNames.has('qualification_pdf')) {
    db.exec('ALTER TABLE staff ADD COLUMN qualification_pdf TEXT');
  }
  if (!colNames.has('passport_photo')) {
    db.exec('ALTER TABLE staff ADD COLUMN passport_photo TEXT');
  }
  if (!colNames.has('nin')) {
    db.exec("ALTER TABLE staff ADD COLUMN nin TEXT NOT NULL DEFAULT ''");
  }

  const classCols = db.prepare('PRAGMA table_info(classes)').all() as Array<{ name: string }>;
  const classColNames = new Set(classCols.map((c) => c.name));
  if (!classColNames.has('boarding_tuition_fee')) {
    db.exec('ALTER TABLE classes ADD COLUMN boarding_tuition_fee INTEGER NOT NULL DEFAULT 400000');
  }

  const studentCols = db.prepare('PRAGMA table_info(students)').all() as Array<{ name: string }>;
  const studentColNames = new Set(studentCols.map((c) => c.name));
  if (!studentColNames.has('passport_photo')) {
    db.exec('ALTER TABLE students ADD COLUMN passport_photo TEXT');
  }
  if (!studentColNames.has('section_type')) {
    db.exec("ALTER TABLE students ADD COLUMN section_type TEXT NOT NULL DEFAULT 'Day'");
  }
  if (!studentColNames.has('include_lunch')) {
    db.exec('ALTER TABLE students ADD COLUMN include_lunch INTEGER NOT NULL DEFAULT 0');
  }
  if (!studentColNames.has('include_uniform')) {
    db.exec('ALTER TABLE students ADD COLUMN include_uniform INTEGER NOT NULL DEFAULT 0');
  }
  if (!studentColNames.has('include_admission')) {
    db.exec('ALTER TABLE students ADD COLUMN include_admission INTEGER NOT NULL DEFAULT 0');
  }
  if (!studentColNames.has('custom_fee')) {
    db.exec('ALTER TABLE students ADD COLUMN custom_fee INTEGER');
  }
  if (!studentColNames.has('arrears_balance')) {
    db.exec('ALTER TABLE students ADD COLUMN arrears_balance INTEGER NOT NULL DEFAULT 0');
  }
  if (!studentColNames.has('payment_baseline_paid')) {
    db.exec('ALTER TABLE students ADD COLUMN payment_baseline_paid INTEGER NOT NULL DEFAULT 0');
  }
  if (!studentColNames.has('fee_notes')) {
    db.exec("ALTER TABLE students ADD COLUMN fee_notes TEXT NOT NULL DEFAULT ''");
  }
  if (!studentColNames.has('lin')) {
    db.exec("ALTER TABLE students ADD COLUMN lin TEXT NOT NULL DEFAULT ''");
  }
  if (!studentColNames.has('id_issued_year')) {
    db.exec('ALTER TABLE students ADD COLUMN id_issued_year INTEGER');
  }
  if (!studentColNames.has('id_valid_until_year')) {
    db.exec('ALTER TABLE students ADD COLUMN id_valid_until_year INTEGER');
  }

  // Backfill missing student ID issued/valid years cleanly
  const studentsNeedingIdDates = db
    .prepare(
      `SELECT s.id, s.admission_date, s.id_issued_year, s.id_valid_until_year, c.class_name
       FROM students s JOIN classes c ON c.id = s.class_id
       WHERE s.id_issued_year IS NULL OR s.id_valid_until_year IS NULL`
    )
    .all() as Array<{
    id: number;
    admission_date: string;
    id_issued_year: number | null;
    id_valid_until_year: number | null;
    class_name: string;
  }>;
  if (studentsNeedingIdDates.length > 0) {
    const updDates = db.prepare('UPDATE students SET id_issued_year = ?, id_valid_until_year = ? WHERE id = ?');
    for (const s of studentsNeedingIdDates) {
      const admYr = Number.parseInt(String(s.admission_date || '').slice(0, 4), 10);
      const calc = computeStudentIdValidity(s.class_name, s.id_issued_year ?? (Number.isFinite(admYr) ? admYr : undefined));
      updDates.run(calc.issuedYear, calc.validUntilYear, s.id);
    }
  }

  // Migrate users CHECK constraint to support 'director' role safely if needed
  const usersSqlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql?: string } | undefined;
  if (usersSqlRow?.sql && !usersSqlRow.sql.includes("'director'")) {
    db.exec('BEGIN');
    try {
      db.exec(`
        CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE,
          full_name TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('admin', 'director', 'bursar', 'teacher')),
          password_hash TEXT NOT NULL,
          assigned_class TEXT,
          permissions TEXT,
          status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO users_new (id, username, full_name, role, password_hash, assigned_class, permissions, status, created_at)
        SELECT id, username, full_name, role, password_hash, assigned_class, permissions, status, created_at FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
    }
  }

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  const userColNames = new Set(userCols.map((c) => c.name));
  if (!userColNames.has('permissions')) {
    db.exec('ALTER TABLE users ADD COLUMN permissions TEXT');
  }

  const payCols = db.prepare('PRAGMA table_info(finance_payments)').all() as Array<{ name: string }>;
  const payColNames = new Set(payCols.map((c) => c.name));
  if (!payColNames.has('payment_category')) {
    db.exec("ALTER TABLE finance_payments ADD COLUMN payment_category TEXT NOT NULL DEFAULT 'Tuition Fees'");
  }

  const markCols = db.prepare('PRAGMA table_info(academic_marks)').all() as Array<{ name: string }>;
  const markColNames = new Set(markCols.map((c) => c.name));
  if (!markColNames.has('mid_english')) {
    db.exec(`
      ALTER TABLE academic_marks ADD COLUMN mid_english REAL NOT NULL DEFAULT 0;
      ALTER TABLE academic_marks ADD COLUMN mid_math REAL NOT NULL DEFAULT 0;
      ALTER TABLE academic_marks ADD COLUMN mid_science REAL NOT NULL DEFAULT 0;
      ALTER TABLE academic_marks ADD COLUMN mid_sst REAL NOT NULL DEFAULT 0;
      ALTER TABLE academic_marks ADD COLUMN end_english REAL NOT NULL DEFAULT 0;
      ALTER TABLE academic_marks ADD COLUMN end_math REAL NOT NULL DEFAULT 0;
      ALTER TABLE academic_marks ADD COLUMN end_science REAL NOT NULL DEFAULT 0;
      ALTER TABLE academic_marks ADD COLUMN end_sst REAL NOT NULL DEFAULT 0;
      ALTER TABLE academic_marks ADD COLUMN mid_term_saved INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE academic_marks ADD COLUMN end_term_saved INTEGER NOT NULL DEFAULT 0;
    `);
    db.exec(`
      UPDATE academic_marks SET
        mid_english = MIN(40, ROUND(english_score * 0.4)),
        mid_math = MIN(40, ROUND(math_score * 0.4)),
        mid_science = MIN(40, ROUND(science_score * 0.4)),
        mid_sst = MIN(40, ROUND(sst_score * 0.4)),
        end_english = MAX(0, english_score - MIN(40, ROUND(english_score * 0.4))),
        end_math = MAX(0, math_score - MIN(40, ROUND(math_score * 0.4))),
        end_science = MAX(0, science_score - MIN(40, ROUND(science_score * 0.4))),
        end_sst = MAX(0, sst_score - MIN(40, ROUND(sst_score * 0.4))),
        mid_term_saved = 1,
        end_term_saved = 1
      WHERE mid_term_saved = 0 AND (english_score > 0 OR math_score > 0 OR science_score > 0 OR sst_score > 0);
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS academic_years (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      year_name TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_terms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      term_name TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
      UNIQUE(term_name, academic_year)
    );

    CREATE TABLE IF NOT EXISTS fee_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      default_amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive'))
    );

    CREATE TABLE IF NOT EXISTS fee_structures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      fee_category_id INTEGER NOT NULL REFERENCES fee_categories(id) ON DELETE CASCADE,
      term_year TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      UNIQUE(class_id, fee_category_id, term_year)
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      is_ple_core INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive'))
    );

    CREATE TABLE IF NOT EXISTS subject_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL,
      UNIQUE(subject_id, class_id)
    );

    CREATE TABLE IF NOT EXISTS report_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      term_year TEXT NOT NULL,
      class_teacher_comment TEXT NOT NULL DEFAULT '',
      class_teacher_name TEXT NOT NULL DEFAULT '',
      headteacher_comment TEXT NOT NULL DEFAULT '',
      headteacher_name TEXT NOT NULL DEFAULT 'Mr. Ssemakula David',
      next_term_begins TEXT NOT NULL DEFAULT '2027-05-24',
      class_position TEXT NOT NULL DEFAULT '',
      conduct TEXT NOT NULL DEFAULT 'Good',
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, term_year)
    );

    CREATE TABLE IF NOT EXISTS report_card_subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_card_id INTEGER NOT NULL REFERENCES report_cards(id) ON DELETE CASCADE,
      subject_code TEXT NOT NULL,
      subject_name TEXT NOT NULL,
      is_ple_core INTEGER NOT NULL DEFAULT 1,
      mid_term_score REAL NOT NULL DEFAULT 0,
      end_term_score REAL NOT NULL DEFAULT 0,
      total_score INTEGER NOT NULL DEFAULT 0,
      grade TEXT NOT NULL DEFAULT '',
      teacher_remark TEXT NOT NULL DEFAULT '',
      teacher_initials TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS staff_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      voucher_number TEXT NOT NULL UNIQUE,
      staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      payment_month TEXT NOT NULL,
      demanded_amount INTEGER NOT NULL DEFAULT 0,
      amount_paid INTEGER NOT NULL DEFAULT 0,
      balance_demanded INTEGER NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'Mobile Money', 'Bank Transfer')),
      payment_date TEXT NOT NULL,
      paid_by TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teacher_attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      arrival_time TEXT,
      departure_time TEXT,
      status TEXT NOT NULL DEFAULT 'Present' CHECK (status IN ('Present', 'Late', 'Half Day', 'Absent')),
      notes TEXT NOT NULL DEFAULT '',
      recorded_by TEXT NOT NULL DEFAULT '',
      UNIQUE(staff_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS student_attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Present' CHECK (status IN ('Present', 'Absent', 'Late', 'Excused')),
      marked_at TEXT NOT NULL DEFAULT '',
      marked_by TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_name TEXT NOT NULL,
      sender_phone TEXT NOT NULL,
      sender_email TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Reviewed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id TEXT NOT NULL CHECK (room_id IN ('parents-desk', 'bursar-fees', 'staff-lounge')),
      sender_type TEXT NOT NULL CHECK (sender_type IN ('staff', 'parent')),
      sender_user_id INTEGER,
      sender_name TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      sender_phone TEXT NOT NULL DEFAULT '',
      student_ref TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS term_rollovers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      term_year TEXT NOT NULL,
      rolled_students INTEGER NOT NULL DEFAULT 0,
      total_arrears_carried INTEGER NOT NULL DEFAULT 0,
      total_new_fees_demanded INTEGER NOT NULL DEFAULT 0,
      executed_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS website_media (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slot_key TEXT NOT NULL UNIQUE,
      folder TEXT NOT NULL DEFAULT 'root' CHECK (folder IN ('root', 'staff', 'students')),
      filename TEXT NOT NULL,
      default_url TEXT NOT NULL,
      file_url TEXT NOT NULL,
      title TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Campus' CHECK (category IN ('Campus', 'Pupils', 'Classrooms', 'Sports & Masjid')),
      is_custom INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recycle_bin (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id INTEGER NOT NULL,
      display_name TEXT NOT NULL,
      summary TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      deleted_by TEXT NOT NULL,
      deleted_by_role TEXT NOT NULL,
      deleted_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      target_id TEXT NOT NULL DEFAULT '',
      actor_name TEXT NOT NULL,
      read_by_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedSetupTablesIfEmpty(db);
  seedWebsiteMediaIfEmpty(db);
}

function seedSetupTablesIfEmpty(db: DatabaseSync): void {
  const yrCount = (db.prepare('SELECT COUNT(*) AS count FROM academic_years').get() as { count: number }).count;
  if (yrCount === 0) {
    db.prepare("INSERT INTO academic_years (year_name, status) VALUES ('2026', 'Inactive'), ('2027', 'Active')").run();
  }

  const termCount = (db.prepare('SELECT COUNT(*) AS count FROM school_terms').get() as { count: number }).count;
  if (termCount === 0) {
    const insertTerm = db.prepare(
      'INSERT INTO school_terms (term_name, academic_year, start_date, end_date, status) VALUES (?, ?, ?, ?, ?)'
    );
    insertTerm.run('Term 1', '2027', '2027-02-01', '2027-05-07', 'Active');
    insertTerm.run('Term 2', '2027', '2027-05-24', '2027-08-27', 'Inactive');
    insertTerm.run('Term 3', '2027', '2027-09-13', '2027-12-03', 'Inactive');
  }

  const catCount = (db.prepare('SELECT COUNT(*) AS count FROM fee_categories').get() as { count: number }).count;
  if (catCount === 0) {
    const insertCat = db.prepare(
      'INSERT INTO fee_categories (name, description, default_amount, status) VALUES (?, ?, ?, ?)'
    );
    insertCat.run('Day Section Tuition', 'Nursery 100k, P.1-3 120k, P.4-6 150k, P.7 180k (No exam/test/development fees)', 120000, 'Active');
    insertCat.run('Boarding Section Tuition', 'Nursery-P.6 & Tahfiz 400k, P.7 450k (No development fees)', 400000, 'Active');
    insertCat.run('Lunch Fee', 'Optional Day Section lunch fee (UGX 80,000)', 80000, 'Active');
    insertCat.run('Uniform Fee', 'Official school uniform set (UGX 50,000)', 50000, 'Active');
    insertCat.run('Admission Fee', 'New learner registration & admission fee (UGX 20,000)', 20000, 'Active');
  }

  const fsCount = (db.prepare('SELECT COUNT(*) AS count FROM fee_structures').get() as { count: number }).count;
  if (fsCount === 0) {
    const dayCat = db.prepare("SELECT id FROM fee_categories WHERE name = 'Day Section Tuition'").get() as { id: number } | undefined;
    const boardingCat = db.prepare("SELECT id FROM fee_categories WHERE name = 'Boarding Section Tuition'").get() as { id: number } | undefined;
    const allClasses = db.prepare('SELECT id, termly_tuition_fee, boarding_tuition_fee FROM classes').all() as Array<{
      id: number;
      termly_tuition_fee: number;
      boarding_tuition_fee: number;
    }>;
    if (allClasses.length > 0) {
      const insertFs = db.prepare(
        "INSERT OR IGNORE INTO fee_structures (class_id, fee_category_id, term_year, amount) VALUES (?, ?, 'Term 1 2027', ?)"
      );
      for (const c of allClasses) {
        if (dayCat) insertFs.run(c.id, dayCat.id, c.termly_tuition_fee);
        if (boardingCat) insertFs.run(c.id, boardingCat.id, c.boarding_tuition_fee);
      }
    }
  }

  const subCount = (db.prepare('SELECT COUNT(*) AS count FROM subjects').get() as { count: number }).count;
  if (subCount === 0) {
    const insertSub = db.prepare('INSERT INTO subjects (code, name, is_ple_core, status) VALUES (?, ?, ?, ?)');
    insertSub.run('ENG', 'English Language', 1, 'Active');
    insertSub.run('MTC', 'Mathematics', 1, 'Active');
    insertSub.run('SCI', 'Integrated Science', 1, 'Active');
    insertSub.run('SST', 'Social Studies', 1, 'Active');
    insertSub.run('IRE', 'Islamic Religious Education', 0, 'Active');
    insertSub.run('LUG', 'Luganda / Local Language', 0, 'Active');
  }

  const assignCount = (db.prepare('SELECT COUNT(*) AS count FROM subject_assignments').get() as { count: number }).count;
  if (assignCount === 0) {
    const subjects = db.prepare('SELECT id, code FROM subjects').all() as Array<{ id: number; code: string }>;
    const classes = db.prepare('SELECT id, class_name, stream, class_teacher_id FROM classes').all() as Array<{
      id: number;
      class_name: string;
      stream: string;
      class_teacher_id: number | null;
    }>;
    if (subjects.length > 0 && classes.length > 0) {
      const p7Blue = classes.find((c) => c.class_name === 'P7' && c.stream === 'Blue');
      const p7Red = classes.find((c) => c.class_name === 'P7' && c.stream === 'Red');
      const insertAssign = db.prepare(
        'INSERT OR IGNORE INTO subject_assignments (subject_id, class_id, staff_id) VALUES (?, ?, ?)'
      );
      for (const s of subjects.filter((x) => ['ENG', 'MTC', 'SCI', 'SST'].includes(x.code))) {
        if (p7Blue) insertAssign.run(s.id, p7Blue.id, p7Blue.class_teacher_id);
        if (p7Red) insertAssign.run(s.id, p7Red.id, p7Red.class_teacher_id);
      }
    }
  }

  seedReportCardsIfEmpty(db);
  seedStaffPaymentsAndAttendanceIfEmpty(db);
}

function seedReportCardsIfEmpty(db: DatabaseSync): void {
  const rcCount = (db.prepare('SELECT COUNT(*) AS count FROM report_cards').get() as { count: number }).count;
  if (rcCount > 0) return;

  const rows = db
    .prepare(
      `SELECT am.student_id, am.term_year, am.english_score, am.math_score, am.science_score, am.sst_score,
              am.aggregate_score, am.division,
              TRIM(c.class_name || ' ' || c.stream) AS class_label,
              COALESCE(st.full_name, 'Class Teacher') AS class_teacher_name
       FROM academic_marks am
       JOIN students s ON s.id = am.student_id
       JOIN classes c ON c.id = s.class_id
       LEFT JOIN staff st ON st.id = c.class_teacher_id`
    )
    .all() as Array<{
      student_id: number;
      term_year: string;
      english_score: number;
      math_score: number;
      science_score: number;
      sst_score: number;
      aggregate_score: number;
      division: string;
      class_label: string;
      class_teacher_name: string;
    }>;

  if (rows.length === 0) return;

  const insertRc = db.prepare(
    `INSERT OR IGNORE INTO report_cards (
       student_id, term_year, class_teacher_comment, class_teacher_name,
       headteacher_comment, headteacher_name, next_term_begins, class_position, conduct, updated_by
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertSub = db.prepare(
    `INSERT INTO report_card_subjects (
       report_card_id, subject_code, subject_name, is_ple_core,
       mid_term_score, end_term_score, total_score, grade, teacher_remark, teacher_initials, sort_order
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  rows.forEach((row, idx) => {
    const eligible = isUpperPrimaryEligible(row.class_label);
    const avg = (row.english_score + row.math_score + row.science_score + row.sst_score) / 4;
    const ctComment =
      avg >= 80
        ? 'Disciplined and hardworking pupil. Keep aiming for excellence next term.'
        : avg >= 65
          ? 'Good steady progress shown throughout the term. More revision in weak areas encouraged.'
          : 'Fair effort. Needs closer supervision and regular daily revision at home.';
    const htComment = eligible
      ? row.division === 'Division 1'
        ? 'Promising candidate! Maintain this high standard towards UNEB PLE.'
        : 'Work harder with teachers and complete all holiday assignments.'
      : 'Good termly progress. Prepare well for next term.';

    const res = insertRc.run(
      row.student_id,
      row.term_year,
      ctComment,
      row.class_teacher_name,
      htComment,
      'Mr. Ssemakula David',
      '2026-09-07',
      `${idx + 1} / ${rows.length}`,
      'Very Good',
      'System'
    );
    const rcId = Number(res.lastInsertRowid);
    if (!rcId) return;

    const subjects: Array<[string, string, number, number, string]> = [
      ['ENG', 'English Language', 1, row.english_score, 'O.P'],
      ['MTC', 'Mathematics', 1, row.math_score, 'N.G'],
      ['SCI', 'Integrated Science', 1, row.science_score, 'T.S'],
      ['SST', 'Social Studies', 1, row.sst_score, 'O.P'],
      ['IRE', 'Islamic Religious Education', 0, Math.min(98, Math.round(avg + 4)), 'M.B'],
    ];

    subjects.forEach(([code, name, isCore, totalRaw, initials], sIdx) => {
      const total = Math.max(0, Math.min(100, Math.round(totalRaw)));
      const mid = Math.min(40, Math.round(total * 0.4));
      const eot = Math.max(0, Math.min(60, total - mid));
      const grade = eligible ? scoreToPleGrade(total).code : '';
      insertSub.run(rcId, code, name, isCore, mid, eot, total, grade, defaultTeacherRemark(total), initials, sIdx + 1);
    });
  });
}

export function getKampalaDateAndTime(): { date: string; time: string } {
  const now = new Date();
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Kampala',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Kampala',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(now);
  return { date, time };
}

function seedStaffPaymentsAndAttendanceIfEmpty(db: DatabaseSync): void {
  const spCount = (db.prepare('SELECT COUNT(*) AS count FROM staff_payments').get() as { count: number }).count;
  if (spCount === 0) {
    const staffRows = db
      .prepare('SELECT id, staff_id, full_name, monthly_salary FROM staff ORDER BY id ASC')
      .all() as Array<{ id: number; staff_id: string; full_name: string; monthly_salary: number | null }>;

    const staffByCode = new Map<string, { id: number; salary: number }>();
    for (const s of staffRows) {
      staffByCode.set(s.staff_id, { id: s.id, salary: Number(s.monthly_salary || 0) });
    }

    const insertSp = db.prepare(
      `INSERT INTO staff_payments (
         voucher_number, staff_id, payment_month, demanded_amount, amount_paid, balance_demanded,
         payment_method, payment_date, paid_by, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const seeds: Array<[string, string, string, number, number, string, string, string, string]> = [
      ['SPV-2026-001', 'STF-001', 'May 2026', 1800000, 1800000, 'Bank Transfer', '2026-05-30', 'Ms. Namukasa Esther', 'May salary settled in full'],
      ['SPV-2026-002', 'STF-002', 'May 2026', 1400000, 1400000, 'Bank Transfer', '2026-05-30', 'Ms. Namukasa Esther', 'May salary settled in full'],
      ['SPV-2026-003', 'STF-003', 'May 2026', 1100000, 700000, 'Mobile Money', '2026-05-31', 'Ms. Namukasa Esther', 'Part salary advance; balance UGX 400,000 demanded'],
      ['SPV-2026-004', 'STF-004', 'May 2026', 1100000, 1100000, 'Cash', '2026-05-31', 'Ms. Namukasa Esther', 'May salary paid at Bursar desk'],
      ['SPV-2026-005', 'STF-005', 'May 2026', 1000000, 600000, 'Mobile Money', '2026-06-01', 'Ms. Namukasa Esther', 'Installment 1 paid; UGX 400,000 balance pending'],
    ];

    for (const row of seeds) {
      const target = staffByCode.get(row[1]);
      if (!target) continue;
      const balance = Math.max(0, row[3] - row[4]);
      insertSp.run(row[0], target.id, row[2], row[3], row[4], balance, row[5], row[6], row[7], row[8]);
    }
  }

  const taCount = (db.prepare('SELECT COUNT(*) AS count FROM teacher_attendance').get() as { count: number }).count;
  if (taCount === 0) {
    const { date: today } = getKampalaDateAndTime();
    const teachers = db
      .prepare("SELECT id, staff_id FROM staff WHERE status = 'Active' AND role = 'Teacher' ORDER BY id ASC LIMIT 2")
      .all() as Array<{ id: number; staff_id: string }>;
    const insertTa = db.prepare(
      `INSERT OR IGNORE INTO teacher_attendance (staff_id, attendance_date, arrival_time, departure_time, status, notes, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    if (teachers[0]) {
      insertTa.run(teachers[0].id, today, '07:42:15', null, 'Present', 'Morning assembly duty', 'System');
    }
    if (teachers[1]) {
      insertTa.run(teachers[1].id, today, '08:09:40', null, 'Late', 'Arrived after 08:00 AM', 'System');
    }
  }

  const saCount = (db.prepare('SELECT COUNT(*) AS count FROM student_attendance').get() as { count: number }).count;
  if (saCount === 0) {
    const { date: today, time: nowTime } = getKampalaDateAndTime();
    const p7Students = db
      .prepare(
        `SELECT s.id, s.class_id FROM students s
         JOIN classes c ON c.id = s.class_id
         WHERE s.status = 'Active' AND c.class_name = 'P7' AND c.stream = 'Blue'`
      )
      .all() as Array<{ id: number; class_id: number }>;
    const insertSa = db.prepare(
      `INSERT OR IGNORE INTO student_attendance (student_id, class_id, attendance_date, status, marked_at, marked_by, remarks)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    p7Students.forEach((stu, idx) => {
      const st = idx === 4 ? 'Late' : 'Present';
      insertSa.run(stu.id, stu.class_id, today, st, nowTime, 'Mrs. Nakato Grace', idx === 4 ? 'Arrived during first lesson' : '');
    });
  }
}

export function generateNextAdmissionNumber(db: DatabaseSync): string {
  const year = new Date().getFullYear();
  const prefix = `HMS/${year}/`;
  const rows = db
    .prepare('SELECT admission_number FROM students WHERE admission_number LIKE ?')
    .all(`${prefix}%`) as Array<{ admission_number: string }>;

  let maxNum = 0;
  for (const row of rows) {
    const suffix = row.admission_number.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }

  let candidateNum = maxNum + 1;
  let candidate = `${prefix}${String(candidateNum).padStart(3, '0')}`;
  const checkStmt = db.prepare('SELECT 1 FROM students WHERE admission_number = ?');
  while (checkStmt.get(candidate)) {
    candidateNum += 1;
    candidate = `${prefix}${String(candidateNum).padStart(3, '0')}`;
  }
  return candidate;
}

export function generateNextReceiptNumber(db: DatabaseSync): string {
  const year = new Date().getFullYear();
  const prefix = `RCT-${year}-`;
  const rows = db
    .prepare('SELECT receipt_number FROM finance_payments WHERE receipt_number LIKE ?')
    .all(`${prefix}%`) as Array<{ receipt_number: string }>;

  let maxNum = 1000;
  for (const r of rows) {
    const tail = r.receipt_number.slice(prefix.length);
    const parsed = Number.parseInt(tail, 10);
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }

  let candidateNum = maxNum + 1;
  let candidate = `${prefix}${candidateNum}`;
  const checkStmt = db.prepare('SELECT 1 FROM finance_payments WHERE receipt_number = ?');
  while (checkStmt.get(candidate)) {
    candidateNum += 1;
    candidate = `${prefix}${candidateNum}`;
  }
  return candidate;
}

export function generateNextStaffId(db: DatabaseSync): string {
  const rows = db.prepare("SELECT staff_id FROM staff WHERE staff_id LIKE 'STF-%'").all() as Array<{ staff_id: string }>;
  let maxNum = 0;
  for (const r of rows) {
    const parsed = Number.parseInt(r.staff_id.slice(4), 10);
    if (Number.isFinite(parsed) && parsed > maxNum) maxNum = parsed;
  }
  let nextNum = maxNum + 1;
  let candidate = `STF-${String(nextNum).padStart(3, '0')}`;
  const check = db.prepare('SELECT 1 FROM staff WHERE staff_id = ?');
  while (check.get(candidate)) {
    nextNum += 1;
    candidate = `STF-${String(nextNum).padStart(3, '0')}`;
  }
  return candidate;
}

export function generateNextExpenseCode(db: DatabaseSync): string {
  const year = new Date().getFullYear();
  const prefix = `EXP-${year}-`;
  const rows = db
    .prepare('SELECT expense_code FROM expenses WHERE expense_code LIKE ?')
    .all(`${prefix}%`) as Array<{ expense_code: string }>;
  let maxNum = 0;
  for (const r of rows) {
    const parsed = Number.parseInt(r.expense_code.slice(prefix.length), 10);
    if (Number.isFinite(parsed) && parsed > maxNum) maxNum = parsed;
  }
  let nextNum = maxNum + 1;
  let candidate = `${prefix}${String(nextNum).padStart(3, '0')}`;
  const check = db.prepare('SELECT 1 FROM expenses WHERE expense_code = ?');
  while (check.get(candidate)) {
    nextNum += 1;
    candidate = `${prefix}${String(nextNum).padStart(3, '0')}`;
  }
  return candidate;
}

export const STUDENT_CURRENT_TERM_FEE_SQL = `COALESCE(
  s.custom_fee,
  (
    CASE WHEN COALESCE(s.section_type, 'Day') = 'Boarding' THEN c.boarding_tuition_fee ELSE c.termly_tuition_fee END
    + (CASE WHEN COALESCE(s.include_lunch, 0) = 1 AND COALESCE(s.section_type, 'Day') = 'Day' THEN 80000 ELSE 0 END)
    + (CASE WHEN COALESCE(s.include_uniform, 0) = 1 THEN 50000 ELSE 0 END)
    + (CASE WHEN COALESCE(s.include_admission, 0) = 1 THEN 20000 ELSE 0 END)
  )
)`;

export const STUDENT_TOTAL_FEE_SQL = `(COALESCE(s.arrears_balance, 0) + ${STUDENT_CURRENT_TERM_FEE_SQL})`;

export const FEE_PAID_SUBQUERY_SQL = `COALESCE((
  SELECT SUM(fp_paid.amount_paid)
  FROM finance_payments fp_paid
  WHERE fp_paid.student_id = s.id
    AND COALESCE(fp_paid.payment_category, 'Tuition Fees') IN (
      'Tuition Fees',
      'Registration / Admission Fee',
      'Lunch Fee',
      'Uniform Fee'
    )
), 0)`;

export const STUDENT_CYCLE_PAID_SQL = `MAX(0, ${FEE_PAID_SUBQUERY_SQL} - COALESCE(s.payment_baseline_paid, 0))`;

export function recalculateStudentBalance(db: DatabaseSync, studentId: number): number {
  const row = db
    .prepare(
      `SELECT ${STUDENT_TOTAL_FEE_SQL} AS fee,
              ${STUDENT_CYCLE_PAID_SQL} AS paid
       FROM students s
       JOIN classes c ON c.id = s.class_id
       WHERE s.id = ?`
    )
    .get(studentId) as { fee: number; paid: number } | undefined;

  if (!row) return 0;
  const balance = Math.max(0, row.fee - row.paid);
  db.prepare('UPDATE students SET fee_balance = ? WHERE id = ?').run(balance, studentId);
  return balance;
}

export function rollForwardStudentAccount(
  db: DatabaseSync,
  studentId: number,
  opts?: { clearCustomFee?: boolean }
): { arrearsCarried: number; allTimePaid: number } {
  const row = db
    .prepare(
      `SELECT ${STUDENT_TOTAL_FEE_SQL} AS fee,
              ${FEE_PAID_SUBQUERY_SQL} AS all_paid,
              COALESCE(s.payment_baseline_paid, 0) AS baseline
       FROM students s
       JOIN classes c ON c.id = s.class_id
       WHERE s.id = ?`
    )
    .get(studentId) as { fee: number; all_paid: number; baseline: number } | undefined;

  if (!row) return { arrearsCarried: 0, allTimePaid: 0 };

  const cyclePaid = Math.max(0, row.all_paid - row.baseline);
  const outstanding = Math.max(0, row.fee - cyclePaid);

  if (opts?.clearCustomFee) {
    db.prepare(
      `UPDATE students
       SET arrears_balance = ?, payment_baseline_paid = ?, custom_fee = NULL
       WHERE id = ?`
    ).run(outstanding, row.all_paid, studentId);
  } else {
    db.prepare(
      `UPDATE students
       SET arrears_balance = ?, payment_baseline_paid = ?
       WHERE id = ?`
    ).run(outstanding, row.all_paid, studentId);
  }

  return { arrearsCarried: outstanding, allTimePaid: row.all_paid };
}

export function recalculateClassBalances(db: DatabaseSync, classId: number): void {
  const students = db.prepare('SELECT id FROM students WHERE class_id = ?').all(classId) as Array<{ id: number }>;
  for (const s of students) {
    recalculateStudentBalance(db, s.id);
  }
}

export function recordActivityLog(
  db: DatabaseSync,
  entry: {
    user_id: number | null;
    username: string;
    user_role: string;
    action: string;
    module: string;
    target_id?: string | null;
    details: string;
    ip_address?: string;
  }
): void {
  db.prepare(
    `INSERT INTO activity_logs (user_id, username, user_role, action, module, target_id, details, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.user_id,
    entry.username,
    entry.user_role,
    entry.action,
    entry.module,
    entry.target_id ?? null,
    entry.details,
    entry.ip_address ?? '127.0.0.1'
  );
}

export function recordTransactionNotification(
  db: DatabaseSync,
  entry: {
    title: string;
    message: string;
    category: string;
    entity_type: string;
    target_id?: string | null;
    actor_name: string;
  }
): void {
  try {
    db.prepare(
      `INSERT INTO notifications (title, message, category, entity_type, target_id, actor_name)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      entry.title.slice(0, 120),
      entry.message.slice(0, 400),
      entry.category.slice(0, 60),
      entry.entity_type.slice(0, 60),
      String(entry.target_id ?? '').slice(0, 80),
      entry.actor_name.slice(0, 100)
    );
  } catch {
    // Best-effort notification log so transactions never abort
  }
}

function seedDatabaseIfEmpty(db: DatabaseSync): void {
  const countRow = db.prepare('SELECT COUNT(*) AS count FROM staff').get() as { count: number };
  if (countRow.count > 0) {
    return;
  }

  db.exec('BEGIN');
  try {
    // 1. Seed Staff (7 members)
    const insertStaff = db.prepare(
      `INSERT INTO staff (staff_id, full_name, role, assigned_class_subjects, qualification, phone_number, email, monthly_salary, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const staffSeeds = [
      ['STF-001', 'Mr. Ssemakula David', 'Administrator', 'Headteacher · School Administration', 'Master of Education Leadership', '+256 772 410 890', 'headteacher@hannaprimary.ac.ug', 2400000, 'Active'],
      ['STF-002', 'Ms. Namukasa Esther', 'Bursar', 'School Bursar · Tuition & Payroll', 'Bachelor of Commerce (Accounting)', '+256 701 552 318', 'bursar@hannaprimary.ac.ug', 1550000, 'Active'],
      ['STF-003', 'Mrs. Nakato Grace', 'Teacher', 'P7 Blue · Mathematics & Science', 'Bachelor of Education (Primary)', '+256 774 889 120', 'g.nakato@hannaprimary.ac.ug', 1200000, 'Active'],
      ['STF-004', 'Mr. Okello Patrick', 'Teacher', 'P7 Red · English & SST', 'Diploma in Primary Education', '+256 782 334 901', 'p.okello@hannaprimary.ac.ug', 1150000, 'Active'],
      ['STF-005', 'Ms. Tumusiime Sarah', 'Teacher', 'P6 North · Science & SST', 'Bachelor of Education (Science)', '+256 704 219 640', 's.tumusiime@hannaprimary.ac.ug', 1050000, 'Active'],
      ['STF-006', 'Mr. Mugisha Brian', 'Teacher', 'P5 East · Mathematics & English', 'Grade III Teacher Certificate', '+256 779 612 405', 'b.mugisha@hannaprimary.ac.ug', 980000, 'Active'],
      ['STF-007', 'Mrs. Nantongo Prossy', 'Support Staff', 'School Matron & Kitchen Lead', 'Certificate in Institutional Catering', '+256 752 198 330', 'p.nantongo@hannaprimary.ac.ug', 650000, 'Active'],
    ];
    for (const s of staffSeeds) {
      insertStaff.run(...s);
    }

    const staffIdMap = new Map<string, number>();
    const allStaff = db.prepare('SELECT id, staff_id FROM staff').all() as Array<{ id: number; staff_id: string }>;
    for (const row of allStaff) {
      staffIdMap.set(row.staff_id, row.id);
    }

    // 2. Seed Classes (Nursery, Tahfiz, P1–P7 with 2027 Day & Boarding Fees)
    const insertClass = db.prepare(
      `INSERT INTO classes (class_name, stream, class_teacher_id, termly_tuition_fee, boarding_tuition_fee)
       VALUES (?, ?, ?, ?, ?)`
    );
    const classSeeds: Array<[string, string, number | null, number, number]> = [
      ['Baby Class', 'Sunbeam', null, 100000, 400000],
      ['Middle Class', 'Star', null, 100000, 400000],
      ['Top Class', 'Crest', null, 100000, 400000],
      ['Tahfiz', 'Quran', null, 150000, 400000],
      ['P1', 'North', null, 120000, 400000],
      ['P2', 'North', null, 120000, 400000],
      ['P3', 'East', null, 120000, 400000],
      ['P4', 'West', null, 150000, 400000],
      ['P5', 'East', staffIdMap.get('STF-006') ?? null, 150000, 400000],
      ['P6', 'North', staffIdMap.get('STF-005') ?? null, 150000, 400000],
      ['P7', 'Blue', staffIdMap.get('STF-003') ?? null, 180000, 450000],
      ['P7', 'Red', staffIdMap.get('STF-004') ?? null, 180000, 450000],
    ];
    for (const c of classSeeds) {
      insertClass.run(...c);
    }

    const classMap = new Map<string, number>();
    const allClasses = db.prepare('SELECT id, class_name, stream FROM classes').all() as Array<{
      id: number;
      class_name: string;
      stream: string;
    }>;
    for (const c of allClasses) {
      classMap.set(`${c.class_name} ${c.stream}`.trim(), c.id);
    }

    // 3. Seed 16 Sample Students across P5-P7
    const insertStudent = db.prepare(
      `INSERT INTO students (admission_number, full_name, gender, date_of_birth, class_id, guardian_name, guardian_phone, admission_date, fee_balance, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    );

    const studentSeeds: Array<[string, string, 'Male' | 'Female', string, string, string, string, string, 'Active' | 'Inactive']> = [
      ['HMS/2026/001', 'Kato Emmanuel', 'Male', '2013-04-12', 'P7 Blue', 'Mr. Kiggundu Robert', '+256 772 801 412', '2020-02-03', 'Active'],
      ['HMS/2026/002', 'Babirye Faith', 'Female', '2013-07-19', 'P7 Blue', 'Mrs. Namazzi Harriet', '+256 701 344 920', '2020-02-03', 'Active'],
      ['HMS/2026/003', 'Ochieng Daniel', 'Male', '2013-01-25', 'P7 Blue', 'Mr. Ochieng Moses', '+256 782 912 304', '2021-02-08', 'Active'],
      ['HMS/2026/004', 'Nabukenya Winnie', 'Female', '2013-09-02', 'P7 Blue', 'Ms. Nambi Florence', '+256 774 510 228', '2020-02-05', 'Active'],
      ['HMS/2026/005', 'Kyagulanyi Ivan', 'Male', '2012-11-14', 'P7 Blue', 'Mr. Kyagulanyi Peter', '+256 752 618 773', '2021-02-01', 'Active'],
      ['HMS/2026/006', 'Akello Joy', 'Female', '2013-03-28', 'P7 Red', 'Mrs. Akello Beatrice', '+256 772 225 619', '2020-02-04', 'Active'],
      ['HMS/2026/007', 'Mukasa Trevor', 'Male', '2013-06-08', 'P7 Red', 'Mr. Mukasa Francis', '+256 704 890 112', '2021-05-10', 'Active'],
      ['HMS/2026/008', 'Nansubuga Brenda', 'Female', '2013-12-01', 'P7 Red', 'Mrs. Nakimera Ruth', '+256 781 402 556', '2020-02-10', 'Active'],
      ['HMS/2026/009', 'Ssali Joseph', 'Male', '2012-08-17', 'P7 Red', 'Mr. Ssali Edward', '+256 779 114 820', '2022-02-07', 'Active'],
      ['HMS/2026/010', 'Namutebi Gloria', 'Female', '2013-05-21', 'P7 Red', 'Mr. Lutalo Henry', '+256 702 631 990', '2020-02-03', 'Active'],
      ['HMS/2026/011', 'Apio Mercy', 'Female', '2014-02-11', 'P6 North', 'Mr. Odongo Samuel', '+256 772 908 441', '2021-02-03', 'Active'],
      ['HMS/2026/012', 'Lubega Samuel', 'Male', '2014-10-05', 'P6 North', 'Mrs. Lubega Justine', '+256 701 774 203', '2022-02-07', 'Active'],
      ['HMS/2026/013', 'Nakitende Ruth', 'Female', '2014-06-30', 'P6 North', 'Mr. Ssenyonga Paul', '+256 782 550 118', '2021-02-04', 'Active'],
      ['HMS/2026/014', 'Twinomujuni Isaac', 'Male', '2015-03-15', 'P5 East', 'Mrs. Kyomugisha Anne', '+256 775 301 944', '2022-02-09', 'Active'],
      ['HMS/2026/015', 'Namazzi Peace', 'Female', '2015-09-22', 'P5 East', 'Mr. Wasswa George', '+256 703 812 507', '2023-02-06', 'Active'],
      ['HMS/2026/016', 'Kaggwa Solomon', 'Male', '2015-01-09', 'P5 East', 'Mrs. Kaggwa Proscovia', '+256 772 119 685', '2022-02-14', 'Inactive'],
    ];

    for (const st of studentSeeds) {
      const classId = classMap.get(st[4])!;
      insertStudent.run(st[0], st[1], st[2], st[3], classId, st[5], st[6], st[7], st[8]);
    }

    const studentMap = new Map<string, number>();
    const allStudents = db.prepare('SELECT id, admission_number FROM students').all() as Array<{
      id: number;
      admission_number: string;
    }>;
    for (const s of allStudents) {
      studentMap.set(s.admission_number, s.id);
    }

    // 4. Seed Finance Payments (Term 2 2026)
    const insertPayment = db.prepare(
      `INSERT INTO finance_payments (receipt_number, student_id, term_year, amount_paid, payment_method, payment_date, recorded_by, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const paymentSeeds: Array<[string, string, string, number, string, string, string, string]> = [
      ['RCT-2026-1001', 'HMS/2026/001', 'Term 2 2026', 550000, 'Bank Deposit', '2026-05-18', 'Ms. Namukasa Esther', 'Full term tuition cleared via Stanbic'],
      ['RCT-2026-1002', 'HMS/2026/002', 'Term 2 2026', 350000, 'Mobile Money', '2026-05-19', 'Ms. Namukasa Esther', 'MTN MoMo installment 1'],
      ['RCT-2026-1003', 'HMS/2026/002', 'Term 2 2026', 200000, 'Mobile Money', '2026-06-02', 'Ms. Namukasa Esther', 'MTN MoMo balance completion'],
      ['RCT-2026-1004', 'HMS/2026/003', 'Term 2 2026', 400000, 'Cash', '2026-05-20', 'Ms. Namukasa Esther', 'Part payment at Bursar office'],
      ['RCT-2026-1005', 'HMS/2026/004', 'Term 2 2026', 550000, 'Bank Deposit', '2026-05-21', 'Ms. Namukasa Esther', 'Centenary Bank slip #4481'],
      ['RCT-2026-1006', 'HMS/2026/005', 'Term 2 2026', 300000, 'Mobile Money', '2026-05-25', 'Ms. Namukasa Esther', 'Airtel Money partial tuition'],
      ['RCT-2026-1007', 'HMS/2026/006', 'Term 2 2026', 550000, 'Bank Deposit', '2026-05-18', 'Ms. Namukasa Esther', 'Full P7 tuition paid'],
      ['RCT-2026-1008', 'HMS/2026/007', 'Term 2 2026', 250000, 'Cash', '2026-05-27', 'Ms. Namukasa Esther', 'First installment'],
      ['RCT-2026-1009', 'HMS/2026/008', 'Term 2 2026', 550000, 'Mobile Money', '2026-05-29', 'Ms. Namukasa Esther', 'Full term tuition cleared'],
      ['RCT-2026-1010', 'HMS/2026/009', 'Term 2 2026', 450000, 'Cash', '2026-06-01', 'Ms. Namukasa Esther', 'Balance UGX 100,000 pledged mid-term'],
      ['RCT-2026-1011', 'HMS/2026/010', 'Term 2 2026', 550000, 'Bank Deposit', '2026-06-03', 'Ms. Namukasa Esther', 'Dfcu Bank school fees'],
      ['RCT-2026-1012', 'HMS/2026/011', 'Term 2 2026', 480000, 'Mobile Money', '2026-05-22', 'Ms. Namukasa Esther', 'P6 full tuition cleared'],
      ['RCT-2026-1013', 'HMS/2026/012', 'Term 2 2026', 300000, 'Cash', '2026-05-26', 'Ms. Namukasa Esther', 'Installment 1'],
      ['RCT-2026-1014', 'HMS/2026/013', 'Term 2 2026', 480000, 'Bank Deposit', '2026-06-04', 'Ms. Namukasa Esther', 'Cleared P6 tuition'],
      ['RCT-2026-1015', 'HMS/2026/014', 'Term 2 2026', 450000, 'Mobile Money', '2026-05-24', 'Ms. Namukasa Esther', 'P5 tuition cleared'],
      ['RCT-2026-1016', 'HMS/2026/015', 'Term 2 2026', 250000, 'Cash', '2026-06-05', 'Ms. Namukasa Esther', 'Part payment'],
    ];

    for (const p of paymentSeeds) {
      const studentId = studentMap.get(p[1])!;
      insertPayment.run(p[0], studentId, p[2], p[3], p[4], p[5], p[6], p[7]);
    }

    for (const s of allStudents) {
      recalculateStudentBalance(db, s.id);
    }

    // 5. Seed Expenses
    const insertExpense = db.prepare(
      `INSERT INTO expenses (expense_code, title, category, amount, expense_date, approved_by, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const expenseSeeds: Array<[string, string, string, number, string, string, string]> = [
      ['EXP-2026-001', 'May Staff Monthly Payroll', 'Salaries', 2100000, '2026-05-30', 'Mr. Ssemakula David', 'Advance payroll disbursement batch'],
      ['EXP-2026-002', 'Posho, Beans & Cooking Oil (Term 2)', 'Food & Kitchen', 1250000, '2026-05-15', 'Mr. Ssemakula David', '12 bags maize flour, 6 bags beans'],
      ['EXP-2026-003', 'UMEME Power & NWSC Water Bills', 'Utilities', 420000, '2026-05-22', 'Ms. Namukasa Esther', 'Campus electricity & piped water'],
      ['EXP-2026-004', 'UNEB Mock Papers, Chalk & Reams', 'Stationery', 360000, '2026-05-28', 'Mr. Ssemakula David', 'P7 mock sets & 15 cartons A4 paper'],
      ['EXP-2026-005', 'Classroom Desks & Roof Gutter Repair', 'Maintenance', 285000, '2026-06-02', 'Mr. Ssemakula David', 'P6 North carpentry maintenance'],
      ['EXP-2026-006', 'Firewood & Kitchen Charcoal Supply', 'Food & Kitchen', 310000, '2026-06-06', 'Ms. Namukasa Esther', 'Monthly kitchen fuel delivery'],
    ];
    for (const e of expenseSeeds) {
      insertExpense.run(...e);
    }

    // 6. Seed Academic Marks (All 10 P7 candidates + P5/P6 sample marks)
    const insertMark = db.prepare(
      `INSERT INTO academic_marks (
         student_id, term_year, exam_name,
         mid_english, mid_math, mid_science, mid_sst,
         end_english, end_math, end_science, end_sst,
         mid_term_saved, end_term_saved,
         english_score, math_score, science_score, sst_score,
         english_grade, math_grade, science_grade, sst_grade,
         total_marks, aggregate_score, division, recorded_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const marksSeeds: Array<[string, string, string, number, number, number, number, string]> = [
      // P7 Blue
      ['HMS/2026/001', 'Term 2 2026', 'PLE Mock 1', 92, 95, 91, 88, 'Mrs. Nakato Grace'], // Agg 5, Div 1
      ['HMS/2026/002', 'Term 2 2026', 'PLE Mock 1', 86, 84, 90, 82, 'Mrs. Nakato Grace'], // Agg 7, Div 1
      ['HMS/2026/003', 'Term 2 2026', 'PLE Mock 1', 78, 82, 75, 80, 'Mrs. Nakato Grace'], // Agg 10, Div 1
      ['HMS/2026/004', 'Term 2 2026', 'PLE Mock 1', 74, 68, 72, 76, 'Mrs. Nakato Grace'], // Agg 13, Div 2
      ['HMS/2026/005', 'Term 2 2026', 'PLE Mock 1', 64, 58, 66, 61, 'Mrs. Nakato Grace'], // Agg 17, Div 2
      // P7 Red
      ['HMS/2026/006', 'Term 2 2026', 'PLE Mock 1', 91, 89, 85, 90, 'Mr. Okello Patrick'], // Agg 6, Div 1
      ['HMS/2026/007', 'Term 2 2026', 'PLE Mock 1', 68, 74, 71, 65, 'Mr. Okello Patrick'], // Agg 14, Div 2
      ['HMS/2026/008', 'Term 2 2026', 'PLE Mock 1', 81, 77, 83, 79, 'Mr. Okello Patrick'], // Agg 10, Div 1
      ['HMS/2026/009', 'Term 2 2026', 'PLE Mock 1', 52, 48, 56, 54, 'Mr. Okello Patrick'], // Agg 24, Div 3
      ['HMS/2026/010', 'Term 2 2026', 'PLE Mock 1', 62, 65, 59, 68, 'Mr. Okello Patrick'], // Agg 17, Div 2
      // P6 North & P5 East
      ['HMS/2026/011', 'Term 2 2026', 'Mid-Term Exam', 85, 80, 88, 82, 'Ms. Tumusiime Sarah'],
      ['HMS/2026/012', 'Term 2 2026', 'Mid-Term Exam', 72, 76, 70, 69, 'Ms. Tumusiime Sarah'],
      ['HMS/2026/013', 'Term 2 2026', 'Mid-Term Exam', 88, 91, 84, 86, 'Ms. Tumusiime Sarah'],
      ['HMS/2026/014', 'Term 2 2026', 'Mid-Term Exam', 79, 84, 75, 77, 'Mr. Mugisha Brian'],
      ['HMS/2026/015', 'Term 2 2026', 'Mid-Term Exam', 67, 71, 65, 70, 'Mr. Mugisha Brian'],
    ];

    for (const m of marksSeeds) {
      const studentId = studentMap.get(m[0])!;
      const res = calculatePleResults(m[3], m[4], m[5], m[6]);
      const midE = Math.min(40, Math.round(m[3] * 0.4));
      const midM = Math.min(40, Math.round(m[4] * 0.4));
      const midS = Math.min(40, Math.round(m[5] * 0.4));
      const midO = Math.min(40, Math.round(m[6] * 0.4));
      insertMark.run(
        studentId,
        m[1],
        m[2],
        midE,
        midM,
        midS,
        midO,
        Math.max(0, m[3] - midE),
        Math.max(0, m[4] - midM),
        Math.max(0, m[5] - midS),
        Math.max(0, m[6] - midO),
        m[3],
        m[4],
        m[5],
        m[6],
        res.english_grade,
        res.math_grade,
        res.science_grade,
        res.sst_grade,
        res.total_marks,
        res.aggregate_score,
        res.division,
        m[7]
      );
    }

    // 7. Seed Initial Audit Log Entries
    recordActivityLog(db, {
      user_id: null,
      username: 'system',
      user_role: 'system',
      action: 'DATABASE_SEEDED',
      module: 'system',
      details: 'Initialized HANNA SMS database with 11 classes, 7 staff, 16 students, 16 fee receipts, 6 expenses, and 15 exam records.',
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function ensureChatReady(db: DatabaseSync): void {
  const msgCount = (db.prepare('SELECT COUNT(*) AS count FROM chat_messages').get() as { count: number }).count;
  if (msgCount === 0) {
    const insertMsg = db.prepare(
      `INSERT INTO chat_messages (room_id, sender_type, sender_user_id, sender_name, sender_role, sender_phone, student_ref, message)
       VALUES (?, ?, NULL, ?, ?, '', '', ?)`
    );
    insertMsg.run(
      'parents-desk',
      'staff',
      'Mr. Ssemakula David',
      'Headteacher',
      'As-salamu alaykum Parents & Guardians! Welcome to the Hanna Islamic Primary School Live Help Desk. Admissions for 2027 (Nursery, Tahfiz to P.7 — Day & Boarding) are open. Ask any question here.'
    );
    insertMsg.run(
      'bursar-fees',
      'staff',
      'Ms. Namukasa Esther',
      'Bursar',
      'Welcome to the Fees & Admissions Support channel. Day Tuition starts at UGX 100,000 (Nursery) and Boarding from UGX 400,000, with no exam, test, or development fees. Share your receipt reference if you need balance verification.'
    );
    insertMsg.run(
      'staff-lounge',
      'staff',
      'Mr. Ssemakula David',
      'Headteacher',
      'Staff Lounge active: Teachers and Bursar can coordinate daily roll calls, 40%/60% report cards, and parent desk inquiries in real time.'
    );
  }

  // Ensure existing staff accounts receive the 'chat' permission once
  const existingUsers = db
    .prepare('SELECT id, permissions FROM users WHERE permissions IS NOT NULL')
    .all() as Array<{ id: number; permissions: string }>;
  const updUser = db.prepare('UPDATE users SET permissions = ? WHERE id = ?');
  for (const u of existingUsers) {
    try {
      const parsed = JSON.parse(u.permissions) as unknown;
      if (Array.isArray(parsed) && !parsed.includes('chat') && !parsed.includes('_chat_removed')) {
        parsed.push('chat');
        updUser.run(JSON.stringify(parsed), u.id);
      }
    } catch {
      // ignore malformed JSON
    }
  }
}


function get2027FeesForClassName(className: string): { day: number; boarding: number } {
  const norm = className.trim().toLowerCase();
  if (norm.includes('baby') || norm.includes('middle') || norm.includes('top') || norm.includes('nursery')) {
    return { day: 100000, boarding: 400000 };
  }
  if (norm === 'p1' || norm === 'p2' || norm === 'p3' || norm === 'p.1' || norm === 'p.2' || norm === 'p.3') {
    return { day: 120000, boarding: 400000 };
  }
  if (norm === 'p4' || norm === 'p5' || norm === 'p6' || norm === 'p.4' || norm === 'p.5' || norm === 'p.6') {
    return { day: 150000, boarding: 400000 };
  }
  if (norm === 'p7' || norm === 'p.7') {
    return { day: 180000, boarding: 450000 };
  }
  if (norm.includes('tahfiz')) {
    return { day: 150000, boarding: 400000 };
  }
  return { day: 150000, boarding: 400000 };
}

function ensure2027FeesStructure(db: DatabaseSync): void {
  const has2027 = db.prepare("SELECT 1 FROM academic_years WHERE year_name = '2027'").get();
  if (has2027) {
    return;
  }

  db.exec('BEGIN');
  try {
    // Activate 2027 Academic Year & Terms
    db.exec("UPDATE academic_years SET status = 'Inactive'");
    db.prepare("INSERT OR IGNORE INTO academic_years (year_name, status) VALUES ('2027', 'Active')").run();
    db.exec("UPDATE academic_years SET status = 'Active' WHERE year_name = '2027'");

    db.exec("UPDATE school_terms SET status = 'Inactive'");
    const insertTerm = db.prepare(
      'INSERT OR IGNORE INTO school_terms (term_name, academic_year, start_date, end_date, status) VALUES (?, ?, ?, ?, ?)'
    );
    insertTerm.run('Term 1', '2027', '2027-02-01', '2027-05-07', 'Active');
    insertTerm.run('Term 2', '2027', '2027-05-24', '2027-08-27', 'Inactive');
    insertTerm.run('Term 3', '2027', '2027-09-13', '2027-12-03', 'Inactive');
    db.exec("UPDATE school_terms SET status = 'Active' WHERE term_name = 'Term 1' AND academic_year = '2027'");

    // Ensure Tahfiz stream exists
    db.prepare(
      "INSERT OR IGNORE INTO classes (class_name, stream, class_teacher_id, termly_tuition_fee, boarding_tuition_fee) VALUES ('Tahfiz', 'Quran', NULL, 150000, 400000)"
    ).run();

    // Update all classes to official 2027 Day & Boarding tuition
    const allClasses = db.prepare('SELECT id, class_name FROM classes').all() as Array<{
      id: number;
      class_name: string;
    }>;
    const updClass = db.prepare('UPDATE classes SET termly_tuition_fee = ?, boarding_tuition_fee = ? WHERE id = ?');
    for (const c of allClasses) {
      const fees = get2027FeesForClassName(c.class_name);
      updClass.run(fees.day, fees.boarding, c.id);
    }

    // Replace legacy fee categories with clean 2027 fee structure categories
    db.exec('DELETE FROM fee_structures');
    db.exec('DELETE FROM fee_categories');

    const insertCat = db.prepare(
      'INSERT INTO fee_categories (name, description, default_amount, status) VALUES (?, ?, ?, ?)'
    );
    insertCat.run('Day Section Tuition', 'Nursery 100k, P.1-3 120k, P.4-6 150k, P.7 180k (No exam/test/development fees)', 120000, 'Active');
    insertCat.run('Boarding Section Tuition', 'Nursery-P.6 & Tahfiz 400k, P.7 450k (No development fees)', 400000, 'Active');
    insertCat.run('Lunch Fee', 'Optional Day Section lunch fee (UGX 80,000)', 80000, 'Active');
    insertCat.run('Uniform Fee', 'Official school uniform set (UGX 50,000)', 50000, 'Active');
    insertCat.run('Admission Fee', 'New learner registration & admission fee (UGX 20,000)', 20000, 'Active');

    const dayCat = db.prepare("SELECT id FROM fee_categories WHERE name = 'Day Section Tuition'").get() as { id: number } | undefined;
    const boardingCat = db.prepare("SELECT id FROM fee_categories WHERE name = 'Boarding Section Tuition'").get() as { id: number } | undefined;

    const insertFs = db.prepare(
      "INSERT OR IGNORE INTO fee_structures (class_id, fee_category_id, term_year, amount) VALUES (?, ?, 'Term 1 2027', ?)"
    );
    const updatedClasses = db.prepare('SELECT id, termly_tuition_fee, boarding_tuition_fee FROM classes').all() as Array<{
      id: number;
      termly_tuition_fee: number;
      boarding_tuition_fee: number;
    }>;
    for (const cls of updatedClasses) {
      if (dayCat) insertFs.run(cls.id, dayCat.id, cls.termly_tuition_fee);
      if (boardingCat) insertFs.run(cls.id, boardingCat.id, cls.boarding_tuition_fee);
    }

    // Recalculate active student balances against updated 2027 fees
    const students = db.prepare('SELECT id FROM students').all() as Array<{ id: number }>;
    for (const s of students) {
      recalculateStudentBalance(db, s.id);
    }

    recordActivityLog(db, {
      user_id: null,
      username: 'system',
      user_role: 'system',
      action: 'FEES_2027_MIGRATION',
      module: 'finance',
      details: 'Applied Academic Year 2027 Day & Boarding Fees Structure (Nursery-P7 & Tahfiz; zero exam/test/development fees).',
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function seedWebsiteMediaIfEmpty(db: DatabaseSync): void {
  const insert = db.prepare(
    `INSERT OR IGNORE INTO website_media
     (slot_key, folder, filename, default_url, file_url, title, caption, category, is_custom)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`
  );

  const defaults: Array<
    [string, 'root' | 'staff' | 'students', string, string, string, string, 'Campus' | 'Pupils' | 'Classrooms' | 'Sports & Masjid']
  > = [
    [
      'bg1',
      'root',
      'pupils_in_full_uniform_0815aa20.jpg',
      '/assets/aistudio/pupils_in_full_uniform_0815aa20.jpg',
      'Pupils in Official Green School Uniforms Outside Classroom Block',
      'Boys and girls lined up together on the green school lawn in crisp emerald-green uniforms, hijabs, and kufi caps in front of the main blue-roofed classroom wing.',
      'Pupils',
    ],
    [
      'pupils',
      'root',
      'pupils_reciting_quran_5654740c.jpg',
      '/assets/aistudio/pupils_reciting_quran_5654740c.jpg',
      'Pupils Holding & Reciting the Holy Quran',
      'Boys and girls in green uniforms gathered outdoors with open Qurans during guided Tahfiz recitation and Islamic moral instruction at school.',
      'Pupils',
    ],
    [
      'bg2',
      'root',
      'school_compound_dc2c45f0.jpg',
      '/assets/aistudio/school_compound_dc2c45f0.jpg',
      'Shaded Mango Tree & Blue-Roofed School Courtyard',
      'Lush green school compound centered around a large shady mango tree, framed by orange-walled, blue-roofed classroom blocks under clear blue skies.',
      'Campus',
    ],
    [
      'post',
      'root',
      'school_post_02a74ab0.jpg',
      '/assets/aistudio/school_post_02a74ab0.jpg',
      'Official School Signpost · Muhula Nampologoma Road',
      'Main school signpost displaying "Hanna Islamic Nursery & Pri. School — Mixed Day & Boarding, Butaleja District" and motto "With Kuran We Live" at the green school entrance.',
      'Campus',
    ],
    [
      'g1',
      'root',
      'a_pupil_on_a_compound_e8b2efc2.jpg',
      '/assets/aistudio/a_pupil_on_a_compound_e8b2efc2.jpg',
      'Primary Girl in Green Uniform & White Hijab on School Lawn',
      'A pupil in her emerald-green dress, white hijab, and school backpack standing on the bright green school grass with the blue-roofed classroom block behind her.',
      'Pupils',
    ],
    [
      'g2',
      'root',
      'IMG-20261212-WA0035_f5710f23.jpg',
      '/assets/aistudio/IMG-20261212-WA0035_f5710f23.jpg',
      'Primary Boys Cohort Outside Yellow Classroom Wing',
      'Two orderly rows of boys dressed in emerald-green shirts, dark navy trousers, and striped kufi caps standing on the grass outside their school classroom doorways.',
      'Classrooms',
    ],
    [
      'play',
      'root',
      'students_on_the_compound_96f33ffe.jpg',
      '/assets/aistudio/students_on_the_compound_96f33ffe.jpg',
      'Students Walking & Playing Across the Green School Field',
      'Students in emerald-green uniforms and hijabs enjoying break time across the spacious green school lawn beside the L-shaped blue-roofed classroom blocks.',
      'Sports & Masjid',
    ],
    ['mosque', 'root', 'mosque.svg', '/assets/images/mosque.svg', 'School Masjid & Quran Memorization Hall', 'Dedicated prayer and Tahfiz space nurturing spiritual values daily.', 'Sports & Masjid'],
    ['fees2027', 'root', 'fees_2027_poster.svg', '/assets/images/fees_2027_poster.svg', '2027 Official Fees Structure & Admissions Poster', 'Nursery, Tahfiz to P.7 Day & Boarding fee schedule — zero school requirements, exam, test, or development fees.', 'Campus'],
    ['logo', 'root', 'logo.png', '/assets/images/logo.png', 'Official School Crest', 'Hanna Islamic Primary School emblem with Quran stand, crescent, and motto ribbon.', 'Campus'],
    ['hanna', 'root', 'hanna.jpg', '/assets/images/hanna.jpg', 'Main Classroom Block Panorama', 'Full exterior view of the main teaching wing at Hanna Islamic Primary School.', 'Classrooms'],
    ['pup', 'root', 'pup.jpg', '/assets/images/pup.jpg', 'Primary Pupils Portrait', 'Pupils in clean school uniform ready for morning classes.', 'Pupils'],
    ['staff_avatar', 'staff', 'staff_avatar.svg', '/assets/images/staff/staff_avatar.svg', 'Staff Portraits Subfolder', 'Default directory avatar for teaching and bursar staff assets.', 'Campus'],
    ['student_avatar', 'students', 'student_avatar.svg', '/assets/images/students/student_avatar.svg', 'Students Passport Subfolder', 'Default directory avatar for registered pupil passport photos.', 'Pupils'],
  ];

  for (const [slotKey, folder, filename, url, title, caption, category] of defaults) {
    insert.run(slotKey, folder, filename, url, url, title, caption, category);
  }

  // Upgrade existing installations whose built-in slots still use legacy paths or legacy wording
  const upgradeBuiltInSlot = db.prepare(
    `UPDATE website_media
     SET filename = ?, default_url = ?, file_url = ?, title = ?, caption = ?, category = ?, updated_at = datetime('now')
     WHERE slot_key = ? AND is_custom = 0
       AND (
         default_url LIKE '/assets/images/%'
         OR title LIKE '%Campus%' OR title LIKE '%Institutional%' OR title LIKE '%Learner%'
         OR caption LIKE '%campus%' OR caption LIKE '%learner%'
       )`
  );
  const syncSlots = new Set(['bg1', 'pupils', 'bg2', 'post', 'g1', 'g2', 'play', 'mosque', 'logo', 'pup']);
  for (const [slotKey, , filename, url, title, caption, category] of defaults) {
    if (syncSlots.has(slotKey)) {
      upgradeBuiltInSlot.run(filename, url, url, title, caption, category, slotKey);
    }
  }
}
