import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Banknote,
  BookOpen,
  Plus,
  Receipt,
  UserPlus,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx } from '../shared/grading.ts';
import {
  getAccountNameForCategory,
  hasPermission,
  type AuthUser,
  type DashboardSummary,
} from '../shared/types.ts';
import type { ModuleId } from './AppShell.tsx';

interface DashboardViewProps {
  user: AuthUser;
  onNavigate: (mod: ModuleId) => void;
  onQuickAction: (action: 'student' | 'payment' | 'marks' | 'expense') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  onNavigate,
  onQuickAction,
}) => {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<DashboardSummary>('/api/dashboard')
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
        {error ?? 'Dashboard data is unavailable.'}
      </div>
    );
  }

  const canSeeDashboardFinance = hasPermission(user, 'dashboard_finance');
  const canSeeClassFees = canSeeDashboardFinance || hasPermission(user, 'finance');
  const canEditStudents = hasPermission(user, 'students');
  const canCollectFee = hasPermission(user, 'finance');
  const canRecordExpense = hasPermission(user, 'expenses');
  const canEnterMarks = hasPermission(user, 'academics');
  const canViewClasses = hasPermission(user, 'classes');

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            {canSeeDashboardFinance
              ? user.role === 'bursar'
                ? 'Bursary & Tuition Overview'
                : 'School Operations Overview'
              : 'Academic & Class Overview'}
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Term 1, 2027 · Hanna Islamic Primary School · P.O Box 1, Butaleja, Uganda
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditStudents && (
            <button
              type="button"
              onClick={() => onQuickAction('student')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Register Student</span>
            </button>
          )}
          {canCollectFee && (
            <button
              type="button"
              onClick={() => onQuickAction('payment')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>Record Fee Payment</span>
            </button>
          )}
          {canEnterMarks && (
            <button
              type="button"
              onClick={() => onQuickAction('marks')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-blue-700" />
              <span>Enter Exam Marks</span>
            </button>
          )}
          {canRecordExpense && (
            <button
              type="button"
              onClick={() => onQuickAction('expense')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-slate-600" />
              <span>Record Expense</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      {canSeeDashboardFinance ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Total Active Students</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {data.total_active_students}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
                {data.cleared_students_count} cleared · {data.pending_students_count} pending
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Total Active Staff</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {data.total_staff}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">Teaching &amp; Support</p>
            </div>

            <div className="rounded-xl border border-blue-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Expected Money From Fees</p>
              <p className="mt-2 font-mono text-lg font-semibold text-[#0B63CE] tabular-nums">
                {formatUgx(data.total_expected_fees ?? 0)}
              </p>
              <p className="mt-1.5 text-xs text-amber-700 tabular-nums">
                Outstanding: {formatUgx(data.total_outstanding_fees ?? 0)}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Grand Total Revenues Collected</p>
              <p className="mt-2 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
                {formatUgx(data.grand_total_revenue ?? data.total_fees_collected)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">All Bursary accounts combined</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Total Expenses</p>
              <p className="mt-2 font-mono text-lg font-semibold text-amber-700 tabular-nums">
                {formatUgx(data.total_expenses)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">Operational outlays</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Net Balance</p>
              <p
                className={`mt-2 font-mono text-lg font-semibold tabular-nums ${
                  (data.net_balance ?? 0) >= 0 ? 'text-blue-700' : 'text-red-700'
                }`}
              >
                {formatUgx(data.net_balance)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">Total revenue minus expenses</p>
            </div>
          </div>

          {/* Bursary Revenue by Account */}
          {data.revenue_by_category && data.revenue_by_category.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900">Bursary Revenue by Account</h3>
                  <p className="text-xs text-slate-500">
                    Each revenue stream counted separately across Tuition, Admission (UGX 20,000), Lunch, Uniform, Tests, and Other Income
                  </p>
                </div>
                {canCollectFee && (
                  <button
                    type="button"
                    onClick={() => onNavigate('finance-payments')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
                  >
                    <span>Open Bursary Ledger</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {data.revenue_by_category.map((acct) => (
                  <div
                    key={acct.category}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{acct.account_name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {acct.category} &middot; {acct.tx_count} receipt{acct.tx_count === 1 ? '' : 's'}
                      </p>
                    </div>
                    <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums shrink-0">
                      {formatUgx(acct.total)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Total Active Students</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {data.total_active_students}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">Enrolled across streams</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Active Staff Directory</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {data.total_staff}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">Teachers &amp; Administration</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">P7 PLE Candidates</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-blue-700 tabular-nums">
              {data.p7_candidates_count}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">Primary Seven (P7) Class</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">P7 Division 1 Performers</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
              {data.p7_div1_count}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">Aggregate 4 – 12</p>
          </div>
        </div>
      )}

      {/* Main Content Tables */}
      {canSeeDashboardFinance && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Recent Fee Payments */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">Recent Fee Payments</h3>
                <p className="text-xs text-slate-500">Latest Bursary account receipts in UGX</p>
              </div>
              {canCollectFee && (
                <button
                  type="button"
                  onClick={() => onNavigate('finance-payments')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
                >
                  <span>View All</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-4">Receipt</th>
                    <th className="py-2.5 px-4">Student &amp; Account</th>
                    <th className="py-2.5 px-4">Method</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.recent_payments.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                        No fee payments recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data.recent_payments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {p.receipt_number}
                        </td>
                        <td className="py-2.5 px-4">
                          <p className="font-medium text-slate-900">{p.student_name}</p>
                          <p className="text-xs text-slate-500">
                            {p.class_label} · {p.account_name || getAccountNameForCategory(p.payment_category)} · {p.payment_date}
                          </p>
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {p.payment_method}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-medium text-emerald-700 tabular-nums whitespace-nowrap">
                          {formatUgx(p.amount_paid)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Recent Expenses */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">Recent School Expenses</h3>
                <p className="text-xs text-slate-500">Latest operational expenditure vouchers</p>
              </div>
              {canRecordExpense && (
                <button
                  type="button"
                  onClick={() => onNavigate('expenses-manage')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
                >
                  <span>View All</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-4">Voucher</th>
                    <th className="py-2.5 px-4">Description</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.recent_expenses.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                        No expenses recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data.recent_expenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {exp.expense_code}
                        </td>
                        <td className="py-2.5 px-4">
                          <p className="font-medium text-slate-900">{exp.title}</p>
                          <p className="text-xs text-slate-500">{exp.expense_date} · {exp.approved_by}</p>
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {exp.category}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          {formatUgx(exp.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Top P7 Performers & Class Enrollment */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">Top P7 UNEB PLE Candidates</h3>
              <p className="text-xs text-slate-500">Ranked by lowest aggregate score (4 best – 36)</p>
            </div>
            {canEnterMarks && (
              <button
                type="button"
                onClick={() => onNavigate('academics-p7-marklist')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
              >
                <span>Open P7 Mark List</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4">Rank</th>
                  <th className="py-2.5 px-4">Candidate</th>
                  <th className="py-2.5 px-4">Stream</th>
                  <th className="py-2.5 px-4 text-right">Total /400</th>
                  <th className="py-2.5 px-4 text-right">Agg.</th>
                  <th className="py-2.5 px-4">Division</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.top_p7_candidates.map((row, idx) => (
                  <tr key={row.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      #{idx + 1}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">{row.student_name}</p>
                      <p className="font-mono text-xs text-slate-500">{row.admission_number}</p>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">{row.class_label}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {row.total_marks}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-blue-700">
                      {row.aggregate_score}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          row.division === 'Division 1'
                            ? 'text-emerald-700'
                            : row.division === 'Division 2'
                              ? 'text-blue-700'
                              : 'text-amber-700'
                        }
                      >
                        {row.division}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">Class Enrollment</h3>
              <p className="text-xs text-slate-500">Nursery through P7 streams</p>
            </div>
            {canViewClasses && (
              <button
                type="button"
                onClick={() => onNavigate('classes-manage')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
              >
                <span>Classes</span>
                <Receipt className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 max-h-[320px] overflow-y-auto">
            {data.class_enrollment.map((c) => (
              <div key={c.class_label} className="px-5 py-2.5 flex items-center justify-between text-sm">
                <div>
                  <p className="font-medium text-slate-900">{c.class_label}</p>
                  {canSeeClassFees && (
                    <p className="font-mono text-xs text-slate-500 tabular-nums">
                      {formatUgx(c.termly_tuition_fee)} / term
                    </p>
                  )}
                </div>
                <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                  {c.student_count} pupils
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
