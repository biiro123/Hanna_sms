import React, { useCallback, useEffect, useState } from 'react';
import { Download, KeyRound, Plus, Search, Shield } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { ActivityLog, AuthUser, UserRole } from '../shared/types.ts';
import { Modal } from './Modal.tsx';

interface PortalUserRow extends AuthUser {
  created_at: string;
}

interface AuditLogsViewProps {
  initialTab?: 'logs' | 'users';
  openCreateOnMount?: boolean;
  onConsumeQuickAction?: () => void;
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({
  initialTab = 'users',
  openCreateOnMount = false,
  onConsumeQuickAction,
}) => {
  const [activeTab, setActiveTab] = useState<'logs' | 'users'>(initialTab);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [users, setUsers] = useState<PortalUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');

  // Create User Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('teacher');
  const [assignedClass, setAssignedClass] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<PortalUserRow | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (moduleFilter) params.set('module', moduleFilter);

      const [logsRes, usersRes] = await Promise.all([
        apiFetch<{ logs: ActivityLog[] }>(`/api/logs?${params.toString()}`),
        apiFetch<{ users: PortalUserRow[] }>('/api/users'),
      ]);
      setLogs(logsRes.logs);
      setUsers(usersRes.users);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit & user records.');
    } finally {
      setLoading(false);
    }
  }, [search, moduleFilter]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (openCreateOnMount) {
      setActiveTab('users');
      setFormError(null);
      setModalOpen(true);
      onConsumeQuickAction?.();
    }
  }, [openCreateOnMount, onConsumeQuickAction]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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
        }),
      });
      setModalOpen(false);
      setUsername('');
      setFullName('');
      setAssignedClass('');
      setPassword('');
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create portal account.');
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

        <div className="flex items-center gap-2">
          {activeTab === 'logs' ? (
            <button
              type="button"
              onClick={exportLogsCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Audit CSV</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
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
                  <th className="py-3 px-4">Scope</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Reset Password / Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {users.map((u, idx) => (
                  <tr key={u.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">{idx + 1}</td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800">{u.username}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">{u.full_name}</td>
                    <td className="py-3 px-4 text-xs font-semibold text-blue-700 uppercase">{u.role}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{u.assigned_class ?? 'Standard'}</td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span className={u.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'}>{u.status}</span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Portal User Modal */}
      <Modal
        open={modalOpen}
        title="Create Staff Portal Account"
        subtitle="Passwords are salted and hashed with scrypt on the server."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. p.okello"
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
                placeholder="e.g. Mr. Okello Patrick"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Access Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="teacher">Teacher (Academics & Students)</option>
                <option value="bursar">Bursar (Finance & Expenses)</option>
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
              {saving ? 'Creating...' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        title={`Reset Password — ${resetTarget?.full_name ?? ''}`}
        subtitle={`Username: ${resetTarget?.username ?? ''}`}
        onClose={() => setResetTarget(null)}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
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
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Updating...' : 'Save New Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
