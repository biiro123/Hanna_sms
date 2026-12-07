import { useCallback, useEffect, useState } from 'react';
import { AcademicsView, type AcademicsMode } from './components/AcademicsView.tsx';
import { AppShell, type SidebarPageId } from './components/AppShell.tsx';
import { AttendanceView } from './components/AttendanceView.tsx';
import { AuditLogsView } from './components/AuditLogsView.tsx';
import { ClassesView } from './components/ClassesView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { ExpensesView } from './components/ExpensesView.tsx';
import { FinanceSetupView, type FinanceSetupTab } from './components/FinanceSetupView.tsx';
import { FinanceView } from './components/FinanceView.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { OfflineIndicator } from './components/PWAInstallButton.tsx';
import { ReportCardsView } from './components/ReportCardsView.tsx';
import { ReportsView, type ReportType } from './components/ReportsView.tsx';
import { StaffPaymentsView, type StaffPaymentMode } from './components/StaffPaymentsView.tsx';
import { StaffView } from './components/StaffView.tsx';
import { StudentsView } from './components/StudentsView.tsx';
import { SystemGuideView } from './components/SystemGuideView.tsx';
import { apiFetch, setAuthToken } from './lib/api.ts';
import type { AuthUser } from './shared/types.ts';

interface AuthStatus {
  initialized: boolean;
  envPasscodeConfigured: boolean;
}

type QuickActionKind =
  | 'student'
  | 'staff'
  | 'class'
  | 'payment'
  | 'staff-payment'
  | 'marks'
  | 'expense'
  | 'user'
  | null;

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeModule, setActiveModule] = useState<SidebarPageId>('dashboard');
  const [quickAction, setQuickAction] = useState<QuickActionKind>(null);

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

  const handleSelectModule = (mod: SidebarPageId) => {
    setActiveModule(mod);
    if (mod === 'staff-add') setQuickAction('staff');
    else if (mod === 'classes-add') setQuickAction('class');
    else if (mod === 'students-add') setQuickAction('student');
    else if (mod === 'finance-collect') setQuickAction('payment');
    else if (mod === 'payment-add') setQuickAction('staff-payment');
    else if (mod === 'expenses-add') setQuickAction('expense');
    else if (mod === 'users-add') setQuickAction('user');
    else setQuickAction(null);
  };

  const handleQuickAction = (action: 'student' | 'payment' | 'marks' | 'expense') => {
    setQuickAction(action);
    if (action === 'student') setActiveModule('students-add');
    else if (action === 'payment') setActiveModule('finance-collect');
    else if (action === 'marks') setActiveModule('academics-enter-marks');
    else if (action === 'expense') setActiveModule('expenses-add');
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
      <>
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
        <OfflineIndicator />
      </>
    );
  }

  const isFinanceAuthorized = user.role === 'admin' || user.role === 'bursar';
  const isAcademicAuthorized = user.role === 'admin' || user.role === 'teacher';
  const isAdmin = user.role === 'admin';

  const isFinanceModule =
    activeModule.startsWith('finance-') || activeModule.startsWith('expenses-') || activeModule.startsWith('payment-');
  const isFinanceReport =
    activeModule.startsWith('reports-') &&
    activeModule !== 'reports-student-list' &&
    activeModule !== 'reports-report-cards';
  const isAcademicModule = activeModule.startsWith('academics-') || activeModule === 'attendance-students';
  const isUsersModule = activeModule.startsWith('users-');

  let safeModule: SidebarPageId = activeModule;
  if ((isFinanceModule || isFinanceReport) && !isFinanceAuthorized) safeModule = 'dashboard';
  if (isAcademicModule && !isAcademicAuthorized) safeModule = 'dashboard';
  if (isUsersModule && !isAdmin) safeModule = 'dashboard';
  if ((activeModule === 'staff-add' || activeModule === 'classes-add') && !isAdmin) safeModule = 'dashboard';
  if (activeModule === 'students-add' && !isFinanceAuthorized) safeModule = 'dashboard';

  const staffPaymentModeMap: Record<string, StaffPaymentMode> = {
    'payment-add': 'add',
    'payment-manage': 'manage',
    'payment-list': 'list',
    'payment-report': 'report',
  };

  const financeSetupTabs: Record<string, FinanceSetupTab> = {
    'finance-academic-year': 'academic-year',
    'finance-categories': 'categories',
    'finance-terms': 'terms',
    'finance-structure': 'structure',
    'finance-assign': 'assign',
  };

  const reportMap: Record<string, ReportType> = {
    'reports-daily': 'daily',
    'reports-term': 'term',
    'reports-annual': 'annual',
    'reports-student-statement': 'student-statement',
    'reports-profit-loss': 'profit-loss',
    'reports-outstanding': 'outstanding',
    'reports-student-list': 'student-list',
  };

  const academicsModeMap: Record<string, AcademicsMode> = {
    'academics-add-subject': 'add-subject',
    'academics-assign-subject': 'assign-subject',
    'academics-manage-subjects': 'manage-subjects',
    'academics-enter-marks': 'enter-marks',
    'academics-view-marks': 'view-marks',
    'academics-results-marks': 'results-marks',
    'academics-p7-marklist': 'p7-marklist',
    'academics-others-marklist': 'others-marklist',
    'academics-manage-marks': 'manage-marks',
    'academics-promote': 'promote',
    'academics-export-marks': 'export-marks',
  };

  return (
    <AppShell
      user={user}
      activeModule={safeModule}
      onSelectModule={handleSelectModule}
      onLogout={handleLogout}
    >
      {safeModule === 'dashboard' && (
        <DashboardView
          user={user}
          onNavigate={handleSelectModule}
          onQuickAction={handleQuickAction}
        />
      )}

      {(safeModule === 'staff-add' || safeModule === 'staff-manage') && (
        <StaffView
          user={user}
          openCreateOnMount={quickAction === 'staff'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}

      {(safeModule === 'classes-add' || safeModule === 'classes-manage' || safeModule === 'classes-list') && (
        <ClassesView
          user={user}
          initialMode={safeModule === 'classes-list' ? 'list' : 'manage'}
          openCreateOnMount={quickAction === 'class'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}

      {(safeModule === 'students-add' || safeModule === 'students-manage') && (
        <StudentsView
          user={user}
          openCreateOnMount={quickAction === 'student'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}

      {safeModule in financeSetupTabs && isFinanceAuthorized && (
        <FinanceSetupView
          user={user}
          activeTab={financeSetupTabs[safeModule]}
          onSelectTab={(tab) => setActiveModule(`finance-${tab}` as SidebarPageId)}
        />
      )}

      {(safeModule === 'finance-collect' || safeModule === 'finance-payments' || safeModule === 'finance-debtors') &&
        isFinanceAuthorized && (
          <FinanceView
            initialTab={safeModule === 'finance-debtors' ? 'balances' : 'payments'}
            openCreateOnMount={quickAction === 'payment'}
            onConsumeQuickAction={() => setQuickAction(null)}
          />
        )}

      {(safeModule === 'expenses-add' ||
        safeModule === 'expenses-manage' ||
        safeModule === 'expenses-daily' ||
        safeModule === 'expenses-term' ||
        safeModule === 'expenses-annual') &&
        isFinanceAuthorized && (
          <ExpensesView
            user={user}
            initialMode={
              safeModule === 'expenses-daily'
                ? 'daily'
                : safeModule === 'expenses-term'
                  ? 'term'
                  : safeModule === 'expenses-annual'
                    ? 'annual'
                    : 'manage'
            }
            openCreateOnMount={quickAction === 'expense'}
            onConsumeQuickAction={() => setQuickAction(null)}
          />
        )}

      {safeModule in reportMap && (
        <ReportsView user={user} initialReport={reportMap[safeModule]} />
      )}

      {safeModule in academicsModeMap && isAcademicAuthorized && (
        <AcademicsView
          initialMode={academicsModeMap[safeModule]}
          openCreateOnMount={quickAction === 'marks'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}

      {(safeModule === 'academics-report-cards' || safeModule === 'reports-report-cards') && (
        <ReportCardsView user={user} />
      )}

      {(safeModule === 'attendance-teachers' || safeModule === 'attendance-students') && (
        <AttendanceView
          user={user}
          initialMode={safeModule === 'attendance-students' ? 'students' : 'teachers'}
        />
      )}

      {safeModule in staffPaymentModeMap && isFinanceAuthorized && (
        <StaffPaymentsView
          user={user}
          initialMode={staffPaymentModeMap[safeModule]}
          openCreateOnMount={quickAction === 'staff-payment'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}

      {(safeModule === 'users-add' || safeModule === 'users-manage' || safeModule === 'users-logs') && isAdmin && (
        <AuditLogsView
          initialTab={safeModule === 'users-logs' ? 'logs' : 'users'}
          openCreateOnMount={quickAction === 'user'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}

      {safeModule === 'system-guide' && <SystemGuideView />}

      <OfflineIndicator />
    </AppShell>
  );
}
