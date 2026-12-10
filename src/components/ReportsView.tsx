import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx } from '../shared/grading.ts';
import {
  PAYMENT_ACCOUNT_META,
  getAccountNameForCategory,
  hasPermission,
  type AuthUser,
  type FinancePayment,
  type SchoolClass,
  type SchoolTerm,
  type Student,
} from '../shared/types.ts';
import { SchoolReportHeader } from './SchoolReportHeader.tsx';

export type ReportType =
  | 'daily'
  | 'term'
  | 'annual'
  | 'student-statement'
  | 'profit-loss'
  | 'outstanding'
  | 'student-list';

interface ReportsViewProps {
  user: AuthUser;
  initialReport?: ReportType;
}

interface DefaulterRow {
  id: number;
  admission_number: string;
  full_name: string;
  guardian_name: string;
  guardian_phone: string;
  class_label: string;
  termly_fee: number;
  total_paid: number;
  fee_balance: number;
}

interface FinancialStatement {
  total_income: number;
  total_expected_fees?: number;
  total_expenses: number;
  net_surplus: number;
  income_by_method: Array<{ payment_method: string; tx_count: number; total: number }>;
  income_by_category?: Array<{
    payment_category: string;
    account_name: string;
    tx_count: number;
    total: number;
  }>;
  income_by_class: Array<{ class_label: string; collected: number }>;
  expenses_by_category: Array<{ category: string; item_count: number; total: number }>;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  user,
  initialReport,
}) => {
  const canViewFinanceReports = hasPermission(user, 'reports_finance');
  const canViewStudentList = hasPermission(user, 'reports_students');
  const defaultReport: ReportType = canViewFinanceReports ? 'daily' : 'student-list';

  const resolveReport = useCallback(
    (req?: ReportType): ReportType => {
      if (!req) return defaultReport;
      if (!canViewFinanceReports && req !== 'student-list') {
        return canViewStudentList ? 'student-list' : 'daily';
      }
      if (req === 'student-list' && !canViewStudentList && canViewFinanceReports) {
        return 'daily';
      }
      return req;
    },
    [defaultReport, canViewFinanceReports, canViewStudentList]
  );

  const [activeReport, setActiveReport] = useState<ReportType>(() => resolveReport(initialReport));
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [terms, setTerms] = useState<SchoolTerm[]>([]);

  // Filters
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedTermYear, setSelectedTermYear] = useState('Term 1 2027');
  const [selectedYear, setSelectedYear] = useState('2027');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [balanceFilter, setBalanceFilter] = useState('pending');
  const [genderFilter, setGenderFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('Active');

  // Data states
  const [collectionRows, setCollectionRows] = useState<FinancePayment[]>([]);
  const [collectionTotal, setCollectionTotal] = useState(0);
  const [statementDetail, setStatementDetail] = useState<{
    student: Student;
    payments: FinancePayment[];
  } | null>(null);
  const [profitLoss, setProfitLoss] = useState<FinancialStatement | null>(null);
  const [defaulters, setDefaulters] = useState<DefaulterRow[]>([]);
  const [studentListRows, setStudentListRows] = useState<Student[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActiveReport(resolveReport(initialReport));
  }, [initialReport, resolveReport]);

  useEffect(() => {
    Promise.all([
      apiFetch<{ classes: SchoolClass[] }>('/api/classes'),
      apiFetch<{ students: Student[] }>('/api/students'),
      apiFetch<{ terms: SchoolTerm[] }>('/api/finance/terms'),
    ])
      .then(([clsRes, stuRes, termRes]) => {
        setClasses(clsRes.classes);
        setStudents(stuRes.students);
        setTerms(termRes.terms);
        if (stuRes.students.length > 0 && !selectedStudentId) {
          setSelectedStudentId(String(stuRes.students[0].id));
        }
      })
      .catch(() => {});
  }, [selectedStudentId]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      if ((activeReport === 'daily' || activeReport === 'term' || activeReport === 'annual') && canViewFinanceReports) {
        const params = new URLSearchParams({ mode: activeReport });
        if (activeReport === 'daily') params.set('date', selectedDate);
        else if (activeReport === 'term') params.set('term_year', selectedTermYear);
        else params.set('year', selectedYear);
        if (categoryFilter) params.set('payment_category', categoryFilter);

        const res = await apiFetch<{ rows: FinancePayment[]; total_collected: number }>(
          `/api/reports/finance-collection?${params.toString()}`
        );
        setCollectionRows(res.rows);
        setCollectionTotal(res.total_collected);
      } else if (activeReport === 'student-statement' && canViewFinanceReports) {
        if (selectedStudentId) {
          const res = await apiFetch<{ student: Student; payments: FinancePayment[] }>(
            `/api/students/${selectedStudentId}`
          );
          setStatementDetail(res);
        } else {
          setStatementDetail(null);
        }
      } else if (activeReport === 'profit-loss' && canViewFinanceReports) {
        const res = await apiFetch<FinancialStatement>('/api/reports/financial-statement');
        setProfitLoss(res);
      } else if (activeReport === 'outstanding' && canViewFinanceReports) {
        const params = new URLSearchParams();
        if (classFilter) params.set('class_id', classFilter);
        params.set('balance_status', balanceFilter);
        const res = await apiFetch<{ rows: DefaulterRow[] }>(`/api/reports/fee-defaulters?${params.toString()}`);
        setDefaulters(res.rows);
      } else if (activeReport === 'student-list' && canViewStudentList) {
        const params = new URLSearchParams();
        if (classFilter) params.set('class_id', classFilter);
        if (statusFilter) params.set('status', statusFilter);
        const res = await apiFetch<{ students: Student[] }>(`/api/students?${params.toString()}`);
        const filtered = genderFilter
          ? res.students.filter((s) => s.gender === genderFilter)
          : res.students;
        setStudentListRows(filtered);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load report.');
    } finally {
      setLoading(false);
    }
  }, [
    activeReport,
    canViewFinanceReports,
    canViewStudentList,
    selectedDate,
    selectedTermYear,
    selectedYear,
    categoryFilter,
    selectedStudentId,
    classFilter,
    balanceFilter,
    genderFilter,
    statusFilter,
  ]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const exportCurrentCsv = () => {
    let csv = '';
    let filename = 'hanna_sms_report.csv';

    if (activeReport === 'daily' || activeReport === 'term' || activeReport === 'annual') {
      filename = `hanna_sms_finance_${activeReport}.csv`;
      const header = 'Receipt No,Student Name,Class,Account / Category,Amount Paid,Payment Method,Date';
      const lines = collectionRows.map(
        (r) =>
          `${r.receipt_number},"${r.student_name}","${r.class_label}","${r.account_name || getAccountNameForCategory(r.payment_category)}",${r.amount_paid},"${r.payment_method}",${r.payment_date}`
      );
      csv = [header, ...lines, `,,,Total Collected,${collectionTotal},,`, ''].join('\n');
    } else if (activeReport === 'student-statement' && statementDetail) {
      filename = `hanna_sms_statement_${statementDetail.student.admission_number}.csv`;
      const header = 'Receipt No,Term/Year,Account / Category,Payment Method,Date,Amount Paid (UGX)';
      const lines = statementDetail.payments.map(
        (p) =>
          `${p.receipt_number},"${p.term_year}","${p.account_name || getAccountNameForCategory(p.payment_category)}","${p.payment_method}",${p.payment_date},${p.amount_paid}`
      );
      csv = [
        `Student,"${statementDetail.student.full_name} (${statementDetail.student.admission_number})"`,
        `Class,"${statementDetail.student.class_label}"`,
        `Termly Fee,${statementDetail.student.termly_fee}`,
        `Total Paid,${statementDetail.student.total_paid}`,
        `Balance Due,${statementDetail.student.fee_balance}`,
        '',
        header,
        ...lines,
      ].join('\n');
    } else if (activeReport === 'profit-loss' && profitLoss) {
      filename = 'hanna_sms_profit_and_loss.csv';
      const lines = [
        'Section,Item,Count,Amount (UGX)',
        `Expected Tuition & Fees,Active Students Assessed,,${profitLoss.total_expected_fees ?? 0}`,
        ...(profitLoss.income_by_category ?? []).map(
          (c) => `Income Account,${c.account_name} (${c.payment_category}),${c.tx_count},${c.total}`
        ),
        ...profitLoss.income_by_method.map((i) => `Income Channel,${i.payment_method},${i.tx_count},${i.total}`),
        ...profitLoss.expenses_by_category.map((e) => `Expense,${e.category},${e.item_count},${e.total}`),
        `Summary,Net Operating Surplus,,${profitLoss.net_surplus}`,
      ];
      csv = lines.join('\n');
    } else if (activeReport === 'outstanding') {
      filename = 'hanna_sms_outstanding_students.csv';
      const header = 'Admission No,Student Name,Class,Guardian,Phone,Termly Fee,Paid,Balance';
      const lines = defaulters.map(
        (r) =>
          `${r.admission_number},"${r.full_name}","${r.class_label}","${r.guardian_name}","${r.guardian_phone}",${r.termly_fee},${r.total_paid},${r.fee_balance}`
      );
      csv = [header, ...lines].join('\n');
    } else if (activeReport === 'student-list') {
      filename = 'hanna_sms_student_list.csv';
      const header = 'Admission No,Full Name,Gender,Class,Guardian,Phone,Status';
      const lines = studentListRows.map(
        (s) =>
          `${s.admission_number},"${s.full_name}",${s.gender},"${s.class_label}","${s.guardian_name}","${s.guardian_phone}",${s.status}`
      );
      csv = [header, ...lines].join('\n');
    }

    if (!csv) return;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const reportTitleMap: Record<ReportType, string> = {
    daily: 'Daily Finance Report',
    term: 'Term Finance Report',
    annual: 'Annual Finance Report',
    'student-statement': 'Student Financial Statement',
    'profit-loss': 'Profit & Loss Statement (UGX)',
    outstanding: 'Outstanding Students & Fee Defaulters',
    'student-list': 'Official Student List',
  };

  const termOptions =
    terms.length > 0
      ? terms.map((t) => `${t.term_name} ${t.academic_year}`)
      : [
          'Term 1 2027',
          'Term 2 2027',
          'Term 3 2027',
          'Term 1 2026',
          'Term 2 2026',
          'Term 3 2026',
        ];

  const periodDisplay =
    activeReport === 'daily'
      ? selectedDate
      : activeReport === 'term'
        ? selectedTermYear
        : selectedYear;

  const ExportButtons = () => (
    <div className="no-print flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center gap-1.5 rounded-md bg-[#16A34A] hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
      >
        <Printer className="w-3.5 h-3.5" />
        <span>Print Report</span>
      </button>
      <button
        type="button"
        onClick={exportCurrentCsv}
        className="inline-flex items-center gap-1.5 rounded-md bg-[#16A34A] hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Export Excel</span>
      </button>
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center gap-1.5 rounded-md bg-[#EF4444] hover:bg-red-600 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
      >
        <FileText className="w-3.5 h-3.5" />
        <span>Export PDF</span>
      </button>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Top Quick Report Switcher */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
          {canViewFinanceReports && (
            <>
              {(
                [
                  { id: 'daily', label: 'Daily Collection' },
                  { id: 'term', label: 'Term Report' },
                  { id: 'annual', label: 'Annual Report' },
                  { id: 'student-statement', label: 'Student Statement' },
                  { id: 'profit-loss', label: 'Profit & Loss' },
                  { id: 'outstanding', label: 'Outstanding Students' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveReport(t.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    activeReport === t.id ? 'bg-[#0B63CE] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </>
          )}
          {canViewStudentList && (
            <button
              type="button"
              onClick={() => setActiveReport('student-list')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                activeReport === 'student-list' ? 'bg-[#0B63CE] text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Student List
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {/* Printable Institutional Report Surface */}
      <div className="print-container rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <SchoolReportHeader title={reportTitleMap[activeReport]} />

        <div className="p-6 space-y-5">
          {/* DAILY / TERM / ANNUAL COLLECTION REPORTS */}
          {(activeReport === 'daily' || activeReport === 'term' || activeReport === 'annual') && (
            <>
              <div className="no-print max-w-2xl rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  {activeReport === 'daily'
                    ? 'Select Date & Bursary Account'
                    : activeReport === 'term'
                      ? 'Select Term & Bursary Account'
                      : 'Select Year & Bursary Account'}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {activeReport === 'daily' ? (
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="flex-1 min-w-[160px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                    />
                  ) : activeReport === 'term' ? (
                    <select
                      value={selectedTermYear}
                      onChange={(e) => setSelectedTermYear(e.target.value)}
                      className="flex-1 min-w-[160px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                    >
                      {termOptions.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(e.target.value)}
                      className="flex-1 min-w-[140px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                    >
                      <option value="2027">2027</option>
                      <option value="2026">2026</option>
                      <option value="2025">2025</option>
                    </select>
                  )}
                  <select
                    aria-label="Filter by Bursary Account"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                  >
                    <option value="">All Bursary Accounts</option>
                    {PAYMENT_ACCOUNT_META.map((acc) => (
                      <option key={acc.category} value={acc.category}>
                        {acc.accountName} ({acc.category})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadReport()}
                    className="rounded-lg bg-[#0B63CE] hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
                  >
                    Search
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-sm text-slate-700">
                  Report for: <strong className="font-bold text-slate-900">{periodDisplay}</strong>
                  {categoryFilter && (
                    <span className="ml-2 text-xs font-semibold text-[#0B63CE]">
                      · {getAccountNameForCategory(categoryFilter)}
                    </span>
                  )}
                </p>

                <ExportButtons />

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                        <th className="py-2.5 px-4">Student Name</th>
                        <th className="py-2.5 px-4">Class</th>
                        <th className="py-2.5 px-4">Account / Category</th>
                        <th className="py-2.5 px-4 text-right">Amount Paid</th>
                        <th className="py-2.5 px-4">Payment Method</th>
                        <th className="py-2.5 px-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {loading ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-500">
                            Loading report...
                          </td>
                        </tr>
                      ) : collectionRows.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-500">
                            No fee payments recorded for {periodDisplay}.
                          </td>
                        </tr>
                      ) : (
                        collectionRows.map((r) => (
                          <tr key={r.id}>
                            <td className="py-2.5 px-4 font-semibold text-slate-900">
                              {r.student_name}{' '}
                              <span className="font-mono text-xs font-normal text-slate-500">({r.receipt_number})</span>
                            </td>
                            <td className="py-2.5 px-4 text-slate-700">{r.class_label}</td>
                            <td className="py-2.5 px-4 text-xs">
                              <span className="font-semibold text-slate-800 block">
                                {r.account_name || getAccountNameForCategory(r.payment_category)}
                              </span>
                              <span className="text-slate-500">{r.payment_category || 'Tuition Fees'}</span>
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                              {formatUgx(r.amount_paid)}
                            </td>
                            <td className="py-2.5 px-4 text-slate-700">{r.payment_method}</td>
                            <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{r.payment_date}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <p className="font-display text-lg font-bold text-slate-900 pt-1">
                  Total Collected :{' '}
                  <span className="font-mono text-[#16A34A] tabular-nums">{formatUgx(collectionTotal)}</span>
                </p>
              </div>
            </>
          )}

          {/* STUDENT STATEMENT */}
          {activeReport === 'student-statement' && (
            <>
              <div className="no-print flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex-1 min-w-[240px]">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Select Student</label>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} ({s.admission_number} · {s.class_label})
                      </option>
                    ))}
                  </select>
                </div>
                <ExportButtons />
              </div>

              {loading ? (
                <div className="py-8 text-center text-sm text-slate-500">Loading student statement...</div>
              ) : statementDetail ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm">
                    <div>
                      <p className="text-xs text-slate-500">Student</p>
                      <p className="font-bold text-slate-900">{statementDetail.student.full_name}</p>
                      <p className="font-mono text-xs text-slate-600">{statementDetail.student.admission_number}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Class & Guardian</p>
                      <p className="font-semibold text-slate-900">{statementDetail.student.class_label}</p>
                      <p className="text-xs text-slate-600">{statementDetail.student.guardian_phone}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Termly Tuition / Paid</p>
                      <p className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatUgx(statementDetail.student.termly_fee)}
                      </p>
                      <p className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                        Paid: {formatUgx(statementDetail.student.total_paid)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Outstanding Balance</p>
                      <p
                        className={`font-mono text-lg font-bold tabular-nums ${
                          statementDetail.student.fee_balance === 0 ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {formatUgx(statementDetail.student.fee_balance)}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                          <th className="py-2.5 px-4">Receipt No.</th>
                          <th className="py-2.5 px-4">Term / Year</th>
                          <th className="py-2.5 px-4">Payment Method</th>
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-4 text-right">Amount Paid (UGX)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {statementDetail.payments.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-slate-500">
                              No payments recorded for this student yet.
                            </td>
                          </tr>
                        ) : (
                          statementDetail.payments.map((p) => (
                            <tr key={p.id}>
                              <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{p.receipt_number}</td>
                              <td className="py-2.5 px-4 text-slate-800">{p.term_year}</td>
                              <td className="py-2.5 px-4 text-slate-700">{p.payment_method}</td>
                              <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{p.payment_date}</td>
                              <td className="py-2.5 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                                {formatUgx(p.amount_paid)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="py-8 text-center text-sm text-slate-500">Select a student to view statement.</div>
              )}
            </>
          )}

          {/* PROFIT & LOSS */}
          {activeReport === 'profit-loss' && (
            <>
              <div className="no-print flex justify-end">
                <ExportButtons />
              </div>

              {loading || !profitLoss ? (
                <div className="py-8 text-center text-sm text-slate-500">Calculating Profit & Loss...</div>
              ) : (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-b border-slate-200 pb-6">
                    <div className="rounded-xl border border-slate-200 bg-emerald-50/40 p-4">
                      <p className="text-xs text-slate-500">Grand Total Revenues Collected</p>
                      <p className="font-mono text-xl font-bold text-emerald-700 tabular-nums mt-1">
                        {formatUgx(profitLoss.total_income)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-xs text-slate-500">Expected Money From Fees</p>
                      <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
                        {formatUgx(profitLoss.total_expected_fees ?? 0)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-amber-50/40 p-4">
                      <p className="text-xs text-slate-500">Total Operational Expenses</p>
                      <p className="font-mono text-xl font-bold text-amber-700 tabular-nums mt-1">
                        {formatUgx(profitLoss.total_expenses)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-blue-50/40 p-4">
                      <p className="text-xs text-slate-500">Net Profit / (Loss)</p>
                      <p
                        className={`font-mono text-xl font-bold tabular-nums mt-1 ${
                          profitLoss.net_surplus >= 0 ? 'text-blue-700' : 'text-red-700'
                        }`}
                      >
                        {formatUgx(profitLoss.net_surplus)}
                      </p>
                    </div>
                  </div>

                  {profitLoss.income_by_category && profitLoss.income_by_category.length > 0 && (
                    <div>
                      <h4 className="font-display text-sm font-bold text-slate-900 mb-2">
                        Income by Bursary Account
                      </h4>
                      <table className="w-full text-left text-sm border border-slate-200">
                        <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                          <tr>
                            <th className="py-2 px-3">Account Name</th>
                            <th className="py-2 px-3">Category</th>
                            <th className="py-2 px-3 text-right">Receipts</th>
                            <th className="py-2 px-3 text-right">Total (UGX)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {profitLoss.income_by_category.map((acc) => (
                            <tr key={acc.payment_category}>
                              <td className="py-2 px-3 font-medium text-slate-800">{acc.account_name}</td>
                              <td className="py-2 px-3 text-xs text-slate-600">{acc.payment_category}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">{acc.tx_count}</td>
                              <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                                {formatUgx(acc.total)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <h4 className="font-display text-sm font-bold text-slate-900 mb-2">Income by Channel</h4>
                      <table className="w-full text-left text-sm border border-slate-200">
                        <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                          <tr>
                            <th className="py-2 px-3">Payment Method</th>
                            <th className="py-2 px-3 text-right">Receipts</th>
                            <th className="py-2 px-3 text-right">Total (UGX)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {profitLoss.income_by_method.map((item) => (
                            <tr key={item.payment_method}>
                              <td className="py-2 px-3 font-medium text-slate-800">{item.payment_method}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">{item.tx_count}</td>
                              <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                                {formatUgx(item.total)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div>
                      <h4 className="font-display text-sm font-bold text-slate-900 mb-2">Expenditure by Category</h4>
                      <table className="w-full text-left text-sm border border-slate-200">
                        <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                          <tr>
                            <th className="py-2 px-3">Category</th>
                            <th className="py-2 px-3 text-right">Vouchers</th>
                            <th className="py-2 px-3 text-right">Total (UGX)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {profitLoss.expenses_by_category.map((cat) => (
                            <tr key={cat.category}>
                              <td className="py-2 px-3 font-medium text-slate-800">{cat.category}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">{cat.item_count}</td>
                              <td className="py-2 px-3 text-right font-mono font-semibold text-amber-700 tabular-nums">
                                {formatUgx(cat.total)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* OUTSTANDING STUDENTS */}
          {activeReport === 'outstanding' && (
            <>
              <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by class"
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-700 focus:outline-none"
                  >
                    <option value="">All Classes</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter by balance status"
                    value={balanceFilter}
                    onChange={(e) => setBalanceFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-700 focus:outline-none"
                  >
                    <option value="pending">Pending Defaulters Only</option>
                    <option value="cleared">Cleared Students Only</option>
                    <option value="all">All Active Students</option>
                  </select>
                </div>
                <ExportButtons />
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                      <th className="py-2.5 px-4">Admission No.</th>
                      <th className="py-2.5 px-4">Student</th>
                      <th className="py-2.5 px-4">Class</th>
                      <th className="py-2.5 px-4">Guardian & Contact</th>
                      <th className="py-2.5 px-4 text-right">Term Fee</th>
                      <th className="py-2.5 px-4 text-right">Paid</th>
                      <th className="py-2.5 px-4 text-right">Balance Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          Loading outstanding students...
                        </td>
                      </tr>
                    ) : defaulters.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          No students match this balance filter.
                        </td>
                      </tr>
                    ) : (
                      defaulters.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                            {r.admission_number}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">{r.full_name}</td>
                          <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{r.class_label}</td>
                          <td className="py-2.5 px-4 text-xs text-slate-600">
                            {r.guardian_name} · <span className="font-mono">{r.guardian_phone}</span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatUgx(r.termly_fee)}</td>
                          <td className="py-2.5 px-4 text-right font-mono text-emerald-700 tabular-nums">
                            {formatUgx(r.total_paid)}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                              r.fee_balance === 0 ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {formatUgx(r.fee_balance)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {defaulters.length > 0 && (
                    <tfoot>
                      <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-sm">
                        <td colSpan={4} className="py-3 px-4 text-slate-700">
                          Totals ({defaulters.length} students)
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatUgx(defaulters.reduce((a, b) => a + b.termly_fee, 0))}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-700 tabular-nums">
                          {formatUgx(defaulters.reduce((a, b) => a + b.total_paid, 0))}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-amber-700 tabular-nums">
                          {formatUgx(defaulters.reduce((a, b) => a + b.fee_balance, 0))}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </>
          )}

          {/* STUDENT LIST REPORT */}
          {activeReport === 'student-list' && (
            <>
              <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by class"
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-700 focus:outline-none"
                  >
                    <option value="">All Classes</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter by gender"
                    value={genderFilter}
                    onChange={(e) => setGenderFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-700 focus:outline-none"
                  >
                    <option value="">All Genders</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                  <select
                    aria-label="Filter by status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-700 focus:outline-none"
                  >
                    <option value="">All Statuses</option>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
                <ExportButtons />
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                      <th className="py-2.5 px-4">#</th>
                      <th className="py-2.5 px-4">Admission No.</th>
                      <th className="py-2.5 px-4">Full Name</th>
                      <th className="py-2.5 px-4">Gender</th>
                      <th className="py-2.5 px-4">Class</th>
                      <th className="py-2.5 px-4">Guardian & Contact</th>
                      <th className="py-2.5 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          Loading student list...
                        </td>
                      </tr>
                    ) : studentListRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          No students match the selected filters.
                        </td>
                      </tr>
                    ) : (
                      studentListRows.map((s, idx) => (
                        <tr key={s.id}>
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{idx + 1}</td>
                          <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-700">
                            {s.admission_number}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">{s.full_name}</td>
                          <td className="py-2.5 px-4 text-slate-700">{s.gender}</td>
                          <td className="py-2.5 px-4 text-slate-700">{s.class_label}</td>
                          <td className="py-2.5 px-4 text-xs text-slate-600">
                            {s.guardian_name} · <span className="font-mono">{s.guardian_phone}</span>
                          </td>
                          <td className="py-2.5 px-4 text-xs font-semibold text-emerald-700">{s.status}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <p className="text-sm font-semibold text-slate-700">
                Total Enrolled Students Shown: <span className="font-mono text-slate-900">{studentListRows.length}</span>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
