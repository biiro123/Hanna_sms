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
import { OnlineChatPanel } from './components/OnlineChatPanel.tsx';
import { OfflineIndicator } from './components/PWAInstallButton.tsx';
import { PublicWebsite, type PublicPageId } from './components/PublicWebsite.tsx';
import { ReportCardsView } from './components/ReportCardsView.tsx';
import { ReportsView, type ReportType } from './components/ReportsView.tsx';
import { StaffPaymentsView, type StaffPaymentMode } from './components/StaffPaymentsView.tsx';
import { StaffView } from './components/StaffView.tsx';
import { StudentsView } from './components/StudentsView.tsx';
import { SystemGuideView } from './components/SystemGuideView.tsx';
import { WebsiteMediaView } from './components/WebsiteMediaView.tsx';
import { apiFetch, setAuthToken } from './lib/api.ts';
import { hasPermission, type AuthUser } from './shared/types.ts';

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
  const [publicView, setPublicView] = useState<PublicPageId | 'login'>('home');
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
      setPublicView('home');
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
    if (publicView === 'login') {
      return (
        <>
          <LoginScreen
            initialized={authStatus.initialized}
            envPasscodeConfigured={authStatus.envPasscodeConfigured}
            onBackToWebsite={() => setPublicView('home')}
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

    return (
      <>
        <PublicWebsite
          activePage={publicView}
          onNavigatePage={(page) => setPublicView(page)}
          onOpenLogin={() => setPublicView('login')}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isAdmin = user.role === 'admin';
  const canFinance = hasPermission(user, 'finance');
  const canExpenses = hasPermission(user, 'expenses');
  const canStaffPayments = hasPermission(user, 'staff_payments');
  const canAcademics = hasPermission(user, 'academics');
  const canReportCards = hasPermission(user, 'report_cards');
  const canReportsFinance = hasPermission(user, 'reports_finance');
  const canReportsStudents = hasPermission(user, 'reports_students');
  const canUsers = hasPermission(user, 'users');
  const canChat = hasPermission(user, 'chat');
  const canSystemGuide = hasPermission(user, 'system_guide');

  let safeModule: SidebarPageId = activeModule;
  if (activeModule === 'staff-add' && !isAdmin) safeModule = 'dashboard';
  else if (activeModule === 'staff-manage' && !hasPermission(user, 'staff')) safeModule = 'dashboard';
  else if (activeModule === 'classes-add' && !isAdmin) safeModule = 'dashboard';
  else if ((activeModule === 'classes-manage' || activeModule === 'classes-list') && !hasPermission(user, 'classes'))
    safeModule = 'dashboard';
  else if ((activeModule === 'students-add' || activeModule === 'students-manage') && !hasPermission(user, 'students'))
    safeModule = 'dashboard';
  else if (activeModule.startsWith('finance-') && !canFinance) safeModule = 'dashboard';
  else if (activeModule.startsWith('expenses-') && !canExpenses) safeModule = 'dashboard';
  else if (activeModule.startsWith('payment-') && !canStaffPayments) safeModule = 'dashboard';
  else if (activeModule === 'reports-student-list' && !canReportsStudents) safeModule = 'dashboard';
  else if ((activeModule === 'reports-report-cards' || activeModule === 'academics-report-cards') && !canReportCards)
    safeModule = 'dashboard';
  else if (
    activeModule.startsWith('reports-') &&
    activeModule !== 'reports-student-list' &&
    activeModule !== 'reports-report-cards' &&
    !canReportsFinance
  )
    safeModule = 'dashboard';
  else if (activeModule.startsWith('academics-') && activeModule !== 'academics-report-cards' && !canAcademics)
    safeModule = 'dashboard';
  else if (activeModule === 'attendance-teachers' && !hasPermission(user, 'attendance_teachers'))
    safeModule = 'dashboard';
  else if (activeModule === 'attendance-students' && !hasPermission(user, 'attendance_students'))
    safeModule = 'dashboard';
  else if (activeModule === 'users-media' && !isAdmin) safeModule = 'dashboard';
  else if (activeModule.startsWith('users-') && !canUsers) safeModule = 'dashboard';
  else if (activeModule === 'chat' && !canChat) safeModule = 'dashboard';
  else if (activeModule === 'system-guide' && !canSystemGuide) safeModule = 'dashboard';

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

      {safeModule in financeSetupTabs && canFinance && (
        <FinanceSetupView
          user={user}
          activeTab={financeSetupTabs[safeModule]}
          onSelectTab={(tab) => setActiveModule(`finance-${tab}` as SidebarPageId)}
        />
      )}

      {(safeModule === 'finance-collect' || safeModule === 'finance-payments' || safeModule === 'finance-debtors') &&
        canFinance && (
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
        canExpenses && (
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

      {safeModule in academicsModeMap && canAcademics && (
        <AcademicsView
          initialMode={academicsModeMap[safeModule]}
          openCreateOnMount={quickAction === 'marks'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}

      {(safeModule === 'academics-report-cards' || safeModule === 'reports-report-cards') && canReportCards && (
        <ReportCardsView user={user} />
      )}

      {(safeModule === 'attendance-teachers' || safeModule === 'attendance-students') && (
        <AttendanceView
          user={user}
          initialMode={safeModule === 'attendance-students' ? 'students' : 'teachers'}
        />
      )}

      {safeModule in staffPaymentModeMap && canStaffPayments && (
        <StaffPaymentsView
          user={user}
          initialMode={staffPaymentModeMap[safeModule]}
          openCreateOnMount={quickAction === 'staff-payment'}
          onConsumeQuickAction={() => setQuickAction(null)}
        />
      )}

      {(safeModule === 'users-add' || safeModule === 'users-manage' || safeModule === 'users-logs') && canUsers && (
        <AuditLogsView
          initialTab={safeModule === 'users-logs' ? 'logs' : 'users'}
          openCreateOnMount={quickAction === 'user'}
          onConsumeQuickAction={() => setQuickAction(null)}
          onUserUpdated={(updated) => {
            if (user && updated.id === user.id) {
              setUser(updated);
            }
          }}
        />
      )}

      {safeModule === 'users-media' && isAdmin && <WebsiteMediaView />}

      {safeModule === 'chat' && canChat && <OnlineChatPanel mode="staff" user={user} />}

      {safeModule === 'system-guide' && canSystemGuide && <SystemGuideView />}

      <OfflineIndicator />
    </AppShell>
  );
}
