import React, { useCallback, useEffect, useState } from 'react';
import { FileDown, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx, numberToUgxWords, parseTermYear } from '../shared/grading.ts';
import { downloadReceiptPdf } from '../shared/receiptPdf.ts';
import {
  PAYMENT_ACCOUNT_META,
  getAccountNameForCategory,
  isAdminOrDirector,
  type AuthUser,
  type FinanceLedgerSummary,
  type FinancePayment,
  type PaymentCategory,
  type SchoolClass,
  type Student,
} from '../shared/types.ts';
import { Modal } from './Modal.tsx';
import { SchoolCrest } from './SchoolCrest.tsx';

interface FinanceViewProps {
  user: AuthUser;
  initialTab?: 'payments' | 'balances';
  openCreateOnMount?: boolean;
  onConsumeQuickAction?: () => void;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  user,
  initialTab = 'payments',
  openCreateOnMount = false,
  onConsumeQuickAction,
}) => {
  const canDelete = isAdminOrDirector(user);
  const [payments, setPayments] = useState<FinancePayment[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [summary, setSummary] = useState<FinanceLedgerSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [activeTab, setActiveTab] = useState<'payments' | 'balances'>(initialTab);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FinancePayment | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [receiptNumber, setReceiptNumber] = useState('');
  const [studentId, setStudentId] = useState('');
  const [termYear, setTermYear] = useState('Term 1 2027');
  const [paymentCategory, setPaymentCategory] = useState<PaymentCategory>('Tuition Fees');
  const [amountPaid, setAmountPaid] = useState('150000');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Mobile Money' | 'Bank Deposit'>('Mobile Money');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  const [receiptPreview, setReceiptPreview] = useState<FinancePayment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FinancePayment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (classFilter) params.set('class_id', classFilter);
      if (methodFilter) params.set('method', methodFilter);
      if (categoryFilter) params.set('category', categoryFilter);

      const [finRes, studRes, clsRes] = await Promise.all([
        apiFetch<{ payments: FinancePayment[]; summary: FinanceLedgerSummary }>(
          `/api/finance?${params.toString()}`
        ),
        apiFetch<{ students: Student[] }>('/api/students'),
        apiFetch<{ classes: SchoolClass[] }>('/api/classes'),
      ]);
      setPayments(finRes.payments);
      setSummary(finRes.summary);
      setStudents(studRes.students);
      setClasses(clsRes.classes);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load finance records.');
    } finally {
      setLoading(false);
    }
  }, [search, classFilter, methodFilter, categoryFilter]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = useCallback(() => {
    setEditing(null);
    const nextCode = `RCT-2027-${1001 + payments.length}`;
    setReceiptNumber(nextCode);
    const pendingStudent = students.find((s) => s.status === 'Active' && s.fee_balance > 0) ?? students[0];
    setStudentId(pendingStudent ? String(pendingStudent.id) : '');
    setTermYear('Term 1 2027');
    setPaymentCategory('Tuition Fees');
    setAmountPaid(pendingStudent && pendingStudent.fee_balance > 0 ? String(pendingStudent.fee_balance) : '150000');
    setPaymentMethod('Mobile Money');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  }, [payments.length, students]);

  useEffect(() => {
    if (openCreateOnMount && students.length > 0) {
      openCreate();
      onConsumeQuickAction?.();
    }
  }, [openCreateOnMount, students.length, openCreate, onConsumeQuickAction]);

  const openEdit = (p: FinancePayment) => {
    setEditing(p);
    setReceiptNumber(p.receipt_number);
    setStudentId(String(p.student_id));
    setTermYear(p.term_year);
    setPaymentCategory(p.payment_category || 'Tuition Fees');
    setAmountPaid(String(p.amount_paid));
    setPaymentMethod(p.payment_method);
    setPaymentDate(p.payment_date);
    setNotes(p.notes);
    setFormError(null);
    setModalOpen(true);
  };

  const handleCategoryChange = (nextCategory: PaymentCategory) => {
    setPaymentCategory(nextCategory);
    if (!editing) {
      const meta = PAYMENT_ACCOUNT_META.find((m) => m.category === nextCategory);
      if (meta?.defaultAmount) {
        setAmountPaid(String(meta.defaultAmount));
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const payload = {
        receipt_number: receiptNumber,
        student_id: Number(studentId),
        term_year: termYear,
        payment_category: paymentCategory,
        amount_paid: Number(amountPaid),
        payment_method: paymentMethod,
        payment_date: paymentDate,
        notes,
      };
      if (editing) {
        await apiFetch(`/api/finance/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/finance', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save fee payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canDelete) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/finance/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete payment.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const filteredBalances = students.filter((s) => {
    if (s.status !== 'Active') return false;
    if (classFilter && String(s.class_id) !== classFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return s.full_name.toLowerCase().includes(q) || s.admission_number.toLowerCase().includes(q);
    }
    return true;
  });

  const clearedCount = filteredBalances.filter((s) => s.fee_balance === 0).length;
  const pendingCount = filteredBalances.filter((s) => s.fee_balance > 0).length;
  const totalOutstanding = summary?.total_outstanding_fees ?? filteredBalances.reduce((acc, s) => acc + s.fee_balance, 0);
  const totalExpected = summary?.total_expected_fees ?? filteredBalances.reduce((acc, s) => acc + s.termly_fee, 0);
  const totalCollected = summary?.total_collected ?? 0;

  const getReceiptTotals = (payment: FinancePayment) => {
    const matchedStudent = students.find((s) => s.id === payment.student_id);
    const termlyFee = payment.termly_fee ?? matchedStudent?.termly_fee ?? 0;
    const totalPaid = payment.total_paid ?? matchedStudent?.total_paid ?? payment.amount_paid;
    const balance = payment.student_balance ?? matchedStudent?.fee_balance ?? Math.max(0, termlyFee - totalPaid);
    return { termlyFee, totalPaid, balance };
  };

  const selectedCategoryMeta = PAYMENT_ACCOUNT_META.find((m) => m.category === paymentCategory);

  return (
    <div className="space-y-5">
      <div className={receiptPreview ? 'no-print space-y-5' : 'space-y-5'}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Bursary &amp; Fee Accounts Ledger</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Categorized Bursary accounts, negotiated student fees, arrears rollovers, and any-amount receipts in UGX
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Record Fee Payment</span>
        </button>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-emerald-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Grand Total Collected (All Accounts)</p>
          <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
            {formatUgx(totalCollected)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {summary?.receipt_count ?? payments.length} total receipts
          </p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Expected Money From Fees</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#0B63CE] tabular-nums">
            {formatUgx(totalExpected)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Includes negotiated rates &amp; arrears
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Outstanding Tuition &amp; Fee Balances</p>
          <p className="mt-1 font-mono text-xl font-semibold text-amber-700 tabular-nums">
            {formatUgx(totalOutstanding)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Active learners balance owed
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Fee Clearance Standing</p>
          <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
            {clearedCount} Cleared · {pendingCount} Pending
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Fee Accounts Credited: {formatUgx(summary?.total_fee_account_collected ?? totalCollected)}
          </p>
        </div>
      </div>

      {/* Categorized Bursary Accounts Breakdown */}
      {summary && summary.by_category.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">Bursary Revenue by Account</h3>
              <p className="text-xs text-slate-500">
                Tuition, Admission (UGX 20,000), Lunch, Uniform, and separate Tests/Other accounts counted independently
              </p>
            </div>
            {categoryFilter && (
              <button
                type="button"
                onClick={() => setCategoryFilter('')}
                className="text-xs font-semibold text-[#0B63CE] hover:underline cursor-pointer"
              >
                Show All Accounts
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {summary.by_category.map((item) => {
              const isSelected = categoryFilter === item.category;
              return (
                <button
                  key={item.category}
                  type="button"
                  onClick={() => setCategoryFilter(isSelected ? '' : item.category)}
                  className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#0B63CE] bg-blue-50/60'
                      : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">{item.account_name}</span>
                    <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                      {item.tx_count} rct
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-base font-bold text-emerald-700 tabular-nums">
                    {formatUgx(item.total)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {item.category} &middot; {item.affects_fee_balance ? 'Credits Fee Balance' : 'Separate Bursary Account'}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Segmented View Tabs + Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col xl:flex-row xl:items-center gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'payments' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Payment Receipts ({payments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('balances')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'balances' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Student Balances ({filteredBalances.length})
          </button>
        </div>

        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search receipt or student..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
          >
            <option value="">All Bursary Accounts</option>
            {PAYMENT_ACCOUNT_META.map((m) => (
              <option key={m.category} value={m.category}>
                {m.category}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by class"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
          >
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by payment method"
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
          >
            <option value="">All Payment Methods</option>
            <option value="Cash">Cash</option>
            <option value="Mobile Money">Mobile Money</option>
            <option value="Bank Deposit">Bank Deposit</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {activeTab === 'payments' ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Receipt No.</th>
                  <th className="py-3 px-4">Student &amp; Class</th>
                  <th className="py-3 px-4">Account / Category</th>
                  <th className="py-3 px-4">Term / Date</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4 text-right">Amount Paid</th>
                  <th className="py-3 px-4 text-right">Remaining Bal.</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                      Loading payment receipts...
                    </td>
                  </tr>
                ) : payments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                      No payment records found.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => {
                    const acct = p.account_name || getAccountNameForCategory(p.payment_category);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                          {p.receipt_number}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{p.student_name}</p>
                          <p className="text-xs text-slate-500">
                            {p.admission_number} · {p.class_label}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-xs font-semibold text-[#0B63CE]">{acct}</p>
                          <p className="text-[11px] text-slate-500">{p.payment_category || 'Tuition Fees'}</p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-slate-800 whitespace-nowrap">{p.term_year}</p>
                          <p className="font-mono text-xs text-slate-500">{p.payment_date}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                          <p>{p.payment_method}</p>
                          <p className={p.recorded_by === 'Online Admission Portal' ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                            By {p.recorded_by}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                          {formatUgx(p.amount_paid)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                          <span className={(p.student_balance ?? 0) === 0 ? 'text-emerald-700' : 'text-amber-700'}>
                            {(p.student_balance ?? 0) === 0 ? 'Cleared' : formatUgx(p.student_balance)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setReceiptPreview(p)}
                              title="Print Receipt"
                              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(p)}
                              title="Edit Payment"
                              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(p)}
                                title="Void Payment & Archive to Recycle Bin"
                                className="p-2 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Admission No.</th>
                  <th className="py-3 px-4">Student &amp; Section</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4 text-right">Expected Fees</th>
                  <th className="py-3 px-4 text-right">Total Paid</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4">Standing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredBalances.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {s.admission_number}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{s.full_name}</p>
                      <p className="text-xs text-slate-500">
                        {s.section_type || 'Day'} Section
                        {s.custom_fee !== null && s.custom_fee !== undefined ? ' · Director Negotiated' : ''}
                        {(s.arrears_balance ?? 0) > 0 ? ` · Arrears: ${formatUgx(s.arrears_balance)}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{s.class_label}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatUgx(s.termly_fee)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      {formatUgx(s.total_paid)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatUgx(s.fee_balance)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                      <span className={s.fee_balance === 0 ? 'text-emerald-700' : 'text-amber-700'}>
                        {s.fee_balance === 0 ? 'Cleared' : 'Pending Balance'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>

      {/* Record / Edit Payment Modal */}
      <Modal
        open={modalOpen}
        title={editing ? `Edit Receipt ${editing.receipt_number}` : 'Record Bursary Receipt'}
        subtitle="Select the Bursary revenue account; student fee accounts reconcile automatically."
        onClose={() => setModalOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="finance-payment-form"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Recording...' : editing ? 'Update Payment' : 'Save Fee Receipt'}
            </button>
          </div>
        }
      >
        <form id="finance-payment-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Receipt Number</label>
              <input
                type="text"
                required
                value={receiptNumber}
                onChange={(e) => setReceiptNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Term / Year</label>
              <select
                value={termYear}
                onChange={(e) => setTermYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="Term 1 2027">Term 1 2027</option>
                <option value="Term 2 2027">Term 2 2027</option>
                <option value="Term 3 2027">Term 3 2027</option>
                <option value="Term 1 2026">Term 1 2026</option>
                <option value="Term 2 2026">Term 2 2026</option>
                <option value="Term 3 2026">Term 3 2026</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Payment Category / Bursary Account
            </label>
            <select
              value={paymentCategory}
              onChange={(e) => handleCategoryChange(e.target.value as PaymentCategory)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            >
              {PAYMENT_ACCOUNT_META.map((meta) => (
                <option key={meta.category} value={meta.category}>
                  {meta.category} — {meta.accountName}
                </option>
              ))}
            </select>
            {selectedCategoryMeta && (
              <p className="mt-1 text-[11px] text-slate-500">
                {selectedCategoryMeta.description}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
            <select
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            >
              <option value="" disabled>Select student</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.admission_number} · {s.class_label} · Bal: {formatUgx(s.fee_balance)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount Paid (UGX, Any Amount)</label>
              <input
                type="number"
                required
                min={1}
                step={100}
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as 'Cash' | 'Mobile Money' | 'Bank Deposit')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="Mobile Money">Mobile Money</option>
                <option value="Bank Deposit">Bank Deposit</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Date</label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes / Bank Slip Reference</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. MTN MoMo ID or Bank slip reference"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
        </form>
      </Modal>

      {/* Printable Fee Receipt Modal */}
      <Modal
        open={Boolean(receiptPreview)}
        title="Official School Payment Receipt"
        subtitle="Hanna Islamic Primary School · P.O Box 1, Butaleja Uganda"
        onClose={() => setReceiptPreview(null)}
        maxWidthClass="max-w-3xl"
        printable
        bodyClassName="p-4 sm:p-6 bg-[#F3F6FA] max-h-[82vh] overflow-y-auto"
      >
        {receiptPreview && (() => {
          const totals = getReceiptTotals(receiptPreview);
          const { termLabel, yearLabel } = parseTermYear(receiptPreview.term_year);
          const wordsText = numberToUgxWords(receiptPreview.amount_paid);
          const acctName = receiptPreview.account_name || getAccountNameForCategory(receiptPreview.payment_category);
          const handlePrint = () => {
            const prevTitle = document.title;
            document.title = `Receipt_${receiptPreview.receipt_number}`;
            window.print();
            setTimeout(() => {
              document.title = prevTitle;
            }, 300);
          };

          return (
            <div className="space-y-4">
              {/* Top-Right Action Bar */}
              <div className="no-print max-w-[660px] mx-auto flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#16803C] hover:bg-[#126830] px-4 py-2 text-sm font-semibold text-white transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={() => void downloadReceiptPdf(receiptPreview, totals)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B63CE] hover:bg-[#0952AD] px-4 py-2 text-sm font-semibold text-white transition-colors cursor-pointer"
                >
                  <FileDown className="w-4 h-4" />
                  <span>Export PDF</span>
                </button>
              </div>

              {/* Official Receipt Card */}
              <div className="mx-auto max-w-[660px] bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden print:shadow-none print:border-slate-300">
                {/* Top Royal Blue Accent Bar */}
                <div className="h-1.5 w-full bg-[#0B63CE]" />

                <div className="p-6 sm:p-8 space-y-4">
                  {/* School Crest & Heading */}
                  <div className="text-center">
                    <div className="flex justify-center">
                      <SchoolCrest className="w-16 h-14" />
                    </div>
                    <h3 className="mt-2 font-display text-lg sm:text-xl font-extrabold text-[#0B4EA2] tracking-wide uppercase">
                      HANNA ISLAMIC PRIMARY SCHOOL
                    </h3>
                    <p className="text-xs font-medium text-slate-600 uppercase tracking-wide mt-0.5">
                      P.O BOX 1, BUTALEJA UGANDA
                    </p>
                    <div className="mt-2.5 inline-block rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
                      OFFICIAL SCHOOL PAYMENT RECEIPT
                    </div>
                  </div>

                  {/* Dashed Divider */}
                  <div className="border-t border-dashed border-slate-300" />

                  {/* Structured Metadata Rows */}
                  <div className="space-y-2.5 text-xs sm:text-sm text-slate-800">
                    {/* Row 1: Receipt No & Date */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5">
                        <span className="font-bold text-slate-900">Receipt No: </span>
                        <span className="font-mono text-slate-800">{receiptPreview.receipt_number}</span>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5">
                        <span className="font-bold text-slate-900">Date: </span>
                        <span className="font-mono text-slate-800">{receiptPreview.payment_date}</span>
                      </div>
                    </div>

                    {/* Row 2: Student ID, Class, Term */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5">
                        <span className="font-bold text-slate-900">Student ID: </span>
                        <span className="font-mono text-slate-800">{receiptPreview.admission_number}</span>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5">
                        <span className="font-bold text-slate-900">Class: </span>
                        <span className="uppercase text-slate-800">{receiptPreview.class_label}</span>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5">
                        <span className="font-bold text-slate-900">Term: </span>
                        <span className="uppercase text-slate-800">{termLabel}</span>
                      </div>
                    </div>

                    {/* Row 3: Year & Full Name */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-5 rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5">
                        <span className="font-bold text-slate-900">Year: </span>
                        <span className="font-mono text-slate-800">{yearLabel}</span>
                      </div>
                      <div className="sm:col-span-7 rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5">
                        <span className="font-bold text-slate-900">Full Name: </span>
                        <span className="uppercase text-slate-800">{receiptPreview.student_name}</span>
                      </div>
                    </div>

                    {/* Row 4: Bursary Category & Account */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5">
                        <span className="font-bold text-slate-900">Category: </span>
                        <span className="text-slate-800">{receiptPreview.payment_category || 'Tuition Fees'}</span>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5">
                        <span className="font-bold text-slate-900">Bursary Account: </span>
                        <span className="font-semibold text-[#0B63CE]">{acctName}</span>
                      </div>
                    </div>
                  </div>

                  {/* Highlighted Amount Paid Box */}
                  <div className="rounded-lg border border-emerald-200 bg-[#EBF7EF] py-3.5 px-4 text-center">
                    <p className="font-display text-lg sm:text-xl font-bold text-[#0F764A] tabular-nums">
                      Amount Paid: {formatUgx(receiptPreview.amount_paid)}
                    </p>
                  </div>

                  {/* Highlighted Amount in Words Box */}
                  <div className="rounded-lg border border-amber-200 bg-[#FFF8EB] py-2.5 px-4 text-xs sm:text-sm text-slate-800">
                    <span className="font-bold text-slate-900">Amount in Words: </span>
                    <span className="uppercase">{wordsText}</span>
                  </div>

                  {/* Financial Summary 2x2 Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs sm:text-sm text-slate-800">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5 tabular-nums">
                      <span className="font-bold text-slate-900">Total Fees: </span>
                      <span>{formatUgx(totals.termlyFee)}</span>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5 tabular-nums">
                      <span className="font-bold text-slate-900">Total Paid: </span>
                      <span>{formatUgx(totals.totalPaid)}</span>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5 tabular-nums">
                      <span className="font-bold text-slate-900">Balance: </span>
                      <span>{formatUgx(totals.balance)}</span>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/75 px-3.5 py-2.5">
                      <span className="font-bold text-slate-900">Payment Method: </span>
                      <span>{receiptPreview.payment_method}</span>
                    </div>
                  </div>

                  {/* Signature & Stamp Footer */}
                  <div className="pt-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs sm:text-sm text-slate-700">
                    <div>
                      <span>Bursar Signature: </span>
                      <span className="inline-block w-32 border-b border-slate-500 align-baseline ml-1" />
                    </div>
                    <div>
                      <span>School Stamp: </span>
                      <span className="inline-block w-32 border-b border-slate-500 align-baseline ml-1" />
                    </div>
                  </div>
                </div>

                {/* Bottom Emerald Green Accent Bar */}
                <div className="h-1.5 w-full bg-[#0A8F3E]" />
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Void / Archive Receipt Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Void Receipt & Move to Recycle Bin?"
        subtitle={
          deleteTarget
            ? `${deleteTarget.receipt_number} · ${deleteTarget.student_name} (${formatUgx(deleteTarget.amount_paid)})`
            : undefined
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
              {deleting ? 'Voiding...' : 'Move to Recycle Bin'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700 leading-relaxed">
          Voiding this receipt will recalculate the learner&apos;s balance and archive the transaction in the{' '}
          <strong>Recycle Bin</strong> where only the Admin or Director can restore or purge it.
        </p>
      </Modal>
    </div>
  );
};
