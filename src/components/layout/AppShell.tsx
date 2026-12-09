import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Home,
  Users,
  IndianRupee,
  Settings,
  RefreshCw,
  LogOut,
  Shield,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { InstallAppButton } from '../common/InstallAppButton';

const NAV_ITEMS: Array<{
  to: string;
  label: string;
  desktopLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { to: '/', label: 'Home', desktopLabel: 'Home / Dashboard', icon: Home },
  { to: '/members', label: 'Members', desktopLabel: 'Members', icon: Users },
  { to: '/payments', label: 'Payments', desktopLabel: 'Payments', icon: IndianRupee },
  { to: '/settings', label: 'Settings', desktopLabel: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { settings, currentOrganiser, refreshAllData, dataLoading, signOut } = useApp();

  const roleLabel =
    currentOrganiser?.role === 'super_admin'
      ? 'Super Admin'
      : currentOrganiser?.role === 'viewer'
        ? 'Viewer'
        : 'Organiser';

  return (
    <div className="min-h-screen flex bg-[#f4f7fb] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-68 md:fixed md:inset-y-0 bg-white border-r border-slate-200/80 z-30">
        <div className="p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            {settings.logo_url ? (
              <img
                src={settings.logo_url}
                alt="Organisation logo"
                className="w-11 h-11 rounded-2xl object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <img
                src="/icon-192.png"
                alt="Chundamanna Mahallu Kshemanidhi"
                className="w-11 h-11 rounded-2xl object-cover border border-slate-200 shrink-0 shadow-xs"
              />
            )}
            <div className="min-w-0 font-banner-malayalam">
              <div className="text-xs font-bold text-slate-900 leading-tight">
                ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി
              </div>
              <div className="text-[10px] font-extrabold tracking-wide text-blue-900 leading-tight uppercase mt-0.5">
                CHUNDAMANNA MAHALLU
              </div>
              <div className="text-[11px] font-extrabold text-emerald-700 leading-tight">
                KSHEMANIDHI
              </div>
            </div>
          </div>
          <p className="text-[11px] font-normal text-slate-500 mt-2.5 leading-relaxed font-banner-malayalam">
            {settings.subtitle}
          </p>
          <span className="inline-block mt-2 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
            Est. {settings.established_label}
          </span>
          <div className="mt-3">
            <InstallAppButton />
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="w-5 h-5" />
                <span>{item.desktopLabel}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-3 bg-slate-50/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-sm shrink-0">
              {currentOrganiser?.full_name.slice(0, 1).toUpperCase() ?? 'O'}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900 truncate">
                {currentOrganiser?.full_name}
              </div>
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Shield className="w-3 h-3 text-blue-600" />
                {roleLabel}
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void refreshAllData()}
              disabled={dataLoading}
              className="flex-1 py-2 px-3 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-100 flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
              Sync
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="py-2 px-3 rounded-xl bg-white border border-slate-200 text-red-600 text-xs font-semibold hover:bg-red-50 flex items-center justify-center gap-1"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-68 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="md:hidden sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {settings.logo_url ? (
              <img
                src={settings.logo_url}
                alt="Logo"
                className="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <img
                src="/icon-192.png"
                alt="Kshemanidhi"
                className="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0"
              />
            )}
            <div className="min-w-0 font-banner-malayalam">
              <div className="text-xs font-bold text-blue-950 truncate leading-tight">
                ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി
              </div>
              <div className="text-[10px] font-bold text-emerald-700 truncate leading-tight">
                KSHEMANIDHI
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <InstallAppButton compact />
            <span className="text-[10px] font-semibold px-2 py-1 rounded-full bg-blue-50 text-blue-700">
              {roleLabel}
            </span>
            <button
              type="button"
              onClick={() => void refreshAllData()}
              disabled={dataLoading}
              className="p-2 rounded-xl bg-slate-100 text-slate-700 active:scale-95"
              aria-label="Sync database"
            >
              <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-28 md:pb-16">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 safe-bottom print:hidden">
        <div className="grid grid-cols-4 gap-1 px-2 pt-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center py-2 px-1 rounded-2xl transition-colors ${
                    isActive ? 'text-blue-600 bg-blue-50/80' : 'text-slate-500'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : ''}`} />
                    <span className={`text-[11px] mt-1 ${isActive ? 'font-bold' : 'font-medium'}`}>
                      {item.label}
                    </span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
