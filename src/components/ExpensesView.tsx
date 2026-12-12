import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx } from '../shared/grading.ts';
import { isAdminOrDirector, type AuthUser, type Expense, type SchoolTerm } from '../shared/types.ts';
import { Modal } from './Modal.tsx';
import { SchoolReportHeader } from './SchoolReportHeader.tsx';

export type ExpenseViewMode = 'manage' | 'daily' | 'term' | 'annual';

interface ExpensesViewProps {
  user: AuthUser;
  initialMode?: ExpenseViewMode;
  openCreateOnMount?: boolean;
  onConsumeQuickAction?: () => void;
}

const EXPENSE_CATEGORIES: Expense['category'][] = [
  'Salaries',
  'Utilities',
  'Food & Kitchen',
  'Stationery',
  'Maintenance',
  'Other',
];

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  user,
  initialMode = 'manage',
  openCreateOnMount = false,
  onConsumeQuickAction,
}) => {
  const [mode, setMode] = useState<ExpenseViewMode>(initialMode);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [reportRows, setReportRows] = useState<Expense[]>([]);
  const [reportTotal, setReportTotal] = useState(0);
  const [terms, setTerms] = useState<SchoolTerm[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Report filters
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10));
  const [reportTermYear, setReportTermYear] = useState('Term 1 2027');
  const [reportYear, setReportYear] = useState('2027');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [expenseCode, setExpenseCode] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Expense['category']>('Food & Kitchen');
  const [amount, setAmount] = useState('150000');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [approvedBy, setApprovedBy] = useState(user.full_name);
  const [notes, setNotes] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canDelete = isAdminOrDirector(user);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    apiFetch<{ terms: SchoolTerm[] }>('/api/finance/terms')
      .then((res) => setTerms(res.terms))
      .catch(() => {});
  }, []);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (categoryFilter) params.set('category', categoryFilter);

      const res = await apiFetch<{ expenses: Expense[] }>(`/api/expenses?${params.toString()}`);
      setExpenses(res.expenses);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses.');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter]);

  const loadExpenseReport = useCallback(async () => {
    if (mode === 'manage') return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ mode });
      if (mode === 'daily') params.set('date', reportDate);
      else if (mode === 'term') params.set('term_year', reportTermYear);
      else params.set('year', reportYear);

      const res = await apiFetch<{ rows: Expense[]; total_expenses: number }>(
        `/api/reports/expenses-summary?${params.toString()}`
      );
      setReportRows(res.rows);
      setReportTotal(res.total_expenses);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expense report.');
    } finally {
      setLoading(false);
    }
  }, [mode, reportDate, reportTermYear, reportYear]);

  useEffect(() => {
    if (mode === 'manage') {
      void loadExpenses();
    } else {
      void loadExpenseReport();
    }
  }, [mode, loadExpenses, loadExpenseReport]);

  const openCreate = useCallback(() => {
    setEditing(null);
    setExpenseCode(`EXP-2027-${String(expenses.length + 1).padStart(3, '0')}`);
    setTitle('');
    setCategory('Food & Kitchen');
    setAmount('150000');
    setExpenseDate(new Date().toISOString().slice(0, 10));
    setApprovedBy(user.full_name);
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  }, [expenses.length, user.full_name]);

  useEffect(() => {
    if (openCreateOnMount) {
      setMode('manage');
      openCreate();
      onConsumeQuickAction?.();
    }
  }, [openCreateOnMount, openCreate, onConsumeQuickAction]);

  const openEdit = (exp: Expense) => {
    setEditing(exp);
    setExpenseCode(exp.expense_code);
    setTitle(exp.title);
    setCategory(exp.category);
    setAmount(String(exp.amount));
    setExpenseDate(exp.expense_date);
    setApprovedBy(exp.approved_by);
    setNotes(exp.notes);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const payload = {
        expense_code: expenseCode,
        title,
        category,
        amount: Number(amount),
        expense_date: expenseDate,
        approved_by: approvedBy,
        notes,
      };
      if (editing) {
        await apiFetch(`/api/expenses/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadExpenses();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canDelete) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/expenses/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadExpenses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete expense.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const exportReportExcel = () => {
    const header = 'Expense ID,Title / Description,Category,Approved By,Date,Amount (UGX)';
    const lines = reportRows.map(
      (r) =>
        `${r.expense_code},"${r.title.replace(/"/g, '""')}","${r.category}","${r.approved_by}",${r.expense_date},${r.amount}`
    );
    const csv = [header, ...lines, `,,,,Total,${reportTotal}`].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hanna_sms_expenses_${mode}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const totalAmount = expenses.reduce((sum, item) => sum + item.amount, 0);

  const reportHeading =
    mode === 'daily'
      ? 'Daily Expense Report'
      : mode === 'term'
        ? 'Term Expense Report'
        : 'Annual Expense Report';

  const reportPeriodLabel =
    mode === 'daily' ? reportDate : mode === 'term' ? reportTermYear : reportYear;

  const termOptions =
    terms.length > 0
      ? terms.map((t) => `${t.term_name} ${t.academic_year}`)
      : ['Term 1 2027', 'Term 2 2027', 'Term 3 2027'];

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">School Expenses</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Operational expenditure vouchers and expense reports in UGX
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
            {(
              [
                { id: 'manage', label: 'Manage Expenses' },
                { id: 'daily', label: 'Daily Report' },
                { id: 'term', label: 'Term Report' },
                { id: 'annual', label: 'Annual Report' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === tab.id ? 'bg-[#0B63CE] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B63CE] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Expense</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {mode === 'manage' ? (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search voucher, title, or approver..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            >
              <option value="">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="text-left sm:text-right">
              <span className="text-xs text-slate-500 mr-2">Filtered Total:</span>
              <span className="font-mono text-base font-bold text-amber-700 tabular-nums">{formatUgx(totalAmount)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#0B63CE] text-xs font-semibold text-white">
                    <th className="py-3 px-4">Expense ID</th>
                    <th className="py-3 px-4">Title / Description</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Date & Approved By</th>
                    <th className="py-3 px-4 text-right">Amount (UGX)</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                        Loading expenses...
                      </td>
                    </tr>
                  ) : expenses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                        No expense records match your filters.
                      </td>
                    </tr>
                  ) : (
                    expenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                          {exp.expense_code}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{exp.title}</p>
                          {exp.notes && <p className="text-xs text-slate-500">{exp.notes}</p>}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">{exp.category}</td>
                        <td className="py-3 px-4">
                          <p className="font-mono text-xs text-slate-800">{exp.expense_date}</p>
                          <p className="text-xs text-slate-500">{exp.approved_by}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatUgx(exp.amount)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(exp)}
                              title="Edit Expense"
                              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(exp)}
                                title="Move Expense to Recycle Bin"
                                className="p-2 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="print-container rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <SchoolReportHeader title={reportHeading} />

          <div className="p-6 space-y-5">
            {/* Search Filter Card */}
            <div className="no-print max-w-md rounded-xl border border-slate-200 bg-slate-50/70 p-4 shadow-xs">
              <label className="block text-xs font-bold text-slate-700 mb-2">
                {mode === 'daily' ? 'Select Date' : mode === 'term' ? 'Select Term' : 'Select Year'}
              </label>
              <div className="flex items-center gap-2">
                {mode === 'daily' ? (
                  <input
                    type="date"
                    value={reportDate}
                    onChange={(e) => setReportDate(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                  />
                ) : mode === 'term' ? (
                  <select
                    value={reportTermYear}
                    onChange={(e) => setReportTermYear(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                  >
                    {termOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={reportYear}
                    onChange={(e) => setReportYear(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                  >
                    <option value="2026">2026</option>
                    <option value="2027">2027</option>
                    <option value="2028">2028</option>
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => void loadExpenseReport()}
                  className="rounded-lg bg-[#0B63CE] hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
                >
                  Search
                </button>
              </div>
            </div>

            <div>
              <p className="text-sm text-slate-700 mb-3">
                Report for: <strong className="font-bold text-slate-900">{reportPeriodLabel}</strong>
              </p>

              <div className="no-print flex flex-wrap items-center gap-2 mb-4">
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
                  onClick={exportReportExcel}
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

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                      <th className="py-2.5 px-4">Expense ID</th>
                      <th className="py-2.5 px-4">Title / Description</th>
                      <th className="py-2.5 px-4">Category</th>
                      <th className="py-2.5 px-4">Approved By</th>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4 text-right">Amount (UGX)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {loading ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          Loading expense report...
                        </td>
                      </tr>
                    ) : reportRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          No expenses recorded for {reportPeriodLabel}.
                        </td>
                      </tr>
                    ) : (
                      reportRows.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{r.expense_code}</td>
                          <td className="py-2.5 px-4 font-medium text-slate-900">{r.title}</td>
                          <td className="py-2.5 px-4 text-slate-700">{r.category}</td>
                          <td className="py-2.5 px-4 text-slate-700">{r.approved_by}</td>
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{r.expense_date}</td>
                          <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                            {formatUgx(r.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <p className="mt-4 font-display text-lg font-bold text-slate-900">
                Total Expenses :{' '}
                <span className="font-mono text-amber-700 tabular-nums">{formatUgx(reportTotal)}</span>
              </p>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? `Edit Expense ${editing.expense_code}` : 'Record School Expense'}
        subtitle="All expenditures are logged for audit review."
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="expense-form"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Expense'}
            </button>
          </>
        }
      >
        <form id="expense-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expense ID</label>
              <input
                type="text"
                required
                value={expenseCode}
                onChange={(e) => setExpenseCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Expense['category'])}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Title / Description</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Term 1 Maize Flour & Beans Delivery"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount (UGX)</label>
              <input
                type="number"
                required
                min={500}
                step={500}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expense Date</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Approved By</label>
              <input
                type="text"
                required
                value={approvedBy}
                onChange={(e) => setApprovedBy(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional supplier or voucher details"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Move Expense Voucher to Recycle Bin?"
        subtitle={
          deleteTarget ? `${deleteTarget.expense_code} · ${deleteTarget.title} (${formatUgx(deleteTarget.amount)})` : undefined
        }
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
            >
              {deleting ? 'Archiving...' : 'Move to Recycle Bin'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700 leading-relaxed">
          This expense record will be archived in the <strong>Recycle Bin</strong> where only the Admin or Director can
          restore or permanently remove it.
        </p>
      </Modal>
    </div>
  );
};
