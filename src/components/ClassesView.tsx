import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx } from '../shared/grading.ts';
import type { AuthUser, SchoolClass, StaffMember } from '../shared/types.ts';
import { Modal } from './Modal.tsx';

interface ClassesViewProps {
  user: AuthUser;
}

const CLASS_LEVEL_OPTIONS = [
  'Baby Class',
  'Middle Class',
  'Top Class',
  'P1',
  'P2',
  'P3',
  'P4',
  'P5',
  'P6',
  'P7',
];

export const ClassesView: React.FC<ClassesViewProps> = ({ user }) => {
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SchoolClass | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [className, setClassName] = useState('P7');
  const [stream, setStream] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [tuitionFee, setTuitionFee] = useState('450000');

  const isAdmin = user.role === 'admin';
  const canEditFee = user.role === 'admin' || user.role === 'bursar';
  const isFinanceAuthorized = user.role === 'admin' || user.role === 'bursar';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [clsRes, stfRes] = await Promise.all([
        apiFetch<{ classes: SchoolClass[] }>('/api/classes'),
        apiFetch<{ staff: StaffMember[] }>('/api/staff'),
      ]);
      setClasses(clsRes.classes);
      setStaff(stfRes.staff.filter((s) => s.role === 'Teacher' || s.role === 'Administrator'));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load classes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setClassName('P4');
    setStream('Blue');
    setTeacherId('');
    setTuitionFee('420000');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (c: SchoolClass) => {
    setEditing(c);
    setClassName(c.class_name);
    setStream(c.stream);
    setTeacherId(c.class_teacher_id ? String(c.class_teacher_id) : '');
    setTuitionFee(String(c.termly_tuition_fee));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const payload = {
        class_name: className,
        stream,
        class_teacher_id: teacherId ? Number(teacherId) : null,
        termly_tuition_fee: Number(tuitionFee),
      };
      if (editing) {
        await apiFetch(`/api/classes/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/classes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save class.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: SchoolClass) => {
    if (!window.confirm(`Delete class ${c.full_label}?`)) return;
    try {
      await apiFetch(`/api/classes/${c.id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete class.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Classes & Fee Structure</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Nursery, Lower Primary, and Upper Primary streams (Baby Class – P7)
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Class / Stream</span>
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="py-3 px-4">Class Name</th>
                <th className="py-3 px-4">Stream</th>
                <th className="py-3 px-4">Class Teacher</th>
                {isFinanceAuthorized && <th className="py-3 px-4 text-right">Termly Tuition (UGX)</th>}
                <th className="py-3 px-4 text-right">Enrolled Pupils</th>
                {canEditFee && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    Loading classes...
                  </td>
                </tr>
              ) : (
                classes.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">{c.class_name}</td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{c.stream || '—'}</td>
                    <td className="py-3 px-4 text-slate-700">
                      {c.class_teacher_name ?? <span className="text-slate-400">Unassigned</span>}
                    </td>
                    {isFinanceAuthorized && (
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatUgx(c.termly_tuition_fee)}
                      </td>
                    )}
                    <td className="py-3 px-4 text-right font-mono font-medium text-blue-700 tabular-nums whitespace-nowrap">
                      {c.student_count}
                    </td>
                    {canEditFee && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            title="Edit Class"
                            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDelete(c)}
                              title="Delete Class"
                              className="p-2 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        title={editing ? `Edit ${editing.full_label}` : 'Add Class Stream'}
        subtitle="Updating tuition fee automatically recalculates active student balances in this class."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Level</label>
              <select
                disabled={!isAdmin && Boolean(editing)}
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 focus:border-blue-700 focus:outline-none"
              >
                {CLASS_LEVEL_OPTIONS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Stream Name</label>
              <input
                type="text"
                disabled={!isAdmin && Boolean(editing)}
                value={stream}
                onChange={(e) => setStream(e.target.value)}
                placeholder="e.g. Blue, Red, North"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Teacher</label>
              <select
                disabled={!isAdmin && Boolean(editing)}
                value={teacherId}
                onChange={(e) => setTeacherId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 focus:border-blue-700 focus:outline-none"
              >
                <option value="">Unassigned</option>
                {staff.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Termly Tuition Fee (UGX)</label>
              <input
                type="number"
                required
                min={0}
                step={5000}
                value={tuitionFee}
                onChange={(e) => setTuitionFee(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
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
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Class'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
