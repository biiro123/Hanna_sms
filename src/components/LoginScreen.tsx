import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Home } from 'lucide-react';
import { apiFetch, saveAuthSession } from '../lib/api.ts';
import type { AuthUser } from '../shared/types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { SchoolCrest } from './SchoolCrest.tsx';

interface LoginScreenProps {
  initialized: boolean;
  envPasscodeConfigured: boolean;
  onAuthenticated: (user: AuthUser) => void;
  onSetupComplete: () => void;
  onBackToWebsite?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  initialized,
  onAuthenticated,
  onSetupComplete,
  onBackToWebsite,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);

  // First-run setup state
  const [adminFullName, setAdminFullName] = useState('Wanjoga Muhamedi');
  const [adminUsername, setAdminUsername] = useState('headteacher');
  const [adminPassword, setAdminPassword] = useState('');
  const [provisionStaffAccounts, setProvisionStaffAccounts] = useState(true);
  const [bursarPassword, setBursarPassword] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      saveAuthSession(res.token, res.user);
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
      saveAuthSession(res.token, res.user);
      onSetupComplete();
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Initial setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#135332] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[440px] rounded-xl bg-white px-7 py-9 sm:px-10 sm:py-10 shadow-xl">
        {onBackToWebsite && (
          <div className="mb-4 flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToWebsite}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#135332] hover:bg-emerald-50 hover:border-emerald-300 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <Home className="w-3.5 h-3.5" />
              <span>Back to Home Page</span>
            </button>
          </div>
        )}
        {/* Institutional Header */}
        <div className="flex flex-col items-center text-center">
          <h1 className="font-display text-lg sm:text-[19px] font-extrabold tracking-tight text-slate-950 uppercase">
            HANNA ISLAMIC PRIMARY SCHOOL
          </h1>

          <div className="mt-4 mb-2">
            <SchoolCrest className="w-28 h-24 mx-auto" />
          </div>

          <p className="text-sm font-medium text-[#C29724]">School Management ERP System</p>

          <h2 className="mt-2 font-display text-lg font-bold text-[#135332]">
            {initialized ? 'User Login' : 'Initial System Setup'}
          </h2>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
          >
            {error}
          </div>
        )}

        {!initialized ? (
          <form onSubmit={handleSetup} className="mt-5 space-y-3.5">
            <p className="text-xs text-slate-600 text-center leading-relaxed">
              Set the initial Headteacher credentials to secure the portal.
            </p>
            <div>
              <label className="block text-sm font-medium text-slate-900 mb-1" htmlFor="setup-fullname">
                Headteacher Full Name
              </label>
              <input
                id="setup-fullname"
                type="text"
                required
                value={adminFullName}
                onChange={(e) => setAdminFullName(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-[#EBF1FE] px-3.5 py-2 text-sm text-slate-900 focus:border-[#135332] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#135332]/20"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-900 mb-1" htmlFor="setup-username">
                  System Username
                </label>
                <input
                  id="setup-username"
                  type="text"
                  required
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-[#EBF1FE] px-3.5 py-2 text-sm text-slate-900 focus:border-[#135332] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#135332]/20"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-900 mb-1" htmlFor="setup-admin-pw">
                  System Password
                </label>
                <input
                  id="setup-admin-pw"
                  type="password"
                  required
                  minLength={6}
                  placeholder="Min. 6 chars"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-[#EBF1FE] px-3.5 py-2 text-sm text-slate-900 focus:border-[#135332] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#135332]/20"
                />
              </div>
            </div>

            <label className="flex items-start gap-2 pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={provisionStaffAccounts}
                onChange={(e) => setProvisionStaffAccounts(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#135332] focus:ring-[#135332]"
              />
              <span className="text-xs text-slate-600">
                Also create <strong>bursar</strong> and <strong>teacher</strong> accounts
              </span>
            </label>

            {provisionStaffAccounts && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-800 mb-1" htmlFor="setup-bursar-pw">
                    Bursar Password
                  </label>
                  <input
                    id="setup-bursar-pw"
                    type="password"
                    required={provisionStaffAccounts}
                    minLength={6}
                    value={bursarPassword}
                    onChange={(e) => setBursarPassword(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-[#EBF1FE] px-3 py-2 text-sm text-slate-900 focus:border-[#135332] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-800 mb-1" htmlFor="setup-teacher-pw">
                    Teacher Password
                  </label>
                  <input
                    id="setup-teacher-pw"
                    type="password"
                    required={provisionStaffAccounts}
                    minLength={6}
                    value={teacherPassword}
                    onChange={(e) => setTeacherPassword(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-[#EBF1FE] px-3 py-2 text-sm text-slate-900 focus:border-[#135332] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-md bg-[#135332] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0E4026] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting ? 'Setting Up...' : 'Complete Setup'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-900 mb-1" htmlFor="login-username">
                Username
              </label>
              <input
                id="login-username"
                type="text"
                required
                autoComplete="username"
                placeholder="Enter username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-[#EBF1FE] px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#135332] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#135332]/20"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-900 mb-1" htmlFor="login-password">
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-[#EBF1FE] pl-3.5 pr-10 py-2.5 text-sm text-slate-900 focus:border-[#135332] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#135332]/20"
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
              className="w-full rounded-md bg-[#135332] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0E4026] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting ? 'Signing in...' : 'Login'}
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setShowForgotHelp((prev) => !prev)}
                className="text-sm font-medium text-[#135332] hover:underline cursor-pointer"
              >
                Forgot Password?
              </button>
              {showForgotHelp && (
                <p className="mt-2.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 leading-relaxed">
                  Contact the Headteacher or System Administrator to reset your staff password from the{' '}
                  <strong className="text-slate-800">Audit & Users</strong> panel.
                </p>
              )}
            </div>
          </form>
        )}

        <div className="mt-5 pt-4 border-t border-slate-100 space-y-3">
          <PWAInstallButton variant="login" />
          {onBackToWebsite && (
            <div className="text-center">
              <button
                type="button"
                onClick={onBackToWebsite}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#0B63CE] hover:text-[#0952AD] hover:underline cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Return to School Home Page</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
