import React, { useCallback, useEffect, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx, numberToUgxWords } from '../shared/grading.ts';
import { downloadStaffPaymentReceiptPdf } from '../shared/receiptPdf.ts';
import {
  isAdminOrDirector,
  type AuthUser,
  type StaffMember,
  type StaffPayment,
  type StaffPaymentDemandSummary,
} from '../shared/types.ts';
import { Modal } from './Modal.tsx';
import { SchoolCrest } from './SchoolCrest.tsx';

export type StaffPaymentMode = 'add' | 'manage' | 'list' | 'report';

interface StaffPaymentsViewProps {
  user: AuthUser;
  initialMode?: StaffPaymentMode;
  openCreateOnMount?: boolean;
  onConsumeQuickAction?: () => void;
}

const MONTH_OPTIONS = [
  'All Months',
  'February 2027',
  'March 2027',
  'April 2027',
  'May 2027',
  'June 2027',
  'July 2027',
  'August 2027',
  'September 2027',
  'October 2027',
  'November 2027',
];

export const StaffPaymentsView: React.FC<StaffPaymentsViewProps> = ({
  user,
  initialMode = 'manage',
  openCreateOnMount = false,
  onConsumeQuickAction,
}) => {
  const isAdmin = isAdminOrDirector(user);

  const [mode, setMode] = useState<StaffPaymentMode>(initialMode);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [payments, setPayments] = useState<StaffPayment[]>([]);
  const [demandRows, setDemandRows] = useState<StaffPaymentDemandSummary[]>([]);
  const [nextVoucher, setNextVoucher] = useState('SPV-2027-001');

  const [paySummary, setPaySummary] = useState({ total_demanded: 0, total_paid: 0, total_balance: 0 });
  const [reportSummary, setReportSummary] = useState({
    staff_count: 0,
    total_demanded: 0,
    total_paid: 0,
    total_balance: 0,
  });

  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('All Months');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form Modal / Add Form State
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffPayment | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [voucherNumber, setVoucherNumber] = useState('');
  const [staffId, setStaffId] = useState('');
  const [paymentMonth, setPaymentMonth] = useState('February 2027');
  const [demandedAmount, setDemandedAmount] = useState('1000000');
  const [amountPaid, setAmountPaid] = useState('1000000');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Mobile Money' | 'Bank Transfer'>('Cash');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  // Official Printable Receipt Modal
  const [receiptPreview, setReceiptPreview] = useState<StaffPayment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffPayment | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const payParams = new URLSearchParams();
      if (search.trim()) payParams.set('search', search.trim());
      if (monthFilter && monthFilter !== 'All Months') payParams.set('month', monthFilter);

      const repParams = new URLSearchParams();
      if (search.trim()) repParams.set('search', search.trim());
      if (monthFilter && monthFilter !== 'All Months') repParams.set('month', monthFilter);
      if (roleFilter !== 'ALL') repParams.set('role', roleFilter);

      const [staffRes, payRes, repRes] = await Promise.all([
        apiFetch<{ staff: StaffMember[] }>('/api/staff'),
        apiFetch<{
          payments: StaffPayment[];
          next_voucher_number: string;
          summary: { total_demanded: number; total_paid: number; total_balance: number };
        }>(`/api/staff-payments?${payParams.toString()}`),
        apiFetch<{
          rows: StaffPaymentDemandSummary[];
          summary: { staff_count: number; total_demanded: number; total_paid: number; total_balance: number };
        }>(`/api/staff-payments/demand-report?${repParams.toString()}`),
      ]);

      setStaff(staffRes.staff.filter((s) => s.status === 'Active'));
      setPayments(payRes.payments);
      setNextVoucher(payRes.next_voucher_number);
      setPaySummary(payRes.summary);
      setDemandRows(repRes.rows);
      setReportSummary(repRes.summary);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load staff payment records.');
    } finally {
      setLoading(false);
    }
  }, [search, monthFilter, roleFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = useCallback(
    (preselectedStaffId?: number) => {
      setEditing(null);
      setVoucherNumber(nextVoucher);
      const chosen =
        (preselectedStaffId ? staff.find((s) => s.id === preselectedStaffId) : undefined) ?? staff[0];
      setStaffId(chosen ? String(chosen.id) : '');
      const sal = chosen?.monthly_salary ?? 1000000;
      setDemandedAmount(String(sal));
      setAmountPaid(String(sal));
      setPaymentMonth(monthFilter !== 'All Months' ? monthFilter : 'February 2027');
      setPaymentMethod('Cash');
      setPaymentDate(new Date().toISOString().slice(0, 10));
      setNotes('');
      setFormError(null);
      setModalOpen(true);
    },
    [nextVoucher, staff, monthFilter]
  );

  useEffect(() => {
    if (openCreateOnMount && staff.length > 0) {
      openCreate();
      onConsumeQuickAction?.();
    }
  }, [openCreateOnMount, staff.length, openCreate, onConsumeQuickAction]);

  const handleStaffChange = (newStaffId: string) => {
    setStaffId(newStaffId);
    const found = staff.find((s) => String(s.id) === newStaffId);
    if (found && !editing) {
      const sal = found.monthly_salary ?? 0;
      setDemandedAmount(String(sal));
      setAmountPaid(String(sal));
    }
  };

  const openEdit = (p: StaffPayment) => {
    setEditing(p);
    setVoucherNumber(p.voucher_number);
    setStaffId(String(p.staff_id));
    setPaymentMonth(p.payment_month);
    setDemandedAmount(String(p.demanded_amount));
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
        voucher_number: voucherNumber,
        staff_id: Number(staffId),
        payment_month: paymentMonth,
        demanded_amount: Number(demandedAmount),
        amount_paid: Number(amountPaid),
        payment_method: paymentMethod,
        payment_date: paymentDate,
        notes,
      };
      let savedPayment: StaffPayment;
      if (editing) {
        const res = await apiFetch<{ payment: StaffPayment }>(`/api/staff-payments/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        savedPayment = res.payment;
      } else {
        const res = await apiFetch<{ payment: StaffPayment }>('/api/staff-payments', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        savedPayment = res.payment;
      }
      setModalOpen(false);
      await loadData();
      // Immediately show the printable receipt with signature confirmation
      setReceiptPreview(savedPayment);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save staff payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!isAdmin || !deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/staff-payments/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete payment voucher.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const exportCsv = () => {
    if (mode === 'report') {
      const headers = ['Staff ID', 'Full Name', 'Role', 'Monthly Salary', 'Demanded (UGX)', 'Paid (UGX)', 'Balance Demanded (UGX)', 'Status'];
      const lines = [
        headers.join(','),
        ...demandRows.map((r) =>
          [
            r.staff_code,
            `"${r.full_name.replace(/"/g, '""')}"`,
            r.role,
            r.monthly_salary,
            r.total_demanded,
            r.total_paid,
            r.balance_demanded,
            r.status,
          ].join(',')
        ),
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Staff_Payment_Demand_Report_${monthFilter.replace(/\s+/g, '_')}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const headers = ['Voucher No', 'Date', 'Staff ID', 'Staff Name', 'Role', 'Month', 'Demanded (UGX)', 'Paid (UGX)', 'Balance (UGX)', 'Method', 'Paid By'];
    const lines = [
      headers.join(','),
      ...payments.map((p) =>
        [
          p.voucher_number,
          p.payment_date,
          p.staff_code,
          `"${p.staff_name.replace(/"/g, '""')}"`,
          p.staff_role,
          `"${p.payment_month}"`,
          p.demanded_amount,
          p.amount_paid,
          p.balance_demanded,
          p.payment_method,
          `"${p.paid_by}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Staff_Payments_${monthFilter.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header & Mode Switcher */}
      <div className="no-print bg-white rounded-xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
              <Banknote className="w-5 h-5 text-[#16803C]" />
              Staff Payments &amp; Salary Demand Management
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pay teachers &amp; staff, track demanded balances, and print signed payment vouchers immediately.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openCreate()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16803C] hover:bg-[#126630] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Payment</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B63CE] hover:bg-[#0952AD] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print {mode === 'report' ? 'Report' : 'List'}</span>
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        {/* Sub-navigation tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          {(
            [
              ['manage', 'Manage Payments'],
              ['list', 'Payment List'],
              ['report', 'Payment Report (Staff Demands)'],
            ] as Array<[StaffPaymentMode, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                mode === id
                  ? 'bg-[#0B63CE] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff name, ID, or voucher..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-800 focus:border-[#0B63CE] focus:outline-none"
            />
          </div>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0B63CE] focus:outline-none"
          >
            {MONTH_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          {mode === 'report' && (
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0B63CE] focus:outline-none"
            >
              <option value="ALL">All Staff Roles</option>
              <option value="Teacher">Teacher</option>
              <option value="Administrator">Administrator</option>
              <option value="Bursar">Bursar</option>
              <option value="Support Staff">Support Staff</option>
            </select>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>

      {/* KPI Summary Cards */}
      <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <span className="block text-[11px] font-bold uppercase text-slate-500">
            {mode === 'report' ? 'Total Amount Demanded by Staff' : 'Total Voucher Demand'}
          </span>
          <span className="mt-1 block text-xl font-extrabold text-slate-900">
            {formatUgx(mode === 'report' ? reportSummary.total_demanded : paySummary.total_demanded)}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-emerald-200 p-4 shadow-xs">
          <span className="block text-[11px] font-bold uppercase text-emerald-700">
            Total Paid to Staff
          </span>
          <span className="mt-1 block text-xl font-extrabold text-[#16803C]">
            {formatUgx(mode === 'report' ? reportSummary.total_paid : paySummary.total_paid)}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-amber-200 p-4 shadow-xs">
          <span className="block text-[11px] font-bold uppercase text-amber-800">
            Outstanding Balance Demanded
          </span>
          <span className="mt-1 block text-xl font-extrabold text-amber-700">
            {formatUgx(mode === 'report' ? reportSummary.total_balance : paySummary.total_balance)}
          </span>
        </div>
      </div>

      {/* Main Content Card (Printable when printing list or report) */}
      <div className={`${receiptPreview ? 'no-print' : 'print-container'} bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden`}>
        {/* Print Header */}
        <div className="hidden print:flex flex-col items-center text-center py-4 border-b border-slate-300">
          <SchoolCrest className="w-16 h-14 mb-1" />
          <h2 className="font-display font-extrabold text-lg text-slate-900">
            HANNA ISLAMIC PRIMARY SCHOOL
          </h2>
          <p className="text-xs text-slate-600">P.O BOX 1, BUTALEJA UGANDA</p>
          <p className="text-sm font-bold text-[#0B63CE] mt-1">
            {mode === 'report'
              ? `STAFF PAYMENT DEMAND REPORT (${monthFilter.toUpperCase()})`
              : `STAFF PAYMENT VOUCHERS LIST (${monthFilter.toUpperCase()})`}
          </p>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading staff payments...</div>
        ) : mode === 'report' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#0B63CE] text-white text-left">
                  <th className="py-3 px-3.5 font-bold uppercase">Staff ID</th>
                  <th className="py-3 px-3.5 font-bold uppercase">Staff Name</th>
                  <th className="py-3 px-3.5 font-bold uppercase">Role</th>
                  <th className="py-3 px-3.5 font-bold uppercase text-right">Monthly Salary</th>
                  <th className="py-3 px-3.5 font-bold uppercase text-right">Demanded (UGX)</th>
                  <th className="py-3 px-3.5 font-bold uppercase text-right">Paid (UGX)</th>
                  <th className="py-3 px-3.5 font-bold uppercase text-right">Balance Demanded</th>
                  <th className="py-3 px-3.5 font-bold uppercase text-center">Status</th>
                  <th className="no-print py-3 px-3.5 font-bold uppercase text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {demandRows.map((row) => (
                  <tr key={row.staff_id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3.5 font-mono font-semibold text-slate-700">{row.staff_code}</td>
                    <td className="py-2.5 px-3.5 font-semibold text-slate-900">{row.full_name}</td>
                    <td className="py-2.5 px-3.5 text-slate-600">{row.role}</td>
                    <td className="py-2.5 px-3.5 text-right font-mono">{formatUgx(row.monthly_salary)}</td>
                    <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-slate-900">
                      {formatUgx(row.total_demanded)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono font-bold text-[#16803C]">
                      {formatUgx(row.total_paid)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono font-bold text-amber-700">
                      {formatUgx(row.balance_demanded)}
                    </td>
                    <td className="py-2.5 px-3.5 text-center">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                          row.status === 'Cleared'
                            ? 'bg-emerald-100 text-emerald-800'
                            : row.status === 'Partial'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="no-print py-2.5 px-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openCreate(row.staff_id)}
                        className="inline-flex items-center gap-1 rounded bg-[#16803C] hover:bg-[#126630] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Pay</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {demandRows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      No staff records matched your filters.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-slate-900 border-t-2 border-slate-300">
                  <td colSpan={4} className="py-3 px-3.5 uppercase">
                    Totals ({reportSummary.staff_count} Active Staff)
                  </td>
                  <td className="py-3 px-3.5 text-right font-mono">{formatUgx(reportSummary.total_demanded)}</td>
                  <td className="py-3 px-3.5 text-right font-mono text-[#16803C]">
                    {formatUgx(reportSummary.total_paid)}
                  </td>
                  <td className="py-3 px-3.5 text-right font-mono text-amber-700">
                    {formatUgx(reportSummary.total_balance)}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#0B63CE] text-white text-left">
                  <th className="py-3 px-3.5 font-bold uppercase">Voucher No.</th>
                  <th className="py-3 px-3.5 font-bold uppercase">Staff Member</th>
                  <th className="py-3 px-3.5 font-bold uppercase">Pay Month</th>
                  <th className="py-3 px-3.5 font-bold uppercase text-right">Demanded</th>
                  <th className="py-3 px-3.5 font-bold uppercase text-right">Paid</th>
                  <th className="py-3 px-3.5 font-bold uppercase text-right">Balance</th>
                  <th className="py-3 px-3.5 font-bold uppercase">Method &amp; Date</th>
                  <th className="no-print py-3 px-3.5 font-bold uppercase text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3.5 font-mono font-bold text-[#0B63CE]">{p.voucher_number}</td>
                    <td className="py-2.5 px-3.5">
                      <div className="font-semibold text-slate-900">{p.staff_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.staff_code} &bull; {p.staff_role}
                      </div>
                    </td>
                    <td className="py-2.5 px-3.5 font-medium text-slate-700">{p.payment_month}</td>
                    <td className="py-2.5 px-3.5 text-right font-mono">{formatUgx(p.demanded_amount)}</td>
                    <td className="py-2.5 px-3.5 text-right font-mono font-bold text-[#16803C]">
                      {formatUgx(p.amount_paid)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-amber-700">
                      {formatUgx(p.balance_demanded)}
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-700">
                      <div>{p.payment_method}</div>
                      <div className="text-[11px] text-slate-500">{p.payment_date}</div>
                    </td>
                    <td className="no-print py-2.5 px-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReceiptPreview(p)}
                          className="inline-flex items-center gap-1 rounded bg-[#16803C] hover:bg-[#126630] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          <span>Receipt</span>
                        </button>
                        {mode === 'manage' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(p)}
                              title="Edit voucher"
                              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(p)}
                                title="Move voucher to Recycle Bin"
                                className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {payments.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      No staff payment vouchers recorded for this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Staff Payment Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Payment Voucher (${editing.voucher_number})` : 'Record Staff Salary / Allowance Payment'}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="staff-payment-form"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16803C] hover:bg-[#126630] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save & Open Receipt'}</span>
            </button>
          </>
        }
      >
        <form id="staff-payment-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Voucher Number</label>
              <input
                type="text"
                required
                value={voucherNumber}
                onChange={(e) => setVoucherNumber(e.target.value)}
                readOnly={Boolean(editing)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pay Month / Period</label>
              <input
                type="text"
                required
                value={paymentMonth}
                onChange={(e) => setPaymentMonth(e.target.value)}
                placeholder="e.g. February 2027"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Staff Member</label>
            <select
              value={staffId}
              onChange={(e) => handleStaffChange(e.target.value)}
              disabled={Boolean(editing)}
              required
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.staff_id} — {s.full_name} ({s.role}, Salary: {formatUgx(s.monthly_salary)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount Demanded by Staff (UGX)
              </label>
              <input
                type="number"
                min={0}
                required
                value={demandedAmount}
                onChange={(e) => setDemandedAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount Paid Now (UGX)
              </label>
              <input
                type="number"
                min={1}
                required
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono font-bold text-[#16803C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as 'Cash' | 'Mobile Money' | 'Bank Transfer')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="Cash">Cash</option>
                <option value="Mobile Money">Mobile Money</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Date</label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes / Purpose</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. February salary payment / allowance"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </form>
      </Modal>

      {/* Official Printable Staff Payment Receipt / Voucher with Signature Confirmation */}
      <Modal
        open={Boolean(receiptPreview)}
        onClose={() => setReceiptPreview(null)}
        title="Staff Payment Receipt & Signature Voucher"
      >
        {receiptPreview && (
          <div className="space-y-4">
            <div className="no-print flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void downloadStaffPaymentReceiptPdf(receiptPreview)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B63CE] hover:bg-[#0952AD] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                <span>Download PDF Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16803C] hover:bg-[#126630] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Receipt</span>
              </button>
            </div>

            <div className="print-container bg-white rounded-xl border-2 border-slate-300 overflow-hidden">
              <div className="h-2 bg-[#16B98C]" />
              <div className="p-5 sm:p-6 space-y-4">
                <div className="text-center space-y-1 border-b border-slate-200 pb-3">
                  <SchoolCrest className="w-16 h-14 mx-auto" />
                  <h3 className="font-display font-extrabold text-base sm:text-lg text-slate-900">
                    HANNA ISLAMIC PRIMARY SCHOOL
                  </h3>
                  <p className="text-xs text-slate-600">P.O BOX 1, BUTALEJA UGANDA</p>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#0B63CE] pt-1">
                    STAFF PAYMENT VOUCHER &amp; OFFICIAL RECEIPT
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded bg-slate-50 border border-slate-200 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Voucher No.</span>
                    <span className="font-mono font-bold text-[#0B63CE]">{receiptPreview.voucher_number}</span>
                  </div>
                  <div className="rounded bg-slate-50 border border-slate-200 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Payment Date</span>
                    <span className="font-semibold text-slate-900">{receiptPreview.payment_date}</span>
                  </div>
                  <div className="rounded bg-slate-50 border border-slate-200 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Staff Name</span>
                    <span className="font-bold text-slate-900">{receiptPreview.staff_name}</span>
                  </div>
                  <div className="rounded bg-slate-50 border border-slate-200 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Staff ID / Role</span>
                    <span className="font-semibold text-slate-800">
                      {receiptPreview.staff_code} ({receiptPreview.staff_role})
                    </span>
                  </div>
                  <div className="rounded bg-slate-50 border border-slate-200 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Pay Month / Period</span>
                    <span className="font-semibold text-slate-900">{receiptPreview.payment_month}</span>
                  </div>
                  <div className="rounded bg-slate-50 border border-slate-200 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Payment Method</span>
                    <span className="font-semibold text-slate-900">{receiptPreview.payment_method}</span>
                  </div>
                </div>

                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="block text-[10px] font-bold uppercase text-emerald-700">Amount Paid</span>
                    <span className="text-lg font-extrabold text-emerald-900">
                      {formatUgx(receiptPreview.amount_paid)}
                    </span>
                  </div>
                  <span className="rounded bg-emerald-700 px-2.5 py-1 text-[10px] font-extrabold uppercase text-white">
                    {receiptPreview.balance_demanded <= 0 ? 'PAID IN FULL' : 'PARTIAL PAYMENT'}
                  </span>
                </div>

                <div className="rounded-lg bg-amber-50/70 border border-amber-200 p-2.5 text-xs text-slate-800">
                  <strong className="font-bold">Amount in Words:</strong>{' '}
                  {numberToUgxWords(receiptPreview.amount_paid)}
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded bg-slate-50 border border-slate-200 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Amount Demanded</span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatUgx(receiptPreview.demanded_amount)}
                    </span>
                  </div>
                  <div className="rounded bg-slate-50 border border-slate-200 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">
                      Remaining Balance Demanded
                    </span>
                    <span className="font-mono font-bold text-amber-700">
                      {formatUgx(receiptPreview.balance_demanded)}
                    </span>
                  </div>
                </div>

                {receiptPreview.notes && (
                  <p className="text-xs text-slate-600">
                    <strong>Notes:</strong> {receiptPreview.notes}
                  </p>
                )}

                {/* Signature Confirmation Section */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 text-xs">
                  <div className="rounded-lg border border-slate-300 p-3 space-y-5">
                    <div>
                      <span className="block text-[10px] font-extrabold uppercase text-[#0B63CE]">
                        Paid &amp; Authorized By
                      </span>
                      <span className="font-semibold text-slate-800">{receiptPreview.paid_by}</span>
                    </div>
                    <div className="pt-3 border-b border-slate-400" />
                    <div className="flex justify-between text-[10px] text-slate-500">
                      <span>Bursar / Officer Signature</span>
                      <span>Date: {receiptPreview.payment_date}</span>
                    </div>
                  </div>

                  <div className="rounded-lg border-2 border-emerald-300 bg-emerald-50/30 p-3 space-y-5">
                    <div>
                      <span className="block text-[10px] font-extrabold uppercase text-[#16803C]">
                        Received By (Sign to Confirm Payment)
                      </span>
                      <span className="font-semibold text-slate-900">{receiptPreview.staff_name}</span>
                    </div>
                    <div className="pt-3 border-b border-slate-500" />
                    <div className="flex justify-between text-[10px] text-slate-600">
                      <span>Staff Signature (Paid)</span>
                      <span>Date Signed: ____________</span>
                    </div>
                  </div>
                </div>

                <p className="text-center text-[10px] font-bold uppercase tracking-wider text-slate-500 pt-1">
                  OFFICIAL SCHOOL STAMP &mdash; HANNA ISLAMIC PRIMARY SCHOOL, BUTALEJA
                </p>
              </div>
              <div className="h-1.5 bg-[#0B63CE]" />
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Staff Payment Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Move Salary Voucher to Recycle Bin?"
        subtitle={
          deleteTarget
            ? `${deleteTarget.voucher_number} · ${deleteTarget.staff_name} (${formatUgx(deleteTarget.amount_paid)})`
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
              {deleting ? 'Archiving...' : 'Move to Recycle Bin'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700 leading-relaxed">
          This staff payment voucher will be archived in the <strong>Recycle Bin</strong> where only the Admin or
          Director can restore or permanently remove it.
        </p>
      </Modal>
    </div>
  );
};
