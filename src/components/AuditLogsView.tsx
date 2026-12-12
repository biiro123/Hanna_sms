import React, { useCallback, useEffect, useState } from 'react';
import { CheckSquare, Download, KeyRound, Plus, Search, Shield, SlidersHorizontal, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  ALL_PERMISSION_KEYS,
  getDefaultPermissionsForRole,
  isAdminOrDirector,
  normalizePermissions,
  PERMISSION_METADATA,
  type ActivityLog,
  type AuthUser,
  type PermissionKey,
  type PermissionMeta,
  type StaffMember,
  type UserRole,
} from '../shared/types.ts';
import { Modal } from './Modal.tsx';

interface PortalUserRow extends AuthUser {
  created_at: string;
}

interface AuditLogsViewProps {
  currentUser?: AuthUser;
  initialTab?: 'logs' | 'users';
  openCreateOnMount?: boolean;
  onConsumeQuickAction?: () => void;
  onUserUpdated?: (user: AuthUser) => void;
}

const PERMISSION_CATEGORIES: PermissionMeta['category'][] = [
  'Dashboard & Finance',
  'School Operations',
  'Academics & Attendance',
  'Reports & System',
];

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({
  currentUser,
  initialTab = 'users',
  openCreateOnMount = false,
  onConsumeQuickAction,
  onUserUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<'logs' | 'users'>(initialTab);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [users, setUsers] = useState<PortalUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');

  // Create User Modal
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('teacher');
  const [assignedClass, setAssignedClass] = useState('');
  const [password, setPassword] = useState('');
  const [selectedPermissions, setSelectedPermissions] = useState<PermissionKey[]>(() =>
    getDefaultPermissionsForRole('teacher')
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit Permissions & Access Modal
  const [permTarget, setPermTarget] = useState<PortalUserRow | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('teacher');
  const [editAssignedClass, setEditAssignedClass] = useState('');
  const [editPermissions, setEditPermissions] = useState<PermissionKey[]>([]);

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<PortalUserRow | null>(null);
  const [newPassword, setNewPassword] = useState('');

  // Delete / Archive User Modal
  const [deleteTarget, setDeleteTarget] = useState<PortalUserRow | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (moduleFilter) params.set('module', moduleFilter);

      const [logsRes, usersRes, staffRes] = await Promise.all([
        apiFetch<{ logs: ActivityLog[] }>(`/api/logs?${params.toString()}`),
        apiFetch<{ users: PortalUserRow[] }>('/api/users'),
        apiFetch<{ staff: StaffMember[] }>('/api/staff').catch(() => ({ staff: [] as StaffMember[] })),
      ]);
      setLogs(logsRes.logs);
      setUsers(usersRes.users);
      setStaffList(staffRes.staff.filter((s) => s.status === 'Active'));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit & user records.');
    } finally {
      setLoading(false);
    }
  }, [search, moduleFilter]);

  const resetCreateForm = useCallback(() => {
    setFormError(null);
    setSelectedStaffId('');
    setUsername('');
    setUsernameTouched(false);
    setFullName('');
    setAssignedClass('');
    setPassword('');
    setRole('teacher');
    setSelectedPermissions(getDefaultPermissionsForRole('teacher'));
  }, []);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (openCreateOnMount) {
      setActiveTab('users');
      resetCreateForm();
      setModalOpen(true);
      onConsumeQuickAction?.();
    }
  }, [openCreateOnMount, onConsumeQuickAction, resetCreateForm]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const buildSuggestedUsername = (staffName: string, staffCode: string): string => {
    const tokens = staffName
      .toLowerCase()
      .replace(/\b(mr|mrs|ms|miss|dr|prof|sheikh|hajji|hajjat|ustadh|tr)\.?\b/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    let candidate =
      tokens.length >= 2
        ? `${tokens[0][0]}.${tokens[tokens.length - 1]}`
        : tokens[0] || staffCode.toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (candidate.length < 3) {
      candidate = staffCode.toLowerCase().replace(/[^a-z0-9._-]/g, '') || `${candidate}_user`;
    }
    candidate = candidate.slice(0, 28);
    const existingNames = new Set(users.map((u) => u.username.toLowerCase()));
    if (!existingNames.has(candidate)) return candidate;
    let suffix = 2;
    while (existingNames.has(`${candidate}${suffix}`)) suffix += 1;
    return `${candidate}${suffix}`.slice(0, 32);
  };

  const handleSelectStaff = (staffIdStr: string) => {
    setSelectedStaffId(staffIdStr);
    if (!staffIdStr || staffIdStr === '__custom__') {
      if (staffIdStr === '') {
        setFullName('');
      }
      return;
    }
    const chosen = staffList.find((s) => String(s.id) === staffIdStr);
    if (!chosen) return;
    setFullName(chosen.full_name);
    setAssignedClass(chosen.assigned_class_subjects || '');
    const mappedRole: UserRole =
      chosen.role === 'Bursar'
        ? 'bursar'
        : chosen.role === 'Administrator'
          ? 'admin'
          : 'teacher';
    setRole(mappedRole);
    setSelectedPermissions(getDefaultPermissionsForRole(mappedRole));
    if (!usernameTouched || !username.trim()) {
      setUsername(buildSuggestedUsername(chosen.full_name, chosen.staff_id));
    }
  };

  const togglePermInList = (list: PermissionKey[], key: PermissionKey, targetRole: UserRole): PermissionKey[] => {
    if ((targetRole === 'admin' || targetRole === 'director') && key === 'users') return list;
    return list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username,
          full_name: fullName,
          role,
          assigned_class: assignedClass || null,
          password,
          permissions: selectedPermissions,
        }),
      });
      setModalOpen(false);
      resetCreateForm();
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create portal account.');
    } finally {
      setSaving(false);
    }
  };

  const openPermissionsModal = (u: PortalUserRow) => {
    setFormError(null);
    setPermTarget(u);
    setEditRole(u.role);
    setEditAssignedClass(u.assigned_class ?? '');
    setEditPermissions(normalizePermissions(u.permissions, u.role));
  };

  const handleSavePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permTarget) return;
    setFormError(null);
    setSaving(true);
    try {
      const res = await apiFetch<{ user: PortalUserRow }>(`/api/users/${permTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          role: editRole,
          assigned_class: editAssignedClass || null,
          permissions: editPermissions,
        }),
      });
      setPermTarget(null);
      onUserUpdated?.(res.user);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save user permissions.');
    } finally {
      setSaving(false);
    }
  };

  const toggleUserStatus = async (u: PortalUserRow) => {
    const nextStatus = u.status === 'Active' ? 'Inactive' : 'Active';
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update account status.');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setFormError(null);
    setSaving(true);
    try {
      await apiFetch(`/api/users/${resetTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ new_password: newPassword }),
      });
      setResetTarget(null);
      setNewPassword('');
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to reset password.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeletingUser(true);
    try {
      await apiFetch(`/api/users/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to move portal account to Recycle Bin.');
    } finally {
      setDeletingUser(false);
    }
  };

  const exportLogsCsv = () => {
    const header = 'Timestamp,Username,Role,Module,Action,Target,Details,IP';
    const lines = logs.map(
      (l) =>
        `"${l.created_at}","${l.username}","${l.user_role}","${l.module}","${l.action}","${l.target_id ?? ''}","${l.details.replace(/"/g, '""')}","${l.ip_address}"`
    );
    const csv = [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hanna_sms_audit_logs.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Security Audit Logs & Staff Access
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Track authentication events, financial mutations, mark updates, and portal user permissions
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {activeTab === 'logs' ? (
            <button
              type="button"
              onClick={exportLogsCsv}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Audit CSV</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                resetCreateForm();
                setModalOpen(true);
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Staff Login</span>
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'logs' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Activity Audit Log ({logs.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'users' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Staff Login Accounts ({users.length})
          </button>
        </div>

        {activeTab === 'logs' && (
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search username, action, or details..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by module"
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            >
              <option value="">All Modules</option>
              <option value="auth">Authentication</option>
              <option value="finance">Finance</option>
              <option value="expenses">Expenses</option>
              <option value="academics">Academics</option>
              <option value="students">Students</option>
              <option value="classes">Classes</option>
              <option value="staff">Staff</option>
              <option value="users">Users</option>
            </select>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {activeTab === 'logs' ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0B4EA2] text-white text-xs font-semibold">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">User & Role</th>
                  <th className="py-3 px-4">Module / Action</th>
                  <th className="py-3 px-4">Event Details</th>
                  <th className="py-3 px-4">Client IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      Loading audit logs...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      No audit events match your filter.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {log.created_at}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-mono text-xs font-semibold text-slate-900">{log.username}</span>{' '}
                        <span className="text-xs text-slate-500">({log.user_role})</span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`font-mono text-xs font-semibold ${
                            log.action.includes('FAILED') || log.action.includes('DELETE')
                              ? 'text-red-700'
                              : log.action.includes('LOGIN') || log.action.includes('RECORD')
                                ? 'text-emerald-700'
                                : 'text-blue-700'
                          }`}
                        >
                          {log.action}
                        </span>
                        <p className="text-xs text-slate-500">{log.module}</p>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700 max-w-md">{log.details}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {log.ip_address}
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
                <tr className="bg-[#0B4EA2] text-white text-xs font-semibold">
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Username</th>
                  <th className="py-3 px-4">Staff Member</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Scope &amp; Modules</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Permissions / Password / Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {users.map((u, idx) => {
                  const permCount = normalizePermissions(u.permissions, u.role).length;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">{idx + 1}</td>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800">{u.username}</td>
                      <td className="py-3 px-4 font-medium text-slate-900">{u.full_name}</td>
                      <td className="py-3 px-4 text-xs font-semibold text-blue-700 uppercase">{u.role}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div>{u.assigned_class ?? 'Standard'}</div>
                        <div className="text-[11px] font-semibold text-[#16803C]">
                          {permCount} of {ALL_PERMISSION_KEYS.length} modules
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span className={u.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'}>{u.status}</span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openPermissionsModal(u)}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-[#0B63CE] hover:bg-blue-100 cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>Permissions</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFormError(null);
                              setNewPassword('');
                              setResetTarget(u);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Reset Password</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleUserStatus(u)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5" />
                            <span>{u.status === 'Active' ? 'Deactivate' : 'Activate'}</span>
                          </button>
                          {isAdminOrDirector(currentUser) && (
                            <button
                              type="button"
                              disabled={currentUser?.id === u.id}
                              onClick={() => setDeleteTarget(u)}
                              title={currentUser?.id === u.id ? 'Cannot delete your active login' : 'Move account to Recycle Bin'}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Portal User Modal */}
      <Modal
        open={modalOpen}
        title="Create Staff Portal Account"
        subtitle="Select a role preset and customize exact modules and dashboard sections this user can see."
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
              form="create-user-form"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Creating...' : 'Create Account'}
            </button>
          </>
        }
      >
        <form id="create-user-form" onSubmit={handleCreateUser} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}
          <div>
            <label htmlFor="create-user-staff-select" className="block text-xs font-medium text-slate-700 mb-1">
              Staff Member (Fetched from Staff Directory)
            </label>
            <select
              id="create-user-staff-select"
              required
              value={selectedStaffId}
              onChange={(e) => handleSelectStaff(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            >
              <option value="">-- Select Staff Member --</option>
              {staffList.map((st) => {
                const alreadyHasLogin = users.some(
                  (u) => u.full_name.trim().toLowerCase() === st.full_name.trim().toLowerCase()
                );
                return (
                  <option key={st.id} value={st.id}>
                    {st.full_name} — {st.staff_id} · {st.role}
                    {alreadyHasLogin ? ' (Has Login)' : ''}
                  </option>
                );
              })}
              <option value="__custom__">+ Enter Custom Name Manually</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => {
                  setUsernameTouched(true);
                  setUsername(e.target.value);
                }}
                placeholder="e.g. p.okello"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Name {selectedStaffId !== '__custom__' ? '(From Staff Table)' : ''}
              </label>
              <input
                type="text"
                required
                readOnly={selectedStaffId !== '__custom__'}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={
                  selectedStaffId === '__custom__'
                    ? 'e.g. Mr. Okello Patrick'
                    : 'Auto-filled when staff member is selected'
                }
                className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none ${
                  selectedStaffId !== '__custom__' ? 'bg-slate-50 text-slate-800' : 'bg-white'
                }`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Access Role</label>
              <select
                value={role}
                onChange={(e) => {
                  const nextRole = e.target.value as UserRole;
                  setRole(nextRole);
                  setSelectedPermissions(getDefaultPermissionsForRole(nextRole));
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="teacher">Teacher (Academics &amp; Students)</option>
                <option value="bursar">Bursar (Finance &amp; Expenses)</option>
                <option value="director">Director (Full Oversight + Recycle Bin)</option>
                <option value="admin">Admin / Headteacher (Full Access)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Class / Office</label>
              <input
                type="text"
                value={assignedClass}
                onChange={(e) => setAssignedClass(e.target.value)}
                placeholder="e.g. P7 Red"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Initial Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>

          {/* Granular Module & Dashboard Permissions Checklist */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <CheckSquare className="w-3.5 h-3.5 text-[#0B63CE]" />
                  <span>Assigned Modules &amp; Dashboard Visibility ({selectedPermissions.length}/{ALL_PERMISSION_KEYS.length})</span>
                </p>
                <p className="text-[11px] text-slate-500">
                  Uncheck Dashboard Finance or Tuition boxes to keep financial data hidden from this user.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedPermissions(getDefaultPermissionsForRole(role))}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Role Default
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPermissions([...ALL_PERMISSION_KEYS])}
                  className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-[#0B63CE] hover:bg-blue-100 cursor-pointer"
                >
                  Select All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {PERMISSION_CATEGORIES.map((category) => {
                const items = PERMISSION_METADATA.filter((p) => p.category === category);
                return (
                  <div key={category} className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#0B63CE]">
                      {category}
                    </p>
                    {items.map((perm) => {
                      const checked = selectedPermissions.includes(perm.key);
                      const locked = (role === 'admin' || role === 'director') && perm.key === 'users';
                      return (
                        <label
                          key={perm.key}
                          className={`flex items-start gap-2 rounded p-1 text-xs ${
                            locked ? 'opacity-70 cursor-not-allowed' : 'hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={locked}
                            onChange={() =>
                              setSelectedPermissions((prev) => togglePermInList(prev, perm.key, role))
                            }
                            className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#0B63CE]"
                          />
                          <span className="leading-tight">
                            <span className="font-semibold text-slate-800 block">{perm.label}</span>
                            <span className="text-[10px] text-slate-500">{perm.description}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

        </form>
      </Modal>

      {/* Edit Permissions & Access Modal */}
      <Modal
        open={Boolean(permTarget)}
        title={`Assign Permissions — ${permTarget?.full_name ?? ''}`}
        subtitle={`Username: ${permTarget?.username ?? ''} · Changes take effect immediately across sidebar, dashboard & API.`}
        maxWidthClass="max-w-2xl"
        onClose={() => setPermTarget(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setPermTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-permissions-form"
              disabled={saving}
              className="rounded-lg bg-[#16803C] px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Permissions'}
            </button>
          </>
        }
      >
        <form id="edit-permissions-form" onSubmit={handleSavePermissions} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Access Role</label>
              <select
                value={editRole}
                onChange={(e) => {
                  const nextRole = e.target.value as UserRole;
                  setEditRole(nextRole);
                  setEditPermissions(getDefaultPermissionsForRole(nextRole));
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="teacher">Teacher</option>
                <option value="bursar">Bursar</option>
                <option value="director">Director (Full Oversight + Recycle Bin)</option>
                <option value="admin">Admin / Headteacher</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Class / Office</label>
              <input
                type="text"
                value={editAssignedClass}
                onChange={(e) => setEditAssignedClass(e.target.value)}
                placeholder="e.g. P7 Blue"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900">
                Allowed Modules &amp; Dashboard Sections ({editPermissions.length}/{ALL_PERMISSION_KEYS.length})
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditPermissions(getDefaultPermissionsForRole(editRole))}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Reset to Role Default
                </button>
                <button
                  type="button"
                  onClick={() => setEditPermissions([...ALL_PERMISSION_KEYS])}
                  className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-[#0B63CE] hover:bg-blue-100 cursor-pointer"
                >
                  Select All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {PERMISSION_CATEGORIES.map((category) => {
                const items = PERMISSION_METADATA.filter((p) => p.category === category);
                return (
                  <div key={category} className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#0B63CE]">
                      {category}
                    </p>
                    {items.map((perm) => {
                      const checked = editPermissions.includes(perm.key);
                      const locked = (editRole === 'admin' || editRole === 'director') && perm.key === 'users';
                      return (
                        <label
                          key={perm.key}
                          className={`flex items-start gap-2 rounded p-1 text-xs ${
                            locked ? 'opacity-70 cursor-not-allowed' : 'hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={locked}
                            onChange={() =>
                              setEditPermissions((prev) => togglePermInList(prev, perm.key, editRole))
                            }
                            className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#0B63CE]"
                          />
                          <span className="leading-tight">
                            <span className="font-semibold text-slate-800 block">{perm.label}</span>
                            <span className="text-[10px] text-slate-500">{perm.description}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        title={`Reset Password — ${resetTarget?.full_name ?? ''}`}
        subtitle={`Username: ${resetTarget?.username ?? ''}`}
        onClose={() => setResetTarget(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="reset-password-form"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Updating...' : 'Save New Password'}
            </button>
          </>
        }
      >
        <form id="reset-password-form" onSubmit={handleResetPassword} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">New Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
        </form>
      </Modal>

      {/* Delete User Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Move Staff Account to Recycle Bin?"
        subtitle={
          deleteTarget
            ? `${deleteTarget.full_name} (${deleteTarget.username} · ${deleteTarget.role.toUpperCase()})`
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
              disabled={deletingUser}
              onClick={() => void handleDeleteUser()}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
            >
              {deletingUser ? 'Archiving...' : 'Move to Recycle Bin'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700 leading-relaxed">
          This staff portal login will be archived in the <strong>Recycle Bin</strong>. Only the Admin or Director can
          restore or permanently remove it later.
        </p>
      </Modal>
    </div>
  );
};
