import React, { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { AuthUser } from '../shared/types.ts';
import { SchoolCrest } from './SchoolCrest.tsx';

interface LoginScreenProps {
  initialized: boolean;
  envPasscodeConfigured: boolean;
  onAuthenticated: (user: AuthUser) => void;
  onSetupComplete: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  initialized,
  envPasscodeConfigured,
  onAuthenticated,
  onSetupComplete,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run setup state
  const [adminFullName, setAdminFullName] = useState('Mr. Ssemakula David');
  const [adminUsername, setAdminUsername] = useState('headteacher');
  const [adminPassword, setAdminPassword] = useState('');
  const [provisionStaffAccounts, setProvisionStaffAccounts] = useState(true);
  const [bursarPassword, setBursarPassword] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({
          adminUsername,
          adminFullName,
          adminPassword,
          provisionStaffAccounts,
          bursarPassword,
          teacherPassword,
        }),
      });
      setAuthToken(res.token);
      onSetupComplete();
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Initial setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Institutional Showcase Panel */}
      <div className="relative lg:w-1/2 xl:w-[54%] min-h-[260px] lg:min-h-screen bg-blue-900 overflow-hidden flex flex-col justify-between">
        {!heroImgFailed ? (
          <img
            src="/src/assets/images/kampala_campus_hero_1796321219578.jpg"
            alt="Hanna Primary School Kampala campus courtyard"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-blue-800 via-blue-900 to-emerald-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-slate-950/35" />

        <div className="relative z-10 p-6 sm:p-10 flex items-center gap-4">
          <div className="bg-white p-2 rounded-xl shadow-sm">
            <SchoolCrest className="w-10 h-10" />
          </div>
          <div className="text-white">
            <p className="font-display font-bold text-lg tracking-tight leading-tight">HANNA PRIMARY SCHOOL</p>
            <p className="text-xs text-slate-200">Kampala, Uganda · Institutional Management Portal</p>
          </div>
        </div>

        <div className="relative z-10 p-6 sm:p-10 max-w-xl">
          <p className="text-xs font-medium tracking-wide text-emerald-300 mb-2">
            Term 2, 2026 · Academic & Bursary Operations
          </p>
          <h1 className="font-display text-2xl sm:text-4xl font-bold text-white leading-tight [text-wrap:balance] mb-4">
            Unified Administration, Tuition & UNEB PLE Records
          </h1>
          <p className="text-sm sm:text-base text-slate-200 leading-relaxed mb-6">
            Role-verified workspace for the Headteacher, School Bursar, and Class Teachers with automated UGX balance tracking and PLE Division grading.
          </p>
          <div className="grid grid-cols-3 gap-4 border-t border-white/20 pt-5 text-white">
            <div>
              <p className="font-mono text-lg font-semibold tabular-nums">Baby – P7</p>
              <p className="text-xs text-slate-300">Primary Streams</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold tabular-nums">UGX</p>
              <p className="text-xs text-slate-300">Tuition & Ledger</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold tabular-nums">D1 – F9</p>
              <p className="text-xs text-slate-300">UNEB PLE Grading</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication / First-Run Setup Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white">
        <div className="w-full max-w-md">
          <div className="flex items-center gap-3 mb-6">
            <SchoolCrest className="w-9 h-9 lg:hidden" />
            <div>
              <p className="text-xs font-semibold text-blue-700">HANNA SMS Staff Portal</p>
              <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
                {initialized ? 'Sign in to your account' : 'Initial School System Setup'}
              </h2>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          {!initialized ? (
            <form onSubmit={handleSetup} className="space-y-4">
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900 leading-relaxed">
                No staff portal passwords have been configured yet. Set the Headteacher administrator credentials below to secure HANNA SMS before opening school records.
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="setup-fullname">
                  Headteacher Full Name
                </label>
                <input
                  id="setup-fullname"
                  type="text"
                  required
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="setup-username">
                    Admin Username
                  </label>
                  <input
                    id="setup-username"
                    type="text"
                    required
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 font-mono focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="setup-admin-pw">
                    Admin Password
                  </label>
                  <input
                    id="setup-admin-pw"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Min. 6 characters"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={provisionStaffAccounts}
                    onChange={(e) => setProvisionStaffAccounts(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />
                  <span className="text-xs text-slate-600 leading-relaxed">
                    Also initialize <strong className="text-slate-900">bursar</strong> (Ms. Namukasa Esther) and{' '}
                    <strong className="text-slate-900">teacher</strong> (Mrs. Nakato Grace) portal logins now
                  </span>
                </label>

                {provisionStaffAccounts && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="setup-bursar-pw">
                        Bursar Password (username: bursar)
                      </label>
                      <input
                        id="setup-bursar-pw"
                        type="password"
                        required={provisionStaffAccounts}
                        minLength={6}
                        placeholder="Min. 6 characters"
                        value={bursarPassword}
                        onChange={(e) => setBursarPassword(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="setup-teacher-pw">
                        Teacher Password (username: teacher)
                      </label>
                      <input
                        id="setup-teacher-pw"
                        type="password"
                        required={provisionStaffAccounts}
                        minLength={6}
                        placeholder="Min. 6 characters"
                        value={teacherPassword}
                        onChange={(e) => setTeacherPassword(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                {submitting ? 'Securing System...' : 'Complete Setup & Enter Portal'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <p className="text-sm text-slate-600 mb-2">
                Enter your assigned staff username and password. Access permissions and audit logs are automatically enforced by your role.
              </p>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5" htmlFor="login-username">
                  Staff Username
                </label>
                <input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="e.g. headteacher, bursar, or teacher"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5" htmlFor="login-password">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white pl-3.5 pr-11 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                {submitting ? 'Verifying Credentials...' : 'Sign In to HANNA SMS'}
              </button>

              <div className="pt-5 mt-5 border-t border-slate-200 space-y-2 text-xs text-slate-600">
                <div className="flex items-center gap-2 font-medium text-slate-800">
                  <UserCheck className="w-4 h-4 text-emerald-600" />
                  <span>Role-Based Access Levels</span>
                </div>
                <p>
                  <strong className="text-slate-800">Admin / Headteacher:</strong> Full academic, finance, staff, and audit log control.
                </p>
                <p>
                  <strong className="text-slate-800">Bursar / Accountant:</strong> Tuition receipts, expenses, fee balances, and financial statements.
                </p>
                <p>
                  <strong className="text-slate-800">Teacher:</strong> Student academic profiles, exam mark entry, and P7 UNEB mark lists.
                </p>
                {envPasscodeConfigured && (
                  <p className="text-blue-700 pt-1">
                    Environment admin passcode override is active for username <span className="font-mono">admin</span>.
                  </p>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
