import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  Users,
  IndianRupee,
  Settings,
  RefreshCw,
  LogOut,
  Shield,
  SlidersHorizontal,
  Building2,
  DatabaseBackup,
  Lock,
  ClipboardList,
  ChevronRight,
  X,
  Moon,
  Sun,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { InstallAppButton } from '../common/InstallAppButton';

const NAV_ITEMS: Array<{
  to: string;
  label: string;
  desktopLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { to: '/admin', label: 'Home', desktopLabel: 'Home / Dashboard', icon: Home },
  { to: '/admin/members', label: 'Members', desktopLabel: 'Members', icon: Users },
  { to: '/admin/payments', label: 'Payments', desktopLabel: 'Payments', icon: IndianRupee },
  { to: '/admin/settings', label: 'Settings', desktopLabel: 'Settings', icon: Settings },
];

const MOBILE_BOTTOM_NAV_ITEMS = NAV_ITEMS.filter((item) => item.to !== '/admin/settings');

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    settings,
    currentOrganiser,
    organisers,
    canEdit,
    refreshAllData,
    dataLoading,
    signOut,
    darkMode,
    toggleDarkMode,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const pendingApprovalsCount = canEdit
    ? organisers.filter((o) => o.approval_status === 'pending').length
    : 0;

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const roleLabel =
    currentOrganiser?.role === 'super_admin'
      ? 'Super Admin'
      : currentOrganiser?.role === 'viewer'
        ? 'Viewer'
        : 'Organiser';

  const currentSettingsTab = new URLSearchParams(location.search).get('tab') || 'organisers';
  const isSettingsRoute = location.pathname === '/settings';

  const drawerSettingsItems = [
    {
      tab: 'organisers',
      label: 'Admins & Organisers',
      icon: Users,
      badge: pendingApprovalsCount,
    },
    {
      tab: 'preferences',
      label: 'App Preferences',
      icon: SlidersHorizontal,
      badge: 0,
    },
    {
      tab: 'periods',
      label: 'Months Lock',
      icon: Lock,
      badge: 0,
    },
    {
      tab: 'org',
      label: 'Profile & Org Config',
      icon: Building2,
      badge: 0,
    },
    {
      tab: 'backup',
      label: 'Backup & Export',
      icon: DatabaseBackup,
      badge: 0,
    },
    {
      tab: 'logs',
      label: 'Audit Logs',
      icon: ClipboardList,
      badge: 0,
    },
  ];

  const handleOpenSettingsTab = (tab: string) => {
    setDrawerOpen(false);
    navigate(`/admin/settings?tab=${tab}`);
  };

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
              onClick={toggleDarkMode}
              className="py-2 px-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              title={darkMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
              aria-label={darkMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
            >
              {darkMode ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-slate-600" />
              )}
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
        <header className="md:hidden sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="relative p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 active:scale-95 shrink-0"
              title="Open Settings & Navigation"
              aria-label="Open settings navigation drawer"
            >
              <Settings className="w-4 h-4" />
              {pendingApprovalsCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white" />
              )}
            </button>

            {settings.logo_url ? (
              <img
                src={settings.logo_url}
                alt="Logo"
                className="w-8 h-8 rounded-xl object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <img
                src="/icon-192.png"
                alt="Kshemanidhi"
                className="w-8 h-8 rounded-xl object-cover border border-slate-200 shrink-0"
              />
            )}
            <div className="min-w-0 font-banner-malayalam">
              <div className="text-[11px] font-bold text-blue-950 truncate leading-tight">
                ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി
              </div>
              <div className="text-[9px] font-bold text-emerald-700 truncate leading-tight">
                KSHEMANIDHI
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <InstallAppButton compact />
            <div className="text-right leading-tight max-w-[104px]">
              <div className="text-[10px] font-bold text-slate-900 truncate">
                {currentOrganiser?.full_name ?? 'Member'}
              </div>
              <div className="text-[9px] font-bold text-blue-700 uppercase truncate">
                {roleLabel}
              </div>
            </div>
          </div>
        </header>

        {/* Mobile Left-to-Right Settings Navigation Drawer */}
        {drawerOpen && (
          <div
            className="md:hidden fixed inset-0 z-50 flex bg-slate-950/60 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDrawerOpen(false);
            }}
          >
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Settings Navigation"
              className="w-76 max-w-[85vw] h-full bg-[#0d1117] text-slate-100 flex flex-col justify-between shadow-2xl border-r border-slate-800/80"
            >
              {/* Top Brand + Admin Name & Designation */}
              <div className="p-4 border-b border-slate-800/80 flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={settings.logo_url || '/icon-192.png'}
                    alt="Kshemanidhi"
                    className="w-10 h-10 rounded-xl object-cover border border-blue-500/40 bg-blue-600/20 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate font-banner-malayalam">
                      ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി
                    </div>
                    <div className="text-[11px] font-bold text-blue-400 truncate mt-0.5">
                      {currentOrganiser?.full_name ?? 'Committee'}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
                      {roleLabel}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={toggleDarkMode}
                    className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800"
                    title={darkMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
                    aria-label={darkMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
                  >
                    {darkMode ? (
                      <Sun className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Moon className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
                    aria-label="Close navigation menu"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Settings List Navigation */}
              <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
                <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Settings &amp; Controls
                </div>

                {drawerSettingsItems.map((item) => {
                  const Icon = item.icon;
                  const active = isSettingsRoute && currentSettingsTab === item.tab;
                  return (
                    <button
                      key={item.tab}
                      type="button"
                      onClick={() => handleOpenSettingsTab(item.tab)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-white' : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {item.badge > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold tabular-nums">
                            {item.badge}
                          </span>
                        )}
                        <ChevronRight
                          className={`w-4 h-4 ${
                            active ? 'text-white' : 'text-slate-500'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Drawer Bottom: Sync + Admin/Organiser Profile + Sign Out */}
              <div className="p-4 pb-14 border-t border-slate-800/80 bg-slate-950/60 space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/30 text-blue-300 flex items-center justify-center font-extrabold text-sm shrink-0">
                    {currentOrganiser?.full_name.slice(0, 1).toUpperCase() ?? 'A'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">
                      {currentOrganiser?.full_name}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {currentOrganiser?.email}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-slate-800 text-blue-300 text-[10px] font-bold uppercase shrink-0">
                    {roleLabel}
                  </span>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={dataLoading}
                    onClick={() => {
                      void refreshAllData();
                      setDrawerOpen(false);
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
                    Sync
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      void signOut();
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-red-600/90 hover:bg-red-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>
            </aside>
          </div>
        )}

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-44 md:pb-20">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] safe-bottom print:hidden">
        <div className="grid grid-cols-3 gap-1 px-2 pt-2">
          {MOBILE_BOTTOM_NAV_ITEMS.map((item) => {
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
