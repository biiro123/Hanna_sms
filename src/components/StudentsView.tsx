import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Eye,
  FileDown,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, apiFetchBlob } from '../lib/api.ts';
import { formatUgx } from '../shared/grading.ts';
import { downloadStudentIdCardPdf } from '../shared/idCardPdf.ts';
import {
  computeStudentIdValidity,
  FEES_2027,
  hasPermission,
  isAdminOrDirector,
  type AcademicMark,
  type AuthUser,
  type FinancePayment,
  type SchoolClass,
  type Student,
} from '../shared/types.ts';
import { Modal } from './Modal.tsx';
import { SchoolCrest } from './SchoolCrest.tsx';

interface StudentsViewProps {
  user: AuthUser;
  openCreateOnMount?: boolean;
  onConsumeQuickAction?: () => void;
}

const AuthPhoto: React.FC<{
  src: string | null;
  alt: string;
  className?: string;
  fallbackText?: string;
}> = ({ src, alt, className = 'w-11 h-11 rounded-full object-cover', fallbackText = 'No Photo' }) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let currentUrl: string | null = null;
    setFailed(false);
    if (!src) {
      setObjectUrl(null);
      return;
    }

    apiFetchBlob(src)
      .then((blob) => {
        if (!active) return;
        currentUrl = URL.createObjectURL(blob);
        setObjectUrl(currentUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [src]);

  if (!src || failed || !objectUrl) {
    return (
      <span className="inline-flex items-center justify-center text-[11px] font-medium text-slate-400">
        {fallbackText}
      </span>
    );
  }

  return <img src={objectUrl} alt={alt} className={className} />;
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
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
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [generatingId, setGeneratingId] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [profileOpen, setProfileOpen] = useState(false);
  const [profileData, setProfileData] = useState<{
    student: Student;
    payments: FinancePayment[];
    marks: AcademicMark[];
  } | null>(null);

  const [idCardStudent, setIdCardStudent] = useState<Student | null>(null);
  const [exportingIdPdf, setExportingIdPdf] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Form fields
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [lin, setLin] = useState('');
  const [idIssuedYear, setIdIssuedYear] = useState(String(new Date().getFullYear()));
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female'>('Female');
  const [dateOfBirth, setDateOfBirth] = useState('2015-05-15');
  const [classId, setClassId] = useState('');
  const [sectionType, setSectionType] = useState<'Day' | 'Boarding'>('Day');
  const [includeLunch, setIncludeLunch] = useState(true);
  const [includeUniform, setIncludeUniform] = useState(false);
  const [includeAdmission, setIncludeAdmission] = useState(true);
  const [customFee, setCustomFee] = useState('');
  const [arrearsBalance, setArrearsBalance] = useState('0');
  const [feeNotes, setFeeNotes] = useState('');
  const [carryForwardOnClassChange, setCarryForwardOnClassChange] = useState(true);
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('+256 ');
  const [admissionDate, setAdmissionDate] = useState(new Date().toISOString().slice(0, 10));
  const [passportPhoto, setPassportPhoto] = useState<string | null>(null);
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');

  const isFinanceAuthorized = hasPermission(user, 'finance') || hasPermission(user, 'dashboard_finance');
  const canEdit = hasPermission(user, 'students');
  const canDelete = isAdminOrDirector(user);

  const selectedFormClassLabel = classes.find((c) => String(c.id) === classId)?.full_label || '';
  const parsedIssuedYear = Number.parseInt(idIssuedYear, 10) || new Date().getFullYear();
  const computedValidUntilYear = computeStudentIdValidity(selectedFormClassLabel, parsedIssuedYear).validUntilYear;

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

  const fetchNextAdmissionNumber = useCallback(async () => {
    setGeneratingId(true);
    try {
      const res = await apiFetch<{ admission_number: string }>('/api/students/next-id');
      setAdmissionNumber(res.admission_number);
    } catch {
      const year = new Date().getFullYear();
      const fallback = `HMS/${year}/${String(students.length + 1).padStart(3, '0')}`;
      setAdmissionNumber(fallback);
    } finally {
      setGeneratingId(false);
    }
  }, [students.length]);

  const openCreateModal = useCallback(() => {
    setEditing(null);
    setAdmissionNumber('');
    setLin('');
    setIdIssuedYear(String(new Date().getFullYear()));
    setFullName('');
    setGender('Female');
    setDateOfBirth('2015-05-15');
    setClassId(classes[classes.length - 1]?.id ? String(classes[classes.length - 1].id) : '');
    setSectionType('Day');
    setIncludeLunch(true);
    setIncludeUniform(false);
    setIncludeAdmission(true);
    setCustomFee('');
    setArrearsBalance('0');
    setFeeNotes('');
    setCarryForwardOnClassChange(true);
    setGuardianName('');
    setGuardianPhone('+256 772 ');
    setAdmissionDate(new Date().toISOString().slice(0, 10));
    setPassportPhoto(null);
    setStatus('Active');
    setFormError(null);
    setModalOpen(true);
    void fetchNextAdmissionNumber();
  }, [classes, fetchNextAdmissionNumber]);

  useEffect(() => {
    if (openCreateOnMount && classes.length > 0) {
      openCreateModal();
      onConsumeQuickAction?.();
    }
  }, [openCreateOnMount, classes.length, openCreateModal, onConsumeQuickAction]);

  const openEditModal = (s: Student) => {
    setEditing(s);
    setAdmissionNumber(s.admission_number);
    setLin(s.lin || '');
    setIdIssuedYear(
      String(s.id_issued_year || Number.parseInt((s.admission_date || '').slice(0, 4), 10) || new Date().getFullYear())
    );
    setFullName(s.full_name);
    setGender(s.gender);
    setDateOfBirth(s.date_of_birth);
    setClassId(String(s.class_id));
    setSectionType(s.section_type === 'Boarding' ? 'Boarding' : 'Day');
    setIncludeLunch(Boolean(s.include_lunch));
    setIncludeUniform(Boolean(s.include_uniform));
    setIncludeAdmission(Boolean(s.include_admission));
    setCustomFee(s.custom_fee !== null && s.custom_fee !== undefined ? String(s.custom_fee) : '');
    setArrearsBalance(String(s.arrears_balance ?? 0));
    setFeeNotes(s.fee_notes ?? '');
    setCarryForwardOnClassChange(true);
    setGuardianName(s.guardian_name);
    setGuardianPhone(s.guardian_phone);
    setAdmissionDate(s.admission_date);
    setPassportPhoto(s.passport_photo);
    setStatus(s.status);
    setFormError(null);
    setModalOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setUploadingPhoto(true);
    try {
      const dataBase64 = await readFileAsBase64(file);
      const res = await apiFetch<{ path: string }>('/api/students/upload', {
        method: 'POST',
        body: JSON.stringify({ dataBase64 }),
      });
      setPassportPhoto(res.path);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Student photo upload failed.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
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
    setSuccessMsg(null);
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        admission_number: editing ? admissionNumber.trim() : admissionNumber.trim() || 'AUTO',
        lin: lin.trim(),
        id_issued_year: parsedIssuedYear,
        id_valid_until_year: computedValidUntilYear,
        full_name: fullName.trim(),
        gender,
        date_of_birth: dateOfBirth,
        class_id: Number(classId),
        section_type: sectionType,
        include_lunch: sectionType === 'Day' && includeLunch,
        include_uniform: includeUniform,
        include_admission: includeAdmission,
        guardian_name: guardianName.trim(),
        guardian_phone: guardianPhone.trim(),
        admission_date: admissionDate,
        passport_photo: passportPhoto,
        status,
      };
      if (isFinanceAuthorized) {
        payload.custom_fee = customFee.trim() === '' ? null : Number(customFee);
        payload.arrears_balance = arrearsBalance.trim() === '' ? 0 : Number(arrearsBalance);
        payload.fee_notes = feeNotes.trim();
        if (editing && Number(classId) !== editing.class_id) {
          payload.carry_forward_balance = carryForwardOnClassChange;
        }
      }
      if (editing) {
        const res = await apiFetch<{ student: Student }>(`/api/students/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setSuccessMsg(
          `Student ${res.student.full_name} (${res.student.admission_number}) has been updated successfully.`
        );
      } else {
        const res = await apiFetch<{ student: Student }>('/api/students', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccessMsg(
          `Student ${res.student.full_name} (${res.student.admission_number}) has been registered successfully.`
        );
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save student.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await apiFetch(`/api/students/${deleteTarget.id}`, { method: 'DELETE' });
      setSuccessMsg(`Moved ${deleteTarget.full_name} (${deleteTarget.admission_number}) to the Recycle Bin.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove student.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Student Registry</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Enrolled learners, passport photos, automatic IDs, and student ID cards
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreateModal}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Register Student</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {successMsg && (
        <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            <span>{successMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="p-1 rounded hover:bg-emerald-100 text-emerald-700 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Responsive Table */}
      <div className="no-print rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-blue-600 text-white text-xs font-semibold tracking-wide uppercase">
                <th className="py-3 px-4 text-center">Photo</th>
                <th className="py-3 px-4">Student ID</th>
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
                  <td colSpan={isFinanceAuthorized ? 8 : 7} className="py-10 text-center text-sm text-slate-500">
                    Loading student records...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={isFinanceAuthorized ? 8 : 7} className="py-10 text-center text-sm text-slate-500">
                    No students match the current filters.
                  </td>
                </tr>
              ) : (
                students.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 text-center">
                      <div className="inline-flex items-center justify-center w-11 h-11 rounded-full border border-blue-200 bg-slate-50 overflow-hidden">
                        <AuthPhoto
                          src={s.passport_photo}
                          alt={`${s.full_name} passport photo`}
                          className="w-11 h-11 rounded-full object-cover"
                          fallbackText="No Photo"
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                      {s.admission_number}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void openProfile(s.id)}
                        className="font-semibold text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                      >
                        {s.full_name}
                      </button>
                      <p className="text-xs text-slate-500">
                        {s.gender} · {s.section_type || 'Day'} Section · DOB {s.date_of_birth}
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
                          {s.custom_fee !== null && s.custom_fee !== undefined ? ' · Negotiated' : ''}
                          {(s.arrears_balance ?? 0) > 0 ? ` · Arrears ${formatUgx(s.arrears_balance)}` : ''}
                        </p>
                      </td>
                    )}
                    <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                      <span className={s.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'}>
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openProfile(s.id)}
                          title="View Student Profile"
                          className="inline-flex items-center gap-1 rounded-md bg-cyan-500 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-600 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            title="Edit Student"
                            className="inline-flex items-center gap-1 rounded-md bg-orange-500 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-600 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(s)}
                            title="Move Student to Recycle Bin"
                            className="inline-flex items-center gap-1 rounded-md bg-red-500 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIdCardStudent(s)}
                          title="Generate Student ID Card"
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>ID Card</span>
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

      {/* Add / Edit Student Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Update Student Record' : 'Register New Student'}
        subtitle="Upload student passport photo (JPG/PNG/WebP). Student ID is automatically generated."
        maxWidthClass="max-w-2xl"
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
              form="student-form"
              disabled={saving || uploadingPhoto}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Register Student'}
            </button>
          </>
        }
      >
        <form id="student-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}

          {/* Student Passport Photo Upload */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-3.5">
              <div className="w-16 h-16 rounded-full border border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
                <AuthPhoto
                  src={passportPhoto}
                  alt="Student passport preview"
                  className="w-16 h-16 rounded-full object-cover"
                  fallbackText="Photo"
                />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-800">Student Passport Photo</p>
                <p className="text-[11px] text-slate-500 mt-0.5">JPEG, PNG, or WebP up to 3 MB for registry & ID card</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-blue-700" />
                <span>{uploadingPhoto ? 'Uploading...' : passportPhoto ? 'Replace Photo' : 'Upload Photo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoUpload}
                  disabled={uploadingPhoto}
                  className="sr-only"
                />
              </label>
              {passportPhoto && (
                <button
                  type="button"
                  onClick={() => setPassportPhoto(null)}
                  title="Remove photo"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Student Admission ID {!editing && <span className="text-emerald-700">(Auto-Generated)</span>}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  required={Boolean(editing)}
                  value={admissionNumber}
                  onChange={(e) => setAdmissionNumber(e.target.value)}
                  placeholder={generatingId ? 'Generating ID...' : 'Auto-generated (e.g. HMS/2027/017)'}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
                />
                {!editing && (
                  <button
                    type="button"
                    onClick={() => void fetchNextAdmissionNumber()}
                    disabled={generatingId}
                    title="Auto-generate next unique Student ID"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${generatingId ? 'animate-spin' : ''}`} />
                    <span>Auto</span>
                  </button>
                )}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Learner Identification Number (LIN)
              </label>
              <input
                type="text"
                value={lin}
                onChange={(e) => setLin(e.target.value)}
                placeholder="e.g. 102938475612"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ID Year Issued</label>
              <input
                type="number"
                min={2020}
                max={2045}
                value={idIssuedYear}
                onChange={(e) => setIdIssuedYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex flex-col justify-center">
              <span className="text-[11px] font-medium text-emerald-800">Auto ID Card Validity</span>
              <span className="font-mono text-xs font-bold text-emerald-900">
                Valid up to P.7 ({computedValidUntilYear})
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Class &amp; Stream</label>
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
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
              <select
                value={sectionType}
                onChange={(e) => setSectionType(e.target.value as 'Day' | 'Boarding')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="Day">Day Section</option>
                <option value="Boarding">Boarding Section</option>
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-wrap gap-4 text-xs text-slate-700">
            {sectionType === 'Day' && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeLunch}
                  onChange={(e) => setIncludeLunch(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>Include Lunch ({formatUgx(FEES_2027.LUNCH_FEE)})</span>
              </label>
            )}
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeUniform}
                onChange={(e) => setIncludeUniform(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>Include Uniform ({formatUgx(FEES_2027.UNIFORM_FEE)})</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeAdmission}
                onChange={(e) => setIncludeAdmission(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>Admission / Reg. Fee ({formatUgx(FEES_2027.ADMISSION_FEE)})</span>
            </label>
          </div>

          {isFinanceAuthorized && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 space-y-3">
              <p className="text-xs font-bold text-blue-900">
                Director / Bursar Fee Override &amp; Arrears Balance
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Negotiated Termly Fee (UGX)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={customFee}
                    onChange={(e) => setCustomFee(e.target.value)}
                    placeholder="Leave blank for standard"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-mono focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Brought-Forward Arrears (UGX)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={arrearsBalance}
                    onChange={(e) => setArrearsBalance(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-mono focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Negotiation / Fee Notes
                  </label>
                  <input
                    type="text"
                    value={feeNotes}
                    onChange={(e) => setFeeNotes(e.target.value)}
                    placeholder="e.g. Approved by Director"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>
              {editing && Number(classId) !== editing.class_id && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-blue-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={carryForwardOnClassChange}
                    onChange={(e) => setCarryForwardOnClassChange(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  <span>
                    Carry forward current unpaid balance ({formatUgx(editing.fee_balance)}) onto new class fees
                  </span>
                </label>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Full Name *</label>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Phone *</label>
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
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-slate-200">
              <div className="w-20 h-20 rounded-full border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                <AuthPhoto
                  src={profileData.student.passport_photo}
                  alt={profileData.student.full_name}
                  className="w-20 h-20 rounded-full object-cover"
                  fallbackText="No Photo"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm flex-1">
                <div>
                  <p className="text-xs text-slate-500">Gender & DOB</p>
                  <p className="font-medium text-slate-900">
                    {profileData.student.gender} · {profileData.student.date_of_birth}
                  </p>
                  <p className="font-mono text-xs text-slate-600 mt-0.5">
                    LIN: {profileData.student.lin?.trim() || 'Not Assigned'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Guardian</p>
                  <p className="font-medium text-slate-900">{profileData.student.guardian_name}</p>
                  <p className="font-mono text-xs text-slate-500">{profileData.student.guardian_phone}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Admission &amp; ID Validity</p>
                  <p className="font-mono text-slate-900">{profileData.student.admission_date}</p>
                  <p className="font-mono text-[11px] font-semibold text-emerald-700">
                    Issued {profileData.student.id_issued_year || Number.parseInt((profileData.student.admission_date || '').slice(0, 4), 10) || new Date().getFullYear()} &middot; Valid up to P.7 (
                    {profileData.student.id_valid_until_year ||
                      computeStudentIdValidity(
                        profileData.student.class_label || '',
                        profileData.student.id_issued_year || Number.parseInt((profileData.student.admission_date || '').slice(0, 4), 10) || new Date().getFullYear()
                      ).validUntilYear}
                    )
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setIdCardStudent(profileData.student);
                      setProfileOpen(false);
                    }}
                    className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Open ID Card</span>
                  </button>
                </div>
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

      {/* Printable Student ID Card Modal (Emerald Green) */}
      <Modal
        open={Boolean(idCardStudent)}
        title="Student Identity Card"
        subtitle="Hanna Islamic Primary School · P.O Box 1, Butaleja, Uganda"
        onClose={() => setIdCardStudent(null)}
        footer={
          idCardStudent ? (
            <>
              <button
                type="button"
                disabled={exportingIdPdf}
                onClick={async () => {
                  setExportingIdPdf(true);
                  try {
                    const blob = idCardStudent.passport_photo
                      ? await apiFetchBlob(idCardStudent.passport_photo).catch(() => null)
                      : null;
                    await downloadStudentIdCardPdf(idCardStudent, blob);
                  } finally {
                    setExportingIdPdf(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#135332] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0E4026] disabled:opacity-60 cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                <span>{exportingIdPdf ? 'Generating PDF...' : 'Export PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print ID Card</span>
              </button>
            </>
          ) : undefined
        }
      >
        {idCardStudent && (() => {
          const issuedYr =
            idCardStudent.id_issued_year ||
            Number.parseInt((idCardStudent.admission_date || '').slice(0, 4), 10) ||
            new Date().getFullYear();
          const validUntilYr =
            idCardStudent.id_valid_until_year ||
            computeStudentIdValidity(idCardStudent.class_label || '', issuedYr).validUntilYear;
          return (
            <div className="space-y-4">
              <div className="mx-auto max-w-sm rounded-xl border border-slate-300 bg-white overflow-hidden shadow-sm">
                <div className="bg-[#135332] px-4 py-3 text-white flex items-center gap-3">
                  <div className="bg-white rounded-md p-1 shrink-0">
                    <SchoolCrest className="w-10 h-9" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-xs font-extrabold tracking-wide uppercase truncate">
                      HANNA ISLAMIC PRIMARY SCHOOL
                    </p>
                    <p className="text-[11px] text-emerald-100">Official Student Identity Card</p>
                  </div>
                </div>

                <div className="p-5 flex items-center gap-4">
                  <div className="w-20 h-24 rounded-lg border border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                    <AuthPhoto
                      src={idCardStudent.passport_photo}
                      alt={idCardStudent.full_name}
                      className="w-20 h-24 object-cover"
                      fallbackText="No Photo"
                    />
                  </div>
                  <div className="min-w-0 space-y-1 text-xs">
                    <p className="font-display text-base font-bold text-slate-900 leading-tight">
                      {idCardStudent.full_name}
                    </p>
                    <p className="font-mono font-semibold text-blue-700">{idCardStudent.admission_number}</p>
                    <p className="font-mono text-[11px] text-slate-800">
                      LIN: <span className="font-semibold">{idCardStudent.lin?.trim() || 'Not Assigned'}</span>
                    </p>
                    <p className="font-semibold text-slate-800 uppercase">
                      Class: {idCardStudent.class_label} · {idCardStudent.section_type || 'Day'}
                    </p>
                    <p className="text-slate-600">
                      {idCardStudent.gender} · Guardian: {idCardStudent.guardian_name}
                    </p>
                    <p className="font-mono text-slate-500">{idCardStudent.guardian_phone}</p>
                  </div>
                </div>

                <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 flex items-center justify-between text-[11px] text-slate-700 font-medium">
                  <span>Issued: {issuedYr}</span>
                  <span className="font-mono font-bold text-[#135332]">Valid up to P.7 ({validUntilYr})</span>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Move Student to Recycle Bin"
        subtitle={deleteTarget ? `${deleteTarget.full_name} (${deleteTarget.admission_number})` : undefined}
        maxWidthClass="max-w-md"
        onClose={() => !deleting && setDeleteTarget(null)}
        footer={
          deleteTarget ? (
            <>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Removing...' : 'Move to Recycle Bin'}
              </button>
            </>
          ) : undefined
        }
      >
        {deleteTarget && (
          <p className="text-sm text-slate-700">
            Remove <strong>{deleteTarget.full_name}</strong> from active enrollment? Their profile, fee receipts, and exam
            marks will be archived safely in the Admin &amp; Director Recycle Bin and can be restored anytime.
          </p>
        )}
      </Modal>
    </div>
  );
};
