import React, { useCallback, useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx } from '../shared/grading.ts';
import type { AcademicMark, AuthUser, SchoolClass } from '../shared/types.ts';
import { SchoolCrest } from './SchoolCrest.tsx';

interface ReportsViewProps {
  user: AuthUser;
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
  total_expenses: number;
  net_surplus: number;
  income_by_method: Array<{ payment_method: string; tx_count: number; total: number }>;
  income_by_class: Array<{ class_label: string; collected: number }>;
  expenses_by_category: Array<{ category: string; item_count: number; total: number }>;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ user }) => {
  const isFinanceAuthorized = user.role === 'admin' || user.role === 'bursar';
  const isAcademicAuthorized = user.role === 'admin' || user.role === 'teacher';

  const [activeReport, setActiveReport] = useState<'defaulters' | 'statement' | 'broadsheet'>(
    isFinanceAuthorized ? 'defaulters' : 'broadsheet'
  );
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classFilter, setClassFilter] = useState('');
  const [balanceFilter, setBalanceFilter] = useState('pending');
  const [p7Only, setP7Only] = useState(true);

  const [defaulters, setDefaulters] = useState<DefaulterRow[]>([]);
  const [statement, setStatement] = useState<FinancialStatement | null>(null);
  const [broadsheet, setBroadsheet] = useState<{
    rows: AcademicMark[];
    division_summary: Record<string, number>;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ classes: SchoolClass[] }>('/api/classes')
      .then((res) => setClasses(res.classes))
      .catch(() => {});
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      if (activeReport === 'defaulters' && isFinanceAuthorized) {
        const params = new URLSearchParams();
        if (classFilter) params.set('class_id', classFilter);
        params.set('balance_status', balanceFilter);
        const res = await apiFetch<{ rows: DefaulterRow[] }>(`/api/reports/fee-defaulters?${params.toString()}`);
        setDefaulters(res.rows);
      } else if (activeReport === 'statement' && isFinanceAuthorized) {
        const res = await apiFetch<FinancialStatement>('/api/reports/financial-statement');
        setStatement(res);
      } else if (activeReport === 'broadsheet' && isAcademicAuthorized) {
        const params = new URLSearchParams();
        if (p7Only) params.set('p7_only', 'true');
        else if (classFilter) params.set('class_id', classFilter);
        const res = await apiFetch<{
          rows: AcademicMark[];
          division_summary: Record<string, number>;
        }>(`/api/reports/academic-broadsheet?${params.toString()}`);
        setBroadsheet(res);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load report.');
    } finally {
      setLoading(false);
    }
  }, [activeReport, classFilter, balanceFilter, p7Only, isFinanceAuthorized, isAcademicAuthorized]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const exportCurrentCsv = () => {
    let csv = '';
    let filename = 'hanna_sms_report.csv';

    if (activeReport === 'defaulters') {
      filename = 'hanna_sms_fee_defaulters.csv';
      const header = 'Admission No,Student Name,Class,Guardian,Phone,Termly Fee,Paid,Balance';
      const lines = defaulters.map(
        (r) =>
          `${r.admission_number},"${r.full_name}","${r.class_label}","${r.guardian_name}","${r.guardian_phone}",${r.termly_fee},${r.total_paid},${r.fee_balance}`
      );
      csv = [header, ...lines].join('\n');
    } else if (activeReport === 'statement' && statement) {
      filename = 'hanna_sms_financial_statement.csv';
      const lines = [
        'Section,Item,Count,Amount (UGX)',
        ...statement.income_by_method.map((i) => `Income,${i.payment_method},${i.tx_count},${i.total}`),
        ...statement.expenses_by_category.map((e) => `Expense,${e.category},${e.item_count},${e.total}`),
        `Summary,Net Operating Surplus,,${statement.net_surplus}`,
      ];
      csv = lines.join('\n');
    } else if (activeReport === 'broadsheet' && broadsheet) {
      filename = 'hanna_sms_academic_broadsheet.csv';
      const header = 'Rank,Admission No,Student,Class,English,Maths,Science,SST,Total,Aggregate,Division';
      const lines = broadsheet.rows.map(
        (r, i) =>
          `${i + 1},${r.admission_number},"${r.student_name}","${r.class_label}",${r.english_score} (${r.english_grade}),${r.math_score} (${r.math_grade}),${r.science_score} (${r.science_grade}),${r.sst_score} (${r.sst_grade}),${r.total_marks},${r.aggregate_score},"${r.division}"`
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

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Institutional Reports</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Printable Ugandan primary school financial statements, fee defaulters, and academic broadsheets
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCurrentCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Report Tabs & Filters */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {isFinanceAuthorized && (
            <button
              type="button"
              onClick={() => setActiveReport('defaulters')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeReport === 'defaulters' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Fee Collection & Defaulters
            </button>
          )}
          {isFinanceAuthorized && (
            <button
              type="button"
              onClick={() => setActiveReport('statement')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeReport === 'statement' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Income vs. Expenses Statement
            </button>
          )}
          {isAcademicAuthorized && (
            <button
              type="button"
              onClick={() => setActiveReport('broadsheet')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeReport === 'broadsheet' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Academic Performance Broadsheet
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeReport === 'defaulters' && (
            <>
              <select
                aria-label="Filter by class"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-700 focus:outline-none"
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
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-700 focus:outline-none"
              >
                <option value="pending">Pending Defaulters Only</option>
                <option value="cleared">Cleared Students Only</option>
                <option value="all">All Active Students</option>
              </select>
            </>
          )}

          {activeReport === 'broadsheet' && (
            <>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 px-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={p7Only}
                  onChange={(e) => setP7Only(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>P7 UNEB Candidates Only</span>
              </label>
              {!p7Only && (
                <select
                  aria-label="Filter by class"
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-700 focus:outline-none"
                >
                  <option value="">All Classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_label}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {/* Printable Report Surface */}
      <div className="print-container rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <SchoolCrest className="w-10 h-10 shrink-0" />
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">HANNA PRIMARY SCHOOL · KAMPALA</h3>
              <p className="text-xs text-slate-500">
                {activeReport === 'defaulters'
                  ? 'Fee Collection & Defaulters Report · Term 2, 2026'
                  : activeReport === 'statement'
                    ? 'Income vs. Expenses Financial Statement (UGX) · Term 2, 2026'
                    : 'Academic & P7 UNEB Performance Broadsheet · Term 2, 2026'}
              </p>
            </div>
          </div>
          <p className="font-mono text-xs text-slate-500">Generated {new Date().toISOString().slice(0, 10)}</p>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Preparing report...</div>
        ) : activeReport === 'defaulters' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Admission No.</th>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4">Guardian & Contact</th>
                  <th className="py-3 px-4 text-right">Term Fee</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4 text-right">Balance Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {defaulters.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                      No records match the selected filter.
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
        ) : activeReport === 'statement' && statement ? (
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-b border-slate-200 pb-6">
              <div>
                <p className="text-xs text-slate-500">Total Tuition Income</p>
                <p className="font-mono text-xl font-bold text-emerald-700 tabular-nums">
                  {formatUgx(statement.total_income)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total Operational Expenses</p>
                <p className="font-mono text-xl font-bold text-amber-700 tabular-nums">
                  {formatUgx(statement.total_expenses)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Net Operating Surplus / (Deficit)</p>
                <p
                  className={`font-mono text-xl font-bold tabular-nums ${
                    statement.net_surplus >= 0 ? 'text-blue-700' : 'text-red-700'
                  }`}
                >
                  {formatUgx(statement.net_surplus)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h4 className="font-display text-sm font-semibold text-slate-900 mb-3">Tuition Income by Channel</h4>
                <table className="w-full text-left text-sm border border-slate-200">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Payment Method</th>
                      <th className="py-2 px-3 text-right">Receipts</th>
                      <th className="py-2 px-3 text-right">Total (UGX)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {statement.income_by_method.map((item) => (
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
                <h4 className="font-display text-sm font-semibold text-slate-900 mb-3">Expenditure by Category</h4>
                <table className="w-full text-left text-sm border border-slate-200">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Category</th>
                      <th className="py-2 px-3 text-right">Vouchers</th>
                      <th className="py-2 px-3 text-right">Total (UGX)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {statement.expenses_by_category.map((cat) => (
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
        ) : broadsheet ? (
          <div>
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-6 text-xs text-slate-700">
              {Object.entries(broadsheet.division_summary).map(([divName, count]) => (
                <div key={divName}>
                  <span className="text-slate-500 mr-1.5">{divName}:</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">{count}</span>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-3">Rank</th>
                    <th className="py-2.5 px-4">Candidate</th>
                    <th className="py-2.5 px-3">Class</th>
                    <th className="py-2.5 px-3 text-right">ENG</th>
                    <th className="py-2.5 px-3 text-right">MTC</th>
                    <th className="py-2.5 px-3 text-right">SCI</th>
                    <th className="py-2.5 px-3 text-right">SST</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3 text-right">Agg.</th>
                    <th className="py-2.5 px-4">Division</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {broadsheet.rows.map((r, i) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-3 font-mono text-xs font-bold tabular-nums">#{i + 1}</td>
                      <td className="py-2.5 px-4">
                        <span className="font-semibold text-slate-900">{r.student_name}</span>{' '}
                        <span className="font-mono text-xs text-slate-500">({r.admission_number})</span>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700">{r.class_label}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                        {r.english_score} ({r.english_grade})
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                        {r.math_score} ({r.math_grade})
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                        {r.science_score} ({r.science_grade})
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                        {r.sst_score} ({r.sst_grade})
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">{r.total_marks}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-blue-700 tabular-nums">
                        {r.aggregate_score}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-semibold text-emerald-700 whitespace-nowrap">
                        {r.division}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
