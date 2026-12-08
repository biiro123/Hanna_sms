export type UserRole = 'admin' | 'bursar' | 'teacher';

export type PermissionKey =
  | 'dashboard_finance'
  | 'staff'
  | 'classes'
  | 'students'
  | 'finance'
  | 'expenses'
  | 'reports_finance'
  | 'reports_students'
  | 'academics'
  | 'report_cards'
  | 'attendance_teachers'
  | 'attendance_students'
  | 'staff_payments'
  | 'system_guide'
  | 'users';

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  category: 'Dashboard & Finance' | 'School Operations' | 'Academics & Attendance' | 'Reports & System';
  description: string;
}

export const PERMISSION_METADATA: PermissionMeta[] = [
  {
    key: 'dashboard_finance',
    label: 'Dashboard Finance Totals & Ledger',
    category: 'Dashboard & Finance',
    description: 'View Fee Collections, Expenses, Net Balance & Recent Receipts on Dashboard',
  },
  {
    key: 'finance',
    label: 'Tuition & Fee Collection',
    category: 'Dashboard & Finance',
    description: 'Academic year, fee setup, collect tuition payments, payment list & debtors',
  },
  {
    key: 'expenses',
    label: 'School Expenses',
    category: 'Dashboard & Finance',
    description: 'Record & manage school expenses and daily/term/annual expense reports',
  },
  {
    key: 'staff_payments',
    label: 'Staff Payments & Salary Demands',
    category: 'Dashboard & Finance',
    description: 'Pay staff salaries/allowances, track demands & print staff payment receipts',
  },
  {
    key: 'reports_finance',
    label: 'Finance Reports',
    category: 'Dashboard & Finance',
    description: 'Daily collection, term/annual reports, student statements, profit & loss',
  },
  {
    key: 'students',
    label: 'Students (Register & Manage)',
    category: 'School Operations',
    description: 'Register students, update records, view profiles & print Student ID Cards',
  },
  {
    key: 'staff',
    label: 'Staff Directory',
    category: 'School Operations',
    description: 'View staff profiles, qualifications & Staff ID Cards',
  },
  {
    key: 'classes',
    label: 'Classes & Class Lists',
    category: 'School Operations',
    description: 'Manage class streams and view printable class rosters',
  },
  {
    key: 'academics',
    label: 'Academics & Marks',
    category: 'Academics & Attendance',
    description: 'Subjects, mark entry, mark lists (P7 & Others), promote students & export',
  },
  {
    key: 'report_cards',
    label: 'End-of-Term Report Cards (40/60)',
    category: 'Academics & Attendance',
    description: 'Edit 40% Mid / 60% End marks, teacher remarks & export PDF report cards',
  },
  {
    key: 'attendance_teachers',
    label: 'Teachers Attendance (Auto Time)',
    category: 'Academics & Attendance',
    description: 'Clock arrival & departure times automatically and view staff register',
  },
  {
    key: 'attendance_students',
    label: 'Students Class Attendance',
    category: 'Academics & Attendance',
    description: 'Mark daily pupil roll call by class (Present, Absent, Late, Excused)',
  },
  {
    key: 'reports_students',
    label: 'Student List Report',
    category: 'Reports & System',
    description: 'Filter and export printable enrolled student lists',
  },
  {
    key: 'system_guide',
    label: 'System Guide & PDF',
    category: 'Reports & System',
    description: 'Access the sidebar System Guide, full PDF manual & offline bundle',
  },
  {
    key: 'users',
    label: 'Users & Audit Logs',
    category: 'Reports & System',
    description: 'Create staff logins, assign module permissions & view security audit logs',
  },
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_METADATA.map((p) => p.key);

export function getDefaultPermissionsForRole(role: UserRole): PermissionKey[] {
  if (role === 'admin') {
    return [...ALL_PERMISSION_KEYS];
  }
  if (role === 'bursar') {
    return [
      'dashboard_finance',
      'staff',
      'classes',
      'students',
      'finance',
      'expenses',
      'reports_finance',
      'reports_students',
      'report_cards',
      'attendance_teachers',
      'staff_payments',
      'system_guide',
    ];
  }
  return [
    'staff',
    'classes',
    'students',
    'reports_students',
    'academics',
    'report_cards',
    'attendance_teachers',
    'attendance_students',
    'system_guide',
  ];
}

export function normalizePermissions(raw: unknown, role: UserRole): PermissionKey[] {
  const validSet = new Set<string>(ALL_PERMISSION_KEYS);
  if (Array.isArray(raw)) {
    const filtered = raw.filter((item): item is PermissionKey => typeof item === 'string' && validSet.has(item));
    if (role === 'admin' && !filtered.includes('users')) {
      filtered.push('users');
    }
    return Array.from(new Set(filtered));
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((item): item is PermissionKey => typeof item === 'string' && validSet.has(item));
        if (role === 'admin' && !filtered.includes('users')) {
          filtered.push('users');
        }
        return Array.from(new Set(filtered));
      }
    } catch {
      // fallback to default preset
    }
  }
  return getDefaultPermissionsForRole(role);
}

export function hasPermission(user: AuthUser | null | undefined, key: PermissionKey): boolean {
  if (!user) return false;
  if (user.role === 'admin' && key === 'users') return true;
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes(key);
  }
  return getDefaultPermissionsForRole(user.role).includes(key);
}

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  assigned_class: string | null;
  status: 'Active' | 'Inactive';
  permissions?: PermissionKey[];
}

export interface StaffMember {
  id: number;
  staff_id: string;
  full_name: string;
  role: 'Teacher' | 'Bursar' | 'Administrator' | 'Support Staff';
  assigned_class_subjects: string;
  qualification: string;
  qualification_pdf: string | null;
  passport_photo: string | null;
  phone_number: string;
  email: string;
  monthly_salary: number | null;
  status: 'Active' | 'Inactive';
  created_at: string;
}

export interface SchoolClass {
  id: number;
  class_name: string;
  stream: string;
  full_label: string;
  class_teacher_id: number | null;
  class_teacher_name: string | null;
  termly_tuition_fee: number;
  student_count: number;
}

export interface Student {
  id: number;
  admission_number: string;
  full_name: string;
  gender: 'Male' | 'Female';
  date_of_birth: string;
  class_id: number;
  class_label: string;
  guardian_name: string;
  guardian_phone: string;
  admission_date: string;
  passport_photo: string | null;
  fee_balance: number;
  total_paid: number;
  termly_fee: number;
  status: 'Active' | 'Inactive';
}

export interface FinancePayment {
  id: number;
  receipt_number: string;
  student_id: number;
  student_name: string;
  admission_number: string;
  class_label: string;
  term_year: string;
  amount_paid: number;
  payment_method: 'Cash' | 'Mobile Money' | 'Bank Deposit';
  payment_date: string;
  recorded_by: string;
  notes: string;
  student_balance?: number;
  termly_fee?: number;
  total_paid?: number;
}

export interface Expense {
  id: number;
  expense_code: string;
  title: string;
  category: 'Salaries' | 'Utilities' | 'Food & Kitchen' | 'Stationery' | 'Maintenance' | 'Other';
  amount: number;
  expense_date: string;
  approved_by: string;
  notes: string;
}

export interface AcademicMark {
  id: number;
  student_id: number;
  student_name: string;
  admission_number: string;
  class_label: string;
  term_year: string;
  exam_name: string;
  english_score: number;
  math_score: number;
  science_score: number;
  sst_score: number;
  english_grade: string;
  math_grade: string;
  science_grade: string;
  sst_grade: string;
  total_marks: number;
  aggregate_score: number;
  division: string;
  recorded_by: string;
  updated_at: string;
}

export interface ActivityLog {
  id: number;
  user_id: number | null;
  username: string;
  user_role: string;
  action: string;
  module: string;
  target_id: string | null;
  details: string;
  ip_address: string;
  created_at: string;
}

export interface DashboardSummary {
  total_active_students: number;
  total_staff: number;
  total_fees_collected: number | null;
  total_expenses: number | null;
  net_balance: number | null;
  p7_candidates_count: number;
  p7_div1_count: number;
  cleared_students_count: number;
  pending_students_count: number;
  recent_payments: FinancePayment[];
  recent_expenses: Expense[];
  top_p7_candidates: AcademicMark[];
  class_enrollment: Array<{ class_label: string; student_count: number; termly_tuition_fee: number }>;
}

export interface AcademicYear {
  id: number;
  year_name: string;
  status: 'Active' | 'Inactive';
  created_at: string;
}

export interface SchoolTerm {
  id: number;
  term_name: string;
  academic_year: string;
  start_date: string;
  end_date: string;
  status: 'Active' | 'Inactive';
}

export interface FeeCategory {
  id: number;
  name: string;
  description: string;
  default_amount: number;
  status: 'Active' | 'Inactive';
}

export interface FeeStructureItem {
  id: number;
  class_id: number;
  class_label: string;
  fee_category_id: number;
  category_name: string;
  term_year: string;
  amount: number;
}

export interface SubjectItem {
  id: number;
  code: string;
  name: string;
  is_ple_core: number;
  status: 'Active' | 'Inactive';
}

export interface SubjectAssignment {
  id: number;
  subject_id: number;
  subject_code: string;
  subject_name: string;
  class_id: number;
  class_label: string;
  staff_id: number | null;
  teacher_name: string | null;
}

export interface ReportCardSubjectRow {
  id?: number;
  subject_code: string;
  subject_name: string;
  is_ple_core: number;
  mid_term_score: number;
  end_term_score: number;
  total_score: number;
  grade: string;
  teacher_remark: string;
  teacher_initials: string;
  sort_order: number;
}

export interface StudentReportCard {
  id: number;
  student_id: number;
  term_year: string;
  class_teacher_comment: string;
  class_teacher_name: string;
  headteacher_comment: string;
  headteacher_name: string;
  next_term_begins: string;
  class_position: string;
  conduct: string;
  updated_by: string;
  updated_at: string;
}

export interface StudentReportCardResponse {
  student: Student;
  class_teacher_name: string | null;
  class_size: number;
  eligible_for_ple_grading: boolean;
  report_card: StudentReportCard;
  subjects: ReportCardSubjectRow[];
  summary: {
    total_marks: number;
    max_marks: number;
    average_score: number;
    aggregate_score: number | null;
    division: string | null;
  };
}

export interface StaffPayment {
  id: number;
  voucher_number: string;
  staff_id: number;
  staff_code: string;
  staff_name: string;
  staff_role: string;
  monthly_salary: number;
  payment_month: string;
  demanded_amount: number;
  amount_paid: number;
  balance_demanded: number;
  payment_method: 'Cash' | 'Mobile Money' | 'Bank Transfer';
  payment_date: string;
  paid_by: string;
  notes: string;
  created_at: string;
}

export interface StaffPaymentDemandSummary {
  staff_id: number;
  staff_code: string;
  full_name: string;
  role: string;
  phone_number: string;
  monthly_salary: number;
  total_demanded: number;
  total_paid: number;
  balance_demanded: number;
  status: 'Cleared' | 'Partial' | 'Unpaid';
}

export interface TeacherAttendanceRecord {
  id: number | null;
  staff_id: number;
  staff_code: string;
  full_name: string;
  role: string;
  assigned_class_subjects: string;
  attendance_date: string;
  arrival_time: string | null;
  departure_time: string | null;
  status: 'Present' | 'Late' | 'Half Day' | 'Absent' | 'Not Signed In';
  notes: string;
  recorded_by: string;
}

export interface StudentAttendanceRecord {
  id: number | null;
  student_id: number;
  admission_number: string;
  full_name: string;
  gender: 'Male' | 'Female';
  class_id: number;
  class_label: string;
  attendance_date: string;
  status: 'Present' | 'Absent' | 'Late' | 'Excused';
  marked_at: string | null;
  marked_by: string;
  remarks: string;
}



