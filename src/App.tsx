import { useCallback, useEffect, useState } from 'react';
import { AcademicsView } from './components/AcademicsView.tsx';
import { AppShell, type ModuleId } from './components/AppShell.tsx';
import { AuditLogsView } from './components/AuditLogsView.tsx';
import { ClassesView } from './components/ClassesView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { ExpensesView } from './components/ExpensesView.tsx';
import { FinanceView } from './components/FinanceView.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { StaffView } from './components/StaffView.tsx';
import { StudentsView } from './components/StudentsView.tsx';
import { apiFetch, setAuthToken } from './lib/api.ts';
import type { AuthUser } from './shared/types.ts';

interface AuthStatus {
  initialized: boolean;
  envPasscodeConfigured: boolean;
}

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [quickAction, setQuickAction] = useState<'student' | 'payment' | 'marks' | 'expense' | null>(null);

  const loadAuthStatus = useCallback(async () => {
    try {
      const res = await apiFetch<AuthStatus>('/api/auth/status');
      setAuthStatus(res);
    } catch {
      setAuthStatus({ initialized: true, envPasscodeConfigured: false });
    }
  }, []);

  useEffect(() => {
    void loadAuthStatus();
  }, [loadAuthStatus]);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore if session already expired
    } finally {
      setAuthToken(null);
      setUser(null);
      setActiveModule('dashboard');
      setQuickAction(null);
    }
  };

  const handleQuickAction = (action: 'student' | 'payment' | 'marks' | 'expense') => {
    setQuickAction(action);
    if (action === 'student') setActiveModule('students');
    else if (action === 'payment') setActiveModule('finance');
    else if (action === 'marks') setActiveModule('academics');
    else if (action === 'expense') setActiveModule('expenses');
  };

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm font-medium text-slate-600">Loading HANNA SMS...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        initialized={authStatus.initialized}
        envPasscodeConfigured={authStatus.envPasscodeConfigured}
        onSetupComplete={() => {
          setAuthStatus((prev) => ({
            initialized: true,
            envPasscodeConfigured: prev?.envPasscodeConfigured ?? false,
          }));
        }}
        onAuthenticated={(authUser) => {
          setUser(authUser);
          setActiveModule('dashboard');
        }}
      />
    );
  }

  // Enforce role access boundaries on active module selection
  const isFinanceAuthorized = user.role === 'admin' || user.role === 'bursar';
  const isAcademicAuthorized = user.role === 'admin' || user.role === 'teacher';
  const isAdmin = user.role === 'admin';

  const safeModule: ModuleId =
    (activeModule === 'finance' || activeModule === 'expenses') && !isFinanceAuthorized
      ? 'dashboard'
      : activeModule === 'academics' && !isAcademicAuthorized
        ? 'dashboard'
        : activeModule === 'logs' && !isAdmin
          ? 'dashboard'
          : activeModule;

  return (
    <AppShell
      user={user}
      activeModule={safeModule}
      onSelectModule={(mod) => {
        setQuickAction(null);
        setActiveModule(mod);
      }}
      onLogout={handleLogout}
    >
      {safeModule === 'dashboard' && (
        <DashboardView
          user={user}
          onNavigate={(mod) => setActiveModule(mod)}
          onQuickAction={handleQuickAction}
        />
      )}
      {safeModule === 'students' && (
        <StudentsView
          user={user}
          openCreateOnMount={quickAction === 'student'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}
      {safeModule === 'classes' && <ClassesView user={user} />}
      {safeModule === 'staff' && <StaffView user={user} />}
      {safeModule === 'finance' && isFinanceAuthorized && (
        <FinanceView
          openCreateOnMount={quickAction === 'payment'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}
      {safeModule === 'expenses' && isFinanceAuthorized && (
        <ExpensesView
          user={user}
          openCreateOnMount={quickAction === 'expense'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}
      {safeModule === 'academics' && isAcademicAuthorized && (
        <AcademicsView
          openCreateOnMount={quickAction === 'marks'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}
      {safeModule === 'reports' && <ReportsView user={user} />}
      {safeModule === 'logs' && isAdmin && <AuditLogsView />}
    </AppShell>
  );
}
