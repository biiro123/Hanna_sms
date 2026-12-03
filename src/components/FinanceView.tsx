import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx } from '../shared/grading.ts';
import type { FinancePayment, SchoolClass, Student } from '../shared/types.ts';
import { Modal } from './Modal.tsx';

interface FinanceViewProps {
  openCreateOnMount?: boolean;
  onConsumeQuickAction?: () => void;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  openCreateOnMount = false,
  onConsumeQuickAction,
}) => {
  const [payments, setPayments] = useState<FinancePayment[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [totalCollected, setTotalCollected] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [activeTab, setActiveTab] = useState<'payments' | 'balances'>('payments');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FinancePayment | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [receiptNumber, setReceiptNumber] = useState('');
  const [studentId, setStudentId] = useState('');
  const [termYear, setTermYear] = useState('Term 2 2026');
  const [amountPaid, setAmountPaid] = useState('250000');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Mobile Money' | 'Bank Deposit'>('Mobile Money');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  const [receiptPreview, setReceiptPreview] = useState<FinancePayment | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (classFilter) params.set('class_id', classFilter);
      if (methodFilter) params.set('method', methodFilter);

      const [finRes, studRes, clsRes] = await Promise.all([
        apiFetch<{ payments: FinancePayment[]; summary: { total_collected: number } }>(
          `/api/finance?${params.toString()}`
        ),
        apiFetch<{ students: Student[] }>('/api/students'),
        apiFetch<{ classes: SchoolClass[] }>('/api/classes'),
      ]);
      setPayments(finRes.payments);
      setTotalCollected(finRes.summary.total_collected);
      setStudents(studRes.students);
      setClasses(clsRes.classes);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load finance records.');
    } finally {
      setLoading(false);
    }
  }, [search, classFilter, methodFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = useCallback(() => {
    setEditing(null);
    const nextCode = `RCT-2026-${1001 + payments.length}`;
    setReceiptNumber(nextCode);
    const pendingStudent = students.find((s) => s.status === 'Active' && s.fee_balance > 0) ?? students[0];
    setStudentId(pendingStudent ? String(pendingStudent.id) : '');
    setTermYear('Term 2 2026');
    setAmountPaid(pendingStudent && pendingStudent.fee_balance > 0 ? String(pendingStudent.fee_balance) : '250000');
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
    setAmountPaid(String(p.amount_paid));
    setPaymentMethod(p.payment_method);
    setPaymentDate(p.payment_date);
    setNotes(p.notes);
    setFormError(null);
    setModalOpen(true);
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

  const handleDelete = async (p: FinancePayment) => {
    if (!window.confirm(`Void receipt ${p.receipt_number} for ${p.student_name}?`)) return;
    try {
      await apiFetch(`/api/finance/${p.id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete payment.');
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
  const totalOutstanding = filteredBalances.reduce((acc, s) => acc + s.fee_balance, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Tuition & Fee Ledger</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Fee collections in UGX with automated student balance reconciliation
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Record Fee Payment</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Collected (All Receipts)</p>
          <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
            {formatUgx(totalCollected)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Outstanding Tuition Balances</p>
          <p className="mt-1 font-mono text-xl font-semibold text-amber-700 tabular-nums">
            {formatUgx(totalOutstanding)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Fee Clearance Standing</p>
          <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
            {clearedCount} Cleared · {pendingCount} Pending
          </p>
        </div>
      </div>

      {/* Segmented View Tabs + Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center gap-3">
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

        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                  <th className="py-3 px-4">Student & Class</th>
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
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                      Loading payment receipts...
                    </td>
                  </tr>
                ) : payments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                      No payment records found.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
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
                        <p className="text-slate-800 whitespace-nowrap">{p.term_year}</p>
                        <p className="font-mono text-xs text-slate-500">{p.payment_date}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        <p>{p.payment_method}</p>
                        <p className="text-slate-400">By {p.recorded_by}</p>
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
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            title="Void Payment"
                            className="p-2 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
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
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4 text-right">Termly Tuition</th>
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
                    <td className="py-3 px-4 font-semibold text-slate-900">{s.full_name}</td>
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

      {/* Record / Edit Payment Modal */}
      <Modal
        open={modalOpen}
        title={editing ? `Edit Receipt ${editing.receipt_number}` : 'Record Tuition Payment'}
        subtitle="Student fee balance updates automatically upon saving."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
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
                <option value="Term 1 2026">Term 1 2026</option>
                <option value="Term 2 2026">Term 2 2026</option>
                <option value="Term 3 2026">Term 3 2026</option>
              </select>
            </div>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount Paid (UGX)</label>
              <input
                type="number"
                required
                min={1000}
                step={1000}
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

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Recording...' : editing ? 'Update Payment' : 'Save Fee Receipt'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Fee Receipt Modal */}
      <Modal
        open={Boolean(receiptPreview)}
        title="Official School Fee Receipt"
        subtitle="Hanna Primary School · Kampala, Uganda"
        onClose={() => setReceiptPreview(null)}
      >
        {receiptPreview && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 p-4 space-y-3 text-sm">
              <div className="flex justify-between items-start border-b border-slate-200 pb-3">
                <div>
                  <p className="font-display font-bold text-base text-slate-900">HANNA PRIMARY SCHOOL</p>
                  <p className="text-xs text-slate-500">Bursar Office · Official Tuition Receipt</p>
                </div>
                <p className="font-mono text-sm font-bold text-blue-700">{receiptPreview.receipt_number}</p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-500">Student Name</p>
                  <p className="font-semibold text-slate-900">{receiptPreview.student_name}</p>
                </div>
                <div>
                  <p className="text-slate-500">Admission No. & Class</p>
                  <p className="font-mono text-slate-900">
                    {receiptPreview.admission_number} · {receiptPreview.class_label}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Term & Payment Date</p>
                  <p className="text-slate-900">
                    {receiptPreview.term_year} · {receiptPreview.payment_date}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Payment Method</p>
                  <p className="text-slate-900">{receiptPreview.payment_method}</p>
                </div>
              </div>
              <div className="border-t border-slate-200 pt-3 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Amount Received</span>
                <span className="font-mono text-lg font-bold text-emerald-700 tabular-nums">
                  {formatUgx(receiptPreview.amount_paid)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Remaining Term Balance</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatUgx(receiptPreview.student_balance ?? 0)}
                </span>
              </div>
              <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                Recorded by: {receiptPreview.recorded_by}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Receipt</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
