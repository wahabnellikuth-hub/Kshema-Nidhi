import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Organiser, OrganiserRole } from '../../types/database';
import { formatDateTime } from '../../utils/formatters';
import { exportFullBackupJSON, exportMembersToExcel } from '../../utils/exports';
import { getMonthLabel } from '../../utils/periods';
import { DEFAULT_REMINDER_TEMPLATE, resolveReminderTemplate } from '../../utils/whatsapp';
import { DataResetSection } from './DataResetSection';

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
    activityLogs,
    reminderLogs,
    updateSettings,
    uploadBrandingImage,
    addOrUpdateOrganiser,
    setPeriodStatus,
    signOut,
  } = useApp();

  const [section, setSection] = useState<'org' | 'organisers' | 'periods' | 'logs'>('organisers');

  // Organisation settings form
  const [orgName, setOrgName] = useState(settings.organisation_name);
  const [subtitle, setSubtitle] = useState(settings.subtitle);
  const [minContribution, setMinContribution] = useState(
    String(settings.default_minimum_contribution)
  );
  const [deadlineText, setDeadlineText] = useState(settings.payment_deadline_text);
  const [reminderTemplate, setReminderTemplate] = useState(() =>
    resolveReminderTemplate(settings.reminder_template)
  );
  const [savingSettings, setSavingSettings] = useState(false);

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
    setReminderTemplate(resolveReminderTemplate(settings.reminder_template));
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await updateSettings({
        organisation_name: orgName.trim(),
        subtitle: subtitle.trim(),
        default_minimum_contribution: Math.max(1, Number(minContribution) || 200),
        payment_deadline_text: deadlineText.trim() || '1st–10th',
        reminder_template: reminderTemplate,
      });
    } finally {
      setSavingSettings(false);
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

        <button
          type="button"
          onClick={() => void signOut()}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-red-600 text-xs font-bold hover:bg-red-50 inline-flex items-center gap-1.5 self-start"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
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
          { id: 'organisers', label: 'Organisers', icon: Users },
          { id: 'org', label: 'Organisation & Backup', icon: Building2 },
          { id: 'periods', label: 'Month Closing', icon: Lock },
          { id: 'logs', label: `Audit Logs (${activityLogs.length})`, icon: ClipboardList },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id as typeof section)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                section === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {section === 'org' && (
        <div className="space-y-4">
          {/* App Preferences */}
          <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-6 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                  <Coins className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">App Preferences</h2>
                  <p className="text-xs text-slate-500">
                    Enable or hide optional community features across the website
                  </p>
                </div>
              </div>
              {!isSuperAdmin && (
                <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full shrink-0">
                  Super Admin only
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
                disabled={!isSuperAdmin}
                onClick={() =>
                  void updateSettings({ loan_management_enabled: !loanManagementEnabled })
                }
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

          {/* Data Backup / Export */}
          <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <DatabaseBackup className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Data Backup & Export</h3>
                <p className="text-xs text-slate-500">
                  Download complete database snapshot (JSON) or member directory (Excel)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => exportMembersToExcel(members)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
              >
                Export Members Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  exportFullBackupJSON({
                    settings,
                    members,
                    monthlyPeriods,
                    payments,
                    activityLogs,
                    reminderLogs,
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                Download Full JSON Backup
              </button>
            </div>
          </div>
        </div>
      )}

      {section === 'organisers' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
            <div className="px-4 py-3 border-b border-slate-100 text-sm font-extrabold text-slate-900">
              Committee Team ({organisers.length})
            </div>
            <div className="divide-y divide-slate-100">
              {organisers.map((org) => (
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
                      <button
                        type="button"
                        onClick={() => startEditOrganiser(org)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                      >
                        Edit
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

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
