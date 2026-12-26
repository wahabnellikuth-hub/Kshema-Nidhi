import React, { useMemo, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  History,
  Home,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Phone,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import type {
  LoanPayment,
  Member,
  MemberLoan,
  MemberNotification,
  MemberPortalPayload,
  MemberPortalSettings,
  MonthlyPeriod,
  Payment,
} from '../../types/database';
import { isPreviousPaymentAdjustment } from '../../utils/calculations';
import {
  formatDate,
  formatDateTime,
  formatINR,
  formatWhatsAppNumber,
  getShortOrganiserName,
} from '../../utils/formatters';
import { computeMemberLoanMonthStatus } from '../../utils/loanCalculations';
import { getDefaultSelectedPeriod, getMonthLabel, getPeriodKey, listPeriodsFromStart } from '../../utils/periods';
import { InstallAppButton } from '../common/InstallAppButton';

type PortalTab = 'home' | 'history' | 'loan' | 'notifications' | 'profile';

const SESSION_KEY = 'kshemanidhi_member_portal_session_v1';
const PHOTO_KEY_PREFIX = 'kshemanidhi_member_photo_';
const NOTIF_SEEN_KEY_PREFIX = 'kshemanidhi_member_notif_seen_';
const PW_REMINDER_DISMISSED_PREFIX = 'kshemanidhi_member_pw_dismissed_';
const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB

interface StoredMemberSession {
  phone: string;
  password: string;
  activeMemberId: string;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning,';
  if (hour < 17) return 'Good afternoon,';
  return 'Good evening,';
}

function UpiBrandIcon({ app }: { app: 'gpay' | 'phonepe' | 'paytm' | 'whatsapp' }) {
  if (app === 'gpay') {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        />
        <path
          fill="#34A853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        />
        <path
          fill="#EA4335"
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        />
      </svg>
    );
  }
  if (app === 'phonepe') {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#5F259F" />
        <text
          x="12"
          y="16.2"
          textAnchor="middle"
          fontSize="12"
          fontWeight="800"
          fill="#FFFFFF"
          fontFamily="sans-serif"
        >
          Pe
        </text>
      </svg>
    );
  }
  if (app === 'whatsapp') {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#25D366" />
        <text
          x="12"
          y="16.2"
          textAnchor="middle"
          fontSize="12"
          fontWeight="800"
          fill="#FFFFFF"
          fontFamily="sans-serif"
        >
          ₹
        </text>
      </svg>
    );
  }
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#00BAF2" />
      <text
        x="12"
        y="15.8"
        textAnchor="middle"
        fontSize="10.5"
        fontWeight="800"
        fill="#002970"
        fontFamily="sans-serif"
      >
        Pay
      </text>
    </svg>
  );
}

function PasswordInput({
  value,
  onChange,
  placeholder,
  minLength,
  required = true,
  label,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  minLength?: number;
  required?: boolean;
  label?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      {label && <label className="block text-xs font-semibold text-slate-600 mb-1.5">{label}</label>}
      <div className="relative">
        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type={visible ? 'text' : 'password'}
          required={required}
          minLength={minLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm bg-white"
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          title={visible ? 'Hide password' : 'Show password'}
          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

export function MemberPortalPage() {
  const { darkMode, toggleDarkMode } = useApp();
  const current = useMemo(() => getDefaultSelectedPeriod(), []);
  const currentPeriodKey = getPeriodKey(current.year, current.month);
  const currentMonthLabel = getMonthLabel(current.year, current.month);

  // Login state
  const [phoneInput, setPhoneInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Authenticated member portal state
  const [portalData, setPortalData] = useState<MemberPortalPayload | null>(null);
  const [activeMemberId, setActiveMemberId] = useState<string | null>(null);
  const [savedCreds, setSavedCreds] = useState<StoredMemberSession | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // UI state
  const [activeTab, setActiveTab] = useState<PortalTab>('home');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [showQrCode, setShowQrCode] = useState(false);
  const [upiFallbackTip, setUpiFallbackTip] = useState<string | null>(null);
  const [profilePhotos, setProfilePhotos] = useState<Record<string, string>>({});
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [seenNotifTs, setSeenNotifTs] = useState<number>(0);
  const [pwReminderDismissed, setPwReminderDismissed] = useState<boolean>(false);

  // Change password state
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  const callLogin = async (phone: string, password: string, keepMemberId?: string | null) => {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Service is not configured right now.' };
    }
    const { data, error } = await supabase.rpc('member_portal_login', {
      p_phone: phone,
      p_password: password,
    });
    if (error) {
      return {
        ok: false,
        error:
          error.code === '42883'
            ? 'Member Portal is not ready yet. Please contact your committee.'
            : error.message,
      };
    }
    const payload = (data ?? {}) as MemberPortalPayload;
    if (!payload.ok || !payload.members?.length) {
      return { ok: false, error: payload.error ?? 'Invalid phone number or password.' };
    }

    const nextActiveId =
      keepMemberId && payload.members.some((m) => m.id === keepMemberId)
        ? keepMemberId
        : payload.members[0].id;

    setPortalData(payload);
    setActiveMemberId(nextActiveId);
    const creds: StoredMemberSession = {
      phone: payload.phone ?? phone,
      password,
      activeMemberId: nextActiveId,
    };
    setSavedCreds(creds);
    try {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(creds));
    } catch {
      // Ignore storage errors
    }
    return { ok: true };
  };

  // Use a separate PWA manifest so Members Portal can be added to Home Screen
  // alongside the Admin app as its own standalone icon.
  React.useEffect(() => {
    const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const appleTitleMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="apple-mobile-web-app-title"]'
    );

    const prevManifest = manifestLink?.getAttribute('href') ?? '/manifest.webmanifest';
    const prevTheme = themeMeta?.getAttribute('content') ?? '#1e40af';
    const prevAppleTitle = appleTitleMeta?.getAttribute('content') ?? 'Kshemanidhi';
    const prevDocTitle = document.title;

    manifestLink?.setAttribute('href', '/manifest-member.webmanifest');
    themeMeta?.setAttribute('content', '#0f766e');
    appleTitleMeta?.setAttribute('content', 'KM Member');
    document.title = 'Kshemanidhi Members Portal';

    return () => {
      manifestLink?.setAttribute('href', prevManifest);
      themeMeta?.setAttribute('content', prevTheme);
      appleTitleMeta?.setAttribute('content', prevAppleTitle);
      document.title = prevDocTitle;
    };
  }, []);

  // Restore persistent session from localStorage on mount (stays signed in until Sign Out)
  React.useEffect(() => {
    try {
      const raw =
        window.localStorage.getItem(SESSION_KEY) ??
        window.sessionStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as StoredMemberSession;
      if (parsed?.phone && parsed?.password) {
        setLoginBusy(true);
        void callLogin(parsed.phone, parsed.password, parsed.activeMemberId).finally(() =>
          setLoginBusy(false)
        );
      }
    } catch {
      // Ignore malformed session
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      const res = await callLogin(phoneInput, passwordInput);
      if (!res.ok) {
        setLoginError(res.error ?? 'Could not sign in.');
      }
    } finally {
      setLoginBusy(false);
    }
  };

  // Automatic background sync every 15s and when app returns to foreground
  React.useEffect(() => {
    if (!savedCreds) return;

    const silentRefresh = () => {
      if (document.visibilityState === 'hidden') return;
      void callLogin(savedCreds.phone, savedCreds.password, activeMemberId);
    };

    const intervalId = window.setInterval(silentRefresh, 15000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') silentRefresh();
    };
    const onFocus = () => silentRefresh();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedCreds?.phone, savedCreds?.password, activeMemberId]);

  const handleRefresh = async () => {
    if (!savedCreds) return;
    setRefreshing(true);
    try {
      await callLogin(savedCreds.phone, savedCreds.password, activeMemberId);
    } finally {
      setRefreshing(false);
    }
  };

  const handleSwitchAccount = (memberId: string) => {
    setActiveMemberId(memberId);
    setSwitcherOpen(false);
    if (savedCreds) {
      const next = { ...savedCreds, activeMemberId: memberId };
      setSavedCreds(next);
      try {
        window.localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
    }
  };

  const handleSignOut = () => {
    setPortalData(null);
    setActiveMemberId(null);
    setSavedCreds(null);
    setPasswordInput('');
    setActiveTab('home');
    setDrawerOpen(false);
    setSwitcherOpen(false);
    try {
      window.localStorage.removeItem(SESSION_KEY);
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (!supabase || !savedCreds) return;
    if (newPw.length < 4) {
      setPwError('New password must be at least 4 characters.');
      return;
    }
    if (newPw !== confirmPw) {
      setPwError('New passwords do not match.');
      return;
    }

    setPwBusy(true);
    try {
      const { data, error } = await supabase.rpc('member_portal_change_password', {
        p_phone: savedCreds.phone,
        p_current_password: currentPw,
        p_new_password: newPw,
      });
      if (error) {
        setPwError(error.message);
        return;
      }
      const res = (data ?? {}) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setPwError(res.error ?? 'Could not update password.');
        return;
      }
      const updatedCreds = { ...savedCreds, password: newPw };
      setSavedCreds(updatedCreds);
      try {
        window.localStorage.setItem(SESSION_KEY, JSON.stringify(updatedCreds));
      } catch {
        // Ignore
      }
      setPortalData((prev) => (prev ? { ...prev, is_default_password: false } : prev));
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setPwSuccess('Password updated successfully for all linked memberships.');
    } finally {
      setPwBusy(false);
    }
  };

  const linkedMembers: Member[] = portalData?.members ?? [];
  const activeMember = useMemo(
    () => linkedMembers.find((m) => m.id === activeMemberId) ?? linkedMembers[0] ?? null,
    [activeMemberId, linkedMembers]
  );

  // Load saved profile photo for active member from localStorage
  React.useEffect(() => {
    if (!activeMember) return;
    if (profilePhotos[activeMember.id] !== undefined) return;
    try {
      const saved = window.localStorage.getItem(`${PHOTO_KEY_PREFIX}${activeMember.id}`);
      if (saved) {
        setProfilePhotos((prev) => ({ ...prev, [activeMember.id]: saved }));
      }
    } catch {
      // Ignore storage errors
    }
  }, [activeMember, profilePhotos]);

  const activePhoto = activeMember ? profilePhotos[activeMember.id] ?? null : null;

  const handleProfilePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeMember) return;
    setPhotoError(null);

    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose a valid image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError('Profile photo must be 2 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        setPhotoError('Could not read the selected image.');
        return;
      }
      setProfilePhotos((prev) => ({ ...prev, [activeMember.id]: dataUrl }));
      try {
        window.localStorage.setItem(`${PHOTO_KEY_PREFIX}${activeMember.id}`, dataUrl);
      } catch {
        setPhotoError('Photo is too large to store on this browser. Try a smaller image.');
      }
    };
    reader.onerror = () => setPhotoError('Failed to load the selected image.');
    reader.readAsDataURL(file);
  };

  const handleRemoveProfilePhoto = () => {
    if (!activeMember) return;
    setPhotoError(null);
    setProfilePhotos((prev) => {
      const next = { ...prev };
      delete next[activeMember.id];
      return next;
    });
    try {
      window.localStorage.removeItem(`${PHOTO_KEY_PREFIX}${activeMember.id}`);
    } catch {
      // Ignore
    }
  };
  const portalSettings: MemberPortalSettings | null = portalData?.portal ?? null;
  const monthlyPeriods: MonthlyPeriod[] = portalData?.monthly_periods ?? [];
  const allPayments: Payment[] = portalData?.payments ?? [];
  const allLoans: MemberLoan[] = portalData?.member_loans ?? [];
  const allLoanPayments: LoanPayment[] = portalData?.loan_payments ?? [];
  const notifications: MemberNotification[] = portalData?.notifications ?? [];

  const phoneKey = portalData?.phone ?? savedCreds?.phone ?? '';

  React.useEffect(() => {
    if (!phoneKey) return;
    try {
      const raw = window.localStorage.getItem(`${NOTIF_SEEN_KEY_PREFIX}${phoneKey}`);
      setSeenNotifTs(raw ? Number(raw) || 0 : 0);
      setPwReminderDismissed(
        window.localStorage.getItem(`${PW_REMINDER_DISMISSED_PREFIX}${phoneKey}`) === '1'
      );
    } catch {
      setSeenNotifTs(0);
      setPwReminderDismissed(false);
    }
  }, [phoneKey]);

  const dismissPwReminder = () => {
    setPwReminderDismissed(true);
    if (!phoneKey) return;
    try {
      window.localStorage.setItem(`${PW_REMINDER_DISMISSED_PREFIX}${phoneKey}`, '1');
    } catch {
      // Ignore storage errors
    }
  };

  // Ensure switching tabs always scrolls cleanly to the top below the sticky header
  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  const unreadNotifications = useMemo(
    () =>
      notifications.filter((n) => {
        const ts = new Date(n.created_at).getTime();
        return Number.isFinite(ts) && ts > seenNotifTs;
      }),
    [notifications, seenNotifTs]
  );
  const unreadCount = unreadNotifications.length;

  const markNotificationsAsSeen = React.useCallback(() => {
    if (!phoneKey || notifications.length === 0) return;
    const latestTs = notifications.reduce((max, n) => {
      const ts = new Date(n.created_at).getTime();
      return Number.isFinite(ts) && ts > max ? ts : max;
    }, Date.now());
    setSeenNotifTs(latestTs);
    try {
      window.localStorage.setItem(`${NOTIF_SEEN_KEY_PREFIX}${phoneKey}`, String(latestTs));
    } catch {
      // Ignore storage errors
    }
  }, [notifications, phoneKey]);

  const openNotificationsTab = () => {
    setActiveTab('notifications');
    setDrawerOpen(false);
    markNotificationsAsSeen();
  };

  React.useEffect(() => {
    if (activeTab === 'notifications' && unreadCount > 0) {
      markNotificationsAsSeen();
    }
  }, [activeTab, markNotificationsAsSeen, unreadCount]);

  const currentPeriod = useMemo(
    () => monthlyPeriods.find((p) => p.period_key === currentPeriodKey) ?? null,
    [currentPeriodKey, monthlyPeriods]
  );

  const minContribution = Number(
    currentPeriod?.minimum_amount ?? portalSettings?.default_minimum_contribution ?? 200
  );

  const memberPayments = useMemo(
    () =>
      activeMember
        ? allPayments.filter((p) => p.member_id === activeMember.id && !p.is_reversed)
        : [],
    [activeMember, allPayments]
  );

  const currentMonthPayments = useMemo(
    () =>
      currentPeriod
        ? memberPayments.filter(
            (p) => p.monthly_period_id === currentPeriod.id && p.verification_status === 'verified'
          )
        : [],
    [currentPeriod, memberPayments]
  );

  const paidThisMonth = useMemo(
    () => currentMonthPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [currentMonthPayments]
  );

  const isVarisankhyaPaid = paidThisMonth >= minContribution;
  const isVarisankhyaPartial = paidThisMonth > 0 && paidThisMonth < minContribution;

  const loanStatus = useMemo(() => {
    if (!activeMember) return null;
    const memberLoans = allLoans.filter(
      (l) => l.member_id === activeMember.id && l.status !== 'cancelled'
    );
    const activeLoan =
      memberLoans.find((l) => l.status === 'active') ?? memberLoans[0] ?? null;
    if (!activeLoan) return null;
    return computeMemberLoanMonthStatus({
      loan: activeLoan,
      allLoanPayments,
      monthlyPeriods,
      selectedYear: current.year,
      selectedMonth: current.month,
      selectedPeriodId: currentPeriod?.id ?? null,
      cooldownMonths: portalSettings?.loan_cooldown_months ?? 3,
    });
  }, [activeMember, allLoanPayments, allLoans, current.month, current.year, currentPeriod?.id, monthlyPeriods, portalSettings?.loan_cooldown_months]);

  const hasLoanDueThisMonth = Boolean(
    loanStatus && loanStatus.loan.status === 'active' && !loanStatus.isLoanFullyPaid && loanStatus.isDueInSelectedMonth
  );
  const isLoanPaidThisMonth = Boolean(loanStatus?.isMonthLoanPaid);

  const isOverallPaid = isVarisankhyaPaid && (!hasLoanDueThisMonth || isLoanPaidThisMonth);
  const isOverallPartial =
    !isOverallPaid && (isVarisankhyaPartial || (hasLoanDueThisMonth && (loanStatus?.paidInSelectedMonth ?? 0) > 0) || (isVarisankhyaPaid && hasLoanDueThisMonth && !isLoanPaidThisMonth));

  const historyRows = useMemo(() => {
    if (!activeMember) return [];
    const hasJoiningDate = Boolean(activeMember.registration_date);
    let joinPeriodKey = '2026-01';
    if (activeMember.registration_date) {
      const reg = new Date(activeMember.registration_date);
      if (!Number.isNaN(reg.getTime())) {
        joinPeriodKey = getPeriodKey(reg.getFullYear(), reg.getMonth() + 1);
      }
    }

    const periodList = listPeriodsFromStart(current.year, current.month)
      .filter((entry) => getPeriodKey(entry.year, entry.month) >= joinPeriodKey)
      .reverse();

    return periodList.map((entry) => {
      const key = getPeriodKey(entry.year, entry.month);
      const period = monthlyPeriods.find((p) => p.period_key === key);
      const expected = Number(period?.minimum_amount ?? portalSettings?.default_minimum_contribution ?? 200);
      const pays = period
        ? memberPayments.filter(
            (p) => p.monthly_period_id === period.id && p.verification_status === 'verified'
          )
        : [];
      const paid = pays.reduce((sum, p) => sum + Number(p.amount || 0), 0);

      // If joining date is set, treat prior months (before current month) with no pending arrears as Paid on time
      const isPriorMonthSettledByJoiningDate =
        hasJoiningDate && key < currentPeriodKey && paid === 0;

      const status =
        paid >= expected || isPriorMonthSettledByJoiningDate
          ? 'paid'
          : paid > 0
            ? 'partial'
            : 'pending';

      const isAdjustmentOnly =
        pays.length > 0 && pays.every((p) => isPreviousPaymentAdjustment(p));

      return {
        key,
        label: getMonthLabel(entry.year, entry.month),
        expected,
        paid,
        status,
        settledOnTime: isPriorMonthSettledByJoiningDate,
        isAdjustmentOnly,
        latestDate: isAdjustmentOnly ? null : pays[0]?.payment_date ?? null,
        modes: [...new Set(pays.map((p) => p.payment_mode))].join(', '),
      };
    });
  }, [activeMember, current.month, current.year, currentPeriodKey, memberPayments, monthlyPeriods, portalSettings?.default_minimum_contribution]);

  const upiId = portalSettings?.member_portal_upi_id?.trim() ?? '';
  const qrUrl = portalSettings?.member_portal_qr_url?.trim() ?? '';
  const adminWhatsApp = portalSettings?.member_portal_whatsapp?.trim() ?? '';
  const orgName = portalSettings?.organisation_name ?? 'CHUNDAMANNA MAHALLU KSHEMANIDHI';
  const payeeName = portalSettings?.member_portal_payee_name?.trim() || orgName;

  const resolveTemplate = (template: string) => {
    if (!activeMember) return template;
    return template
      .replaceAll('{{serial_number}}', activeMember.serial_number)
      .replaceAll('{{member_name}}', activeMember.full_name)
      .replaceAll('{{month_label}}', currentMonthLabel)
      .replaceAll('{{mobile_number}}', activeMember.mobile_number);
  };

  // Standard UPI payment intent without fixed amount (uses %20 encoding & clean characters so Android/iOS UPI apps decode reliably)
  const buildUpiQuery = () => {
    const rawNote =
      portalSettings?.member_portal_payment_note?.trim() ||
      'Kshemanidhi {{serial_number}} {{month_label}}';
    const cleanPayee = payeeName
      .replace(/[^a-zA-Z0-9 ._-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    const cleanNote = resolveTemplate(rawNote)
      .replace(/#/g, '')
      .replace(/[^a-zA-Z0-9 ._-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 50);

    return [
      `pa=${encodeURIComponent(upiId)}`,
      `pn=${encodeURIComponent(cleanPayee || 'Kshemanidhi')}`,
      `tn=${encodeURIComponent(cleanNote || 'Kshemanidhi')}`,
      `cu=INR`,
    ].join('&');
  };

  const buildUpiAppUrl = (app: 'generic' | 'gpay' | 'phonepe' | 'paytm' | 'whatsapp') => {
    const query = buildUpiQuery();
    const isAndroid =
      typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

    if (app === 'generic') {
      return `upi://pay?${query}`;
    }

    if (isAndroid) {
      const pkgMap = {
        gpay: 'com.google.android.apps.nbu.paisa.user',
        phonepe: 'com.phonepe.app',
        paytm: 'net.one97.paytm',
        whatsapp: 'com.whatsapp',
      };
      return `intent://pay?${query}#Intent;scheme=upi;package=${pkgMap[app]};end`;
    }

    const iosSchemeMap = {
      gpay: 'tez://upi/pay',
      phonepe: 'phonepe://pay',
      paytm: 'paytmmp://pay',
      whatsapp: 'whatsapp://upi/pay',
    };
    return `${iosSchemeMap[app]}?${query}`;
  };

  const handleLaunchUpiApp = (appName: string) => {
    setUpiFallbackTip(null);

    // Copy UPI ID automatically so if the app blocks P2P web intents, user can paste immediately
    if (upiId && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(upiId).catch(() => {});
    }

    // Fallback hint if browser stays in foreground (e.g. desktop or app not installed)
    const timer = window.setTimeout(() => {
      if (document.visibilityState === 'visible') {
        setUpiFallbackTip(
          `If ${appName} didn't load the account automatically, your UPI ID is copied — paste it in ${appName} or tap "Show QR Code".`
        );
      }
    }, 1500);

    const clearOnHide = () => {
      if (document.visibilityState === 'hidden') {
        window.clearTimeout(timer);
        document.removeEventListener('visibilitychange', clearOnHide);
      }
    };
    document.addEventListener('visibilitychange', clearOnHide);
  };

  const handleCopyUpi = async () => {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const openWhatsAppScreenshot = () => {
    if (!adminWhatsApp || !activeMember) return;
    const phone = formatWhatsAppNumber(adminWhatsApp);
    const rawTemplate =
      portalSettings?.member_portal_screenshot_template?.trim() ||
      `അസ്സലാമു അലൈക്കും,\n{{month_label}} മാസത്തെ ക്ഷേമനിധി വരിസംഖ്യ അടച്ചിട്ടുണ്ട്.\n\nസീരിയൽ നമ്പർ: #{{serial_number}}\nപേര്: {{member_name}}\n\nപരിശോധനയ്ക്കായി പേയ്‌മെന്റ് സ്ക്രീൻഷോട്ട് ഇതോടൊപ്പം അയക്കുന്നു.`;
    const msg = encodeURIComponent(resolveTemplate(rawTemplate));
    window.open(`https://wa.me/${phone}?text=${msg}`, '_blank', 'noopener,noreferrer');
  };

  const openWhatsAppLoanApply = () => {
    if (!adminWhatsApp || !activeMember) return;
    const phone = formatWhatsAppNumber(adminWhatsApp);
    const rawTemplate =
      portalSettings?.member_portal_loan_apply_template?.trim() ||
      `അസ്സലാമു അലൈക്കും,\nക്ഷേമനിധി പലിശരഹിത വായ്പയ്ക്ക് അപേക്ഷിക്കാൻ ആഗ്രഹിക്കുന്നു.\n\nസീരിയൽ നമ്പർ: #{{serial_number}}\nപേര്: {{member_name}}\nമൊബൈൽ: {{mobile_number}}`;
    const msg = encodeURIComponent(resolveTemplate(rawTemplate));
    window.open(`https://wa.me/${phone}?text=${msg}`, '_blank', 'noopener,noreferrer');
  };

  // ==================== LOGIN SCREEN (NO ADMIN LINKS OR INFO) ====================
  if (!portalData || !activeMember) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-slate-50 to-emerald-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden">
          <div className="bg-gradient-to-r from-emerald-800 via-teal-700 to-teal-600 px-6 py-7 text-white font-banner-malayalam">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold">
                <ShieldCheck className="w-4 h-4" />
                Member Portal
              </div>
              <InstallAppButton compact />
            </div>
            <p className="text-lg font-bold leading-snug text-white">
              ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി
            </p>
            <h1 className="text-sm font-extrabold tracking-tight leading-snug text-teal-100 mt-0.5">
              CHUNDAMANNA MAHALLU KSHEMANIDHI
            </h1>
            <p className="text-xs font-normal text-teal-100/90 mt-1.5">
              നമ്മുടെ നാടിന്റെ നന്മയ്ക്കായുള്ള ഒരു കൂട്ടായ്മ • Sign in with your registered phone number.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="p-6 space-y-4">
            {loginError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                {loginError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Registered Phone Number
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  required
                  inputMode="numeric"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="Enter 10-digit mobile number"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-sm"
                />
              </div>
            </div>

            <PasswordInput
              label="Password"
              value={passwordInput}
              onChange={setPasswordInput}
              placeholder="Default: last 4 digits of phone number"
            />

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              {loginBusy ? 'Signing in...' : 'Sign In'}
            </button>

            <p className="text-[11px] text-center text-slate-400 leading-relaxed">
              First-time login? Use the last 4 digits of your registered phone number as your password.
            </p>
          </form>
        </div>
      </div>
    );
  }

  // ==================== MEMBER DASHBOARD ====================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Banner Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-t-[3px] border-t-blue-700 border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3">
          {/* Left: Menu / Settings icon + Title */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="p-2 -ml-2 rounded-xl text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm font-bold tracking-tight text-slate-800 truncate font-banner-malayalam">
              ക്ഷേമനിധി
            </div>
          </div>

          {/* Center: Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {[
              { id: 'home' as const, label: 'Home', icon: Home },
              { id: 'history' as const, label: 'History', icon: History },
              { id: 'loan' as const, label: 'Loan', icon: Coins },
              { id: 'profile' as const, label: 'Profile', icon: User },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    active
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right: Bell + Night Mode + Compact Account Switcher (Gmail-style) */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openNotificationsTab}
              title="Notifications"
              aria-label="Notifications"
              className="relative p-2 rounded-full text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500 ring-2 ring-white animate-pulse" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleDarkMode}
              title={darkMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
              aria-label={darkMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
              className="p-2 rounded-full text-slate-600 hover:bg-slate-100 transition-colors"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>

            <div className="relative">
            <button
              type="button"
              onClick={() => setSwitcherOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 pl-2 pr-2 py-1.5 rounded-full bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200/80 transition-colors"
            >
              {activePhoto ? (
                <img
                  src={activePhoto}
                  alt={activeMember.full_name}
                  className="w-5 h-5 rounded-full object-cover shrink-0 border border-teal-300"
                />
              ) : (
                <span className="w-5 h-5 rounded-full bg-teal-700 text-white text-[10px] font-extrabold flex items-center justify-center shrink-0">
                  {activeMember.full_name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="text-xs font-bold max-w-[78px] truncate">
                {getShortOrganiserName(activeMember.full_name)}
              </span>
              {linkedMembers.length > 1 && (
                <ChevronDown className="w-3.5 h-3.5 text-teal-700 shrink-0" />
              )}
            </button>

            {switcherOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setSwitcherOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 z-50 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <Users className="w-3.5 h-3.5" />
                      {linkedMembers.length > 1
                        ? `Linked Accounts (${linkedMembers.length})`
                        : 'Account'}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSwitcherOpen(false)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                    {linkedMembers.map((m) => {
                      const isCurrent = m.id === activeMember.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSwitchAccount(m.id)}
                          className={`w-full text-left px-3.5 py-3 flex items-center justify-between gap-2 transition-colors ${
                            isCurrent ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 truncate">
                              {m.full_name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Serial #{m.serial_number} • {m.is_active ? 'Active' : 'Inactive'}
                            </div>
                          </div>
                          {isCurrent && (
                            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
            </div>
          </div>
        </div>
      </header>

      {/* Slide-out Settings / Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-white h-full shadow-2xl flex flex-col">
            <div className="p-5 bg-gradient-to-br from-emerald-800 via-teal-700 to-teal-600 text-white">
              <div className="flex items-start justify-between gap-2">
                {activePhoto ? (
                  <img
                    src={activePhoto}
                    alt={activeMember.full_name}
                    className="w-12 h-12 rounded-full object-cover border-2 border-white/50 shadow-sm"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center font-extrabold text-lg">
                    {activeMember.full_name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-3 font-extrabold text-sm leading-snug">
                {activeMember.full_name}
              </div>
              <div className="text-[11px] text-teal-100 mt-0.5">
                Serial #{activeMember.serial_number} • {activeMember.mobile_number}
              </div>
            </div>

            <nav className="flex-1 p-3 space-y-1">
              {[
                { id: 'home' as const, label: 'Home & Pay', icon: Home, badge: 0 },
                { id: 'history' as const, label: 'Payment History', icon: History, badge: 0 },
                { id: 'loan' as const, label: 'Loan Details', icon: Coins, badge: 0 },
                {
                  id: 'notifications' as const,
                  label: 'Notifications',
                  icon: Bell,
                  badge: unreadCount,
                },
                { id: 'profile' as const, label: 'Profile & Security', icon: User, badge: 0 },
              ].map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'notifications') {
                        openNotificationsTab();
                      } else {
                        setActiveTab(item.id);
                        setDrawerOpen(false);
                      }
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold transition-colors ${
                      active
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {item.badge > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-extrabold tabular-nums">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-slate-100 space-y-2">
              {linkedMembers.length > 0 && (
                <div className="pb-2 border-b border-slate-100 space-y-1">
                  <div className="px-2 py-1 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    <Users className="w-3.5 h-3.5" />
                    Accounts on this number ({linkedMembers.length})
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {linkedMembers.map((m) => {
                      const isCurrent = m.id === activeMember.id;
                      const mPhoto = profilePhotos[m.id];
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            handleSwitchAccount(m.id);
                            setDrawerOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors ${
                            isCurrent
                              ? 'bg-teal-50 text-teal-900 border border-teal-200/80'
                              : 'hover:bg-slate-100 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {mPhoto ? (
                              <img
                                src={mPhoto}
                                alt={m.full_name}
                                className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-200"
                              />
                            ) : (
                              <span
                                className={`w-7 h-7 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                                  isCurrent
                                    ? 'bg-teal-700 text-white'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {m.full_name.slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{m.full_name}</div>
                              <div className="text-[10px] text-slate-500">
                                Serial #{m.serial_number}
                              </div>
                            </div>
                          </div>
                          {isCurrent && (
                            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={toggleDarkMode}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <span className="inline-flex items-center gap-3">
                  {darkMode ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4 text-slate-600" />
                  )}
                  {darkMode ? 'Day Mode' : 'Night Mode'}
                </span>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                  {darkMode ? 'On' : 'Off'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold text-red-600 hover:bg-red-50 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 pb-24 lg:pb-12">
        {/* ==================== HOME TAB ==================== */}
        {activeTab === 'home' && (
          <>
            {/* Organisation Banner (distinct emerald/teal color theme) */}
            <div className="rounded-3xl bg-gradient-to-r from-emerald-800 via-teal-700 to-teal-600 px-5 py-5 sm:px-6 sm:py-6 text-white shadow-sm font-banner-malayalam">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-bold leading-snug truncate">
                    ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി
                  </div>
                  <div className="text-[11px] sm:text-xs font-bold tracking-wider uppercase text-teal-100 truncate mt-0.5">
                    {orgName}
                  </div>
                </div>
                <div className="px-3 py-1.5 rounded-full bg-white/15 text-[11px] font-bold shrink-0">
                  Est. Jan 2026
                </div>
              </div>
            </div>

            {/* Unread New Notification Alert (closes automatically once opened) */}
            {unreadCount > 0 && unreadNotifications[0] && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 shadow-2xs flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={openNotificationsTab}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left"
                >
                  <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800">
                      {unreadCount === 1
                        ? 'New Notification'
                        : `${unreadCount} New Notifications`}
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-slate-900 truncate font-banner-malayalam">
                      {unreadNotifications[0].title}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={openNotificationsTab}
                    className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-extrabold"
                  >
                    View
                  </button>
                  <button
                    type="button"
                    onClick={markNotificationsAsSeen}
                    title="Dismiss alert"
                    aria-label="Dismiss alert"
                    className="p-1.5 rounded-lg text-amber-800 hover:bg-amber-200/60"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Default password reminder (permanently dismissible) */}
            {portalData.is_default_password && !pwReminderDismissed && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-900">
                <span className="min-w-0">
                  You are using the default password. Update it for better security.
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('profile')}
                    className="font-extrabold text-amber-950 underline"
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    onClick={dismissPwReminder}
                    title="Dismiss reminder"
                    aria-label="Dismiss password reminder"
                    className="p-1 rounded-lg text-amber-800 hover:bg-amber-200/60"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Responsive 2-column grid on desktop, single column on mobile */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
              <div className="lg:col-span-7 space-y-5">
            {/* Greeting */}
            <div className="pt-1 flex items-start justify-between gap-2">
              <h1 className="text-[28px] sm:text-[34px] lg:text-[38px] tracking-tight leading-[1.15] text-blue-900">
                <span className="block font-normal">{getGreeting()}</span>
                <span className="block font-extrabold uppercase text-blue-700">{activeMember.full_name}</span>
              </h1>
              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={refreshing}
                title="Refresh status"
                aria-label="Refresh status"
                className="p-2 rounded-xl text-slate-400 hover:text-blue-700 hover:bg-blue-50 transition-colors shrink-0 mt-1"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Monthly Status Card (Matches Reference Image 2) */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-slate-600">Your Status</div>
                  <div
                    className={`mt-2 text-4xl font-extrabold tracking-tight ${
                      isOverallPaid
                        ? 'text-emerald-700'
                        : isOverallPartial
                          ? 'text-blue-700'
                          : 'text-amber-600'
                    }`}
                  >
                    {isOverallPaid ? 'Paid' : isOverallPartial ? 'Partial' : 'Pending'}
                  </div>
                  <div className="text-sm text-slate-500 mt-1">{currentMonthLabel}</div>
                </div>

                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                    isOverallPaid
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : isOverallPartial
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : 'bg-amber-50 text-amber-600 border border-amber-200'
                  }`}
                >
                  {isOverallPaid ? (
                    <CheckCircle2 className="w-6 h-6" />
                  ) : (
                    <Clock className="w-5 h-5" />
                  )}
                </div>
              </div>

              {/* Bottom-left compact status pills: വരിസംഖ്യ & Loan (if applicable) */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                    isVarisankhyaPaid
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : isVarisankhyaPartial
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {isVarisankhyaPaid ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>വരിസംഖ്യ</span>
                  <span className="opacity-75 tabular-nums text-[11px]">
                    {paidThisMonth > 0
                      ? `• ${formatINR(paidThisMonth)}`
                      : `• ${formatINR(minContribution)} due`}
                  </span>
                </button>

                {hasLoanDueThisMonth && loanStatus && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('loan')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                      isLoanPaidThisMonth
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {isLoanPaidThisMonth ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>Loan</span>
                    <span className="opacity-75 tabular-nums text-[11px]">
                      {loanStatus.paidInSelectedMonth > 0
                        ? `• ${formatINR(loanStatus.paidInSelectedMonth)}`
                        : `• ${formatINR(loanStatus.dueAmountInSelectedMonth)} due`}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Quick shortcuts right below the Status Card */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className="bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-4 text-left hover:bg-slate-50 transition-colors shadow-2xs"
              >
                <History className="w-4 h-4 text-blue-600 mb-1.5" />
                <div className="text-xs sm:text-sm font-extrabold text-slate-900">Payment History</div>
                <div className="text-[11px] text-slate-500">Monthly status log</div>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('loan')}
                className="bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-4 text-left hover:bg-slate-50 transition-colors shadow-2xs"
              >
                <Coins className="w-4 h-4 text-amber-600 mb-1.5" />
                <div className="text-xs sm:text-sm font-extrabold text-slate-900">Loan Details</div>
                <div className="text-[11px] text-slate-500">
                  {loanStatus ? `${loanStatus.totalPaidMonths}/${loanStatus.loan.total_months} paid` : 'View rules & apply'}
                </div>
              </button>
            </div>
              </div>

            {/* Pay via UPI & QR Card */}
            <div className="lg:col-span-5 lg:sticky lg:top-20 bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">Pay your subscriptions</h2>
                    <p className="text-[11px] text-slate-500">
                      Enter the amount in your UPI app and share the screenshot
                    </p>
                  </div>
                </div>
              </div>

              {!qrUrl && !upiId && !adminWhatsApp ? (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
                  Payment QR code and UPI details will appear here once configured by the committee.
                </div>
              ) : (
                <div className="space-y-4">
                  {qrUrl && (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => setShowQrCode((prev) => !prev)}
                        className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <QrCode className="w-4 h-4 text-teal-700" />
                        {showQrCode ? 'Hide QR Code' : 'Show QR Code'}
                      </button>

                      {showQrCode && (
                        <div className="flex flex-col items-center p-4 rounded-2xl bg-slate-50 border border-slate-200">
                          <img
                            src={qrUrl}
                            alt="Committee Payment QR Code"
                            className="w-52 h-52 object-contain rounded-xl bg-white p-2 border border-slate-200 shadow-2xs"
                          />
                          <span className="text-[11px] text-slate-500 mt-2">
                            Scan with any UPI app (GPay, PhonePe, Paytm)
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {upiId && (
                    <>
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200">
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            UPI ID
                          </div>
                          <div className="text-xs font-bold text-slate-800 truncate">{upiId}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyUpi()}
                          className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 inline-flex items-center gap-1 shrink-0"
                        >
                          {copiedUpi ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>

                      <div className="space-y-2">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {[
                            { label: 'GPay', app: 'gpay' as const },
                            { label: 'PhonePe', app: 'phonepe' as const },
                            { label: 'Paytm', app: 'paytm' as const },
                            { label: 'WhatsApp Pay', app: 'whatsapp' as const },
                          ].map((item) => (
                            <a
                              key={item.label}
                              href={buildUpiAppUrl(item.app)}
                              onClick={() => handleLaunchUpiApp(item.label)}
                              className="py-2.5 px-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/90 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <UpiBrandIcon app={item.app} />
                              <span className="truncate">{item.label}</span>
                            </a>
                          ))}
                        </div>
                        {upiFallbackTip && (
                          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-relaxed">
                            {upiFallbackTip}
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {adminWhatsApp && (
                    <button
                      type="button"
                      onClick={openWhatsAppScreenshot}
                      className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Send Payment Screenshot on WhatsApp
                    </button>
                  )}
                </div>
              )}
            </div>
            </div>
          </>
        )}

        {/* ==================== PAYMENT HISTORY TAB ==================== */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">Payment History</h2>
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="text-xs font-bold text-blue-600"
              >
                Back to Home
              </button>
            </div>

            <div className="rounded-2xl bg-gradient-to-r from-blue-700 to-blue-600 px-4 py-3.5 text-white shadow-xs flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-blue-100">
                  Total Paid to Kshemanidhi
                </div>
                <div className="text-xl font-extrabold tabular-nums mt-0.5">
                  {formatINR(
                    memberPayments
                      .filter((p) => p.verification_status === 'verified' && !p.is_reversed)
                      .reduce((sum, p) => sum + Number(p.amount || 0), 0)
                  )}
                </div>
              </div>
              <div className="text-right text-[11px] font-semibold text-blue-100">
                <div>{historyRows.filter((r) => r.paid > 0).length} month(s) paid</div>
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200/90 overflow-hidden divide-y divide-slate-100">
              {historyRows.map((row) => (
                <div key={row.key} className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{row.label}</div>
                    <div className="text-[11px] text-slate-500">
                      {row.paid > 0
                        ? row.isAdjustmentOnly
                          ? `Paid ${formatINR(row.paid)}`
                          : `Paid ${formatINR(row.paid)}${row.modes ? ` • ${row.modes}` : ''}${row.latestDate ? ` • ${formatDate(row.latestDate)}` : ''}`
                        : row.settledOnTime
                          ? 'Paid on time'
                          : `Minimum due ${formatINR(row.expected)}`}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                      row.status === 'paid'
                        ? 'bg-emerald-50 text-emerald-700'
                        : row.status === 'partial'
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {row.status === 'paid' && <Check className="w-3.5 h-3.5" />}
                    {row.status === 'paid'
                      ? 'Paid'
                      : row.status === 'partial'
                        ? 'Partial'
                        : 'Pending'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== LOAN DETAILS TAB ==================== */}
        {activeTab === 'loan' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">Loan Details</h2>
              <button
                type="button"
                onClick={() => setRulesModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1"
              >
                <FileText className="w-3.5 h-3.5" />
                Apply for Loan
              </button>
            </div>

            {!loanStatus ? (
              <div className="bg-white rounded-3xl border border-slate-200/90 p-6 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                  <Coins className="w-6 h-6" />
                </div>
                <div className="text-base font-extrabold text-slate-900">
                  No loan records found
                </div>
                <p className="text-xs text-slate-500 leading-relaxed max-w-xs mx-auto">
                  You currently have no active or previous loan records under this membership.
                </p>
                <button
                  type="button"
                  onClick={() => setRulesModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Apply for Loan
                </button>
              </div>
            ) : (
              <>
                <div className="bg-white rounded-3xl border border-slate-200/90 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-slate-500">Interest-Free Loan</div>
                      <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                        {formatINR(loanStatus.loan.loan_amount)}
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
                        loanStatus.isLoanFullyPaid
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {loanStatus.isLoanFullyPaid ? 'Completed' : 'Active'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-2xl bg-emerald-50">
                      <div className="text-[10px] font-bold uppercase text-emerald-700">Paid</div>
                      <div className="text-xs font-extrabold text-emerald-900 tabular-nums mt-0.5">
                        {formatINR(loanStatus.totalPaidAllTime)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-2xl bg-amber-50">
                      <div className="text-[10px] font-bold uppercase text-amber-700">Balance</div>
                      <div className="text-xs font-extrabold text-amber-900 tabular-nums mt-0.5">
                        {formatINR(loanStatus.remainingLoanBalance)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-2xl bg-slate-100">
                      <div className="text-[10px] font-bold uppercase text-slate-600">Monthly</div>
                      <div className="text-xs font-extrabold text-slate-900 tabular-nums mt-0.5">
                        {formatINR(loanStatus.loan.monthly_installment)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-3xl border border-slate-200/90 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 text-xs font-extrabold text-slate-800">
                    Repayment Schedule ({loanStatus.totalPaidMonths}/{loanStatus.loan.total_months} Months Paid)
                  </div>
                  <div className="divide-y divide-slate-100">
                    {loanStatus.schedule.map((item) => {
                      const isDone = item.state === 'paid' || item.state === 'prior_paid' || item.state === 'advance_paid';
                      return (
                        <div
                          key={item.periodKey}
                          className="px-4 py-3 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-bold text-slate-900">
                              Month {item.installmentNumber} • {item.label}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {item.paidAmount > 0
                                ? `Paid ${formatINR(item.paidAmount)}`
                                : `Expected ${formatINR(item.expectedAmount)}`}
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] inline-flex items-center gap-1 ${
                              isDone
                                ? 'bg-emerald-50 text-emerald-700'
                                : item.state === 'partial'
                                  ? 'bg-blue-50 text-blue-700'
                                  : item.state === 'due'
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {isDone && <Check className="w-3 h-3" />}
                            {item.state === 'prior_paid'
                              ? 'Paid'
                              : item.state === 'advance_paid'
                                ? 'Advance'
                                : item.state.charAt(0).toUpperCase() + item.state.slice(1)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ==================== NOTIFICATIONS TAB ==================== */}
        {activeTab === 'notifications' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-amber-600" />
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  Notifications ({notifications.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={refreshing}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {notifications.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200/90 p-8 text-center space-y-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                  <Bell className="w-6 h-6" />
                </div>
                <div className="text-sm font-extrabold text-slate-900">No notifications yet</div>
                <p className="text-xs text-slate-500">
                  Important committee announcements and reminders will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className="bg-white rounded-3xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 font-banner-malayalam">
                        {n.title}
                      </h3>
                      <span className="text-[10px] sm:text-[11px] font-semibold text-slate-400 whitespace-nowrap shrink-0 mt-0.5 tabular-nums">
                        {formatDateTime(n.created_at)}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-line font-banner-malayalam leading-relaxed">
                      {n.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== PROFILE & SECURITY TAB ==================== */}
        {activeTab === 'profile' && (
          <div className="space-y-4">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">Profile & Security</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
              <div className="space-y-4">
            {/* Centered Profile Photo Uploader (Max 2 MB) */}
            <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col items-center text-center gap-3">
              <div className="relative">
                {activePhoto ? (
                  <img
                    src={activePhoto}
                    alt={activeMember.full_name}
                    className="w-24 h-24 rounded-full object-cover border-4 border-teal-100 shadow-sm"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-gradient-to-br from-emerald-700 to-teal-600 text-white text-3xl font-extrabold flex items-center justify-center border-4 border-teal-100 shadow-sm">
                    {activeMember.full_name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <label
                  title="Upload profile photo"
                  aria-label="Upload profile photo"
                  className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center border-2 border-white shadow cursor-pointer transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleProfilePhotoChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <div className="text-sm font-extrabold text-slate-900 uppercase">
                  {activeMember.full_name}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Serial #{activeMember.serial_number} • Max photo size: 2 MB
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label className="px-3.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                  <Camera className="w-3.5 h-3.5" />
                  {activePhoto ? 'Change Photo' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleProfilePhotoChange}
                    className="hidden"
                  />
                </label>
                {activePhoto && (
                  <button
                    type="button"
                    onClick={handleRemoveProfilePhoto}
                    className="px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold inline-flex items-center gap-1 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                )}
              </div>

              {photoError && (
                <div className="w-full max-w-xs p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                  {photoError}
                </div>
              )}
            </div>

            <div className="bg-white rounded-3xl border border-slate-200/90 p-5 space-y-2.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                Membership Info
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                <div>
                  <div className="text-slate-400">Full Name</div>
                  <div className="font-bold text-slate-900">{activeMember.full_name}</div>
                </div>
                <div>
                  <div className="text-slate-400">Serial Number</div>
                  <div className="font-bold text-slate-900">#{activeMember.serial_number}</div>
                </div>
                <div>
                  <div className="text-slate-400">Registered Phone</div>
                  <div className="font-bold text-slate-900">{activeMember.mobile_number}</div>
                </div>
                <div>
                  <div className="text-slate-400">Joined</div>
                  <div className="font-bold text-slate-900">
                    {formatDate(activeMember.registration_date)}
                  </div>
                </div>
              </div>
            </div>
              </div>

            <form
              onSubmit={handleChangePassword}
              className="bg-white rounded-3xl border border-slate-200/90 p-5 space-y-3.5"
            >
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Change Password</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Updates the login password for all memberships linked to {savedCreds?.phone}.
                </p>
              </div>

              {pwError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                  {pwError}
                </div>
              )}
              {pwSuccess && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                  {pwSuccess}
                </div>
              )}

              <PasswordInput
                label="Current Password"
                value={currentPw}
                onChange={setCurrentPw}
                placeholder="Enter current password"
              />
              <PasswordInput
                label="New Password"
                value={newPw}
                onChange={setNewPw}
                placeholder="Minimum 4 characters"
                minLength={4}
              />
              <PasswordInput
                label="Confirm New Password"
                value={confirmPw}
                onChange={setConfirmPw}
                placeholder="Re-enter new password"
                minLength={4}
              />

              <button
                type="submit"
                disabled={pwBusy}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold"
              >
                {pwBusy ? 'Updating...' : 'Update Password'}
              </button>
            </form>
            </div>
          </div>
        )}
      </main>

      {/* Docked Bottom Navigation (attached to bottom with safe-bottom padding to clear Netlify watermark) */}
      <nav
        aria-label="Member navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] safe-bottom"
      >
        <div className="grid grid-cols-3 gap-1 px-2 pt-2">
          {[
            { id: 'home' as const, label: 'Home', icon: Home },
            { id: 'history' as const, label: 'History', icon: History },
            { id: 'profile' as const, label: 'Profile', icon: User },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl transition-colors ${
                  active
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[11px] font-bold leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Loan Rules Modal */}
      {rulesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden font-banner-malayalam">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                വായ്പാ നിബന്ധനകളും വ്യവസ്ഥകളും
              </h3>
              <button
                type="button"
                onClick={() => setRulesModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm text-slate-700">
              {portalSettings?.member_portal_loan_rules?.trim() ? (
                <div className="text-xs sm:text-sm text-slate-700 whitespace-pre-line font-banner-malayalam leading-relaxed bg-slate-50 border border-slate-200 rounded-2xl p-4">
                  {portalSettings.member_portal_loan_rules}
                </div>
              ) : (
                <ul className="space-y-2.5 text-xs sm:text-sm">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      പലിശരഹിത വായ്പാ തുക:{' '}
                      <strong>{formatINR(portalSettings?.default_loan_amount ?? 10000)}</strong>
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      തിരിച്ചടവ് കാലാവധി:{' '}
                      <strong>{portalSettings?.default_loan_months ?? 10} മാസത്തെ തവണകൾ</strong>{' '}
                      (മാസം{' '}
                      {formatINR(
                        Math.ceil(
                          (portalSettings?.default_loan_amount ?? 10000) /
                            Math.max(1, portalSettings?.default_loan_months ?? 10)
                        )
                      )}{' '}
                      വീതം)
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      വായ്പയ്ക്ക് അപേക്ഷിക്കാൻ കുറഞ്ഞത്{' '}
                      <strong>{portalSettings?.loan_eligibility_months ?? 4} മാസം</strong> സജീവ
                      അംഗത്വം ഉണ്ടായിരിക്കണം.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      മുൻപെടുത്ത വായ്പ പൂർണ്ണമായി തിരിച്ചടച്ചതിന് ശേഷം{' '}
                      <strong>{portalSettings?.loan_cooldown_months ?? 3} മാസത്തെ</strong> ഇടവേള
                      ആവശ്യമാണ്.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      വായ്പ ലഭിക്കുന്നതിന് മാസവരിസംഖ്യ കൃത്യമായി അടച്ചിരിക്കണം.
                    </span>
                  </li>
                </ul>
              )}

              <div className="pt-2 flex gap-2">
                {adminWhatsApp && (
                  <button
                    type="button"
                    onClick={openWhatsAppLoanApply}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Contact Committee on WhatsApp
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRulesModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-bold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
