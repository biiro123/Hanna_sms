import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import {
  canAccessRecycleBin,
  type AuthUser,
  type RecycleBinEntityType,
  type RecycleBinItem,
} from '../shared/types.ts';
import { Modal } from './Modal.tsx';

interface RecycleBinViewProps {
  user: AuthUser;
}

const ENTITY_OPTIONS: Array<{ value: 'ALL' | RecycleBinEntityType; label: string }> = [
  { value: 'ALL', label: 'All Deleted Items' },
  { value: 'student', label: 'Students' },
  { value: 'staff', label: 'Staff & Teachers' },
  { value: 'class', label: 'Classes' },
  { value: 'payment', label: 'Fee Receipts' },
  { value: 'expense', label: 'School Expenses' },
  { value: 'staff_payment', label: 'Staff Salary Vouchers' },
  { value: 'academic_mark', label: 'Exam Marks' },
  { value: 'subject', label: 'Subjects' },
  { value: 'subject_assignment', label: 'Subject Assignments' },
  { value: 'user', label: 'User Accounts' },
  { value: 'website_media', label: 'Website Images' },
  { value: 'fee_category', label: 'Fee Categories' },
  { value: 'school_term', label: 'School Terms' },
  { value: 'fee_structure', label: 'Fee Structures' },
];

const ENTITY_LABELS: Record<RecycleBinEntityType, string> = {
  student: 'Student',
  staff: 'Staff',
  class: 'Class',
  payment: 'Fee Receipt',
  expense: 'Expense',
  staff_payment: 'Staff Payment',
  academic_mark: 'Exam Mark',
  subject: 'Subject',
  subject_assignment: 'Subject Assignment',
  user: 'User Account',
  website_media: 'Website Photo',
  fee_category: 'Fee Category',
  school_term: 'School Term',
  fee_structure: 'Fee Structure',
};

export const RecycleBinView: React.FC<RecycleBinViewProps> = ({ user }) => {
  const [items, setItems] = useState<RecycleBinItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [entityFilter, setEntityFilter] = useState<'ALL' | RecycleBinEntityType>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    mode: 'restore' | 'purge';
    item: RecycleBinItem;
  } | null>(null);

  const authorized = canAccessRecycleBin(user);

  const loadItems = useCallback(async () => {
    if (!authorized) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (entityFilter !== 'ALL') qs.set('entity_type', entityFilter);
      if (search.trim()) qs.set('search', search.trim());
      const url = qs.toString() ? `/api/recycle-bin?${qs.toString()}` : '/api/recycle-bin';
      const data = await apiFetch<{ items: RecycleBinItem[] }>(url);
      setItems(data.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load Recycle Bin items.');
    } finally {
      setLoading(false);
    }
  }, [authorized, entityFilter, search]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const { mode, item } = confirmAction;
    setBusyId(item.id);
    setError(null);
    setFeedback(null);

    try {
      if (mode === 'restore') {
        await apiFetch<{ ok: boolean; display_name: string }>(`/api/recycle-bin/${item.id}/restore`, {
          method: 'POST',
        });
        setFeedback(`Restored "${item.display_name}" back to active school records.`);
      } else {
        await apiFetch<{ ok: boolean }>(`/api/recycle-bin/${item.id}`, {
          method: 'DELETE',
        });
        setFeedback(`Permanently removed "${item.display_name}" from Recycle Bin.`);
      }
      setConfirmAction(null);
      await loadItems();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed. Please try again.');
      setConfirmAction(null);
    } finally {
      setBusyId(null);
    }
  };

  if (!authorized) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 flex items-start gap-3 text-red-900">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
        <div>
          <h2 className="font-display text-base font-bold">Restricted Access</h2>
          <p className="text-sm mt-1">
            Only the System Administrator and School Director are permitted to view or restore records in the Recycle Bin.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">School Recycle Bin</h2>
          <p className="text-sm text-slate-600">
            Admin &amp; Director archive of deleted records. Restore items cleanly or purge permanently.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadItems()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700 cursor-pointer self-start"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Archive</span>
        </button>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-900">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">{error}</div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search deleted record, ID, or user..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter deleted feature type"
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value as 'ALL' | RecycleBinEntityType)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
        >
          {ENTITY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Feature</th>
                <th className="py-3 px-4">Deleted Record</th>
                <th className="py-3 px-4">Deleted By</th>
                <th className="py-3 px-4">Deleted On</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                    Loading Recycle Bin...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-sm text-slate-500">
                    Recycle Bin is empty for this filter.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="inline-block rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        {ENTITY_LABELS[item.entity_type] || item.entity_type}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{item.display_name}</p>
                      <p className="text-xs text-slate-500">{item.summary}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-700">
                      <span className="font-semibold text-slate-900">{item.deleted_by}</span>{' '}
                      <span className="text-slate-500 uppercase">({item.deleted_by_role})</span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-500 tabular-nums">
                      {new Date(item.deleted_at).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => setConfirmAction({ mode: 'restore', item })}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restore</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => setConfirmAction({ mode: 'purge', item })}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Purge</span>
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

      <Modal
        open={Boolean(confirmAction)}
        title={confirmAction?.mode === 'restore' ? 'Restore Record' : 'Permanently Delete Record'}
        subtitle={confirmAction ? `${ENTITY_LABELS[confirmAction.item.entity_type] || confirmAction.item.entity_type}: ${confirmAction.item.display_name}` : undefined}
        onClose={() => !busyId && setConfirmAction(null)}
        maxWidthClass="max-w-md"
        footer={
          confirmAction ? (
            <>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => setConfirmAction(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void executeConfirmedAction()}
                className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer ${
                  confirmAction.mode === 'restore'
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-red-700 hover:bg-red-800'
                }`}
              >
                {busyId
                  ? 'Working...'
                  : confirmAction.mode === 'restore'
                    ? 'Confirm Restore'
                    : 'Delete Forever'}
              </button>
            </>
          ) : undefined
        }
      >
        {confirmAction && (
          <div className="space-y-2 text-sm text-slate-700">
            {confirmAction.mode === 'restore' ? (
              <p>
                Restore <strong>{confirmAction.item.display_name}</strong> ({confirmAction.item.summary}) back into live school records?
              </p>
            ) : (
              <p>
                Permanently erase <strong>{confirmAction.item.display_name}</strong> from the Recycle Bin? This action cannot be undone.
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
