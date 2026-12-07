export type UserRole = 'admin' | 'bursar' | 'teacher';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  assigned_class: string | null;
  status: 'Active' | 'Inactive';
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



