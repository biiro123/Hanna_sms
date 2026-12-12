import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Banknote,
  Bell,
  BookOpen,
  BookOpenCheck,
  CalendarCheck2,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Receipt,
  School,
  Shield,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { SYNC_COMPLETED_EVENT_NAME } from '../lib/offlineSync.ts';
import {
  hasPermission,
  isAdminOrDirector,
  type AuthUser,
  type PermissionKey,
  type TransactionNotification,
} from '../shared/types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { SchoolCrest } from './SchoolCrest.tsx';

export type SidebarPageId =
  | 'dashboard'
  | 'staff-add'
  | 'staff-manage'
  | 'classes-add'
  | 'classes-manage'
  | 'classes-list'
  | 'students-add'
  | 'students-manage'
  | 'finance-academic-year'
  | 'finance-categories'
  | 'finance-terms'
  | 'finance-structure'
  | 'finance-assign'
  | 'finance-collect'
  | 'finance-payments'
  | 'finance-debtors'
  | 'expenses-add'
  | 'expenses-manage'
  | 'expenses-daily'
  | 'expenses-term'
  | 'expenses-annual'
  | 'reports-daily'
  | 'reports-term'
  | 'reports-annual'
  | 'reports-student-statement'
  | 'reports-profit-loss'
  | 'reports-outstanding'
  | 'reports-student-list'
  | 'reports-report-cards'
  | 'academics-add-subject'
  | 'academics-assign-subject'
  | 'academics-manage-subjects'
  | 'academics-enter-marks'
  | 'academics-view-marks'
  | 'academics-results-marks'
  | 'academics-report-cards'
  | 'academics-p7-marklist'
  | 'academics-others-marklist'
  | 'academics-manage-marks'
  | 'academics-promote'
  | 'academics-export-marks'
  | 'attendance-teachers'
  | 'attendance-students'
  | 'payment-add'
  | 'payment-manage'
  | 'payment-list'
  | 'payment-report'
  | 'users-add'
  | 'users-manage'
  | 'users-logs'
  | 'users-media'
  | 'users-recycle-bin'
  | 'chat'
  | 'system-guide';

export type ModuleId = SidebarPageId;

interface SubItem {
  id: SidebarPageId;
  label: string;
  permission?: PermissionKey | PermissionKey[];
  adminOnly?: boolean;
  sectionHeader?: string;
}

interface SidebarSection {
  key: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  permission?: PermissionKey | PermissionKey[];
  items: SubItem[];
}

const SIDEBAR_SECTIONS: SidebarSection[] = [
  {
    key: 'staff',
    label: 'Staff',
    icon: Users,
    permission: 'staff',
    items: [
      { id: 'staff-add', label: 'Add Staff', adminOnly: true },
      { id: 'staff-manage', label: 'Manage Staff', permission: 'staff' },
    ],
  },
  {
    key: 'classes',
    label: 'Classes',
    icon: School,
    permission: 'classes',
    items: [
      { id: 'classes-add', label: 'Add Class', adminOnly: true },
      { id: 'classes-manage', label: 'Manage Classes', permission: 'classes' },
      { id: 'classes-list', label: 'Class List', permission: 'classes' },
    ],
  },
  {
    key: 'students',
    label: 'Students',
    icon: GraduationCap,
    permission: 'students',
    items: [
      { id: 'students-add', label: 'Add Student', permission: 'students' },
      { id: 'students-manage', label: 'Manage Students', permission: 'students' },
    ],
  },
  {
    key: 'finance',
    label: 'Finance',
    icon: Banknote,
    permission: 'finance',
    items: [
      { id: 'finance-academic-year', label: 'Academic Year' },
      { id: 'finance-categories', label: 'Fee Categories' },
      { id: 'finance-terms', label: 'Terms' },
      { id: 'finance-structure', label: 'Fee Structure' },
      { id: 'finance-assign', label: 'Assign Fees' },
      { id: 'finance-collect', label: 'Collect Payment' },
      { id: 'finance-payments', label: 'Payment List' },
      { id: 'finance-debtors', label: 'Debtor List' },
    ],
  },
  {
    key: 'expenses',
    label: 'Expenses',
    icon: Receipt,
    permission: 'expenses',
    items: [
      { id: 'expenses-add', label: 'Add Expense' },
      { id: 'expenses-manage', label: 'Manage Expenses' },
      { id: 'expenses-daily', label: 'Daily Report' },
      { id: 'expenses-term', label: 'Term Report' },
      { id: 'expenses-annual', label: 'Annual Report' },
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    icon: FileSpreadsheet,
    items: [
      { id: 'reports-daily', label: 'Daily Collection', permission: 'reports_finance', sectionHeader: 'FINANCE REPORTS' },
      { id: 'reports-term', label: 'Term Report', permission: 'reports_finance' },
      { id: 'reports-annual', label: 'Annual Report', permission: 'reports_finance' },
      { id: 'reports-student-statement', label: 'Student Statement', permission: 'reports_finance' },
      { id: 'reports-profit-loss', label: 'Profit & Loss', permission: 'reports_finance' },
      { id: 'reports-outstanding', label: 'Outstanding Students', permission: 'reports_finance' },
      { id: 'reports-student-list', label: 'Student List', permission: 'reports_students', sectionHeader: 'STUDENT REPORTS' },
      { id: 'reports-report-cards', label: 'End of Term Report Cards', permission: 'report_cards' },
    ],
  },
  {
    key: 'academics',
    label: 'Academics',
    icon: BookOpen,
    items: [
      { id: 'academics-add-subject', label: 'Add Subject', permission: 'academics', sectionHeader: 'SETUP & MARKS' },
      { id: 'academics-assign-subject', label: 'Assign Subject', permission: 'academics' },
      { id: 'academics-manage-subjects', label: 'Manage Subjects', permission: 'academics' },
      { id: 'academics-enter-marks', label: 'Enter Marks', permission: 'academics' },
      { id: 'academics-view-marks', label: 'View Marks', permission: 'academics' },
      { id: 'academics-results-marks', label: 'Results Marks', permission: 'academics' },
      { id: 'academics-report-cards', label: 'Report Cards (40/60)', permission: 'report_cards' },
      { id: 'academics-p7-marklist', label: 'Class Mark List P7', permission: 'academics' },
      { id: 'academics-others-marklist', label: 'Class Mark List Others', permission: 'academics' },
      { id: 'academics-manage-marks', label: 'Manage Marks', permission: 'academics' },
      { id: 'academics-promote', label: 'Promote Students', permission: 'academics' },
      { id: 'academics-export-marks', label: 'Export Marks', permission: 'academics' },
    ],
  },
  {
    key: 'attendance',
    label: 'Attendance',
    icon: CalendarCheck2,
    items: [
      { id: 'attendance-teachers', label: 'Teachers Attendance', permission: 'attendance_teachers' },
      { id: 'attendance-students', label: 'Students Attendance', permission: 'attendance_students' },
    ],
  },
  {
    key: 'payment',
    label: 'Payment',
    icon: Wallet,
    permission: 'staff_payments',
    items: [
      { id: 'payment-add', label: 'Add Payment' },
      { id: 'payment-manage', label: 'Manage Payments' },
      { id: 'payment-list', label: 'Payment List' },
      { id: 'payment-report', label: 'Payment Report' },
    ],
  },
  {
    key: 'users',
    label: 'Users',
    icon: Shield,
    permission: 'users',
    items: [
      { id: 'users-add', label: 'Add User' },
      { id: 'users-manage', label: 'Manage Users' },
      { id: 'users-logs', label: 'Audit Logs' },
      { id: 'users-media', label: 'Website Images', adminOnly: true },
      { id: 'users-recycle-bin', label: 'Recycle Bin', adminOnly: true },
    ],
  },
];

function getSectionKeyForPage(page: SidebarPageId): string | null {
  for (const section of SIDEBAR_SECTIONS) {
    if (section.items.some((i) => i.id === page)) {
      return section.key;
    }
  }
  return null;
}

function getPageTitle(page: SidebarPageId): string {
  if (page === 'dashboard') return 'Dashboard';
  if (page === 'chat') return 'Online Chat · Staff & Parents';
  if (page === 'system-guide') return 'System Guide & PDF Manual';
  for (const section of SIDEBAR_SECTIONS) {
    const found = section.items.find((i) => i.id === page);
    if (found) return `${section.label} · ${found.label}`;
  }
  return 'Dashboard';
}

interface AppShellProps {
  user: AuthUser;
  activeModule: SidebarPageId;
  onSelectModule: (mod: SidebarPageId) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  user,
  activeModule,
  onSelectModule,
  onLogout,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    staff: true,
    classes: true,
    students: true,
    finance: true,
    expenses: true,
    reports: true,
    academics: true,
    attendance: true,
    payment: true,
    users: true,
  });

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<TransactionNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const notifRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const data = await apiFetch<{ notifications: TransactionNotification[]; unread_count: number }>(
        '/api/notifications'
      );
      setNotifications(data.notifications);
      setUnreadCount(data.unread_count);
    } catch {
      // Ignore silent polling errors when offline
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const onSyncDone = () => void loadNotifications();
    const interval = window.setInterval(() => {
      if (navigator.onLine) void loadNotifications();
    }, 25000);
    window.addEventListener(SYNC_COMPLETED_EVENT_NAME, onSyncDone);
    return () => {
      window.removeEventListener(SYNC_COMPLETED_EVENT_NAME, onSyncDone);
      window.clearInterval(interval);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!notifOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [notifOpen]);

  const markNotificationRead = async (id: number) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    } catch {
      // Ignore if offline
    }
  };

  const markAllNotificationsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
    } catch {
      // Ignore if offline
    }
  };

  const checkPermission = (perm?: PermissionKey | PermissionKey[]) => {
    if (!perm) return true;
    const keys = Array.isArray(perm) ? perm : [perm];
    return keys.some((k) => hasPermission(user, k));
  };

  const visibleSections = SIDEBAR_SECTIONS.filter((s) => checkPermission(s.permission))
    .map((s) => ({
      ...s,
      items: s.items.filter((i) => {
        if (i.adminOnly && !isAdminOrDirector(user)) return false;
        return checkPermission(i.permission);
      }),
    }))
    .filter((s) => s.items.length > 0);

  const currentTitle = getPageTitle(activeModule);
  const activeSectionKey = getSectionKeyForPage(activeModule);

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleNavClick = (id: SidebarPageId) => {
    const secKey = getSectionKeyForPage(id);
    if (secKey) {
      setOpenSections((prev) => ({ ...prev, [secKey]: true }));
    }
    onSelectModule(id);
    setMobileOpen(false);
  };

  const renderNavContent = (isCollapsed: boolean) => (
    <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1.5">
      {/* MAIN MENU / Dashboard */}
      <button
        type="button"
        onClick={() => handleNavClick('dashboard')}
        title={isCollapsed ? 'MAIN MENU' : undefined}
        className={`w-full flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-bold uppercase tracking-wide transition-colors cursor-pointer ${
          activeModule === 'dashboard'
            ? 'bg-white/20 text-white'
            : 'bg-white/10 text-white hover:bg-white/20'
        }`}
      >
        <LayoutDashboard className="w-4 h-4 shrink-0" />
        {!isCollapsed && <span>MAIN MENU</span>}
      </button>

      {/* System Guide & Full PDF Manual (Sidebar Only) */}
      {hasPermission(user, 'system_guide') && (
        <button
          type="button"
          onClick={() => handleNavClick('system-guide')}
          title={isCollapsed ? 'System Guide & PDF' : undefined}
          className={`w-full flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-bold tracking-wide transition-colors cursor-pointer ${
            activeModule === 'system-guide'
              ? 'bg-[#16803C] text-white'
              : 'text-white/90 hover:bg-white/15 hover:text-white'
          }`}
        >
          <BookOpenCheck className="w-4 h-4 shrink-0" />
          {!isCollapsed && <span>System Guide &amp; PDF</span>}
        </button>
      )}

      {/* Online Live Chat (Staff & Parents) */}
      {hasPermission(user, 'chat') && (
        <button
          type="button"
          onClick={() => handleNavClick('chat')}
          title={isCollapsed ? 'Online Chat' : undefined}
          className={`w-full flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-bold tracking-wide transition-colors cursor-pointer ${
            activeModule === 'chat'
              ? 'bg-[#16803C] text-white'
              : 'text-white/90 hover:bg-white/15 hover:text-white'
          }`}
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          {!isCollapsed && <span>Online Chat</span>}
        </button>
      )}

      {/* Grouped Accordion Sections */}
      {visibleSections.map((section) => {
        const Icon = section.icon;
        const isSectionOpen = openSections[section.key] ?? activeSectionKey === section.key;

        if (isCollapsed) {
          const firstItem = section.items[0];
          if (!firstItem) return null;
          return (
            <button
              key={section.key}
              type="button"
              onClick={() => handleNavClick(firstItem.id)}
              title={section.label}
              className={`w-full flex items-center justify-center rounded-md py-2.5 transition-colors cursor-pointer ${
                activeSectionKey === section.key
                  ? 'bg-[#16803C] text-white'
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        }

        return (
          <div key={section.key} className="pt-1">
            <button
              type="button"
              onClick={() => toggleSection(section.key)}
              className="w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm font-bold text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Icon className="w-4 h-4 shrink-0 text-blue-100" />
                <span className="truncate">{section.label}</span>
              </span>
              {isSectionOpen ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-blue-100" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-blue-100" />
              )}
            </button>

            {isSectionOpen && (
              <div className="mt-0.5 space-y-0.5 pl-2">
                {section.items.map((item, idx) => {
                  const isActive = activeModule === item.id;
                  const showHeader =
                    item.sectionHeader &&
                    (idx === 0 || section.items[idx - 1]?.sectionHeader !== item.sectionHeader);

                  return (
                    <React.Fragment key={item.id}>
                      {showHeader && (
                        <p className="px-3 pt-2 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-100/80">
                          {item.sectionHeader}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => handleNavClick(item.id)}
                        className={`w-full text-left rounded-md px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#16803C] text-white font-semibold shadow-xs'
                            : 'text-white/90 hover:bg-white/15 hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#E6F2FF] via-[#ECFDF5]/65 to-[#EEF2F6] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Persistent Collapsible Blue Left Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col shrink-0 bg-[#0B63CE] text-white transition-all duration-200 max-h-screen sticky top-0 ${
          collapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        <div className="h-16 px-3.5 border-b border-white/15 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {!collapsed && (
              <>
                <span className="font-display font-extrabold text-base tracking-tight text-white whitespace-nowrap truncate">
                  HANNA SMS
                </span>
                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#0B63CE] whitespace-nowrap">
                  {user.role}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {renderNavContent(collapsed)}

        <div className="p-2.5 border-t border-white/15 shrink-0">
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-semibold text-white/90 hover:bg-red-500 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="whitespace-nowrap">Logout</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Out Blue Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#0B63CE] text-white h-full flex flex-col">
            <div className="h-16 px-4 border-b border-white/15 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="bg-white rounded p-0.5">
                  <SchoolCrest className="w-8 h-7" />
                </div>
                <span className="font-display font-extrabold text-base text-white">HANNA SMS</span>
                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#0B63CE]">
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-white hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {renderNavContent(false)}

            <div className="p-3 border-t border-white/15 shrink-0">
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-semibold text-white bg-red-500 hover:bg-red-600 min-h-[44px] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Right Main Column: Green Header + Page Content + Black Marquee Footer */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Green Top Header */}
        <header className="no-print sticky top-0 z-30 h-16 bg-[#16B98C] text-white px-4 sm:px-6 flex items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-white hover:bg-white/15 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="bg-white rounded p-0.5 shrink-0 hidden sm:block">
              <SchoolCrest className="w-9 h-8" />
            </div>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-display font-bold text-white whitespace-nowrap truncate">
                HANNA ISLAMIC PRIMARY SCHOOL
              </span>
              <span className="hidden md:inline text-white/60" aria-hidden="true">/</span>
              <h1 className="hidden md:block font-display font-medium text-white/95 truncate">{currentTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) void loadNotifications();
                }}
                aria-label="Open transaction notifications"
                title="School Transaction Notifications"
                className="relative inline-flex items-center justify-center rounded-md bg-white/15 hover:bg-white/25 border border-white/25 p-2 text-white transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-xs">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 max-h-[75dvh] flex flex-col rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900">Transaction Notifications</h3>
                      <p className="text-[11px] text-slate-500">
                        {unreadCount > 0 ? `${unreadCount} unread activity alert(s)` : 'All caught up'}
                      </p>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllNotificationsRead()}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Mark all read</span>
                      </button>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No transaction alerts recorded yet.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.is_read) void markNotificationRead(n.id);
                          }}
                          className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                            n.is_read ? 'bg-white hover:bg-slate-50' : 'bg-blue-50/70 hover:bg-blue-50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-slate-900">{n.title}</p>
                            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              {n.category}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 mt-0.5 leading-snug">{n.message}</p>
                          <p className="text-[10px] text-slate-400 mt-1">
                            By {n.actor_name} &middot; {new Date(n.created_at).toLocaleString()}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <PWAInstallButton variant="header" />
            <span className="hidden sm:inline text-sm font-medium text-white whitespace-nowrap">
              {user.username} ({user.role})
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#EF4444] hover:bg-[#DC2626] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 pb-16 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>

        {/* Black Footer with Marquee Text */}
        <footer className="no-print bg-[#14171A] text-white h-10 flex items-center overflow-hidden border-t border-slate-800 marquee-wrapper">
          <div className="w-full overflow-hidden">
            <p className="animate-hanna-marquee text-xs sm:text-sm tracking-wide px-4">
              © 2027 Hanna Islamic Primary School Management System &nbsp;|&nbsp; Designed by{' '}
              <strong className="font-bold">ENGINEER BIIRO ASADI</strong> &nbsp;|&nbsp; Email:{' '}
              <a
                href="mailto:biiroasadi804@gmail.com"
                className="text-sky-400 hover:underline"
              >
                biiroasadi804@gmail.com
              </a>
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
};
