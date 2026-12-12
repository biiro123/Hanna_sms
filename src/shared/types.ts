export type UserRole = 'admin' | 'director' | 'bursar' | 'teacher';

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
  | 'chat'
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
    key: 'chat',
    label: 'Online Chat (Staff & Parents)',
    category: 'Reports & System',
    description: 'Participate in real-time school chat rooms with staff and parents',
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
  if (role === 'admin' || role === 'director') {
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
      'chat',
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
    'chat',
    'system_guide',
  ];
}

export function normalizePermissions(raw: unknown, role: UserRole): PermissionKey[] {
  const validSet = new Set<string>(ALL_PERMISSION_KEYS);
  if (Array.isArray(raw)) {
    const filtered = raw.filter((item): item is PermissionKey => typeof item === 'string' && validSet.has(item));
    if ((role === 'admin' || role === 'director') && !filtered.includes('users')) {
      filtered.push('users');
    }
    return Array.from(new Set(filtered));
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((item): item is PermissionKey => typeof item === 'string' && validSet.has(item));
        if ((role === 'admin' || role === 'director') && !filtered.includes('users')) {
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

export function isAdminOrDirector(user: Pick<AuthUser, 'role' | 'username' | 'full_name'> | null | undefined): boolean {
  if (!user) return false;
  const role = String(user.role || '').toLowerCase();
  const uname = String(user.username || '').toLowerCase();
  const fname = String(user.full_name || '').toLowerCase();
  return (
    role === 'admin' ||
    role === 'director' ||
    uname === 'director' ||
    fname.includes('director')
  );
}

export function canAccessRecycleBin(user: Pick<AuthUser, 'role' | 'username' | 'full_name'> | null | undefined): boolean {
  return isAdminOrDirector(user);
}

export function hasPermission(user: AuthUser | null | undefined, key: PermissionKey): boolean {
  if (!user) return false;
  if ((user.role === 'admin' || user.role === 'director') && key === 'users') return true;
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

export const HANNA_VILLAGE_ADDRESSES = [
  'Muhula',
  'Nampologoma',
  'Namunasa',
  'Doho',
  'Nabiganda',
  'Kyauni',
  'Katwe',
] as const;

export const SCHOOL_MOMO_RECEIVER_NUMBER = '+256706280591';
export const SCHOOL_MOMO_RECEIVER_LOCAL = '0706 280 591';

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
  nin?: string;
  address?: string;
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
  boarding_tuition_fee: number;
  student_count: number;
}

export interface Student {
  id: number;
  admission_number: string;
  lin?: string;
  id_issued_year?: number;
  id_valid_until_year?: number;
  full_name: string;
  gender: 'Male' | 'Female';
  date_of_birth: string;
  class_id: number;
  class_label: string;
  section_type?: 'Day' | 'Boarding';
  include_lunch?: number | boolean;
  include_uniform?: number | boolean;
  include_admission?: number | boolean;
  guardian_name: string;
  guardian_phone: string;
  address?: string;
  admission_date: string;
  passport_photo: string | null;
  fee_balance: number;
  total_paid: number;
  termly_fee: number;
  custom_fee?: number | null;
  arrears_balance?: number;
  current_term_fee?: number;
  fee_notes?: string;
  status: 'Active' | 'Inactive';
}

export function computeStudentIdValidity(
  classLabelOrName: string,
  issuedYearInput?: number | string | null
): { issuedYear: number; validUntilYear: number; label: string } {
  const currentYear = new Date().getFullYear();
  const parsedIssued = Number(issuedYearInput);
  const issuedYear =
    Number.isInteger(parsedIssued) && parsedIssued >= 2000 && parsedIssued <= 2100 ? parsedIssued : currentYear;

  const norm = String(classLabelOrName || '').trim().toUpperCase().replace(/\./g, '');
  let remainingYears = 3;
  if (norm.includes('BABY')) remainingYears = 9;
  else if (norm.includes('MIDDLE')) remainingYears = 8;
  else if (norm.includes('TOP')) remainingYears = 7;
  else if (/\bP1\b|^P1/.test(norm)) remainingYears = 6;
  else if (/\bP2\b|^P2/.test(norm)) remainingYears = 5;
  else if (/\bP3\b|^P3/.test(norm)) remainingYears = 4;
  else if (/\bP4\b|^P4/.test(norm)) remainingYears = 3;
  else if (/\bP5\b|^P5/.test(norm)) remainingYears = 2;
  else if (/\bP6\b|^P6/.test(norm)) remainingYears = 1;
  else if (/\bP7\b|^P7/.test(norm)) remainingYears = 0;
  else if (norm.includes('TAHFIZ')) remainingYears = 3;

  const validUntilYear = issuedYear + remainingYears;
  return {
    issuedYear,
    validUntilYear,
    label: `Valid up to P.7 (${validUntilYear})`,
  };
}

export type PaymentCategory =
  | 'Tuition Fees'
  | 'Registration / Admission Fee'
  | 'Lunch Fee'
  | 'Uniform Fee'
  | 'Tests & Exams'
  | 'Other School Income';

export interface PaymentAccountMeta {
  category: PaymentCategory;
  accountName: string;
  defaultAmount?: number;
  affectsFeeBalance: boolean;
  description: string;
}

export const PAYMENT_ACCOUNT_META: PaymentAccountMeta[] = [
  {
    category: 'Tuition Fees',
    accountName: 'School Fees Account',
    affectsFeeBalance: true,
    description: 'Day & Boarding termly tuition fees (credits student fee balance)',
  },
  {
    category: 'Registration / Admission Fee',
    accountName: 'Registration & Admission Account',
    defaultAmount: 20000,
    affectsFeeBalance: true,
    description: 'New learner registration & admission fee (UGX 20,000)',
  },
  {
    category: 'Lunch Fee',
    accountName: 'Lunch & Feeding Account',
    defaultAmount: 80000,
    affectsFeeBalance: true,
    description: 'Day Section school lunch & meals fee (UGX 80,000)',
  },
  {
    category: 'Uniform Fee',
    accountName: 'Uniforms Account',
    defaultAmount: 50000,
    affectsFeeBalance: true,
    description: 'Official school uniform set fee (UGX 50,000)',
  },
  {
    category: 'Tests & Exams',
    accountName: 'Tests & Examinations Account',
    affectsFeeBalance: false,
    description: 'Assessment, test, and mock examination collections (separate account)',
  },
  {
    category: 'Other School Income',
    accountName: 'Other Bursary Income Account',
    affectsFeeBalance: false,
    description: 'Miscellaneous bursary receipts (counted separately from tuition)',
  },
];

export const FEE_BALANCE_CATEGORIES: PaymentCategory[] = PAYMENT_ACCOUNT_META
  .filter((m) => m.affectsFeeBalance)
  .map((m) => m.category);

export function getAccountNameForCategory(category: string | undefined | null): string {
  const matched = PAYMENT_ACCOUNT_META.find((m) => m.category === category);
  return matched ? matched.accountName : 'School Fees Account';
}

export interface FinancePayment {
  id: number;
  receipt_number: string;
  student_id: number;
  student_name: string;
  admission_number: string;
  class_label: string;
  term_year: string;
  payment_category?: PaymentCategory;
  account_name?: string;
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

export interface DashboardRevenueCategoryItem {
  category: PaymentCategory;
  account_name: string;
  tx_count: number;
  total: number;
  affects_fee_balance: boolean;
}

export interface FinanceLedgerSummary {
  total_collected: number;
  total_fee_account_collected: number;
  total_expected_fees: number;
  total_outstanding_fees: number;
  receipt_count: number;
  by_category: DashboardRevenueCategoryItem[];
}

export interface DashboardSummary {
  total_active_students: number;
  total_staff: number;
  total_fees_collected: number | null;
  total_expected_fees: number | null;
  total_outstanding_fees: number | null;
  grand_total_revenue: number | null;
  revenue_by_category: DashboardRevenueCategoryItem[];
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

export const FEES_2027 = {
  LUNCH_FEE: 80000,
  UNIFORM_FEE: 50000,
  ADMISSION_FEE: 20000,
  DAY_NURSERY: 100000,
  DAY_P1_P3: 120000,
  DAY_P4_P6: 150000,
  DAY_P7: 180000,
  DAY_TAHFIZ: 150000,
  BOARDING_NURSERY_P6: 400000,
  BOARDING_P7: 450000,
  BOARDING_TAHFIZ: 400000,
} as const;

export interface PublicClassOption {
  id: number;
  class_name: string;
  stream: string;
  full_label: string;
  termly_tuition_fee: number;
  boarding_tuition_fee: number;
}

export interface WebsiteMediaItem {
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
  updated_at: string;
}

export interface PublicSchoolInfo {
  school: {
    name: string;
    motto: string;
    po_box: string;
    location: string;
    email: string;
    phone: string;
    tiktok: string;
    active_term: string;
    admission_fee_minimum: number;
  };
  stats: {
    active_students: number;
    staff_count: number;
    classes_count: number;
    ple_div1_count: number;
  };
  classes: PublicClassOption[];
  media?: WebsiteMediaItem[];
}

export interface OnlinePaymentNotificationInfo {
  receiver_number: string;
  guardian_phone: string;
  sms_message: string;
  sms_dispatched: boolean;
  system_notified: boolean;
  payment_type: 'Admission & Tuition' | 'School Fees';
  transaction_ref: string;
}

export interface PublicAdmissionResult {
  message: string;
  student: Student;
  payment: FinancePayment | null;
  payments?: FinancePayment[];
  totals: {
    termlyFee: number;
    totalPaid: number;
    balance: number;
  };
  notification?: OnlinePaymentNotificationInfo;
}

export interface PublicStudentLookupItem {
  id: number;
  admission_number: string;
  full_name: string;
  class_label: string;
  section_type: 'Day' | 'Boarding';
  guardian_name: string;
  guardian_phone_masked: string;
  termly_fee: number;
  total_paid: number;
  fee_balance: number;
}

export interface PublicFeePaymentResult {
  message: string;
  student: Student;
  payment: FinancePayment;
  totals: {
    termlyFee: number;
    totalPaid: number;
    balance: number;
  };
  notification: OnlinePaymentNotificationInfo;
}

export interface TermRolloverRecord {
  id: number;
  term_year: string;
  rolled_students: number;
  total_arrears_carried: number;
  total_new_fees_demanded: number;
  executed_by: string;
  created_at: string;
}

export type ChatRoomId = 'parents-desk' | 'bursar-fees' | 'staff-lounge';

export interface ChatMessage {
  id: number;
  room_id: ChatRoomId;
  sender_type: 'staff' | 'parent';
  sender_user_id: number | null;
  sender_name: string;
  sender_role: string;
  sender_phone?: string;
  student_ref?: string;
  message: string;
  created_at: string;
}

export interface ChatPresenceUser {
  clientId: string;
  senderType: 'staff' | 'parent';
  name: string;
  role: string;
  roomId: ChatRoomId;
}

export interface TransactionNotification {
  id: number;
  title: string;
  message: string;
  category: string;
  entity_type: string;
  target_id: string;
  actor_name: string;
  is_read: boolean;
  created_at: string;
}

export type RecycleBinEntityType =
  | 'student'
  | 'staff'
  | 'class'
  | 'payment'
  | 'expense'
  | 'staff_payment'
  | 'academic_mark'
  | 'subject'
  | 'subject_assignment'
  | 'user'
  | 'website_media'
  | 'fee_category'
  | 'school_term'
  | 'fee_structure';

export interface RecycleBinItem {
  id: number;
  entity_type: RecycleBinEntityType;
  entity_id: number;
  display_name: string;
  summary: string;
  deleted_by: string;
  deleted_by_role: string;
  deleted_at: string;
}
