import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Printer, Trash2, Users } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx } from '../shared/grading.ts';
import {
  hasPermission,
  isAdminOrDirector,
  type AuthUser,
  type SchoolClass,
  type StaffMember,
  type Student,
} from '../shared/types.ts';
import { Modal } from './Modal.tsx';
import { SchoolReportHeader } from './SchoolReportHeader.tsx';

interface ClassesViewProps {
  user: AuthUser;
  initialMode?: 'manage' | 'list';
  openCreateOnMount?: boolean;
  onConsumeQuickAction?: () => void;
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
  'Tahfiz',
];

export const ClassesView: React.FC<ClassesViewProps> = ({
  user,
  initialMode = 'manage',
  openCreateOnMount = false,
  onConsumeQuickAction,
}) => {
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [viewMode, setViewMode] = useState<'manage' | 'list'>(initialMode);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SchoolClass | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [className, setClassName] = useState('P7');
  const [stream, setStream] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [tuitionFee, setTuitionFee] = useState('180000');
  const [boardingTuitionFee, setBoardingTuitionFee] = useState('450000');
  const [deleteTarget, setDeleteTarget] = useState<SchoolClass | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isAdmin = isAdminOrDirector(user);
  const canEditClass = isAdmin || hasPermission(user, 'classes') || hasPermission(user, 'finance');
  const canEditFee = isAdmin || hasPermission(user, 'finance');
  const isFinanceAuthorized = hasPermission(user, 'finance') || hasPermission(user, 'dashboard_finance');

  useEffect(() => {
    setViewMode(initialMode);
  }, [initialMode]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [clsRes, stfRes, stuRes] = await Promise.all([
        apiFetch<{ classes: SchoolClass[] }>('/api/classes'),
        apiFetch<{ staff: StaffMember[] }>('/api/staff'),
        apiFetch<{ students: Student[] }>('/api/students?status=Active'),
      ]);
      setClasses(clsRes.classes);
      setStaff(stfRes.staff.filter((s) => s.role === 'Teacher' || s.role === 'Administrator'));
      setStudents(stuRes.students);
      setSelectedClassId((prev) => prev || (clsRes.classes[0]?.id ? String(clsRes.classes[0].id) : ''));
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

  const openCreate = useCallback(() => {
    setEditing(null);
    setClassName('P4');
    setStream('Blue');
    setTeacherId('');
    setTuitionFee('150000');
    setBoardingTuitionFee('400000');
    setFormError(null);
    setModalOpen(true);
  }, []);

  useEffect(() => {
    if (openCreateOnMount && isAdmin) {
      openCreate();
      onConsumeQuickAction?.();
    }
  }, [openCreateOnMount, isAdmin, openCreate, onConsumeQuickAction]);

  const openEdit = (c: SchoolClass) => {
    setEditing(c);
    setClassName(c.class_name);
    setStream(c.stream);
    setTeacherId(c.class_teacher_id ? String(c.class_teacher_id) : '');
    setTuitionFee(String(c.termly_tuition_fee));
    setBoardingTuitionFee(String(c.boarding_tuition_fee ?? 400000));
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
        boarding_tuition_fee: Number(boardingTuitionFee),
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

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/classes/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete class.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const selectedClass = classes.find((c) => String(c.id) === selectedClassId) ?? null;
  const classRoster = students.filter((s) => String(s.class_id) === selectedClassId);

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            {viewMode === 'list' ? 'Class Student Lists' : 'Classes & Fee Structure'}
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Nursery, Lower Primary, and Upper Primary streams (Baby Class – P7)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('manage')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                viewMode === 'manage' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Manage Classes
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Class List
            </button>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreate}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Class</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {viewMode === 'manage' ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-blue-600 text-white text-xs font-semibold uppercase">
                  <th className="py-3 px-4">Class Name</th>
                  <th className="py-3 px-4">Stream</th>
                  <th className="py-3 px-4">Class Teacher</th>
                  {isFinanceAuthorized && <th className="py-3 px-4 text-right">Day Tuition</th>}
                  {isFinanceAuthorized && <th className="py-3 px-4 text-right">Boarding Tuition</th>}
                  <th className="py-3 px-4 text-right">Enrolled Pupils</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={isFinanceAuthorized ? 7 : 5} className="py-10 text-center text-sm text-slate-500">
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
                      {isFinanceAuthorized && (
                        <td className="py-3 px-4 text-right font-mono font-semibold text-blue-700 tabular-nums whitespace-nowrap">
                          {formatUgx(c.boarding_tuition_fee)}
                        </td>
                      )}
                      <td className="py-3 px-4 text-right font-mono font-medium text-blue-700 tabular-nums whitespace-nowrap">
                        {c.student_count}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedClassId(String(c.id));
                              setViewMode('list');
                            }}
                            title="View Class List"
                            className="inline-flex items-center gap-1 rounded-md bg-cyan-500 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-600 cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>List</span>
                          </button>
                          {canEditClass && (
                            <button
                              type="button"
                              onClick={() => openEdit(c)}
                              title="Edit Class"
                              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(c)}
                              title="Move Class to Recycle Bin"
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
      ) : (
        <div className="space-y-4">
          <div className="no-print rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">Select Class:</label>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_label} ({c.student_count} pupils)
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16803C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#126830] cursor-pointer self-start sm:self-auto"
            >
              <Printer className="w-4 h-4" />
              <span>Print Class List</span>
            </button>
          </div>

          <div className="print-container rounded-xl border border-slate-200 bg-white overflow-hidden">
            <SchoolReportHeader
              title={`Class Register — ${selectedClass?.full_label ?? 'Class List'}`}
              subtitle={
                selectedClass
                  ? `Class Teacher: ${selectedClass.class_teacher_name ?? 'Unassigned'} · Total Active Pupils: ${classRoster.length}`
                  : undefined
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                    <th className="py-2.5 px-4">#</th>
                    <th className="py-2.5 px-4">Student ID</th>
                    <th className="py-2.5 px-4">Full Name</th>
                    <th className="py-2.5 px-4">Gender</th>
                    <th className="py-2.5 px-4">Guardian</th>
                    <th className="py-2.5 px-4">Guardian Phone</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {classRoster.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                        No active students enrolled in this class yet.
                      </td>
                    </tr>
                  ) : (
                    classRoster.map((st, idx) => (
                      <tr key={st.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">{idx + 1}</td>
                        <td className="py-2.5 px-4 font-mono text-xs font-semibold text-blue-700">{st.admission_number}</td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{st.full_name}</td>
                        <td className="py-2.5 px-4 text-slate-700">{st.gender}</td>
                        <td className="py-2.5 px-4 text-slate-700">{st.guardian_name}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{st.guardian_phone}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? `Edit ${editing.full_label}` : 'Add Class Stream'}
        subtitle="Updating tuition fee automatically recalculates active student balances in this class."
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
              form="class-form"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Class'}
            </button>
          </>
        }
      >
        <form id="class-form" onSubmit={handleSave} className="space-y-4">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Day Tuition Fee (UGX)</label>
              <input
                type="number"
                required
                min={0}
                step={5000}
                disabled={!canEditFee && Boolean(editing)}
                value={tuitionFee}
                onChange={(e) => setTuitionFee(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Boarding Tuition Fee (UGX)</label>
              <input
                type="number"
                required
                min={0}
                step={5000}
                disabled={!canEditFee && Boolean(editing)}
                value={boardingTuitionFee}
                onChange={(e) => setBoardingTuitionFee(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Move Class to Recycle Bin?"
        subtitle={deleteTarget ? deleteTarget.full_label : undefined}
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
          This class stream will be archived in the <strong>Recycle Bin</strong> and can be restored anytime by the
          Admin or Director. (Classes with active students must be emptied or promoted first.)
        </p>
      </Modal>
    </div>
  );
};
