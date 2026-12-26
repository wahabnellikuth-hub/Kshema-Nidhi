import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  ActivityLog,
  LoanPayment,
  Member,
  MemberLoan,
  MonthlyPeriod,
  Organiser,
  OrganiserApprovalStatus,
  OrganiserRole,
  OrganisationSettings,
  Payment,
  PaymentMode,
  ReminderLog,
  VerificationStatus,
} from '../types/database';
import {
  PREVIOUS_PAYMENT_ADJUSTMENT_NOTE,
  isPreviousPaymentAdjustment,
} from '../utils/calculations';
import {
  getDefaultSelectedPeriod,
  getMonthLabel,
  getNextPeriod,
  getPeriodKey,
  getPreviousPeriod,
  listPeriodsFromStart,
} from '../utils/periods';
import { normalizeMobileNumber } from '../utils/formatters';
import { computeMemberLoanMonthStatus } from '../utils/loanCalculations';
import { ToastContainer, type ToastItem } from '../components/ui/Toast';
import { DEFAULT_REMINDER_TEMPLATE } from '../utils/whatsapp';

interface AppContextValue {
  isConfigured: boolean;
  authLoading: boolean;
  dataLoading: boolean;
  dataError: string | null;
  session: Session | null;
  user: User | null;
  isPasswordRecovery: boolean;
  currentOrganiser: Organiser | null;
  canEdit: boolean;
  isSuperAdmin: boolean;
  selectedYear: number;
  selectedMonth: number;
  selectedPeriodKey: string;
  selectedPeriod: MonthlyPeriod | null;
  canGoPreviousMonth: boolean;
  goToPreviousMonth: () => void;
  goToNextMonth: () => void;
  setSelectedMonthYear: (year: number, month: number) => void;
  settings: OrganisationSettings;
  loanManagementEnabled: boolean;
  previousPaymentAdjustmentEnabled: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  members: Member[];
  monthlyPeriods: MonthlyPeriod[];
  payments: Payment[];
  memberLoans: MemberLoan[];
  loanPayments: LoanPayment[];
  organisers: Organiser[];
  activityLogs: ActivityLog[];
  reminderLogs: ReminderLog[];
  refreshAllData: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (fullName: string, email: string, password: string) => Promise<{ error: string | null; needsConfirmation?: boolean }>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  clearPasswordRecovery: () => void;
  signOut: () => Promise<void>;
  showToast: (type: ToastItem['type'], message: string) => void;
  addMember: (input: {
    serial_number: string;
    full_name: string;
    mobile_number: string;
    registration_date: string;
    is_active: boolean;
    inactive_reason?: string;
  }) => Promise<boolean>;
  updateMember: (
    memberId: string,
    updates: Partial<Pick<Member, 'serial_number' | 'full_name' | 'mobile_number' | 'registration_date' | 'is_active' | 'inactive_reason'>>
  ) => Promise<boolean>;
  deleteMember: (memberId: string) => Promise<boolean>;
  bulkImportMembers: (
    rows: Array<{ serial_number: string; full_name: string; mobile_number: string }>
  ) => Promise<{ imported: number; failed: number }>;
  bulkUpdateJoiningDate: (memberIds: string[], registrationDate: string) => Promise<boolean>;
  recordPayment: (input: {
    member_id: string;
    year: number;
    month: number;
    amount: number;
    payment_mode: PaymentMode;
    payment_date: string;
    verification_status: VerificationStatus;
    notes?: string;
    client_request_id: string;
  }) => Promise<boolean>;
  recordAdvancePayments: (input: {
    member_id: string;
    entries: Array<{
      year: number;
      month: number;
      amount: number;
      is_advance: boolean;
    }>;
    source_label: string;
    payment_mode: PaymentMode;
    payment_date: string;
    verification_status: VerificationStatus;
    notes?: string;
    client_request_id: string;
  }) => Promise<boolean>;
  verifyPayment: (
    paymentId: string,
    status: 'verified' | 'rejected',
    notes?: string
  ) => Promise<boolean>;
  updatePayment: (
    paymentId: string,
    updates: {
      amount: number;
      payment_mode: PaymentMode;
      payment_date: string;
      verification_status: VerificationStatus;
      notes?: string;
    }
  ) => Promise<boolean>;
  reversePayment: (paymentId: string, reason: string) => Promise<boolean>;
  logReminderOpened: (memberId: string, periodId: string, messageText: string) => Promise<void>;
  updateSettings: (
    updates: Partial<
      Pick<
        OrganisationSettings,
        | 'organisation_name'
        | 'subtitle'
        | 'default_minimum_contribution'
        | 'payment_deadline_text'
        | 'loan_management_enabled'
        | 'default_loan_amount'
        | 'default_loan_months'
        | 'loan_eligibility_months'
        | 'loan_cooldown_months'
        | 'reminder_template'
        | 'logo_url'
        | 'banner_url'
        | 'member_portal_qr_url'
        | 'member_portal_upi_id'
        | 'member_portal_whatsapp'
        | 'member_portal_loan_rules'
        | 'member_portal_screenshot_template'
        | 'member_portal_loan_apply_template'
        | 'member_portal_payee_name'
        | 'member_portal_payment_note'
        | 'previous_payment_adjustment_enabled'
      >
    >
  ) => Promise<boolean>;
  issueLoan: (input: {
    member_id: string;
    loan_amount: number;
    total_months: number;
    monthly_installment: number;
    disbursed_year: number;
    disbursed_month: number;
    disbursed_date: string;
    prior_paid_months: number;
    prior_paid_amount: number;
    notes?: string;
  }) => Promise<boolean>;
  recordLoanPayment: (input: {
    loan_id: string;
    member_id: string;
    year: number;
    month: number;
    installment_number: number;
    amount: number;
    payment_mode: PaymentMode;
    payment_date: string;
    notes?: string;
    client_request_id: string;
  }) => Promise<boolean>;
  updateLoanPayment: (
    loanPaymentId: string,
    updates: {
      amount: number;
      payment_mode: PaymentMode;
      payment_date: string;
      notes?: string;
    }
  ) => Promise<boolean>;
  reverseLoanPayment: (loanPaymentId: string, reason: string) => Promise<boolean>;
  deleteLoan: (loanId: string) => Promise<boolean>;
  updateMemberPortalSettings: (input: {
    member_portal_qr_url: string | null;
    member_portal_upi_id: string | null;
    member_portal_whatsapp: string | null;
    member_portal_loan_rules?: string | null;
    member_portal_screenshot_template?: string | null;
    member_portal_loan_apply_template?: string | null;
    member_portal_payee_name?: string | null;
    member_portal_payment_note?: string | null;
  }) => Promise<boolean>;
  setLoanManagementEnabled: (enabled: boolean) => Promise<boolean>;
  setPreviousPaymentAdjustmentEnabled: (enabled: boolean) => Promise<boolean>;
  savePreviousPaymentAdjustments: (input: {
    member_id: string;
    entries: Array<{
      year: number;
      month: number;
      amount: number;
    }>;
  }) => Promise<boolean>;
  uploadBrandingImage: (file: File, kind: 'logo' | 'banner' | 'qr') => Promise<string | null>;
  addOrUpdateOrganiser: (input: {
    id?: string;
    full_name: string;
    email: string;
    mobile_number?: string;
    role: OrganiserRole;
    is_active: boolean;
  }) => Promise<boolean>;
  reviewOrganiserRequest: (
    organiserId: string,
    decision: Extract<OrganiserApprovalStatus, 'approved' | 'rejected'>,
    role?: OrganiserRole
  ) => Promise<boolean>;
  deleteOrganiser: (organiserId: string) => Promise<boolean>;
  resetMemberPortalPassword: (phoneNumber: string) => Promise<boolean>;
  setPeriodStatus: (periodId: string, status: 'open' | 'closed', notes?: string) => Promise<boolean>;
  wipeRecordsAndMembers: (input: {
    mode: 'full' | 'selective';
    pin: string;
    categories?: {
      payments?: boolean;
      loans?: boolean;
      members?: boolean;
      logs?: boolean;
    };
    periodId?: string | null;
    memberIds?: string[];
  }) => Promise<boolean>;
}

const DEFAULT_SETTINGS: OrganisationSettings = {
  id: 1,
  organisation_name: 'CHUNDAMANNA MAHALLU KSHEMANIDHI',
  subtitle: 'A Collective Initiative for the Well-being of Our Village.',
  established_label: 'January 2026',
  logo_url: null,
  banner_url: null,
  default_minimum_contribution: 200,
  payment_deadline_text: '1st–10th',
  loan_management_enabled: false,
  previous_payment_adjustment_enabled: false,
  default_loan_amount: 10000,
  default_loan_months: 10,
  loan_eligibility_months: 4,
  loan_cooldown_months: 3,
  reminder_template: DEFAULT_REMINDER_TEMPLATE,
  member_portal_qr_url: null,
  member_portal_upi_id: null,
  member_portal_whatsapp: null,
  member_portal_loan_rules: null,
  member_portal_screenshot_template: null,
  member_portal_loan_apply_template: null,
  member_portal_payee_name: null,
  member_portal_payment_note: null,
  updated_at: new Date().toISOString(),
  updated_by: null,
};

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const defaultPeriod = useMemo(() => getDefaultSelectedPeriod(), []);
  const [selectedYear, setSelectedYear] = useState(defaultPeriod.year);
  const [selectedMonth, setSelectedMonth] = useState(defaultPeriod.month);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('kshemanidhi-theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      window.localStorage.setItem('kshemanidhi-theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [currentOrganiser, setCurrentOrganiser] = useState<Organiser | null>(null);
  const [settings, setSettings] = useState<OrganisationSettings>(DEFAULT_SETTINGS);
  const [members, setMembers] = useState<Member[]>([]);
  const [monthlyPeriods, setMonthlyPeriods] = useState<MonthlyPeriod[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [memberLoans, setMemberLoans] = useState<MemberLoan[]>([]);
  const [loanPayments, setLoanPayments] = useState<LoanPayment[]>([]);
  const [organisers, setOrganisers] = useState<Organiser[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [reminderLogs, setReminderLogs] = useState<ReminderLog[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const writeActivityLog = useCallback(
    async (params: {
      actor: Organiser | null;
      action: string;
      entity_type: string;
      entity_id?: string | null;
      summary: string;
      old_data?: Record<string, unknown> | null;
      new_data?: Record<string, unknown> | null;
    }) => {
      if (!supabase || !params.actor) return;
      await supabase.from('activity_logs').insert({
        actor_id: params.actor.id,
        actor_name: params.actor.full_name,
        actor_role: params.actor.role,
        action: params.action,
        entity_type: params.entity_type,
        entity_id: params.entity_id ?? null,
        summary: params.summary,
        old_data: params.old_data ?? null,
        new_data: params.new_data ?? null,
      });
    },
    []
  );

  const loadOrganiserAndData = useCallback(async (activeSession: Session | null) => {
    if (!supabase || !activeSession) {
      setCurrentOrganiser(null);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    setDataError(null);

    try {
      const { data: orgProfile, error: orgError } = await supabase
        .from('organisers')
        .select('*')
        .eq('auth_user_id', activeSession.user.id)
        .maybeSingle();

      if (orgError) throw orgError;

      let resolvedOrganiser: Organiser | null = (orgProfile as Organiser | null) ?? null;

      if (!resolvedOrganiser) {
        // Attempt lookup by email in case link happened after signup
        const email = activeSession.user.email ?? '';
        const { data: byEmail, error: byEmailError } = await supabase
          .from('organisers')
          .select('*')
          .ilike('email', email)
          .maybeSingle();
        if (byEmailError) throw byEmailError;
        resolvedOrganiser = (byEmail as Organiser | null) ?? null;
      }

      setCurrentOrganiser(resolvedOrganiser);
      if (!resolvedOrganiser || !resolvedOrganiser.is_active) {
        setDataLoading(false);
        return;
      }

      const fetchAllRows = async <T,>(
        table: 'members' | 'payments' | 'member_loans' | 'loan_payments',
        orderCol: string,
        ascending: boolean,
        optionalIfMissing = false
      ): Promise<T[]> => {
        if (!supabase) return [];
        const pageSize = 1000;
        const rows: T[] = [];
        let from = 0;

        while (true) {
          const { data, error } = await supabase
            .from(table)
            .select('*')
            .order(orderCol, { ascending })
            .order('id', { ascending: true })
            .range(from, from + pageSize - 1);

          if (error) {
            if (optionalIfMissing && (error.code === '42P01' || error.message.includes('does not exist'))) {
              return [];
            }
            throw error;
          }
          const batch = (data ?? []) as T[];
          rows.push(...batch);
          if (batch.length < pageSize) break;
          from += pageSize;
        }
        return rows;
      };

      const [
        settingsRes,
        allMembers,
        periodsRes,
        allPayments,
        allLoans,
        allLoanPayments,
        organisersRes,
        logsRes,
        remindersRes,
      ] = await Promise.all([
        supabase.from('organisation_settings').select('*').eq('id', 1).maybeSingle(),
        fetchAllRows<Member>('members', 'serial_number', true),
        supabase.from('monthly_periods').select('*').order('year', { ascending: true }).order('month', { ascending: true }),
        fetchAllRows<Payment>('payments', 'payment_date', false),
        fetchAllRows<MemberLoan>('member_loans', 'created_at', false, true),
        fetchAllRows<LoanPayment>('loan_payments', 'payment_date', false, true),
        supabase.from('organisers').select('*').order('created_at', { ascending: true }),
        supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(250),
        supabase.from('reminder_logs').select('*').order('created_at', { ascending: false }).limit(250),
      ]);

      if (settingsRes.error) throw settingsRes.error;
      if (periodsRes.error) throw periodsRes.error;
      if (organisersRes.error) throw organisersRes.error;
      if (logsRes.error) throw logsRes.error;
      if (remindersRes.error) throw remindersRes.error;

      if (settingsRes.data) {
        const rawSettings = settingsRes.data as Partial<OrganisationSettings>;
        setSettings({
          ...DEFAULT_SETTINGS,
          ...rawSettings,
          established_label:
            !rawSettings.established_label || rawSettings.established_label === 'April 2026'
              ? 'January 2026'
              : rawSettings.established_label,
        });
      }
      setMembers(allMembers);
      setMonthlyPeriods((periodsRes.data ?? []) as MonthlyPeriod[]);
      setPayments(allPayments);
      setMemberLoans(allLoans);
      setLoanPayments(allLoanPayments);
      setOrganisers((organisersRes.data ?? []) as Organiser[]);
      setActivityLogs((logsRes.data ?? []) as ActivityLog[]);
      setReminderLogs((remindersRes.data ?? []) as ReminderLog[]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Failed to load database records.';
      setDataError(msg);
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    const verifyAndLoad = async (candidateSession: Session | null) => {
      if (!supabase || !mounted) return;
      if (!candidateSession) {
        setSession(null);
        setUser(null);
        setAuthLoading(false);
        void loadOrganiserAndData(null);
        return;
      }

      let activeSession = candidateSession;
      let activeUser = candidateSession.user;

      // Validate JWT with Supabase; if expired on app wake-up, try refreshing first.
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (!mounted) return;

      if (userError || !userData.user) {
        const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
        if (!mounted) return;

        if (refreshed.session && refreshed.user) {
          activeSession = refreshed.session;
          activeUser = refreshed.user;
        } else {
          const status =
            (refreshError as { status?: number } | null)?.status ??
            (userError as { status?: number } | null)?.status;
          const isRevoked = status === 400 || status === 401 || status === 403;
          if (isRevoked) {
            setSession(null);
            setUser(null);
            setAuthLoading(false);
            void loadOrganiserAndData(null);
            return;
          }
          // Transient offline/network error: keep persisted local session until user clicks Sign Out
        }
      } else {
        activeUser = userData.user;
      }

      setSession(activeSession);
      setUser(activeUser);
      setAuthLoading(false);
      void loadOrganiserAndData(activeSession);
    };

    supabase.auth.getSession().then(({ data }) => {
      void verifyAndLoad(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }
      void verifyAndLoad(nextSession);
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && supabase) {
        supabase.auth.startAutoRefresh();
      } else if (document.visibilityState === 'hidden' && supabase) {
        supabase.auth.stopAutoRefresh();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadOrganiserAndData]);

  const refreshAllData = useCallback(async () => {
    await loadOrganiserAndData(session);
  }, [loadOrganiserAndData, session]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return { error: error ? error.message : null };
  }, []);

  const signUp = useCallback(async (fullName: string, email: string, password: string) => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim() },
      },
    });
    if (error) return { error: error.message };
    const needsConfirmation = !data.session;
    return { error: null, needsConfirmation };
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/admin/reset-password`,
    });
    return { error: error ? error.message : null };
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    if (!supabase) return { error: 'Supabase is not configured.' };
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (!error) {
      setIsPasswordRecovery(false);
    }
    return { error: error ? error.message : null };
  }, []);

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setIsPasswordRecovery(false);
    setCurrentOrganiser(null);
    setMembers([]);
    setPayments([]);
    setMonthlyPeriods([]);
  }, []);

  const selectedPeriodKey = useMemo(
    () => getPeriodKey(selectedYear, selectedMonth),
    [selectedYear, selectedMonth]
  );

  const selectedPeriod = useMemo(
    () => monthlyPeriods.find((p) => p.period_key === selectedPeriodKey) ?? null,
    [monthlyPeriods, selectedPeriodKey]
  );

  const canGoPreviousMonth = useMemo(
    () => getPreviousPeriod(selectedYear, selectedMonth) !== null,
    [selectedYear, selectedMonth]
  );

  const goToPreviousMonth = useCallback(() => {
    const prev = getPreviousPeriod(selectedYear, selectedMonth);
    if (prev) {
      setSelectedYear(prev.year);
      setSelectedMonth(prev.month);
    }
  }, [selectedYear, selectedMonth]);

  const goToNextMonth = useCallback(() => {
    const next = getNextPeriod(selectedYear, selectedMonth);
    setSelectedYear(next.year);
    setSelectedMonth(next.month);
  }, [selectedYear, selectedMonth]);

  const setSelectedMonthYear = useCallback((year: number, month: number) => {
    setSelectedYear(year);
    setSelectedMonth(month);
  }, []);

  const canEdit = Boolean(
    currentOrganiser?.is_active &&
      (currentOrganiser.role === 'super_admin' || currentOrganiser.role === 'organiser')
  );
  const isSuperAdmin = Boolean(
    currentOrganiser?.is_active && currentOrganiser.role === 'super_admin'
  );

  const ensurePeriodExists = useCallback(
    async (year: number, month: number): Promise<MonthlyPeriod | null> => {
      if (!supabase) return null;
      const key = getPeriodKey(year, month);
      const existing = monthlyPeriods.find((p) => p.period_key === key);
      if (existing) return existing;

      const { data, error } = await supabase
        .from('monthly_periods')
        .upsert(
          {
            year,
            month,
            period_key: key,
            minimum_amount: settings.default_minimum_contribution || 200,
            status: 'open',
          },
          { onConflict: 'period_key' }
        )
        .select('*')
        .single();

      if (error) {
        showToast('error', `Could not initialize month ${key}: ${error.message}`);
        return null;
      }

      const created = data as MonthlyPeriod;
      setMonthlyPeriods((prev) => {
        if (prev.some((p) => p.id === created.id)) return prev;
        return [...prev, created].sort((a, b) => a.year - b.year || a.month - b.month);
      });
      return created;
    },
    [monthlyPeriods, settings.default_minimum_contribution, showToast]
  );

  const addMember = useCallback(
    async (input: {
      serial_number: string;
      full_name: string;
      mobile_number: string;
      registration_date: string;
      is_active: boolean;
      inactive_reason?: string;
    }) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to add members.');
        return false;
      }
      const normalizedMobile = normalizeMobileNumber(input.mobile_number);
      const { data, error } = await supabase
        .from('members')
        .insert({
          serial_number: input.serial_number.trim(),
          full_name: input.full_name.trim(),
          mobile_number: normalizedMobile,
          registration_date: input.registration_date,
          is_active: input.is_active,
          inactive_reason: input.is_active ? null : input.inactive_reason?.trim() || 'Exempt / Inactive',
          created_by: currentOrganiser.id,
        })
        .select('*')
        .single();

      if (error) {
        showToast('error', error.message);
        return false;
      }

      const member = data as Member;
      await writeActivityLog({
        actor: currentOrganiser,
        action: 'member_added',
        entity_type: 'member',
        entity_id: member.id,
        summary: `Added member #${member.serial_number} ${member.full_name}`,
        new_data: member as unknown as Record<string, unknown>,
      });

      await refreshAllData();
      showToast('success', `Member ${member.full_name} added.`);
      return true;
    },
    [canEdit, currentOrganiser, refreshAllData, showToast, writeActivityLog]
  );

  const updateMember = useCallback(
    async (
      memberId: string,
      updates: Partial<Pick<Member, 'serial_number' | 'full_name' | 'mobile_number' | 'registration_date' | 'is_active' | 'inactive_reason'>>
    ) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to edit members.');
        return false;
      }
      const oldMember = members.find((m) => m.id === memberId);
      const payload = {
        ...updates,
        serial_number: updates.serial_number?.trim(),
        full_name: updates.full_name?.trim(),
        mobile_number: updates.mobile_number ? normalizeMobileNumber(updates.mobile_number) : undefined,
        inactive_reason:
          updates.is_active === true ? null : updates.inactive_reason?.trim() || oldMember?.inactive_reason || null,
      };

      const { data, error } = await supabase
        .from('members')
        .update(payload)
        .eq('id', memberId)
        .select('*')
        .single();

      if (error) {
        showToast('error', error.message);
        return false;
      }

      const updated = data as Member;
      await writeActivityLog({
        actor: currentOrganiser,
        action: 'member_updated',
        entity_type: 'member',
        entity_id: updated.id,
        summary: `Updated member #${updated.serial_number} ${updated.full_name}`,
        old_data: oldMember ? (oldMember as unknown as Record<string, unknown>) : null,
        new_data: updated as unknown as Record<string, unknown>,
      });

      await refreshAllData();
      showToast('success', `Updated ${updated.full_name}.`);
      return true;
    },
    [
      canEdit,
      currentOrganiser,
      loanPayments,
      memberLoans,
      members,
      monthlyPeriods,
      refreshAllData,
      showToast,
      writeActivityLog,
    ]
  );

  const bulkUpdateJoiningDate = useCallback(
    async (memberIds: string[], registrationDate: string) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to update joining dates.');
        return false;
      }
      if (memberIds.length === 0 || !registrationDate) {
        showToast('error', 'Select at least one member and a valid joining date.');
        return false;
      }

      for (let i = 0; i < memberIds.length; i += 200) {
        const chunk = memberIds.slice(i, i + 200);
        const { error } = await supabase
          .from('members')
          .update({ registration_date: registrationDate })
          .in('id', chunk);

        if (error) {
          showToast('error', error.message);
          return false;
        }
      }

      await writeActivityLog({
        actor: currentOrganiser,
        action: 'bulk_joining_date_updated',
        entity_type: 'member',
        summary: `Updated joining date to ${registrationDate} for ${memberIds.length} member(s)`,
        new_data: { registration_date: registrationDate, count: memberIds.length },
      });

      await refreshAllData();
      showToast('success', `Updated joining date for ${memberIds.length} member(s).`);
      return true;
    },
    [canEdit, currentOrganiser, refreshAllData, showToast, writeActivityLog]
  );

  const deleteMember = useCallback(
    async (memberId: string) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to delete members.');
        return false;
      }

      const oldMember = members.find((m) => m.id === memberId);
      const hasFinancialHistory =
        payments.some((p) => p.member_id === memberId) ||
        memberLoans.some((l) => l.member_id === memberId) ||
        loanPayments.some((lp) => lp.member_id === memberId);

      if (hasFinancialHistory) {
        showToast(
          'error',
          'Cannot delete a member who has payment or loan records. Mark them inactive instead.'
        );
        return false;
      }

      const { error } = await supabase.from('members').delete().eq('id', memberId);

      if (error) {
        if (error.code === '23503') {
          showToast(
            'error',
            'Cannot delete a member who has payment or loan records. Mark them inactive instead.'
          );
        } else {
          showToast('error', error.message);
        }
        return false;
      }

      await writeActivityLog({
        actor: currentOrganiser,
        action: 'member_deleted',
        entity_type: 'member',
        entity_id: memberId,
        summary: oldMember
          ? `Deleted member #${oldMember.serial_number} ${oldMember.full_name}`
          : `Deleted member ${memberId}`,
        old_data: oldMember ? (oldMember as unknown as Record<string, unknown>) : null,
      });

      await refreshAllData();
      showToast('success', `Deleted ${oldMember?.full_name ?? 'member'}.`);
      return true;
    },
    [
      canEdit,
      currentOrganiser,
      loanPayments,
      memberLoans,
      members,
      payments,
      refreshAllData,
      showToast,
      writeActivityLog,
    ]
  );

  const bulkImportMembers = useCallback(
    async (rows: Array<{ serial_number: string; full_name: string; mobile_number: string }>) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to import members.');
        return { imported: 0, failed: rows.length };
      }

      const payload = rows.map((row) => ({
        serial_number: row.serial_number.trim(),
        full_name: row.full_name.trim(),
        mobile_number: normalizeMobileNumber(row.mobile_number),
        registration_date: new Date().toISOString().slice(0, 10),
        is_active: true,
        created_by: currentOrganiser.id,
      }));

      const { data, error } = await supabase.from('members').insert(payload).select('*');

      if (error) {
        showToast('error', `Import failed: ${error.message}`);
        return { imported: 0, failed: rows.length };
      }

      const importedCount = data?.length ?? 0;
      await writeActivityLog({
        actor: currentOrganiser,
        action: 'members_imported',
        entity_type: 'member',
        summary: `Imported ${importedCount} members via PDF review`,
        new_data: { count: importedCount },
      });

      await refreshAllData();
      showToast('success', `Successfully imported ${importedCount} members.`);
      return { imported: importedCount, failed: rows.length - importedCount };
    },
    [canEdit, currentOrganiser, refreshAllData, showToast, writeActivityLog]
  );

  const recordPayment = useCallback(
    async (input: {
      member_id: string;
      year: number;
      month: number;
      amount: number;
      payment_mode: PaymentMode;
      payment_date: string;
      verification_status: VerificationStatus;
      notes?: string;
      client_request_id: string;
    }) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to record payments.');
        return false;
      }

      const period = await ensurePeriodExists(input.year, input.month);
      if (!period) return false;
      if (period.status === 'closed') {
        showToast('error', `${period.period_key} is closed. No new payments can be recorded.`);
        return false;
      }

      const isVerified = input.verification_status === 'verified';
      const { data, error } = await supabase
        .from('payments')
        .insert({
          member_id: input.member_id,
          monthly_period_id: period.id,
          amount: input.amount,
          payment_mode: input.payment_mode,
          payment_date: input.payment_date,
          verification_status: input.verification_status,
          recorded_by: currentOrganiser.id,
          recorded_by_name: currentOrganiser.full_name,
          verified_by: isVerified ? currentOrganiser.id : null,
          verified_at: isVerified ? new Date().toISOString() : null,
          notes: input.notes?.trim() || null,
          client_request_id: input.client_request_id,
        })
        .select('*')
        .single();

      if (error) {
        if (error.message.includes('client_request_id')) {
          showToast('info', 'Duplicate submission prevented — this payment was already saved.');
          return true;
        }
        showToast('error', error.message);
        return false;
      }

      const member = members.find((m) => m.id === input.member_id);
      const saved = data as Payment;
      await writeActivityLog({
        actor: currentOrganiser,
        action: 'payment_added',
        entity_type: 'payment',
        entity_id: saved.id,
        summary: `Recorded ₹${saved.amount} (${saved.payment_mode}, ${saved.verification_status}) for ${member?.full_name ?? 'Member'} (${period.period_key})`,
        new_data: saved as unknown as Record<string, unknown>,
      });

      await refreshAllData();
      showToast(
        'success',
        isVerified
          ? `Payment of ₹${saved.amount} verified & saved.`
          : `Payment of ₹${saved.amount} saved as ${saved.verification_status}.`
      );
      return true;
    },
    [canEdit, currentOrganiser, ensurePeriodExists, members, refreshAllData, showToast, writeActivityLog]
  );

  const recordAdvancePayments = useCallback(
    async (input: {
      member_id: string;
      entries: Array<{
        year: number;
        month: number;
        amount: number;
        is_advance: boolean;
      }>;
      source_label: string;
      payment_mode: PaymentMode;
      payment_date: string;
      verification_status: VerificationStatus;
      notes?: string;
      client_request_id: string;
    }) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to record payments.');
        return false;
      }
      if (input.entries.length === 0) {
        showToast('error', 'Select at least one month to record payment.');
        return false;
      }

      const resolvedPeriods: Array<{
        entry: (typeof input.entries)[number];
        period: MonthlyPeriod;
      }> = [];
      for (const entry of input.entries) {
        const period = await ensurePeriodExists(entry.year, entry.month);
        if (!period) return false;
        if (period.status === 'closed') {
          showToast(
            'error',
            `${getMonthLabel(entry.year, entry.month)} is closed. No new payments can be recorded.`
          );
          return false;
        }
        resolvedPeriods.push({ entry, period });
      }

      const isVerified = input.verification_status === 'verified';
      const verifiedAt = isVerified ? new Date().toISOString() : null;
      const baseNote = input.notes?.trim() || '';

      const payload = resolvedPeriods.map(({ entry, period }, index) => {
        const entryNote = entry.is_advance
          ? baseNote
            ? `${baseNote} • Advance (${input.source_label})`
            : `Advance paid (${input.source_label})`
          : baseNote || null;

        return {
          member_id: input.member_id,
          monthly_period_id: period.id,
          amount: entry.amount,
          payment_mode: input.payment_mode,
          payment_date: input.payment_date,
          verification_status: input.verification_status,
          recorded_by: currentOrganiser.id,
          recorded_by_name: currentOrganiser.full_name,
          verified_by: isVerified ? currentOrganiser.id : null,
          verified_at: verifiedAt,
          notes: entryNote,
          client_request_id: `${input.client_request_id}-${index}`,
        };
      });

      const { data, error } = await supabase.from('payments').insert(payload).select('*');

      if (error) {
        if (error.message.includes('client_request_id')) {
          showToast('info', 'Duplicate submission prevented — this advance payment was already saved.');
          return true;
        }
        showToast('error', error.message);
        return false;
      }

      const savedRows = (data ?? []) as Payment[];
      const member = members.find((m) => m.id === input.member_id);
      const totalAmount = savedRows.reduce((sum, p) => sum + Number(p.amount), 0);
      const monthLabels = resolvedPeriods.map(({ entry }) =>
        getMonthLabel(entry.year, entry.month)
      );
      const advanceCount = resolvedPeriods.filter((r) => r.entry.is_advance).length;

      await writeActivityLog({
        actor: currentOrganiser,
        action: 'payment_added',
        entity_type: 'payment',
        entity_id: savedRows[0]?.id ?? null,
        summary: `Recorded ₹${totalAmount} (${input.payment_mode}) across ${savedRows.length} month(s) [${monthLabels.join(', ')}] for ${member?.full_name ?? 'Member'}`,
        new_data: {
          totalAmount,
          months: monthLabels,
          advanceCount,
          paymentIds: savedRows.map((r) => r.id),
        },
      });

      await refreshAllData();
      showToast(
        'success',
        advanceCount > 0
          ? `Saved ₹${totalAmount} across ${savedRows.length} month(s) (${advanceCount} advance marked paid).`
          : `Payment of ₹${totalAmount} verified & saved.`
      );
      return true;
    },
    [canEdit, currentOrganiser, ensurePeriodExists, members, refreshAllData, showToast, writeActivityLog]
  );

  const verifyPayment = useCallback(
    async (paymentId: string, status: 'verified' | 'rejected', notes?: string) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to verify payments.');
        return false;
      }

      const oldPayment = payments.find((p) => p.id === paymentId);
      const { data, error } = await supabase
        .from('payments')
        .update({
          verification_status: status,
          verified_by: currentOrganiser.id,
          verified_at: new Date().toISOString(),
          notes: notes !== undefined ? notes.trim() || null : oldPayment?.notes ?? null,
        })
        .eq('id', paymentId)
        .select('*')
        .single();

      if (error) {
        showToast('error', error.message);
        return false;
      }

      const updated = data as Payment;
      await writeActivityLog({
        actor: currentOrganiser,
        action: status === 'verified' ? 'payment_verified' : 'payment_rejected',
        entity_type: 'payment',
        entity_id: updated.id,
        summary: `Marked payment ₹${updated.amount} as ${status}`,
        old_data: oldPayment ? (oldPayment as unknown as Record<string, unknown>) : null,
        new_data: updated as unknown as Record<string, unknown>,
      });

      await refreshAllData();
      showToast('success', `Payment marked as ${status}.`);
      return true;
    },
    [canEdit, currentOrganiser, payments, refreshAllData, showToast, writeActivityLog]
  );

  const updatePayment = useCallback(
    async (
      paymentId: string,
      updates: {
        amount: number;
        payment_mode: PaymentMode;
        payment_date: string;
        verification_status: VerificationStatus;
        notes?: string;
      }
    ) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to edit payments.');
        return false;
      }

      const oldPayment = payments.find((p) => p.id === paymentId);
      const { data, error } = await supabase
        .from('payments')
        .update({
          amount: updates.amount,
          payment_mode: updates.payment_mode,
          payment_date: updates.payment_date,
          verification_status: updates.verification_status,
          verified_by:
            updates.verification_status === 'verified' ? currentOrganiser.id : oldPayment?.verified_by ?? null,
          verified_at:
            updates.verification_status === 'verified'
              ? oldPayment?.verified_at ?? new Date().toISOString()
              : null,
          notes: updates.notes?.trim() || null,
        })
        .eq('id', paymentId)
        .select('*')
        .single();

      if (error) {
        showToast('error', error.message);
        return false;
      }

      const updated = data as Payment;
      await writeActivityLog({
        actor: currentOrganiser,
        action: 'payment_edited',
        entity_type: 'payment',
        entity_id: updated.id,
        summary: `Edited payment to ₹${updated.amount} (${updated.payment_mode}, ${updated.verification_status})`,
        old_data: oldPayment ? (oldPayment as unknown as Record<string, unknown>) : null,
        new_data: updated as unknown as Record<string, unknown>,
      });

      await refreshAllData();
      showToast('success', 'Payment updated and logged.');
      return true;
    },
    [canEdit, currentOrganiser, payments, refreshAllData, showToast, writeActivityLog]
  );

  const reversePayment = useCallback(
    async (paymentId: string, reason: string) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to reverse payments.');
        return false;
      }
      if (!reason.trim()) {
        showToast('error', 'A reversal reason is required for audit compliance.');
        return false;
      }

      const oldPayment = payments.find((p) => p.id === paymentId);

      if (isSuperAdmin) {
        const { data: deletedRows, error: delError } = await supabase
          .from('payments')
          .delete()
          .eq('id', paymentId)
          .select('id');

        if (!delError && deletedRows && deletedRows.length > 0) {
          await writeActivityLog({
            actor: currentOrganiser,
            action: 'payment_removed',
            entity_type: 'payment',
            entity_id: paymentId,
            summary: `Removed payment ₹${oldPayment?.amount ?? ''} (${reason.trim()})`,
            old_data: oldPayment ? (oldPayment as unknown as Record<string, unknown>) : null,
          });
          await refreshAllData();
          showToast('info', 'Payment removed.');
          return true;
        }
      }

      const { data, error } = await supabase
        .from('payments')
        .update({
          is_reversed: true,
          reversed_by: currentOrganiser.id,
          reversed_at: new Date().toISOString(),
          reversal_reason: reason.trim(),
        })
        .eq('id', paymentId)
        .select('*')
        .single();

      if (error) {
        showToast('error', error.message);
        return false;
      }

      const updated = data as Payment;
      await writeActivityLog({
        actor: currentOrganiser,
        action: 'payment_reversed',
        entity_type: 'payment',
        entity_id: updated.id,
        summary: `Reversed payment ₹${updated.amount} (${reason.trim()})`,
        old_data: oldPayment ? (oldPayment as unknown as Record<string, unknown>) : null,
        new_data: updated as unknown as Record<string, unknown>,
      });

      await refreshAllData();
      showToast('info', 'Payment undone and removed from member view.');
      return true;
    },
    [canEdit, currentOrganiser, isSuperAdmin, payments, refreshAllData, showToast, writeActivityLog]
  );

  const logReminderOpened = useCallback(
    async (memberId: string, periodId: string, messageText: string) => {
      if (!supabase || !currentOrganiser || !canEdit) return;
      await supabase.from('reminder_logs').insert({
        member_id: memberId,
        monthly_period_id: periodId,
        sent_by: currentOrganiser.id,
        sent_by_name: currentOrganiser.full_name,
        channel: 'whatsapp_link',
        message_text: messageText,
      });
      await refreshAllData();
    },
    [canEdit, currentOrganiser, refreshAllData]
  );

  const updateSettings = useCallback(
    async (
      updates: Partial<
        Pick<
          OrganisationSettings,
          | 'organisation_name'
          | 'subtitle'
          | 'default_minimum_contribution'
          | 'payment_deadline_text'
          | 'loan_management_enabled'
          | 'default_loan_amount'
          | 'default_loan_months'
          | 'loan_eligibility_months'
          | 'loan_cooldown_months'
          | 'reminder_template'
          | 'logo_url'
          | 'banner_url'
          | 'member_portal_qr_url'
          | 'member_portal_upi_id'
          | 'member_portal_whatsapp'
          | 'member_portal_loan_rules'
          | 'member_portal_screenshot_template'
          | 'member_portal_loan_apply_template'
          | 'member_portal_payee_name'
          | 'member_portal_payment_note'
          | 'previous_payment_adjustment_enabled'
        >
      >
    ) => {
      if (!supabase || !isSuperAdmin || !currentOrganiser) {
        showToast('error', 'Only Super Admins can update organisation settings.');
        return false;
      }

      const oldMin = Number(settings.default_minimum_contribution || 200);
      const nextMin =
        updates.default_minimum_contribution !== undefined
          ? Number(updates.default_minimum_contribution)
          : oldMin;
      const minChanged =
        updates.default_minimum_contribution !== undefined &&
        Number.isFinite(nextMin) &&
        nextMin > 0 &&
        Math.abs(nextMin - oldMin) > 0.001;

      if (minChanged) {
        const todayPeriod = getDefaultSelectedPeriod(new Date());
        const todayKey = getPeriodKey(todayPeriod.year, todayPeriod.month);
        const existingKeys = new Set(monthlyPeriods.map((p) => p.period_key));

        // Preserve all past months without DB rows at the previous minimum so historical dues never change
        const missingPastRows = listPeriodsFromStart(todayPeriod.year, todayPeriod.month)
          .filter((entry) => entry.key < todayKey && !existingKeys.has(entry.key))
          .map((entry) => ({
            year: entry.year,
            month: entry.month,
            period_key: entry.key,
            minimum_amount: oldMin,
            status: 'open' as const,
          }));

        if (missingPastRows.length > 0) {
          await supabase
            .from('monthly_periods')
            .upsert(missingPastRows, { onConflict: 'period_key', ignoreDuplicates: true });
        }

        // Apply the new minimum from the current month forward (open periods only)
        if (!existingKeys.has(todayKey)) {
          await supabase.from('monthly_periods').upsert(
            {
              year: todayPeriod.year,
              month: todayPeriod.month,
              period_key: todayKey,
              minimum_amount: nextMin,
              status: 'open',
            },
            { onConflict: 'period_key', ignoreDuplicates: true }
          );
        }

        await supabase
          .from('monthly_periods')
          .update({ minimum_amount: nextMin })
          .gte('period_key', todayKey)
          .eq('status', 'open');
      }

      const nowIso = new Date().toISOString();
      let { data, error } = await supabase
        .from('organisation_settings')
        .update({
          ...updates,
          updated_by: currentOrganiser.id,
          updated_at: nowIso,
        })
        .eq('id', 1)
        .select('*')
        .single();

      let usedLegacyColumnsOnly = false;
      if (
        error &&
        (error.message.includes('default_loan_amount') ||
          error.message.includes('default_loan_months') ||
          error.message.includes('loan_eligibility_months') ||
          error.message.includes('loan_cooldown_months') ||
          error.code === 'PGRST204')
      ) {
        const {
          default_loan_amount: _a,
          default_loan_months: _b,
          loan_eligibility_months: _c,
          loan_cooldown_months: _d,
          ...legacyUpdates
        } = updates;
        if (Object.keys(legacyUpdates).length > 0) {
          const retry = await supabase
            .from('organisation_settings')
            .update({
              ...legacyUpdates,
              updated_by: currentOrganiser.id,
              updated_at: nowIso,
            })
            .eq('id', 1)
            .select('*')
            .single();
          data = retry.data;
          error = retry.error;
          usedLegacyColumnsOnly = !retry.error;
        }
      }

      if (error) {
        showToast('error', error.message);
        return false;
      }

      const mergedSettings: OrganisationSettings = {
        ...DEFAULT_SETTINGS,
        ...(data as Partial<OrganisationSettings>),
        ...(usedLegacyColumnsOnly ? updates : {}),
      };

      await writeActivityLog({
        actor: currentOrganiser,
        action: 'settings_updated',
        entity_type: 'settings',
        entity_id: '1',
        summary: minChanged
          ? `Updated committee rules (min ₹${oldMin} → ₹${nextMin} effective from current month forward)`
          : 'Updated organisation settings & committee rules',
        old_data: settings as unknown as Record<string, unknown>,
        new_data: mergedSettings as unknown as Record<string, unknown>,
      });

      setSettings(mergedSettings);
      if (minChanged) {
        await refreshAllData();
      }
      if (usedLegacyColumnsOnly) {
        showToast(
          'info',
          'Basic settings saved. Run updated supabase/schema.sql in SQL Editor to persist loan rule defaults in database.'
        );
      } else {
        showToast('success', 'Organisation settings & committee rules saved.');
      }
      return true;
    },
    [currentOrganiser, isSuperAdmin, monthlyPeriods, refreshAllData, settings, showToast, writeActivityLog]
  );

  const uploadBrandingImage = useCallback(
    async (file: File, kind: 'logo' | 'banner' | 'qr'): Promise<string | null> => {
      if (!supabase || (kind === 'qr' ? !canEdit : !isSuperAdmin)) return null;
      const ext = file.name.split('.').pop() || 'png';
      const filePath = `${kind}-${Date.now()}.${ext}`;

      const { error } = await supabase.storage.from('branding').upload(filePath, file, {
        upsert: true,
      });

      if (!error) {
        const { data } = supabase.storage.from('branding').getPublicUrl(filePath);
        return data.publicUrl;
      }

      // Fallback: compact data URL if bucket isn't writable or file is small
      if (file.size <= 350 * 1024) {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(file);
        });
      }

      showToast('error', `Image upload failed: ${error.message}`);
      return null;
    },
    [canEdit, isSuperAdmin, showToast]
  );

  const addOrUpdateOrganiser = useCallback(
    async (input: {
      id?: string;
      full_name: string;
      email: string;
      mobile_number?: string;
      role: OrganiserRole;
      is_active: boolean;
    }) => {
      if (!supabase || !isSuperAdmin || !currentOrganiser) {
        showToast('error', 'Only Super Admins can manage organisers.');
        return false;
      }

      if (input.id) {
        const { error } = await supabase
          .from('organisers')
          .update({
            full_name: input.full_name.trim(),
            email: input.email.trim().toLowerCase(),
            mobile_number: input.mobile_number?.trim() || null,
            role: input.role,
            is_active: input.is_active,
            approval_status: 'approved',
          })
          .eq('id', input.id);

        if (error) {
          showToast('error', error.message);
          return false;
        }
        await writeActivityLog({
          actor: currentOrganiser,
          action: 'organiser_updated',
          entity_type: 'organiser',
          entity_id: input.id,
          summary: `Updated organiser ${input.full_name} (${input.role})`,
        });
      } else {
        const { data, error } = await supabase
          .from('organisers')
          .insert({
            full_name: input.full_name.trim(),
            email: input.email.trim().toLowerCase(),
            mobile_number: input.mobile_number?.trim() || null,
            role: input.role,
            is_active: input.is_active,
            approval_status: 'approved',
          })
          .select('*')
          .single();

        if (error) {
          showToast('error', error.message);
          return false;
        }
        await writeActivityLog({
          actor: currentOrganiser,
          action: 'organiser_added',
          entity_type: 'organiser',
          entity_id: (data as Organiser).id,
          summary: `Pre-registered organiser ${input.full_name} (${input.role})`,
        });
      }

      await refreshAllData();
      showToast('success', 'Organiser saved.');
      return true;
    },
    [currentOrganiser, isSuperAdmin, refreshAllData, showToast, writeActivityLog]
  );

  const reviewOrganiserRequest = useCallback(
    async (
      organiserId: string,
      decision: Extract<OrganiserApprovalStatus, 'approved' | 'rejected'>,
      role?: OrganiserRole
    ) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'Only Super Admins or active Organisers can review sign-up requests.');
        return false;
      }

      const target = organisers.find((o) => o.id === organiserId);
      const assignedRole: OrganiserRole =
        role === 'super_admin' && isSuperAdmin
          ? 'super_admin'
          : role === 'viewer'
            ? 'viewer'
            : 'organiser';

      const payload =
        decision === 'approved'
          ? {
              approval_status: 'approved',
              is_active: true,
              role: assignedRole,
            }
          : {
              approval_status: 'rejected',
              is_active: false,
            };

      const { error } = await supabase.from('organisers').update(payload).eq('id', organiserId);

      if (error) {
        showToast('error', error.message);
        return false;
      }

      await writeActivityLog({
        actor: currentOrganiser,
        action: decision === 'approved' ? 'organiser_approved' : 'organiser_rejected',
        entity_type: 'organiser',
        entity_id: organiserId,
        summary: `${decision === 'approved' ? `Approved (${assignedRole})` : 'Rejected'} registration request for ${target?.full_name ?? target?.email ?? organiserId}`,
      });

      await refreshAllData();
      showToast(
        decision === 'approved' ? 'success' : 'info',
        decision === 'approved'
          ? `${target?.full_name ?? 'User'} approved as ${assignedRole.replace('_', ' ')}.`
          : `Registration request rejected for ${target?.full_name ?? 'user'}.`
      );
      return true;
    },
    [canEdit, currentOrganiser, isSuperAdmin, organisers, refreshAllData, showToast, writeActivityLog]
  );

  const deleteOrganiser = useCallback(
    async (organiserId: string) => {
      if (!supabase || !isSuperAdmin || !currentOrganiser) {
        showToast('error', 'Only Super Admins can delete organisers or viewers.');
        return false;
      }

      if (organiserId === currentOrganiser.id) {
        showToast('error', 'You cannot delete your own account.');
        return false;
      }

      const target = organisers.find((o) => o.id === organiserId);
      if (target?.role === 'super_admin') {
        showToast('error', 'Super Admin accounts cannot be deleted. Change their role first.');
        return false;
      }

      const { data, error } = await supabase
        .from('organisers')
        .delete()
        .eq('id', organiserId)
        .select('id');

      if (error) {
        if (error.code === '42501') {
          showToast(
            'error',
            'Delete blocked by Supabase RLS. Ensure Super Admin manage policy is enabled.'
          );
        } else {
          showToast('error', error.message);
        }
        return false;
      }

      if (!data || data.length === 0) {
        showToast('error', 'Could not delete account. Please refresh and try again.');
        return false;
      }

      await writeActivityLog({
        actor: currentOrganiser,
        action: 'organiser_deleted',
        entity_type: 'organiser',
        entity_id: organiserId,
        summary: `Deleted ${target?.role ?? 'organiser'} ${target?.full_name ?? target?.email ?? organiserId}`,
        old_data: target ? (target as unknown as Record<string, unknown>) : null,
      });

      await refreshAllData();
      showToast('success', `Deleted ${target?.full_name ?? target?.email ?? 'account'}.`);
      return true;
    },
    [currentOrganiser, isSuperAdmin, organisers, refreshAllData, showToast, writeActivityLog]
  );

  const resetMemberPortalPassword = useCallback(
    async (phoneNumber: string) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'Only Super Admins or Organisers can reset member passwords.');
        return false;
      }

      const { data, error } = await supabase.rpc('admin_reset_member_password', {
        p_phone: phoneNumber,
      });

      if (error) {
        showToast(
          'error',
          error.code === '42883'
            ? 'Member Portal SQL is not installed yet. Run supabase/member_portal.sql in Supabase SQL Editor.'
            : error.message
        );
        return false;
      }

      const res = (data ?? {}) as { ok?: boolean; error?: string; default_password?: string };
      if (!res.ok) {
        showToast('error', res.error ?? 'Could not reset member password.');
        return false;
      }

      await writeActivityLog({
        actor: currentOrganiser,
        action: 'member_password_reset',
        entity_type: 'member_portal',
        summary: `Reset Member Portal password for ${phoneNumber} to default (last 4 digits)`,
      });

      showToast(
        'success',
        `Password reset for ${phoneNumber}. Default password is now "${res.default_password ?? phoneNumber.slice(-4)}".`
      );
      return true;
    },
    [canEdit, currentOrganiser, showToast, writeActivityLog]
  );

  const issueLoan = useCallback(
    async (input: {
      member_id: string;
      loan_amount: number;
      total_months: number;
      monthly_installment: number;
      disbursed_year: number;
      disbursed_month: number;
      disbursed_date: string;
      prior_paid_months: number;
      prior_paid_amount: number;
      notes?: string;
    }) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to issue loans.');
        return false;
      }

      const previousCompletedLoan = memberLoans
        .filter((l) => l.member_id === input.member_id && l.status === 'completed')
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())[0];

      if (previousCompletedLoan) {
        const checkPeriod = monthlyPeriods.find(
          (p) => p.year === input.disbursed_year && p.month === input.disbursed_month
        );
        const prevStatus = computeMemberLoanMonthStatus({
          loan: previousCompletedLoan,
          allLoanPayments: loanPayments,
          monthlyPeriods,
          selectedYear: input.disbursed_year,
          selectedMonth: input.disbursed_month,
          selectedPeriodId: checkPeriod?.id ?? null,
        });
        if (prevStatus.cooldownInfo?.isBlocked) {
          showToast('error', prevStatus.cooldownInfo.reason);
          return false;
        }
      }

      const isAlreadyCompleted = input.prior_paid_amount >= input.loan_amount;
      const { data, error } = await supabase
        .from('member_loans')
        .insert({
          member_id: input.member_id,
          loan_amount: input.loan_amount,
          total_months: input.total_months,
          monthly_installment: input.monthly_installment,
          disbursed_year: input.disbursed_year,
          disbursed_month: input.disbursed_month,
          disbursed_date: input.disbursed_date,
          prior_paid_months: input.prior_paid_months,
          prior_paid_amount: input.prior_paid_amount,
          status: isAlreadyCompleted ? 'completed' : 'active',
          notes: input.notes?.trim() || null,
          recorded_by: currentOrganiser.id,
          recorded_by_name: currentOrganiser.full_name,
        })
        .select('*')
        .single();

      if (error) {
        showToast('error', error.message);
        return false;
      }

      const member = members.find((m) => m.id === input.member_id);
      const saved = data as MemberLoan;
      await writeActivityLog({
        actor: currentOrganiser,
        action: 'loan_issued',
        entity_type: 'loan',
        entity_id: saved.id,
        summary: `Issued ₹${saved.loan_amount} interest-free loan (${saved.total_months} months) to #${member?.serial_number ?? ''} ${member?.full_name ?? 'Member'}`,
        new_data: saved as unknown as Record<string, unknown>,
      });

      await refreshAllData();
      showToast('success', `Loan of ₹${saved.loan_amount} activated for ${member?.full_name ?? 'member'}.`);
      return true;
    },
    [
      canEdit,
      currentOrganiser,
      loanPayments,
      memberLoans,
      members,
      monthlyPeriods,
      refreshAllData,
      showToast,
      writeActivityLog,
    ]
  );

  const recordLoanPayment = useCallback(
    async (input: {
      loan_id: string;
      member_id: string;
      year: number;
      month: number;
      installment_number: number;
      amount: number;
      payment_mode: PaymentMode;
      payment_date: string;
      notes?: string;
      client_request_id: string;
    }) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to record loan payments.');
        return false;
      }

      const period = await ensurePeriodExists(input.year, input.month);
      if (!period) return false;
      if (period.status === 'closed') {
        showToast('error', `${period.period_key} is closed. No new loan payments can be recorded.`);
        return false;
      }

      const { data, error } = await supabase
        .from('loan_payments')
        .insert({
          loan_id: input.loan_id,
          member_id: input.member_id,
          monthly_period_id: period.id,
          installment_number: input.installment_number,
          amount: input.amount,
          payment_mode: input.payment_mode,
          payment_date: input.payment_date,
          recorded_by: currentOrganiser.id,
          recorded_by_name: currentOrganiser.full_name,
          notes: input.notes?.trim() || null,
          client_request_id: input.client_request_id,
        })
        .select('*')
        .single();

      if (error) {
        if (error.message.includes('client_request_id')) {
          showToast('info', 'Duplicate submission prevented — this loan installment was already saved.');
          return true;
        }
        showToast('error', error.message);
        return false;
      }

      const saved = data as LoanPayment;
      const loan = memberLoans.find((l) => l.id === input.loan_id);
      if (loan) {
        const prevAppPaid = loanPayments
          .filter((lp) => lp.loan_id === loan.id && !lp.is_reversed)
          .reduce((sum, lp) => sum + Number(lp.amount), 0);
        const totalPaidAfter = Number(loan.prior_paid_amount) + prevAppPaid + Number(saved.amount);
        if (totalPaidAfter >= Number(loan.loan_amount) && loan.status !== 'completed') {
          await supabase.from('member_loans').update({ status: 'completed' }).eq('id', loan.id);
        }
      }

      const member = members.find((m) => m.id === input.member_id);
      await writeActivityLog({
        actor: currentOrganiser,
        action: 'loan_payment_added',
        entity_type: 'loan_payment',
        entity_id: saved.id,
        summary: `Recorded loan installment #${saved.installment_number} ₹${saved.amount} (${saved.payment_mode}) for ${member?.full_name ?? 'Member'} (${period.period_key})`,
        new_data: saved as unknown as Record<string, unknown>,
      });

      await refreshAllData();
      showToast('success', `Loan installment of ₹${saved.amount} recorded.`);
      return true;
    },
    [
      canEdit,
      currentOrganiser,
      ensurePeriodExists,
      loanPayments,
      memberLoans,
      members,
      refreshAllData,
      showToast,
      writeActivityLog,
    ]
  );

  const reverseLoanPayment = useCallback(
    async (loanPaymentId: string, reason: string) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to reverse loan payments.');
        return false;
      }
      if (!reason.trim()) {
        showToast('error', 'A reversal reason is required.');
        return false;
      }

      const existing = loanPayments.find((lp) => lp.id === loanPaymentId);

      if (isSuperAdmin) {
        const { data: deletedRows, error: delError } = await supabase
          .from('loan_payments')
          .delete()
          .eq('id', loanPaymentId)
          .select('id');

        if (!delError && deletedRows && deletedRows.length > 0) {
          if (existing) {
            await supabase
              .from('member_loans')
              .update({ status: 'active' })
              .eq('id', existing.loan_id)
              .eq('status', 'completed');
          }
          await writeActivityLog({
            actor: currentOrganiser,
            action: 'loan_payment_removed',
            entity_type: 'loan_payment',
            entity_id: loanPaymentId,
            summary: `Removed loan payment ₹${existing?.amount ?? ''} (${reason.trim()})`,
            old_data: existing ? (existing as unknown as Record<string, unknown>) : null,
          });
          await refreshAllData();
          showToast('info', 'Loan payment removed.');
          return true;
        }
      }

      const { data, error } = await supabase
        .from('loan_payments')
        .update({
          is_reversed: true,
          reversed_by: currentOrganiser.id,
          reversed_at: new Date().toISOString(),
          reversal_reason: reason.trim(),
        })
        .eq('id', loanPaymentId)
        .select('*')
        .single();

      if (error) {
        showToast('error', error.message);
        return false;
      }

      if (existing) {
        await supabase
          .from('member_loans')
          .update({ status: 'active' })
          .eq('id', existing.loan_id)
          .eq('status', 'completed');
      }

      const updated = data as LoanPayment;
      await writeActivityLog({
        actor: currentOrganiser,
        action: 'loan_payment_reversed',
        entity_type: 'loan_payment',
        entity_id: updated.id,
        summary: `Reversed loan payment ₹${updated.amount} (${reason.trim()})`,
        old_data: existing ? (existing as unknown as Record<string, unknown>) : null,
        new_data: updated as unknown as Record<string, unknown>,
      });

      await refreshAllData();
      showToast('info', 'Loan payment undone and removed from member view.');
      return true;
    },
    [canEdit, currentOrganiser, isSuperAdmin, loanPayments, refreshAllData, showToast, writeActivityLog]
  );

  const deleteLoan = useCallback(
    async (loanId: string) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'Only Super Admins or Organisers can delete loans.');
        return false;
      }

      const targetLoan = memberLoans.find((l) => l.id === loanId);
      const targetMember = targetLoan
        ? members.find((m) => m.id === targetLoan.member_id)
        : undefined;

      // Remove linked loan payments first (FK restrict)
      const { error: lpError } = await supabase
        .from('loan_payments')
        .delete()
        .eq('loan_id', loanId);

      if (lpError) {
        showToast(
          'error',
          lpError.code === '42501'
            ? 'Delete blocked by Supabase RLS. Run updated supabase/member_portal.sql in SQL Editor.'
            : lpError.message
        );
        return false;
      }

      const { data, error } = await supabase
        .from('member_loans')
        .delete()
        .eq('id', loanId)
        .select('id');

      if (error) {
        showToast(
          'error',
          error.code === '42501'
            ? 'Delete blocked by Supabase RLS. Run updated supabase/member_portal.sql in SQL Editor.'
            : error.message
        );
        return false;
      }

      if (!data || data.length === 0) {
        showToast('error', 'Could not delete loan. Ensure updated supabase/member_portal.sql has been run.');
        return false;
      }

      await writeActivityLog({
        actor: currentOrganiser,
        action: 'loan_deleted',
        entity_type: 'member_loan',
        entity_id: loanId,
        summary: `Deleted loan ₹${targetLoan?.loan_amount ?? ''} for ${targetMember ? `#${targetMember.serial_number} ${targetMember.full_name}` : loanId}`,
        old_data: targetLoan ? (targetLoan as unknown as Record<string, unknown>) : null,
      });

      await refreshAllData();
      showToast('success', 'Loan and its repayments deleted.');
      return true;
    },
    [canEdit, currentOrganiser, memberLoans, members, refreshAllData, showToast, writeActivityLog]
  );

  const updateMemberPortalSettings = useCallback(
    async (input: {
      member_portal_qr_url: string | null;
      member_portal_upi_id: string | null;
      member_portal_whatsapp: string | null;
      member_portal_loan_rules?: string | null;
      member_portal_screenshot_template?: string | null;
      member_portal_loan_apply_template?: string | null;
      member_portal_payee_name?: string | null;
      member_portal_payment_note?: string | null;
    }) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'Only Super Admins or Organisers can update Member Portal settings.');
        return false;
      }

      if (isSuperAdmin) {
        return updateSettings(input);
      }

      const { data, error } = await supabase.rpc('update_member_portal_settings', {
        p_qr_url: input.member_portal_qr_url,
        p_upi_id: input.member_portal_upi_id,
        p_whatsapp: input.member_portal_whatsapp,
        p_loan_rules: input.member_portal_loan_rules ?? null,
        p_screenshot_template: input.member_portal_screenshot_template ?? null,
        p_loan_apply_template: input.member_portal_loan_apply_template ?? null,
        p_payee_name: input.member_portal_payee_name ?? null,
        p_payment_note: input.member_portal_payment_note ?? null,
      });

      if (error) {
        showToast(
          'error',
          error.code === '42883'
            ? 'Run updated supabase/member_portal.sql in Supabase SQL Editor first.'
            : error.message
        );
        return false;
      }

      const res = (data ?? {}) as { ok?: boolean; error?: string };
      if (!res.ok) {
        showToast('error', res.error ?? 'Could not save Member Portal settings.');
        return false;
      }

      await writeActivityLog({
        actor: currentOrganiser,
        action: 'member_portal_settings_updated',
        entity_type: 'settings',
        summary: 'Updated Member Portal QR/UPI/WhatsApp settings',
      });

      setSettings((prev) => ({
        ...prev,
        ...input,
      }));
      showToast('success', 'Member Portal settings saved.');
      return true;
    },
    [canEdit, currentOrganiser, isSuperAdmin, showToast, updateSettings, writeActivityLog]
  );

  const setLoanManagementEnabled = useCallback(
    async (enabled: boolean) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'Only Super Admins or Organisers can toggle Loan Management.');
        return false;
      }

      if (isSuperAdmin) {
        return updateSettings({ loan_management_enabled: enabled });
      }

      const { data, error } = await supabase.rpc('set_loan_management_enabled', {
        p_enabled: enabled,
      });

      if (error) {
        showToast(
          'error',
          error.code === '42883'
            ? 'Run updated supabase/member_portal.sql in Supabase SQL Editor first.'
            : error.message
        );
        return false;
      }

      const res = (data ?? {}) as { ok?: boolean; error?: string };
      if (!res.ok) {
        showToast('error', res.error ?? 'Could not update Loan Management.');
        return false;
      }

      await writeActivityLog({
        actor: currentOrganiser,
        action: 'loan_management_toggled',
        entity_type: 'settings',
        summary: `${enabled ? 'Enabled' : 'Disabled'} Interest-Free Loan Management`,
      });

      setSettings((prev) => ({
        ...prev,
        loan_management_enabled: enabled,
      }));
      showToast('success', `Loan Management ${enabled ? 'enabled' : 'disabled'}.`);
      return true;
    },
    [canEdit, currentOrganiser, isSuperAdmin, showToast, updateSettings, writeActivityLog]
  );

  const setPreviousPaymentAdjustmentEnabled = useCallback(
    async (enabled: boolean) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast(
          'error',
          'Only Super Admins or Organisers can toggle Previous Payment System.'
        );
        return false;
      }

      if (isSuperAdmin) {
        return updateSettings({ previous_payment_adjustment_enabled: enabled });
      }

      const { data, error } = await supabase.rpc('set_previous_payment_adjustment_enabled', {
        p_enabled: enabled,
      });

      if (error) {
        showToast(
          'error',
          error.code === '42883'
            ? 'Run updated supabase/member_portal.sql in Supabase SQL Editor first.'
            : error.message
        );
        return false;
      }

      const res = (data ?? {}) as { ok?: boolean; error?: string };
      if (!res.ok) {
        showToast('error', res.error ?? 'Could not update Previous Payment System.');
        return false;
      }

      await writeActivityLog({
        actor: currentOrganiser,
        action: 'previous_payment_system_toggled',
        entity_type: 'settings',
        summary: `${enabled ? 'Activated' : 'Deactivated'} Previous Payment Adjustment System`,
      });

      setSettings((prev) => ({
        ...prev,
        previous_payment_adjustment_enabled: enabled,
      }));
      showToast(
        'success',
        `Previous Payment System ${enabled ? 'activated' : 'deactivated'}.`
      );
      return true;
    },
    [canEdit, currentOrganiser, isSuperAdmin, showToast, updateSettings, writeActivityLog]
  );

  const savePreviousPaymentAdjustments = useCallback(
    async (input: {
      member_id: string;
      entries: Array<{
        year: number;
        month: number;
        amount: number;
      }>;
    }) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to edit previous payments.');
        return false;
      }
      if (input.entries.length === 0) {
        showToast('error', 'Select at least one month to update.');
        return false;
      }

      const resolved: Array<{
        entry: (typeof input.entries)[number];
        period: MonthlyPeriod;
      }> = [];
      for (const entry of input.entries) {
        if (!Number.isFinite(entry.amount) || entry.amount <= 0) {
          showToast(
            'error',
            `Invalid amount for ${getMonthLabel(entry.year, entry.month)}.`
          );
          return false;
        }
        const period = await ensurePeriodExists(entry.year, entry.month);
        if (!period) return false;
        if (period.status === 'closed') {
          showToast(
            'error',
            `${getMonthLabel(entry.year, entry.month)} is closed and cannot be edited.`
          );
          return false;
        }
        resolved.push({ entry, period });
      }

      const nowIso = new Date().toISOString();
      const batchId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

      const toInsert: Array<Record<string, unknown>> = [];
      let updatedCount = 0;

      for (let i = 0; i < resolved.length; i += 1) {
        const { entry, period } = resolved[i];
        const existingAdjustment = payments.find(
          (p) =>
            p.member_id === input.member_id &&
            p.monthly_period_id === period.id &&
            !p.is_reversed &&
            isPreviousPaymentAdjustment(p)
        );

        if (existingAdjustment) {
          const { error: updErr } = await supabase
            .from('payments')
            .update({
              amount: entry.amount,
              verification_status: 'verified',
              verified_by: currentOrganiser.id,
              verified_at: nowIso,
            })
            .eq('id', existingAdjustment.id);
          if (updErr) {
            showToast('error', updErr.message);
            return false;
          }
          updatedCount += 1;
        } else {
          toInsert.push({
            member_id: input.member_id,
            monthly_period_id: period.id,
            amount: entry.amount,
            payment_mode: 'Cash',
            payment_date: new Date(entry.year, entry.month - 1, 1, 12, 0, 0).toISOString(),
            verification_status: 'verified',
            recorded_by: currentOrganiser.id,
            recorded_by_name: currentOrganiser.full_name,
            verified_by: currentOrganiser.id,
            verified_at: nowIso,
            notes: PREVIOUS_PAYMENT_ADJUSTMENT_NOTE,
            client_request_id: `prev-adj-${batchId}-${i}`,
          });
        }
      }

      if (toInsert.length > 0) {
        const { error: insErr } = await supabase.from('payments').insert(toInsert);
        if (insErr) {
          showToast('error', insErr.message);
          return false;
        }
      }

      const member = members.find((m) => m.id === input.member_id);
      const monthLabels = resolved.map((r) => getMonthLabel(r.entry.year, r.entry.month));
      await writeActivityLog({
        actor: currentOrganiser,
        action: 'previous_payments_adjusted',
        entity_type: 'payment',
        summary: `Adjusted ${resolved.length} previous month(s) [${monthLabels.join(', ')}] for ${member?.full_name ?? 'Member'}`,
      });

      await refreshAllData();
      showToast(
        'success',
        `Saved previous payment amounts for ${resolved.length} month(s)${
          updatedCount > 0 ? ` (${updatedCount} updated)` : ''
        }.`
      );
      return true;
    },
    [canEdit, currentOrganiser, ensurePeriodExists, members, payments, refreshAllData, showToast, writeActivityLog]
  );

  const updateLoanPayment = useCallback(
    async (
      loanPaymentId: string,
      updates: {
        amount: number;
        payment_mode: PaymentMode;
        payment_date: string;
        notes?: string;
      }
    ) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'You do not have permission to edit loan payments.');
        return false;
      }

      const existing = loanPayments.find((lp) => lp.id === loanPaymentId);
      const { data, error } = await supabase
        .from('loan_payments')
        .update({
          amount: updates.amount,
          payment_mode: updates.payment_mode,
          payment_date: updates.payment_date,
          notes: updates.notes?.trim() || null,
        })
        .eq('id', loanPaymentId)
        .select('*')
        .single();

      if (error) {
        showToast('error', error.message);
        return false;
      }

      const updated = data as LoanPayment;
      const loan = memberLoans.find((l) => l.id === updated.loan_id);
      if (loan) {
        const otherPaid = loanPayments
          .filter((lp) => lp.loan_id === loan.id && lp.id !== updated.id && !lp.is_reversed)
          .reduce((sum, lp) => sum + Number(lp.amount), 0);
        const totalPaidAfter = Number(loan.prior_paid_amount) + otherPaid + Number(updated.amount);
        const nextStatus = totalPaidAfter >= Number(loan.loan_amount) ? 'completed' : 'active';
        if (loan.status !== nextStatus) {
          await supabase.from('member_loans').update({ status: nextStatus }).eq('id', loan.id);
        }
      }

      await writeActivityLog({
        actor: currentOrganiser,
        action: 'loan_payment_updated',
        entity_type: 'loan_payment',
        entity_id: updated.id,
        summary: `Edited loan installment #${updated.installment_number} to ₹${updated.amount} (${updated.payment_mode})`,
        old_data: existing ? (existing as unknown as Record<string, unknown>) : null,
        new_data: updated as unknown as Record<string, unknown>,
      });

      await refreshAllData();
      showToast('success', 'Loan payment updated.');
      return true;
    },
    [
      canEdit,
      currentOrganiser,
      loanPayments,
      memberLoans,
      refreshAllData,
      showToast,
      writeActivityLog,
    ]
  );

  const setPeriodStatus = useCallback(
    async (periodId: string, status: 'open' | 'closed', notes?: string) => {
      if (!supabase || !canEdit || !currentOrganiser) {
        showToast('error', 'Viewers cannot close or reopen a month.');
        return false;
      }

      const target = monthlyPeriods.find((p) => p.id === periodId);
      const { error } = await supabase
        .from('monthly_periods')
        .update({
          status,
          closed_at: status === 'closed' ? new Date().toISOString() : null,
          closed_by: status === 'closed' ? currentOrganiser.id : null,
          notes: notes !== undefined ? notes.trim() || null : target?.notes ?? null,
        })
        .eq('id', periodId);

      if (error) {
        showToast('error', error.message);
        return false;
      }

      await writeActivityLog({
        actor: currentOrganiser,
        action: status === 'closed' ? 'month_closed' : 'month_reopened',
        entity_type: 'monthly_period',
        entity_id: periodId,
        summary: `${status === 'closed' ? 'Closed' : 'Reopened'} monthly period ${target?.period_key ?? periodId}`,
      });

      await refreshAllData();
      showToast('success', `Month ${target?.period_key ?? ''} is now ${status}.`);
      return true;
    },
    [canEdit, currentOrganiser, monthlyPeriods, refreshAllData, showToast, writeActivityLog]
  );

  const wipeRecordsAndMembers = useCallback(
    async (input: {
      mode: 'full' | 'selective';
      pin: string;
      categories?: {
        payments?: boolean;
        loans?: boolean;
        members?: boolean;
        logs?: boolean;
      };
      periodId?: string | null;
      memberIds?: string[];
    }) => {
      if (!supabase || !isSuperAdmin || !currentOrganiser) {
        showToast('error', 'Only Super Admin can permanently delete records or members.');
        return false;
      }
      if (input.pin.trim() !== '1234') {
        showToast('error', 'Incorrect unlock PIN. Enter 1234 to proceed.');
        return false;
      }

      const client = supabase;
      const deleteInChunks = async (
        table: 'loan_payments' | 'member_loans' | 'payments' | 'reminder_logs' | 'activity_logs' | 'members',
        ids: string[],
        optionalTable = false
      ): Promise<number | null> => {
        if (ids.length === 0) return 0;
        let deletedTotal = 0;
        for (let i = 0; i < ids.length; i += 200) {
          const chunk = ids.slice(i, i + 200);
          const { data, error } = await client.from(table).delete().in('id', chunk).select('id');
          if (error) {
            if (optionalTable && error.code === '42P01') {
              return 0;
            }
            if (error.code === '42501') {
              showToast(
                'error',
                'Delete blocked by Supabase RLS. Run the updated supabase/schema.sql in Supabase SQL Editor first.'
              );
            } else {
              showToast('error', `Failed deleting from ${table}: ${error.message}`);
            }
            return null;
          }
          deletedTotal += data?.length ?? 0;
        }
        if (deletedTotal === 0) {
          showToast(
            'error',
            `No rows deleted in ${table}. Please run the updated supabase/schema.sql in Supabase SQL Editor to enable Super Admin delete policies.`
          );
          return null;
        }
        return deletedTotal;
      };

      const isFull = input.mode === 'full';
      const periodId = !isFull ? (input.periodId ?? null) : null;
      const cats = input.categories ?? {};
      const selectedMemberIds = !isFull && input.memberIds?.length ? new Set(input.memberIds) : null;

      let loanPaymentIds: string[] = [];
      let loanIds: string[] = [];
      let paymentIds: string[] = [];
      let reminderIds: string[] = [];
      let activityLogIds: string[] = [];
      let memberIdsToDelete: string[] = [];

      if (isFull) {
        loanPaymentIds = loanPayments.map((lp) => lp.id);
        loanIds = memberLoans.map((l) => l.id);
        paymentIds = payments.map((p) => p.id);
        reminderIds = reminderLogs.map((r) => r.id);
        activityLogIds = activityLogs.map((a) => a.id);
        memberIdsToDelete = members.map((m) => m.id);
      } else if (selectedMemberIds) {
        const deletingMembers = Boolean(cats.members);
        const deletingLoans = Boolean(cats.loans) || deletingMembers;
        const deletingPayments = Boolean(cats.payments) || deletingMembers;
        const deletingLogs = Boolean(cats.logs) || deletingMembers;

        if (deletingMembers) {
          memberIdsToDelete = [...selectedMemberIds];
        }
        if (deletingLoans) {
          if (!periodId || deletingMembers) {
            loanIds = memberLoans
              .filter((l) => selectedMemberIds.has(l.member_id))
              .map((l) => l.id);
            const loanIdSet = new Set(loanIds);
            loanPaymentIds = loanPayments
              .filter((lp) => selectedMemberIds.has(lp.member_id) || loanIdSet.has(lp.loan_id))
              .map((lp) => lp.id);
          } else {
            loanPaymentIds = loanPayments
              .filter(
                (lp) => selectedMemberIds.has(lp.member_id) && lp.monthly_period_id === periodId
              )
              .map((lp) => lp.id);
          }
        }
        if (deletingPayments) {
          paymentIds = payments
            .filter(
              (p) =>
                selectedMemberIds.has(p.member_id) &&
                (deletingMembers || !periodId || p.monthly_period_id === periodId)
            )
            .map((p) => p.id);
        }
        if (deletingLogs) {
          reminderIds = reminderLogs
            .filter(
              (r) =>
                selectedMemberIds.has(r.member_id) &&
                (deletingMembers || !periodId || r.monthly_period_id === periodId)
            )
            .map((r) => r.id);
        }
      } else {
        const deletingMembers = Boolean(cats.members && !periodId);
        const deletingLoans = Boolean(cats.loans) || deletingMembers;
        const deletingPayments = Boolean(cats.payments) || deletingMembers;
        const deletingLogs = Boolean(cats.logs);

        if (deletingMembers) {
          memberIdsToDelete = members.map((m) => m.id);
        }
        if (deletingLoans) {
          loanPaymentIds = loanPayments
            .filter((lp) => deletingMembers || !periodId || lp.monthly_period_id === periodId)
            .map((lp) => lp.id);
          if (!periodId || deletingMembers) {
            loanIds = memberLoans.map((l) => l.id);
          }
        }
        if (deletingPayments) {
          paymentIds = payments
            .filter((p) => deletingMembers || !periodId || p.monthly_period_id === periodId)
            .map((p) => p.id);
        }
        if (deletingLogs) {
          reminderIds = reminderLogs
            .filter((r) => !periodId || r.monthly_period_id === periodId)
            .map((r) => r.id);
          if (!periodId) {
            activityLogIds = activityLogs.map((a) => a.id);
          }
        }
      }

      const totalTargeted =
        loanPaymentIds.length +
        loanIds.length +
        paymentIds.length +
        reminderIds.length +
        activityLogIds.length +
        memberIdsToDelete.length;

      if (totalTargeted === 0) {
        showToast('info', 'No matching records or members selected to delete.');
        return false;
      }

      const delLoanPayments = await deleteInChunks('loan_payments', loanPaymentIds, true);
      if (delLoanPayments === null) return false;

      const delLoans = await deleteInChunks('member_loans', loanIds, true);
      if (delLoans === null) return false;

      const delPayments = await deleteInChunks('payments', paymentIds);
      if (delPayments === null) return false;

      const delReminders = await deleteInChunks('reminder_logs', reminderIds);
      if (delReminders === null) return false;

      const delLogs = await deleteInChunks('activity_logs', activityLogIds);
      if (delLogs === null) return false;

      const delMembers = await deleteInChunks('members', memberIdsToDelete);
      if (delMembers === null) return false;

      await writeActivityLog({
        actor: currentOrganiser,
        action: isFull ? 'full_data_reset' : 'selective_data_delete',
        entity_type: 'system',
        summary: `${isFull ? 'Full wipe' : 'Selective delete'}: ${delMembers} member(s), ${delPayments} payment(s), ${delLoans} loan(s), ${delLoanPayments} loan payment(s)`,
      });

      await refreshAllData();
      showToast(
        'success',
        `Deleted ${delMembers} member(s), ${delPayments} payment(s), ${delLoans} loan(s), ${delLoanPayments} loan repayment(s).`
      );
      return true;
    },
    [
      activityLogs,
      currentOrganiser,
      isSuperAdmin,
      loanPayments,
      memberLoans,
      members,
      payments,
      refreshAllData,
      reminderLogs,
      showToast,
      writeActivityLog,
    ]
  );

  const value: AppContextValue = {
    isConfigured: isSupabaseConfigured,
    authLoading,
    dataLoading,
    dataError,
    session,
    user,
    isPasswordRecovery,
    currentOrganiser,
    canEdit,
    isSuperAdmin,
    selectedYear,
    selectedMonth,
    selectedPeriodKey,
    selectedPeriod,
    canGoPreviousMonth,
    goToPreviousMonth,
    goToNextMonth,
    setSelectedMonthYear,
    settings,
    loanManagementEnabled: Boolean(settings.loan_management_enabled),
    previousPaymentAdjustmentEnabled: Boolean(settings.previous_payment_adjustment_enabled),
    darkMode,
    toggleDarkMode,
    members,
    monthlyPeriods,
    payments,
    memberLoans,
    loanPayments,
    organisers,
    activityLogs,
    reminderLogs,
    refreshAllData,
    signIn,
    signUp,
    requestPasswordReset,
    updatePassword,
    clearPasswordRecovery,
    signOut,
    showToast,
    addMember,
    updateMember,
    deleteMember,
    bulkImportMembers,
    bulkUpdateJoiningDate,
    recordPayment,
    recordAdvancePayments,
    verifyPayment,
    updatePayment,
    reversePayment,
    logReminderOpened,
    updateSettings,
    issueLoan,
    recordLoanPayment,
    updateLoanPayment,
    reverseLoanPayment,
    deleteLoan,
    updateMemberPortalSettings,
    setLoanManagementEnabled,
    setPreviousPaymentAdjustmentEnabled,
    savePreviousPaymentAdjustments,
    uploadBrandingImage,
    addOrUpdateOrganiser,
    reviewOrganiserRequest,
    deleteOrganiser,
    resetMemberPortalPassword,
    setPeriodStatus,
    wipeRecordsAndMembers,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
