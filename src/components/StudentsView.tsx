import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx } from '../shared/grading.ts';
import type { AcademicMark, AuthUser, FinancePayment, SchoolClass, Student } from '../shared/types.ts';
import { Modal } from './Modal.tsx';

interface StudentsViewProps {
  user: AuthUser;
  openCreateOnMount?: boolean;
  onConsumeQuickAction?: () => void;
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  user,
  openCreateOnMount = false,
  onConsumeQuickAction,
}) => {
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [profileOpen, setProfileOpen] = useState(false);
  const [profileData, setProfileData] = useState<{
    student: Student;
    payments: FinancePayment[];
    marks: AcademicMark[];
  } | null>(null);

  // Form fields
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female'>('Female');
  const [dateOfBirth, setDateOfBirth] = useState('2014-05-15');
  const [classId, setClassId] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('+256 ');
  const [admissionDate, setAdmissionDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');

  const isFinanceAuthorized = user.role === 'admin' || user.role === 'bursar';
  const canEdit = user.role === 'admin' || user.role === 'bursar';
  const canDelete = user.role === 'admin';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (classFilter) params.set('class_id', classFilter);
      if (statusFilter) params.set('status', statusFilter);

      const [studRes, clsRes] = await Promise.all([
        apiFetch<{ students: Student[] }>(`/api/students?${params.toString()}`),
        apiFetch<{ classes: SchoolClass[] }>('/api/classes'),
      ]);
      setStudents(studRes.students);
      setClasses(clsRes.classes);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  }, [search, classFilter, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateModal = useCallback(() => {
    setEditing(null);
    const nextNum = String(students.length + 1).padStart(3, '0');
    setAdmissionNumber(`HMS/2026/${nextNum}`);
    setFullName('');
    setGender('Female');
    setDateOfBirth('2014-05-15');
    setClassId(classes[classes.length - 1]?.id ? String(classes[classes.length - 1].id) : '');
    setGuardianName('');
    setGuardianPhone('+256 772 ');
    setAdmissionDate(new Date().toISOString().slice(0, 10));
    setStatus('Active');
    setFormError(null);
    setModalOpen(true);
  }, [students.length, classes]);

  useEffect(() => {
    if (openCreateOnMount && classes.length > 0) {
      openCreateModal();
      onConsumeQuickAction?.();
    }
  }, [openCreateOnMount, classes.length, openCreateModal, onConsumeQuickAction]);

  const openEditModal = (s: Student) => {
    setEditing(s);
    setAdmissionNumber(s.admission_number);
    setFullName(s.full_name);
    setGender(s.gender);
    setDateOfBirth(s.date_of_birth);
    setClassId(String(s.class_id));
    setGuardianName(s.guardian_name);
    setGuardianPhone(s.guardian_phone);
    setAdmissionDate(s.admission_date);
    setStatus(s.status);
    setFormError(null);
    setModalOpen(true);
  };

  const openProfile = async (id: number) => {
    try {
      const res = await apiFetch<{
        student: Student;
        payments: FinancePayment[];
        marks: AcademicMark[];
      }>(`/api/students/${id}`);
      setProfileData(res);
      setProfileOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load student profile.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const payload = {
        admission_number: admissionNumber,
        full_name: fullName,
        gender,
        date_of_birth: dateOfBirth,
        class_id: Number(classId),
        guardian_name: guardianName,
        guardian_phone: guardianPhone,
        admission_date: admissionDate,
        status,
      };
      if (editing) {
        await apiFetch(`/api/students/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/students', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save student.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (s: Student) => {
    if (!window.confirm(`Remove student ${s.full_name} (${s.admission_number}) and all associated records?`)) {
      return;
    }
    try {
      await apiFetch(`/api/students/${s.id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove student.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Student Registry</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Enrolled learners across Nursery through Primary Seven
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Register Student</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, admission no., or guardian..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
        </div>
        <select
          aria-label="Filter by class"
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
        >
          <option value="">All Classes & Streams</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.full_label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
        >
          <option value="">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {/* Responsive Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="py-3 px-4">Admission No.</th>
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-4">Class</th>
                <th className="py-3 px-4">Guardian Contact</th>
                {isFinanceAuthorized && <th className="py-3 px-4 text-right">Fee Balance</th>}
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={isFinanceAuthorized ? 7 : 6} className="py-10 text-center text-sm text-slate-500">
                    Loading student records...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={isFinanceAuthorized ? 7 : 6} className="py-10 text-center text-sm text-slate-500">
                    No students match the current filters.
                  </td>
                </tr>
              ) : (
                students.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                      {s.admission_number}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => openProfile(s.id)}
                        className="font-semibold text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                      >
                        {s.full_name}
                      </button>
                      <p className="text-xs text-slate-500">
                        {s.gender} · DOB {s.date_of_birth}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{s.class_label}</td>
                    <td className="py-3 px-4">
                      <p className="text-slate-900">{s.guardian_name}</p>
                      <p className="font-mono text-xs text-slate-500">{s.guardian_phone}</p>
                    </td>
                    {isFinanceAuthorized && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <p
                          className={`font-mono font-semibold tabular-nums ${
                            s.fee_balance === 0 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {s.fee_balance === 0 ? 'Cleared' : formatUgx(s.fee_balance)}
                        </p>
                        <p className="font-mono text-xs text-slate-500 tabular-nums">
                          Paid {formatUgx(s.total_paid)}
                        </p>
                      </td>
                    )}
                    <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                      <span className={s.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'}>
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openProfile(s.id)}
                          title="View Student Profile"
                          className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            title="Edit Student"
                            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(s)}
                            title="Delete Student"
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

      {/* Add / Edit Student Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Update Student Record' : 'Register New Student'}
        subtitle="All changes are recorded in the school audit log."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admission Number</label>
              <input
                type="text"
                required
                value={admissionNumber}
                onChange={(e) => setAdmissionNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Nakato Grace"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as 'Male' | 'Female')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
              <input
                type="date"
                required
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class & Stream</label>
              <select
                required
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="" disabled>Select class</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Full Name</label>
              <input
                type="text"
                required
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                placeholder="e.g. Mr. Kiggundu Robert"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Phone</label>
              <input
                type="text"
                required
                value={guardianPhone}
                onChange={(e) => setGuardianPhone(e.target.value)}
                placeholder="+256 772 ..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admission Date</label>
              <input
                type="date"
                required
                value={admissionDate}
                onChange={(e) => setAdmissionDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'Active' | 'Inactive')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Register Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Student Profile Detail Modal */}
      <Modal
        open={profileOpen}
        title={profileData?.student.full_name ?? 'Student Profile'}
        subtitle={
          profileData
            ? `${profileData.student.admission_number} · ${profileData.student.class_label} · ${profileData.student.status}`
            : ''
        }
        maxWidthClass="max-w-2xl"
        onClose={() => setProfileOpen(false)}
      >
        {profileData && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm pb-4 border-b border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Gender & DOB</p>
                <p className="font-medium text-slate-900">
                  {profileData.student.gender} · {profileData.student.date_of_birth}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Guardian</p>
                <p className="font-medium text-slate-900">{profileData.student.guardian_name}</p>
                <p className="font-mono text-xs text-slate-500">{profileData.student.guardian_phone}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Admission Date</p>
                <p className="font-mono text-slate-900">{profileData.student.admission_date}</p>
              </div>
            </div>

            {isFinanceAuthorized && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-display text-sm font-semibold text-slate-900">Fee Payment History</h4>
                  <p className="font-mono text-xs font-semibold tabular-nums text-slate-700">
                    Balance:{' '}
                    <span className={profileData.student.fee_balance === 0 ? 'text-emerald-700' : 'text-amber-700'}>
                      {formatUgx(profileData.student.fee_balance)}
                    </span>
                  </p>
                </div>
                {profileData.payments.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">No tuition payments recorded for this student.</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3">Receipt</th>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Method</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {profileData.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2 px-3 font-mono">{p.receipt_number}</td>
                            <td className="py-2 px-3 font-mono">{p.payment_date}</td>
                            <td className="py-2 px-3">{p.payment_method}</td>
                            <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                              {formatUgx(p.amount_paid)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div>
              <h4 className="font-display text-sm font-semibold text-slate-900 mb-2">Academic Examination Records</h4>
              {profileData.marks.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">No exam marks recorded yet.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Exam</th>
                        <th className="py-2 px-3 text-right">ENG</th>
                        <th className="py-2 px-3 text-right">MTC</th>
                        <th className="py-2 px-3 text-right">SCI</th>
                        <th className="py-2 px-3 text-right">SST</th>
                        <th className="py-2 px-3 text-right">Agg.</th>
                        <th className="py-2 px-3">Division</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {profileData.marks.map((m) => (
                        <tr key={m.id}>
                          <td className="py-2 px-3">
                            <p className="font-medium text-slate-900">{m.exam_name}</p>
                            <p className="text-slate-500">{m.term_year}</p>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {m.english_score} ({m.english_grade})
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {m.math_score} ({m.math_grade})
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {m.science_score} ({m.science_grade})
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {m.sst_score} ({m.sst_grade})
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-blue-700 tabular-nums">
                            {m.aggregate_score}
                          </td>
                          <td className="py-2 px-3 font-semibold text-emerald-700">{m.division}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
