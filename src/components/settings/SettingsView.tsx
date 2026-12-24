import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  Users,
  ShieldCheck,
  DatabaseBackup,
  ClipboardList,
  Lock,
  Unlock,
  Upload,
  LogOut,
  Plus,
  Coins,
  CheckCircle2,
  XCircle,
  UserCheck,
  SlidersHorizontal,
  FileSpreadsheet,
  Layers,
  Moon,
  Sun,
  Trash2,
  Smartphone,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Organiser, OrganiserRole } from '../../types/database';
import { formatDateTime } from '../../utils/formatters';
import {
  exportAllDataTogetherToExcel,
  exportAllLoanRecordsToExcel,
  exportAllPaymentRecordsToExcel,
  exportFullBackupJSON,
  exportMembersToExcel,
  exportPaymentsAndLoansTogetherToExcel,
} from '../../utils/exports';
import { getMonthLabel } from '../../utils/periods';
import { DEFAULT_REMINDER_TEMPLATE, resolveReminderTemplate } from '../../utils/whatsapp';
import { DataResetSection } from './DataResetSection';

type SettingsSection = 'organisers' | 'preferences' | 'org' | 'backup' | 'periods' | 'logs';
const VALID_SECTIONS: SettingsSection[] = [
  'organisers',
  'preferences',
  'org',
  'backup',
  'periods',
  'logs',
];

export function SettingsView() {
  const {
    settings,
    loanManagementEnabled,
    currentOrganiser,
    canEdit,
    isSuperAdmin,
    organisers,
    monthlyPeriods,
    members,
    payments,
    memberLoans,
    loanPayments,
    activityLogs,
    reminderLogs,
    updateSettings,
    setLoanManagementEnabled,
    uploadBrandingImage,
    addOrUpdateOrganiser,
    reviewOrganiserRequest,
    deleteOrganiser,
    setPeriodStatus,
    signOut,
    showToast,
    darkMode,
    toggleDarkMode,
  } = useApp();

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as SettingsSection | null;
  const initialSection: SettingsSection =
    tabParam && VALID_SECTIONS.includes(tabParam) ? tabParam : 'organisers';

  const [section, setSectionState] = useState<SettingsSection>(initialSection);

  useEffect(() => {
    if (tabParam && VALID_SECTIONS.includes(tabParam) && tabParam !== section) {
      setSectionState(tabParam);
    }
  }, [section, tabParam]);

  const setSection = (next: SettingsSection) => {
    setSectionState(next);
    setSearchParams({ tab: next }, { replace: true });
  };
  const [approvalRoles, setApprovalRoles] = useState<Record<string, OrganiserRole>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [confirmDeleteOrgId, setConfirmDeleteOrgId] = useState<string | null>(null);
  const [deletingOrgId, setDeletingOrgId] = useState<string | null>(null);

  const handleDeleteOrganiser = async (org: Organiser) => {
    setDeletingOrgId(org.id);
    try {
      const ok = await deleteOrganiser(org.id);
      if (ok) {
        setConfirmDeleteOrgId(null);
        if (editingOrg?.id === org.id) {
          setEditingOrg(null);
          setNewOrgName('');
          setNewOrgEmail('');
          setNewOrgMobile('');
          setNewOrgRole('organiser');
          setNewOrgActive(true);
        }
      }
    } finally {
      setDeletingOrgId(null);
    }
  };

  const pendingRegistrations = organisers.filter((o) => o.approval_status === 'pending');
  const rejectedRegistrations = organisers.filter((o) => o.approval_status === 'rejected');
  const approvedTeam = organisers.filter(
    (o) => !o.approval_status || o.approval_status === 'approved'
  );

  const handleReviewRequest = async (
    org: Organiser,
    decision: 'approved' | 'rejected'
  ) => {
    setReviewingId(org.id);
    try {
      const chosenRole = approvalRoles[org.id] ?? 'organiser';
      await reviewOrganiserRequest(org.id, decision, chosenRole);
    } finally {
      setReviewingId(null);
    }
  };

  // Organisation settings form
  const [orgName, setOrgName] = useState(settings.organisation_name);
  const [subtitle, setSubtitle] = useState(settings.subtitle);
  const [minContribution, setMinContribution] = useState(
    String(settings.default_minimum_contribution)
  );
  const [deadlineText, setDeadlineText] = useState(settings.payment_deadline_text);
  const [defaultLoanAmount, setDefaultLoanAmount] = useState(
    String(settings.default_loan_amount ?? 10000)
  );
  const [defaultLoanMonths, setDefaultLoanMonths] = useState(
    String(settings.default_loan_months ?? 10)
  );
  const [loanEligibilityMonths, setLoanEligibilityMonths] = useState(
    String(settings.loan_eligibility_months ?? 4)
  );
  const [loanCooldownMonths, setLoanCooldownMonths] = useState(
    String(settings.loan_cooldown_months ?? 3)
  );
  const [reminderTemplate, setReminderTemplate] = useState(() =>
    resolveReminderTemplate(settings.reminder_template)
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [confirmingRules, setConfirmingRules] = useState(false);
  const [savingRules, setSavingRules] = useState(false);

  // Organiser management form
  const [editingOrg, setEditingOrg] = useState<Organiser | null>(null);
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgEmail, setNewOrgEmail] = useState('');
  const [newOrgMobile, setNewOrgMobile] = useState('');
  const [newOrgRole, setNewOrgRole] = useState<OrganiserRole>('organiser');
  const [newOrgActive, setNewOrgActive] = useState(true);
  const [savingOrg, setSavingOrg] = useState(false);

  useEffect(() => {
    setOrgName(settings.organisation_name);
    setSubtitle(settings.subtitle);
    setMinContribution(String(settings.default_minimum_contribution));
    setDeadlineText(settings.payment_deadline_text);
    setDefaultLoanAmount(String(settings.default_loan_amount ?? 10000));
    setDefaultLoanMonths(String(settings.default_loan_months ?? 10));
    setLoanEligibilityMonths(String(settings.loan_eligibility_months ?? 4));
    setLoanCooldownMonths(String(settings.loan_cooldown_months ?? 3));
    setReminderTemplate(resolveReminderTemplate(settings.reminder_template));
  }, [settings]);

  const buildBasicRulesPayload = () => ({
    default_minimum_contribution: Math.max(1, Number(minContribution) || 200),
    payment_deadline_text: deadlineText.trim() || '1st–10th',
    default_loan_amount: Math.max(100, Number(defaultLoanAmount) || 10000),
    default_loan_months: Math.max(1, Math.min(60, Math.round(Number(defaultLoanMonths) || 10))),
    loan_eligibility_months: Math.max(0, Math.round(Number(loanEligibilityMonths) || 0)),
    loan_cooldown_months: Math.max(0, Math.round(Number(loanCooldownMonths) || 0)),
  });

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await updateSettings({
        organisation_name: orgName.trim(),
        subtitle: subtitle.trim(),
        ...buildBasicRulesPayload(),
        reminder_template: reminderTemplate,
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleConfirmBasicRules = async () => {
    setSavingRules(true);
    try {
      const ok = await updateSettings(buildBasicRulesPayload());
      if (ok) setConfirmingRules(false);
    } finally {
      setSavingRules(false);
    }
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'logo' | 'banner'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadBrandingImage(file, kind);
    if (url) {
      await updateSettings(kind === 'logo' ? { logo_url: url } : { banner_url: url });
    }
  };

  const handleSaveOrganiser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOrg(true);
    try {
      const ok = await addOrUpdateOrganiser({
        id: editingOrg?.id,
        full_name: newOrgName,
        email: newOrgEmail,
        mobile_number: newOrgMobile,
        role: newOrgRole,
        is_active: newOrgActive,
      });
      if (ok) {
        setEditingOrg(null);
        setNewOrgName('');
        setNewOrgEmail('');
        setNewOrgMobile('');
        setNewOrgRole('organiser');
        setNewOrgActive(true);
      }
    } finally {
      setSavingOrg(false);
    }
  };

  const startEditOrganiser = (org: Organiser) => {
    setEditingOrg(org);
    setNewOrgName(org.full_name);
    setNewOrgEmail(org.email);
    setNewOrgMobile(org.mobile_number ?? '');
    setNewOrgRole(org.role);
    setNewOrgActive(org.is_active);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Settings & Administration</h1>
          <p className="text-xs text-slate-500">
            Organisation branding, roles, month closing, backup & immutable audit logs
          </p>
        </div>

        <div className="flex items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => navigate('/admin/members-portal')}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs"
          >
            <Smartphone className="w-4 h-4" />
            Members Portal
          </button>

          <button
            type="button"
            onClick={toggleDarkMode}
            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center"
            title={darkMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
            aria-label={darkMode ? 'Switch to Day Mode' : 'Switch to Night Mode'}
          >
            {darkMode ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-600" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void signOut()}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-red-600 text-xs font-bold hover:bg-red-50 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Current Admin / Organiser Profile Card */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-blue-100 text-blue-700 font-extrabold flex items-center justify-center text-base">
            {currentOrganiser?.full_name.slice(0, 1).toUpperCase() ?? 'A'}
          </div>
          <div>
            <div className="font-bold text-slate-900 text-sm sm:text-base">
              {currentOrganiser?.full_name}
            </div>
            <div className="text-xs text-slate-500">{currentOrganiser?.email}</div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold uppercase">
          <ShieldCheck className="w-4 h-4" />
          {currentOrganiser?.role.replace('_', ' ')}
        </span>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200/80">
        {[
          {
            id: 'organisers' as const,
            label: 'Admins & Team',
            icon: Users,
            badgeCount: canEdit ? pendingRegistrations.length : 0,
          },
          { id: 'preferences' as const, label: 'App Preferences', icon: SlidersHorizontal, badgeCount: 0 },
          { id: 'periods' as const, label: 'Months Lock', icon: Lock, badgeCount: 0 },
          { id: 'org' as const, label: 'Profile & Config', icon: Building2, badgeCount: 0 },
          { id: 'backup' as const, label: 'Backup & Export', icon: DatabaseBackup, badgeCount: 0 },
          { id: 'logs' as const, label: `Audit Logs (${activityLogs.length})`, icon: ClipboardList, badgeCount: 0 },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                section === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
              {tab.badgeCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold tabular-nums">
                  {tab.badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {section === 'preferences' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-6 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                <Coins className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">App Preferences</h2>
                <p className="text-xs text-slate-500">
                  Enable or hide optional community features &amp; data reset tools
                </p>
              </div>
            </div>
            {!canEdit && (
              <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full shrink-0">
                Viewers read-only
              </span>
            )}
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-bold text-slate-900">
                Interest-Free Loan Management
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Show Add Loan in Members, Loan Record in Payments, and separate Loan stats in Dashboard, Daily Report &amp; Status generator.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={loanManagementEnabled}
              aria-label="Toggle Interest-Free Loan Management"
              disabled={!canEdit}
              onClick={() => void setLoanManagementEnabled(!loanManagementEnabled)}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out disabled:opacity-50 disabled:cursor-not-allowed ${
                loanManagementEnabled ? 'bg-amber-500' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                  loanManagementEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <DataResetSection />
        </div>
      )}

      {section === 'org' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveSettings}
            className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-6 space-y-4 shadow-2xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">Organisation Configuration</h2>
              {!isSuperAdmin && (
                <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full">
                  Super Admin only
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Organisation Name
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 disabled:bg-slate-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Subtitle</label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 disabled:bg-slate-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Minimum Monthly Contribution (₹)
                </label>
                <input
                  type="number"
                  min="1"
                  disabled={!isSuperAdmin}
                  value={minContribution}
                  onChange={(e) => setMinContribution(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 disabled:bg-slate-50 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Payment Deadline Window
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  value={deadlineText}
                  onChange={(e) => setDeadlineText(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 disabled:bg-slate-50 text-sm"
                />
              </div>
            </div>

            {/* Committee Basic Rules (Forward-Only) */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-900">
                  <Coins className="w-4 h-4 text-amber-700" />
                  Committee Basic Rules (Loan &amp; Repayment Defaults)
                </div>
                <span className="text-[11px] font-bold text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full tabular-nums">
                  Monthly Installment: ₹
                  {Math.ceil(
                    Math.max(100, Number(defaultLoanAmount) || 10000) /
                      Math.max(1, Math.round(Number(defaultLoanMonths) || 10))
                  ).toLocaleString('en-IN')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Default Loan Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="100"
                    step="100"
                    disabled={!isSuperAdmin}
                    value={defaultLoanAmount}
                    onChange={(e) => setDefaultLoanAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white disabled:bg-slate-50 text-sm font-bold tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Repayment Period (Months)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    step="1"
                    disabled={!isSuperAdmin}
                    value={defaultLoanMonths}
                    onChange={(e) => setDefaultLoanMonths(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white disabled:bg-slate-50 text-sm font-bold tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Loan Eligibility Tenure (Months)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    step="1"
                    disabled={!isSuperAdmin}
                    value={loanEligibilityMonths}
                    onChange={(e) => setLoanEligibilityMonths(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white disabled:bg-slate-50 text-sm font-bold tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Wait After Loan Paid (Months)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="36"
                    step="1"
                    disabled={!isSuperAdmin}
                    value={loanCooldownMonths}
                    onChange={(e) => setLoanCooldownMonths(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white disabled:bg-slate-50 text-sm font-bold tabular-nums"
                  />
                </div>
              </div>

              <p className="text-[11px] text-amber-900/90 leading-relaxed">
                <strong>Effective from today forward:</strong> Changing minimal contribution or loan rules applies automatically to current &amp; upcoming months and new loans going forward. Past months&apos; dues, previous payments, and already-issued loans remain unchanged.
              </p>

              {isSuperAdmin && (
                <div className="pt-1 flex flex-wrap items-center justify-end gap-2">
                  {confirmingRules ? (
                    <div className="w-full sm:w-auto flex flex-wrap items-center justify-between sm:justify-end gap-2 p-2.5 rounded-xl bg-white border border-amber-300">
                      <span className="text-xs font-bold text-amber-950">
                        Confirm new rules from today forward?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingRules}
                          onClick={() => setConfirmingRules(false)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingRules}
                          onClick={() => void handleConfirmBasicRules()}
                          className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {savingRules ? 'Confirming...' : 'Yes, Confirm Rules'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingRules(true)}
                      className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-2xs"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Confirm Basic Rules
                    </button>
                  )}
                </div>
              )}
            </div>

            {isSuperAdmin && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center justify-between gap-2 p-3 rounded-2xl border border-slate-200 bg-slate-50 cursor-pointer hover:bg-slate-100">
                  <div>
                    <div className="text-xs font-bold text-slate-800">Organisation Logo</div>
                    <div className="text-[11px] text-slate-500">Upload square PNG/JPG</div>
                  </div>
                  <Upload className="w-4 h-4 text-blue-600" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleImageUpload(e, 'logo')}
                    className="hidden"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 p-3 rounded-2xl border border-slate-200 bg-slate-50 cursor-pointer hover:bg-slate-100">
                  <div>
                    <div className="text-xs font-bold text-slate-800">Dashboard Banner</div>
                    <div className="text-[11px] text-slate-500">Upload wide banner image</div>
                  </div>
                  <Upload className="w-4 h-4 text-blue-600" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleImageUpload(e, 'banner')}
                    className="hidden"
                  />
                </label>
              </div>
            )}

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-600">
                  WhatsApp Reminder Message Template (Malayalam / English)
                </label>
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => setReminderTemplate(DEFAULT_REMINDER_TEMPLATE)}
                    className="text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    Use Default Malayalam Template
                  </button>
                )}
              </div>
              <textarea
                rows={9}
                disabled={!isSuperAdmin}
                value={reminderTemplate}
                onChange={(e) => setReminderTemplate(e.target.value)}
                className="w-full p-3.5 rounded-2xl border border-slate-200 disabled:bg-slate-50 text-xs sm:text-sm font-sans leading-relaxed"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Placeholders: <code>{'{{serial_number}}'}</code>, <code>{'{{member_name}}'}</code>,{' '}
                <code>{'{{today_date}}'}</code>, <code>{'{{month_label}}'}</code>,{' '}
                <code>{'{{minimum_amount}}'}</code>, <code>{'{{balance_note}}'}</code>,{' '}
                <code>{'{{deadline}}'}</code>, <code>{'{{loan_note}}'}</code>,{' '}
                <code>{'{{loan_month}}'}</code>, <code>{'{{loan_due}}'}</code>
              </p>
              <p className="text-[11px] text-amber-700 mt-0.5">
                Note: When Loan Management is enabled, pending loan installments (e.g.{' '}
                <code>7-ാം മാസത്തെ വായ്പ തിരിച്ചടവ്</code>) are automatically added for loan members even without editing this template.
              </p>
            </div>

            {isSuperAdmin && (
              <button
                type="submit"
                disabled={savingSettings}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold"
              >
                {savingSettings ? 'Saving...' : 'Save Settings'}
              </button>
            )}
          </form>
        </div>
      )}

      {section === 'backup' && (
        <div className="space-y-4">
          {/* Excel Export Center */}
          <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-6 space-y-5 shadow-2xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Excel Data Export</h3>
                  <p className="text-xs text-slate-500">
                    Export payment records, loan records, combined ledger, and members list as Excel (.xlsx)
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                  {members.length} Members
                </span>
                <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
                  {payments.length} Payments
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800">
                  {memberLoans.length} Loans • {loanPayments.length} Repayments
                </span>
              </div>
            </div>

            {/* Combined / Together Exports */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                <Layers className="w-4 h-4" />
                Combined Excel (Together)
              </div>
              <p className="text-xs text-slate-600">
                Includes a unified <strong>Combined Ledger</strong> sheet plus separate tabs for every dataset inside one Excel workbook.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    exportAllDataTogetherToExcel({
                      members,
                      monthlyPeriods,
                      payments,
                      memberLoans,
                      loanPayments,
                    });
                    showToast('success', 'Exported complete Excel workbook (Payments + Loans + Members).');
                  }}
                  className="w-full px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  All Data Excel (Payments + Loans + Members)
                </button>

                <button
                  type="button"
                  onClick={() => {
                    exportPaymentsAndLoansTogetherToExcel({
                      members,
                      monthlyPeriods,
                      payments,
                      memberLoans,
                      loanPayments,
                    });
                    showToast('success', 'Exported Payments & Loans together Excel.');
                  }}
                  className="w-full px-4 py-3 rounded-xl bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  Payments + Loan Records Together
                </button>
              </div>
            </div>

            {/* Separate Excel Exports */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Separate Excel Exports
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    exportAllPaymentRecordsToExcel({
                      members,
                      monthlyPeriods,
                      payments,
                      memberLoans,
                      loanPayments,
                    });
                    showToast('success', 'Exported Subscription Payment Records Excel.');
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  Payment Records Excel
                </button>

                <button
                  type="button"
                  onClick={() => {
                    exportAllLoanRecordsToExcel({
                      members,
                      monthlyPeriods,
                      payments,
                      memberLoans,
                      loanPayments,
                    });
                    showToast('success', 'Exported Loan Records Excel.');
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Coins className="w-4 h-4 shrink-0" />
                  Loan Records Excel
                </button>

                <button
                  type="button"
                  onClick={() => {
                    exportMembersToExcel(members);
                    showToast('success', 'Exported Members List Excel.');
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Users className="w-4 h-4 shrink-0" />
                  Members List Excel
                </button>
              </div>
            </div>
          </div>

          {/* Full JSON Database Snapshot */}
          <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <DatabaseBackup className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Full JSON Database Backup</h3>
                <p className="text-xs text-slate-500">
                  Complete raw backup including settings, members, payments, loans, periods &amp; logs
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                exportFullBackupJSON({
                  settings,
                  members,
                  monthlyPeriods,
                  payments,
                  memberLoans,
                  loanPayments,
                  activityLogs,
                  reminderLogs,
                });
                showToast('success', 'Downloaded complete JSON backup.');
              }}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
            >
              Download Full JSON Backup
            </button>
          </div>
        </div>
      )}

      {section === 'organisers' && (
        <div className="space-y-4">
          {/* Pending Registration Requests (Organiser & Super Admin Approval) */}
          {canEdit && (
            <div className="bg-white rounded-3xl border border-amber-200 overflow-hidden shadow-2xs">
              <div className="px-4 py-3 border-b border-amber-100 bg-amber-50/70 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-amber-950">
                  <UserCheck className="w-4 h-4 text-amber-700" />
                  Pending Registration Approvals ({pendingRegistrations.length})
                </div>
                <span className="text-[11px] font-semibold text-amber-800">
                  Organisers &amp; Super Admin
                </span>
              </div>

              {pendingRegistrations.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">
                  No pending self-registration requests right now. New sign-ups will appear here for approval before they can log in.
                </div>
              ) : (
                <div className="divide-y divide-amber-100">
                  {pendingRegistrations.map((org) => {
                    const selectedRole = approvalRoles[org.id] ?? 'organiser';
                    const isBusy = reviewingId === org.id;
                    return (
                      <div
                        key={org.id}
                        className="p-4 flex flex-wrap items-center justify-between gap-3 bg-amber-50/20"
                      >
                        <div>
                          <div className="font-bold text-sm text-slate-900">{org.full_name}</div>
                          <div className="text-xs text-slate-500">
                            {org.email} • Requested {formatDateTime(org.created_at)}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={selectedRole}
                            disabled={isBusy}
                            onChange={(e) =>
                              setApprovalRoles((prev) => ({
                                ...prev,
                                [org.id]: e.target.value as OrganiserRole,
                              }))
                            }
                            aria-label={`Select role for ${org.full_name}`}
                            className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800"
                          >
                            <option value="organiser">Organiser</option>
                            <option value="viewer">Viewer</option>
                            {isSuperAdmin && <option value="super_admin">Super Admin</option>}
                          </select>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReviewRequest(org, 'approved')}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReviewRequest(org, 'rejected')}
                            className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                          {isSuperAdmin && org.role !== 'super_admin' && (
                            confirmDeleteOrgId === org.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingOrgId === org.id}
                                  onClick={() => void handleDeleteOrganiser(org)}
                                  className="px-2.5 py-1.5 rounded-xl bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white text-xs font-bold"
                                >
                                  {deletingOrgId === org.id ? 'Deleting...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingOrgId === org.id}
                                  onClick={() => setConfirmDeleteOrgId(null)}
                                  className="px-2 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteOrgId(org.id)}
                                title={`Delete ${org.full_name}`}
                                aria-label={`Delete ${org.full_name}`}
                                className="p-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
            <div className="px-4 py-3 border-b border-slate-100 text-sm font-extrabold text-slate-900">
              Committee Team ({approvedTeam.length})
            </div>
            <div className="divide-y divide-slate-100">
              {approvedTeam.map((org) => (
                <div
                  key={org.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-sm text-slate-900">{org.full_name}</div>
                    <div className="text-xs text-slate-500">
                      {org.email} {org.mobile_number ? `• ${org.mobile_number}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold uppercase">
                      {org.role.replace('_', ' ')}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        org.is_active
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {org.is_active ? 'Active' : 'Disabled'}
                    </span>
                    {isSuperAdmin && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditOrganiser(org)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                        >
                          Edit
                        </button>
                        {org.id !== currentOrganiser?.id && org.role !== 'super_admin' && (
                          confirmDeleteOrgId === org.id ? (
                            <>
                              <button
                                type="button"
                                disabled={deletingOrgId === org.id}
                                onClick={() => void handleDeleteOrganiser(org)}
                                className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold"
                              >
                                {deletingOrgId === org.id ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                disabled={deletingOrgId === org.id}
                                onClick={() => setConfirmDeleteOrgId(null)}
                                className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteOrgId(org.id)}
                              title={`Delete ${org.full_name}`}
                              aria-label={`Delete ${org.full_name}`}
                              className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {canEdit && rejectedRegistrations.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
              <div className="px-4 py-2.5 border-b border-slate-100 text-xs font-extrabold text-slate-600">
                Rejected Registrations ({rejectedRegistrations.length})
              </div>
              <div className="divide-y divide-slate-100">
                {rejectedRegistrations.map((org) => (
                  <div
                    key={org.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-800">{org.full_name}</span>
                      <span className="text-slate-500 ml-2">{org.email}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-bold text-[11px]">
                        Rejected
                      </span>
                      {isSuperAdmin && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditOrganiser(org)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                          >
                            Edit
                          </button>
                          {org.id !== currentOrganiser?.id && org.role !== 'super_admin' && (
                            confirmDeleteOrgId === org.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={deletingOrgId === org.id}
                                  onClick={() => void handleDeleteOrganiser(org)}
                                  className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold"
                                >
                                  {deletingOrgId === org.id ? 'Deleting...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingOrgId === org.id}
                                  onClick={() => setConfirmDeleteOrgId(null)}
                                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteOrgId(org.id)}
                                title={`Delete ${org.full_name}`}
                                aria-label={`Delete ${org.full_name}`}
                                className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 font-semibold inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isSuperAdmin && (
            <form
              onSubmit={handleSaveOrganiser}
              className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-5 space-y-3 shadow-2xs"
            >
              <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-blue-600" />
                {editingOrg ? `Edit Organiser: ${editingOrg.full_name}` : 'Pre-register / Add Organiser'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  placeholder="Full Name"
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  type="email"
                  required
                  value={newOrgEmail}
                  onChange={(e) => setNewOrgEmail(e.target.value)}
                  placeholder="Email Address"
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  type="tel"
                  value={newOrgMobile}
                  onChange={(e) => setNewOrgMobile(e.target.value)}
                  placeholder="Mobile (Optional)"
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <select
                  value={newOrgRole}
                  onChange={(e) => setNewOrgRole(e.target.value as OrganiserRole)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white font-semibold"
                >
                  <option value="organiser">Organiser</option>
                  <option value="super_admin">Super Admin</option>
                  <option value="viewer">Viewer (Read-only)</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={newOrgActive}
                    onChange={(e) => setNewOrgActive(e.target.checked)}
                    className="w-4 h-4 accent-blue-600"
                  />
                  Active Account
                </label>

                <div className="flex gap-2">
                  {editingOrg && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingOrg(null);
                        setNewOrgName('');
                        setNewOrgEmail('');
                        setNewOrgMobile('');
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingOrg}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                  >
                    {savingOrg ? 'Saving...' : editingOrg ? 'Update Organiser' : 'Save Organiser'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {section === 'periods' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
          <div className="px-4 py-3.5 border-b border-slate-100">
            <h2 className="text-sm font-extrabold text-slate-900">Month Closing & Locking</h2>
            <p className="text-xs text-slate-500">
              Closing a month locks financial records against further edits or new transactions.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {monthlyPeriods.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                No monthly periods created yet.
              </div>
            ) : (
              [...monthlyPeriods].reverse().map((period) => (
                <div
                  key={period.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      {getMonthLabel(period.year, period.month)}
                    </div>
                    <div className="text-xs text-slate-500">
                      Min contribution: ₹{period.minimum_amount}
                      {period.closed_at ? ` • Closed ${formatDateTime(period.closed_at)}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        period.status === 'closed'
                          ? 'bg-slate-200 text-slate-800'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {period.status.toUpperCase()}
                    </span>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          void setPeriodStatus(
                            period.id,
                            period.status === 'closed' ? 'open' : 'closed'
                          )
                        }
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 ${
                          period.status === 'closed'
                            ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        {period.status === 'closed' ? (
                          <>
                            <Unlock className="w-3.5 h-3.5" /> Reopen
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" /> Close Month
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section === 'logs' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
          <div className="px-4 py-3.5 border-b border-slate-100">
            <h2 className="text-sm font-extrabold text-slate-900">
              Activity & Audit Logs (Latest 250)
            </h2>
            <p className="text-xs text-slate-500">
              Records who added, edited, verified, or reversed each transaction or member.
            </p>
          </div>
          {activityLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No activity recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[32rem] overflow-y-auto">
              {activityLogs.map((log) => (
                <div key={log.id} className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs sm:text-sm font-semibold text-slate-900">
                      {log.summary}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      By <strong>{log.actor_name}</strong> ({log.actor_role ?? 'team'}) •{' '}
                      <span className="uppercase">{log.action.replaceAll('_', ' ')}</span>
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {formatDateTime(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
