import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Eye,
  FileDown,
  FileText,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, apiFetchBlob } from '../lib/api.ts';
import { formatUgx } from '../shared/grading.ts';
import { downloadStaffIdCardPdf } from '../shared/idCardPdf.ts';
import { hasPermission, isAdminOrDirector, type AuthUser, type StaffMember } from '../shared/types.ts';
import { Modal } from './Modal.tsx';
import { SchoolCrest } from './SchoolCrest.tsx';

interface StaffViewProps {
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

export const StaffView: React.FC<StaffViewProps> = ({
  user,
  openCreateOnMount = false,
  onConsumeQuickAction,
}) => {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [staffId, setStaffId] = useState('');
  const [nin, setNin] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<StaffMember['role']>('Teacher');
  const [assignedSubjects, setAssignedSubjects] = useState('');
  const [qualification, setQualification] = useState('');
  const [qualificationPdf, setQualificationPdf] = useState<string | null>(null);
  const [passportPhoto, setPassportPhoto] = useState<string | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('+256 ');
  const [email, setEmail] = useState('');
  const [monthlySalary, setMonthlySalary] = useState('1000000');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');

  // View & PDF Preview Modal
  const [viewingStaff, setViewingStaff] = useState<StaffMember | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);

  // ID Card Modal
  const [idCardStaff, setIdCardStaff] = useState<StaffMember | null>(null);
  const [exportingIdPdf, setExportingIdPdf] = useState(false);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<StaffMember | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isAdmin = isAdminOrDirector(user);
  const showSalary =
    hasPermission(user, 'staff_payments') || hasPermission(user, 'finance') || hasPermission(user, 'dashboard_finance');

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (roleFilter) params.set('role', roleFilter);
      if (statusFilter) params.set('status', statusFilter);

      const res = await apiFetch<{ staff: StaffMember[] }>(`/api/staff?${params.toString()}`);
      setStaff(res.staff);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load staff directory.');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  useEffect(() => {
    let active = true;
    let url: string | null = null;
    if (!viewingStaff?.qualification_pdf) {
      setPdfPreviewUrl(null);
      return;
    }
    setPdfLoading(true);
    apiFetchBlob(viewingStaff.qualification_pdf)
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setPdfPreviewUrl(url);
      })
      .catch(() => {
        if (active) setPdfPreviewUrl(null);
      })
      .finally(() => {
        if (active) setPdfLoading(false);
      });

    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [viewingStaff]);

  const openCreate = useCallback(() => {
    setEditing(null);
    const maxNum = staff.reduce((max, item) => {
      const m = /^STF-(\d+)$/i.exec(item.staff_id);
      return m ? Math.max(max, Number(m[1])) : max;
    }, staff.length);
    setStaffId(`STF-${String(maxNum + 1).padStart(3, '0')}`);
    setNin('');
    setFullName('');
    setRole('Teacher');
    setAssignedSubjects('');
    setQualification('');
    setQualificationPdf(null);
    setPassportPhoto(null);
    setPhoneNumber('+256 772 ');
    setEmail('');
    setMonthlySalary('1000000');
    setStatus('Active');
    setFormError(null);
    setModalOpen(true);

    apiFetch<{ staff_id: string }>('/api/staff/next-id')
      .then((res) => {
        if (res.staff_id) setStaffId(res.staff_id);
      })
      .catch(() => {});
  }, [staff]);

  useEffect(() => {
    if (openCreateOnMount && isAdmin) {
      openCreate();
      onConsumeQuickAction?.();
    }
  }, [openCreateOnMount, isAdmin, openCreate, onConsumeQuickAction]);

  const openEdit = (st: StaffMember) => {
    setEditing(st);
    setStaffId(st.staff_id);
    setNin(st.nin || '');
    setFullName(st.full_name);
    setRole(st.role);
    setAssignedSubjects(st.assigned_class_subjects);
    setQualification(st.qualification || '');
    setQualificationPdf(st.qualification_pdf);
    setPassportPhoto(st.passport_photo);
    setPhoneNumber(st.phone_number);
    setEmail(st.email);
    setMonthlySalary(String(st.monthly_salary ?? 0));
    setStatus(st.status);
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
      const res = await apiFetch<{ path: string }>('/api/staff/upload', {
        method: 'POST',
        body: JSON.stringify({ kind: 'photo', filename: file.name, dataBase64 }),
      });
      setPassportPhoto(res.path);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Passport photo upload failed.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setUploadingPdf(true);
    try {
      const dataBase64 = await readFileAsBase64(file);
      const res = await apiFetch<{ path: string }>('/api/staff/upload', {
        method: 'POST',
        body: JSON.stringify({ kind: 'pdf', filename: file.name, dataBase64 }),
      });
      setQualificationPdf(res.path);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Qualification PDF upload failed.');
    } finally {
      setUploadingPdf(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const trimmedEmail = email.trim();
      const payload = {
        staff_id: staffId.trim(),
        nin: nin.trim(),
        full_name: fullName.trim(),
        role,
        assigned_class_subjects: assignedSubjects.trim(),
        qualification: qualification.trim(),
        qualification_pdf: qualificationPdf,
        passport_photo: passportPhoto,
        phone_number: phoneNumber.trim(),
        email: trimmedEmail,
        monthly_salary: Number(monthlySalary) || 0,
        status,
      };
      if (editing) {
        await apiFetch(`/api/staff/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setSuccessMsg(`Staff member ${fullName.trim()} (${staffId.trim()}) has been updated successfully.`);
      } else {
        const res = await apiFetch<{ staff?: StaffMember; staffMember?: StaffMember }>('/api/staff', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        const saved = res.staffMember ?? res.staff;
        setSuccessMsg(
          `Staff member ${saved?.full_name || fullName.trim()} (${saved?.staff_id || staffId.trim()}) has been registered successfully.`
        );
      }
      setModalOpen(false);
      await loadStaff();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save staff member.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await apiFetch(`/api/staff/${deleteTarget.id}`, { method: 'DELETE' });
      setSuccessMsg(`Moved ${deleteTarget.full_name} (${deleteTarget.staff_id}) to the Recycle Bin.`);
      setDeleteTarget(null);
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove staff member.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const openQualificationPdf = async (pdfPath: string, staffName: string) => {
    try {
      const blob = await apiFetchBlob(pdfPath);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${staffName.replace(/\s+/g, '_')}_Qualification.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open qualification PDF.');
    }
  };

  const totalSalary = staff.reduce((sum, s) => sum + (s.monthly_salary ?? 0), 0);

  return (
    <div className="space-y-5">
      {/* Top Manage Staff Bar */}
      <div className="no-print rounded-xl border border-slate-200 bg-white px-5 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Manage Staff</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Teachers, Bursary, Administration, Qualifications & Passport Photos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 text-xs font-semibold tabular-nums">
            <span className="text-blue-700">Total Staff: {staff.length}</span>
            {showSalary && (
              <>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="font-mono text-emerald-700">Total Salary: {formatUgx(totalSalary)}</span>
              </>
            )}
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreate}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Staff</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Directory Card */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, code, qualification, or position..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="">All Positions</option>
            <option value="Teacher">Teacher</option>
            <option value="Bursar">Bursar</option>
            <option value="Administrator">Administrator</option>
            <option value="Support Staff">Support Staff</option>
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
        )}

        {successMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 flex items-center justify-between gap-3">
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

        <div className="rounded-lg border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-blue-600 text-white text-xs font-semibold tracking-wide uppercase">
                  <th className="py-3 px-3 text-center">#</th>
                  <th className="py-3 px-4 text-center">Photo</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Staff Code</th>
                  <th className="py-3 px-4">Position</th>
                  <th className="py-3 px-4">Qualification</th>
                  {showSalary && <th className="py-3 px-4 text-right">Salary</th>}
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={showSalary ? 8 : 7} className="py-10 text-center text-sm text-slate-500">
                      Loading staff directory...
                    </td>
                  </tr>
                ) : staff.length === 0 ? (
                  <tr>
                    <td colSpan={showSalary ? 8 : 7} className="py-10 text-center text-sm text-slate-500">
                      No staff members found.
                    </td>
                  </tr>
                ) : (
                  staff.map((st, idx) => (
                    <tr key={st.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3 text-center font-mono text-xs text-slate-600 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex items-center justify-center w-11 h-11 rounded-full border border-blue-200 bg-slate-50 overflow-hidden">
                          <AuthPhoto
                            src={st.passport_photo}
                            alt={`${st.full_name} passport photo`}
                            className="w-11 h-11 rounded-full object-cover"
                            fallbackText="No Photo"
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900">{st.full_name}</p>
                        <p className="text-xs text-slate-500">{st.assigned_class_subjects}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono text-xs font-semibold text-blue-700">{st.staff_id}</span>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-slate-800 uppercase whitespace-nowrap">
                        {st.role}
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-xs font-medium text-slate-800">
                          {st.qualification || <span className="text-slate-400">Not specified</span>}
                        </p>
                        {st.qualification_pdf ? (
                          <button
                            type="button"
                            onClick={() => void openQualificationPdf(st.qualification_pdf!, st.full_name)}
                            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Qualification PDF</span>
                          </button>
                        ) : (
                          <p className="text-[11px] text-slate-400 mt-0.5">No PDF attached</p>
                        )}
                      </td>
                      {showSalary && (
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatUgx(st.monthly_salary)}
                        </td>
                      )}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingStaff(st)}
                            className="inline-flex items-center gap-1 rounded-md bg-cyan-500 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-600 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(st)}
                                className="inline-flex items-center gap-1 rounded-md bg-orange-500 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-600 transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(st)}
                                className="inline-flex items-center gap-1 rounded-md bg-red-500 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-600 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setIdCardStaff(st)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#0B63CE] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0952AD] transition-colors cursor-pointer"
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
      </div>

      {/* Add / Edit Staff Modal */}
      <Modal
        open={modalOpen}
        title={editing ? `Edit Staff — ${editing.full_name}` : 'Add Staff Member'}
        subtitle="Fill in staff details below. Passport photo and certificate PDF are optional."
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
              form="staff-form"
              disabled={saving || uploadingPhoto || uploadingPdf}
              className="rounded-lg bg-[#0B63CE] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0952AD] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : editing ? 'Save Staff Changes' : 'Register Staff Member'}
            </button>
          </>
        }
      >
        <form id="staff-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}

          {/* Passport Photo & Qualification PDF Upload Section */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-3">
              <div className="w-14 h-14 rounded-full border border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
                <AuthPhoto
                  src={passportPhoto}
                  alt="Staff passport preview"
                  className="w-14 h-14 rounded-full object-cover"
                  fallbackText="Photo"
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">Passport Photo</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingPhoto ? 'Uploading...' : passportPhoto ? 'Replace' : 'Upload Photo'}</span>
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
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-800">Qualification Certificate (PDF)</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                  <FileText className="w-3.5 h-3.5 text-blue-700" />
                  <span>{uploadingPdf ? 'Uploading PDF...' : qualificationPdf ? 'Replace PDF' : 'Upload PDF'}</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={handlePdfUpload}
                    disabled={uploadingPdf}
                    className="sr-only"
                  />
                </label>
                {qualificationPdf && (
                  <>
                    <span className="text-xs font-medium text-blue-700">PDF attached</span>
                    <button
                      type="button"
                      onClick={() => setQualificationPdf(null)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Staff Code *</label>
              <input
                type="text"
                required
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">National ID (NIN)</label>
              <input
                type="text"
                value={nin}
                onChange={(e) => setNin(e.target.value)}
                placeholder="e.g. CM910421034KLF"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Mr. Biiro Asadi"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Position / Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as StaffMember['role'])}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              >
                <option value="Teacher">Teacher</option>
                <option value="Bursar">Bursar</option>
                <option value="Administrator">Administrator</option>
                <option value="Support Staff">Support Staff</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Class / Subjects</label>
              <input
                type="text"
                value={assignedSubjects}
                onChange={(e) => setAssignedSubjects(e.target.value)}
                placeholder="e.g. P7 Blue · Math & Science"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Academic Qualification</label>
            <input
              type="text"
              value={qualification}
              onChange={(e) => setQualification(e.target.value)}
              placeholder="e.g. Bachelor of Education (Primary), Grade III Certificate"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number *</label>
              <input
                type="text"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Official Email Address (for ID Card)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@hannaislamic.ac.ug"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Salary (UGX)</label>
              <input
                type="number"
                min={0}
                step={10000}
                value={monthlySalary}
                onChange={(e) => setMonthlySalary(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'Active' | 'Inactive')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
        </form>
      </Modal>

      {/* View Staff & Qualification PDF Modal */}
      <Modal
        open={Boolean(viewingStaff)}
        title={viewingStaff?.full_name ?? 'Staff Profile'}
        subtitle={viewingStaff ? `${viewingStaff.staff_id} · ${viewingStaff.role} · ${viewingStaff.status}` : ''}
        maxWidthClass="max-w-2xl"
        onClose={() => setViewingStaff(null)}
      >
        {viewingStaff && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-slate-200 pb-4">
              <div className="w-20 h-20 rounded-full border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                <AuthPhoto
                  src={viewingStaff.passport_photo}
                  alt={viewingStaff.full_name}
                  className="w-20 h-20 rounded-full object-cover"
                  fallbackText="No Photo"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm flex-1">
                <div>
                  <p className="text-xs text-slate-500">Assignment</p>
                  <p className="font-medium text-slate-900">{viewingStaff.assigned_class_subjects}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Academic Qualification</p>
                  <p className="font-semibold text-blue-700">{viewingStaff.qualification || 'Not specified'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Contact &amp; National ID</p>
                  <p className="font-mono text-xs text-slate-800">{viewingStaff.phone_number}</p>
                  <p className="text-xs text-slate-600">{viewingStaff.email || 'No email recorded'}</p>
                  <p className="font-mono text-xs text-slate-700 mt-0.5">
                    NIN: {viewingStaff.nin?.trim() || 'Not provided'}
                  </p>
                </div>
                {showSalary && (
                  <div>
                    <p className="text-xs text-slate-500">Monthly Salary</p>
                    <p className="font-mono font-bold text-slate-900 tabular-nums">
                      {formatUgx(viewingStaff.monthly_salary)}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-display text-sm font-semibold text-slate-900">
                  Qualification Certificate (PDF)
                </h4>
                {viewingStaff.qualification_pdf && (
                  <button
                    type="button"
                    onClick={() => void openQualificationPdf(viewingStaff.qualification_pdf!, viewingStaff.full_name)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </button>
                )}
              </div>

              {!viewingStaff.qualification_pdf ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  No qualification PDF has been uploaded for this staff member yet.
                </div>
              ) : pdfLoading ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  Loading PDF document...
                </div>
              ) : pdfPreviewUrl ? (
                <iframe
                  src={pdfPreviewUrl}
                  title={`${viewingStaff.full_name} Qualification PDF`}
                  className="w-full h-80 rounded-lg border border-slate-200"
                />
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  Click &quot;Download PDF&quot; above to view the qualification certificate.
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Printable Staff ID Card Modal (Royal Blue Geometric Shape — Zero Green) */}
      <Modal
        open={Boolean(idCardStaff)}
        title="Staff Identity Card"
        subtitle="Hanna Islamic Primary School · P.O Box 1, Butaleja, Uganda"
        onClose={() => setIdCardStaff(null)}
        footer={
          idCardStaff ? (
            <>
              <button
                type="button"
                disabled={exportingIdPdf}
                onClick={async () => {
                  setExportingIdPdf(true);
                  try {
                    const blob = idCardStaff.passport_photo
                      ? await apiFetchBlob(idCardStaff.passport_photo).catch(() => null)
                      : null;
                    await downloadStaffIdCardPdf(idCardStaff, blob);
                  } finally {
                    setExportingIdPdf(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B63CE] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0952AD] disabled:opacity-60 cursor-pointer"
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
        {idCardStaff && (
          <div className="space-y-4">
            <div className="mx-auto max-w-sm rounded-xl border-2 border-[#0B63CE] bg-[#EAF3FE] overflow-hidden shadow-md relative">
              {/* Angled Blue Polygon Header */}
              <div className="relative bg-[#14265E] px-4 py-3.5 text-white overflow-hidden">
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  viewBox="0 0 400 84"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <polygon points="0,0 400,0 400,56 160,56 120,84 0,84" fill="#14265E" />
                  <polygon points="116,84 164,56 400,56 400,66 170,66 124,84" fill="#388CF7" />
                  <polygon points="300,0 400,0 400,48 345,48" fill="#0B63CE" opacity="0.45" />
                </svg>
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="bg-white rounded-md p-1 shrink-0 ring-2 ring-[#388CF7]/60">
                      <SchoolCrest className="w-9 h-8" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-display text-xs font-extrabold tracking-wide uppercase truncate text-white">
                        HANNA ISLAMIC PRIMARY SCHOOL
                      </p>
                      <p className="text-[10px] text-sky-200">Official Staff Credential</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded bg-[#0B63CE] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                    STAFF ID
                  </span>
                </div>
              </div>

              <div className="relative flex items-stretch">
                {/* Left Royal Blue Polygon Photo Wing */}
                <div
                  className="bg-[#0B63CE] px-4 py-5 flex flex-col items-center justify-center gap-1.5 shrink-0"
                  style={{ clipPath: 'polygon(0 0, 100% 0, 86% 100%, 0 100%)' }}
                >
                  <div className="w-20 h-24 rounded-lg border-2 border-white bg-white flex items-center justify-center overflow-hidden shadow-sm">
                    <AuthPhoto
                      src={idCardStaff.passport_photo}
                      alt={idCardStaff.full_name}
                      className="w-20 h-24 object-cover"
                      fallbackText="No Photo"
                    />
                  </div>
                  <span className="font-mono text-[10px] font-bold text-amber-300 tracking-wide pr-2">
                    {idCardStaff.staff_id}
                  </span>
                </div>

                {/* Right Staff Details */}
                <div className="p-4 pl-2 min-w-0 flex-1 space-y-1 text-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#0B63CE]">Staff Name</p>
                  <p className="font-display text-base font-bold text-slate-900 leading-tight">
                    {idCardStaff.full_name}
                  </p>
                  <p className="font-semibold text-[#1E3A8A] uppercase pt-0.5">{idCardStaff.role}</p>
                  <p className="font-mono text-[11px] text-slate-800">
                    NIN: <span className="font-semibold">{idCardStaff.nin?.trim() || 'Not Provided'}</span>
                  </p>
                  <p className="font-mono text-slate-600 text-[11px]">{idCardStaff.phone_number}</p>
                  <p className="text-[11px] text-[#1E3A8A] truncate" title={idCardStaff.email || 'N/A'}>
                    {idCardStaff.email || 'No Email'}
                  </p>
                  <p className="text-[10px] font-semibold uppercase text-[#0B63CE] pt-0.5">
                    Status: {idCardStaff.status}
                  </p>
                </div>
              </div>

              <div className="bg-[#14265E] px-4 py-2 flex items-center justify-between text-[11px] text-sky-100">
                <span className="font-semibold tracking-wide">WITH QURAN WE LIVE</span>
                <span className="font-mono font-semibold text-sky-200">VALID 2027/2028</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Move Staff Member to Recycle Bin"
        subtitle={deleteTarget ? `${deleteTarget.full_name} (${deleteTarget.staff_id})` : undefined}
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
            Remove <strong>{deleteTarget.full_name}</strong> from active staff? Their record will be stored safely in the
            Admin &amp; Director Recycle Bin and can be restored anytime.
          </p>
        )}
      </Modal>
    </div>
  );
};
