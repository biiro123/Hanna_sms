import React, { useState } from 'react';
import {
  Activity,
  Banknote,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  School,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser, UserRole } from '../shared/types.ts';
import { SchoolCrest } from './SchoolCrest.tsx';

export type ModuleId =
  | 'dashboard'
  | 'students'
  | 'classes'
  | 'staff'
  | 'finance'
  | 'expenses'
  | 'academics'
  | 'reports'
  | 'logs';

interface NavItem {
  id: ModuleId;
  label: string;
  icon: React.FC<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'bursar', 'teacher'] },
  { id: 'students', label: 'Students', icon: GraduationCap, roles: ['admin', 'bursar', 'teacher'] },
  { id: 'classes', label: 'Classes', icon: School, roles: ['admin', 'bursar', 'teacher'] },
  { id: 'staff', label: 'Staff', icon: Users, roles: ['admin', 'bursar', 'teacher'] },
  { id: 'finance', label: 'Finance', icon: Banknote, roles: ['admin', 'bursar'] },
  { id: 'expenses', label: 'Expenses', icon: Receipt, roles: ['admin', 'bursar'] },
  { id: 'academics', label: 'Academics & P7', icon: BookOpen, roles: ['admin', 'teacher'] },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet, roles: ['admin', 'bursar', 'teacher'] },
  { id: 'logs', label: 'Audit & Users', icon: Activity, roles: ['admin'] },
];

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin / Headteacher',
  bursar: 'Bursar / Accountant',
  teacher: 'Class Teacher',
};

interface AppShellProps {
  user: AuthUser;
  activeModule: ModuleId;
  onSelectModule: (mod: ModuleId) => void;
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

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const currentTitle = visibleNav.find((item) => item.id === activeModule)?.label ?? 'Dashboard';

  const handleNavClick = (id: ModuleId) => {
    onSelectModule(id);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Persistent Collapsible Left Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col shrink-0 bg-white border-r border-slate-200 transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <SchoolCrest className="w-8 h-8 shrink-0" />
            {!collapsed && (
              <span className="font-display font-bold text-base tracking-tight text-slate-900 whitespace-nowrap truncate">
                HANNA SMS
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                {!collapsed && <span className="whitespace-nowrap truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200">
          {!collapsed && (
            <div className="px-3 py-2 mb-2 text-xs text-slate-500">
              <p className="font-medium text-slate-800 truncate">{user.full_name}</p>
              <p className="truncate">{ROLE_LABELS[user.role]}</p>
            </div>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="whitespace-nowrap">Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <SchoolCrest className="w-8 h-8" />
                <span className="font-display font-bold text-base text-slate-900">HANNA SMS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const isActive = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-3 text-sm font-medium min-h-[44px] cursor-pointer ${
                      isActive
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200">
              <div className="px-3 py-2 text-xs text-slate-600 mb-1">
                <p className="font-semibold text-slate-900">{user.full_name}</p>
                <p>{ROLE_LABELS[user.role]}</p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-3 rounded-lg px-3.5 py-3 text-sm font-medium text-red-700 hover:bg-red-50 min-h-[44px] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, clean user & role + Sign Out on right */}
        <header className="no-print sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 whitespace-nowrap">Hanna Primary School</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">{currentTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap">
              <span className="font-semibold text-slate-900">{user.full_name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-blue-700">{ROLE_LABELS[user.role]}</span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
