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
  { id: 'dashboard', label: 'MAIN MENU', icon: LayoutDashboard, roles: ['admin', 'bursar', 'teacher'] },
  { id: 'staff', label: 'Staff', icon: Users, roles: ['admin', 'bursar', 'teacher'] },
  { id: 'classes', label: 'Classes', icon: School, roles: ['admin', 'bursar', 'teacher'] },
  { id: 'students', label: 'Students', icon: GraduationCap, roles: ['admin', 'bursar', 'teacher'] },
  { id: 'finance', label: 'Finance', icon: Banknote, roles: ['admin', 'bursar'] },
  { id: 'expenses', label: 'Expenses', icon: Receipt, roles: ['admin', 'bursar'] },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet, roles: ['admin', 'bursar', 'teacher'] },
  { id: 'academics', label: 'Academics', icon: BookOpen, roles: ['admin', 'teacher'] },
  { id: 'logs', label: 'Users & Logs', icon: Activity, roles: ['admin'] },
];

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
    <div className="min-h-screen bg-[#EEF2F6] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Persistent Collapsible Blue Left Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col shrink-0 bg-[#0B63CE] text-white transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-60'
        }`}
      >
        <div className="h-16 px-4 border-b border-white/15 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {!collapsed && (
              <>
                <span className="font-display font-extrabold text-base tracking-tight text-white whitespace-nowrap truncate">
                  HANNA SMS
                </span>
                <span className="text-[11px] font-bold uppercase text-emerald-100 whitespace-nowrap">
                  · {user.role}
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
                className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'text-white/90 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0 text-white" />
                {!collapsed && <span className="whitespace-nowrap truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/15">
          {!collapsed && (
            <div className="px-3 py-2 mb-1 text-xs text-white/80">
              <p className="font-semibold text-white truncate">{user.full_name}</p>
              <p className="uppercase tracking-wide text-[11px] text-blue-100 truncate">{user.role}</p>
            </div>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium text-white/90 hover:bg-red-500 hover:text-white transition-colors cursor-pointer"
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
            <div className="h-16 px-4 border-b border-white/15 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="bg-white rounded p-0.5">
                  <SchoolCrest className="w-8 h-7" />
                </div>
                <span className="font-display font-extrabold text-base text-white">HANNA SMS</span>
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
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const isActive = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-3 text-sm font-semibold min-h-[44px] cursor-pointer ${
                      isActive ? 'bg-white/20 text-white' : 'text-white/90 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-white/15">
              <div className="px-3 py-2 text-xs text-blue-100 mb-1">
                <p className="font-semibold text-white">{user.full_name}</p>
                <p className="uppercase">{user.role}</p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-3 rounded-lg px-3.5 py-3 text-sm font-semibold text-white bg-red-500 hover:bg-red-600 min-h-[44px] cursor-pointer"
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

          <div className="flex items-center gap-3 shrink-0">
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

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>

        {/* Black Footer with Marquee Text */}
        <footer className="no-print bg-[#14171A] text-white h-10 flex items-center overflow-hidden border-t border-slate-800 marquee-wrapper">
          <div className="w-full overflow-hidden">
            <p className="animate-hanna-marquee text-xs sm:text-sm tracking-wide px-4">
              © 2026 Hanna Islamic Primary School Management System &nbsp;|&nbsp; Designed by{' '}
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
