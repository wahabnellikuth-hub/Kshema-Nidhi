import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  CalendarRange,
  Check,
  Copy,
  ExternalLink,
  FileText,
  KeyRound,
  MessageCircle,
  QrCode,
  Search,
  Send,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../lib/supabase';
import type { MemberNotification } from '../../types/database';
import { isCountedPayment, isPreviousPaymentAdjustment } from '../../utils/calculations';
import { compareSerialNumbers, formatDateTime, formatINR, normalizeMobileNumber } from '../../utils/formatters';
import { getMonthLabel, getPeriodKey, listPeriodsFromStart } from '../../utils/periods';

export const DEFAULT_PORTAL_SCREENSHOT_TEMPLATE = `അസ്സലാമു അലൈക്കും,
{{month_label}} മാസത്തെ ക്ഷേമനിധി വരിസംഖ്യ അടച്ചിട്ടുണ്ട്.

സീരിയൽ നമ്പർ: #{{serial_number}}
പേര്: {{member_name}}

പരിശോധനയ്ക്കായി പേയ്‌മെന്റ് സ്ക്രീൻഷോട്ട് ഇതോടൊപ്പം അയക്കുന്നു.`;

export const DEFAULT_PORTAL_LOAN_APPLY_TEMPLATE = `അസ്സലാമു അലൈക്കും,
ക്ഷേമനിധി പലിശരഹിത വായ്പയ്ക്ക് അപേക്ഷിക്കാൻ ആഗ്രഹിക്കുന്നു.

സീരിയൽ നമ്പർ: #{{serial_number}}
പേര്: {{member_name}}
മൊബൈൽ: {{mobile_number}}`;

export const DEFAULT_PORTAL_LOAN_RULES_TEMPLATE = `• പലിശരഹിത വായ്പാ തുക: ₹10,000
• തിരിച്ചടവ് കാലാവധി: 10 മാസത്തെ തവണകൾ (മാസം ₹1,000 വീതം)
• വായ്പയ്ക്ക് അപേക്ഷിക്കാൻ കുറഞ്ഞത് 4 മാസം സജീവ അംഗത്വം ഉണ്ടായിരിക്കണം.
• മുൻപെടുത്ത വായ്പ പൂർണ്ണമായി തിരിച്ചടച്ചതിന് ശേഷം 3 മാസത്തെ ഇടവേള ആവശ്യമാണ്.
• വായ്പ ലഭിക്കുന്നതിന് മാസവരിസംഖ്യ കൃത്യമായി അടച്ചിരിക്കണം.`;

export function MembersPortalAdminPage() {
  const navigate = useNavigate();
  const {
    settings,
    members,
    payments,
    monthlyPeriods,
    previousPaymentAdjustmentEnabled,
    currentOrganiser,
    canEdit,
    updateMemberPortalSettings,
    setPreviousPaymentAdjustmentEnabled,
    savePreviousPaymentAdjustments,
    uploadBrandingImage,
    resetMemberPortalPassword,
    showToast,
  } = useApp();

  const [qrUrl, setQrUrl] = useState(settings.member_portal_qr_url ?? '');
  const [upiId, setUpiId] = useState(settings.member_portal_upi_id ?? '');
  const [payeeName, setPayeeName] = useState(settings.member_portal_payee_name ?? '');
  const [paymentNote, setPaymentNote] = useState(settings.member_portal_payment_note ?? '');
  const [whatsapp, setWhatsapp] = useState(settings.member_portal_whatsapp ?? '');
  const [loanRules, setLoanRules] = useState(settings.member_portal_loan_rules ?? '');
  const [screenshotTemplate, setScreenshotTemplate] = useState(
    settings.member_portal_screenshot_template ?? DEFAULT_PORTAL_SCREENSHOT_TEMPLATE
  );
  const [loanApplyTemplate, setLoanApplyTemplate] = useState(
    settings.member_portal_loan_apply_template ?? DEFAULT_PORTAL_LOAN_APPLY_TEMPLATE
  );
  const [uploadingQr, setUploadingQr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingTemplates, setSavingTemplates] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [search, setSearch] = useState('');
  const [resettingPhone, setResettingPhone] = useState<string | null>(null);

  // Previous Payment System state
  const [togglingPrevSystem, setTogglingPrevSystem] = useState(false);
  const [prevMemberSearch, setPrevMemberSearch] = useState('');
  const [selectedPrevMemberId, setSelectedPrevMemberId] = useState('');
  const [selectedPrevPeriodKeys, setSelectedPrevPeriodKeys] = useState<string[]>([]);
  const [prevBulkAmount, setPrevBulkAmount] = useState(
    String(settings.default_minimum_contribution || 200)
  );
  const [savingPrevAdjustments, setSavingPrevAdjustments] = useState(false);

  const sortedMembers = useMemo(
    () => [...members].sort((a, b) => compareSerialNumbers(a.serial_number, b.serial_number)),
    [members]
  );

  const filteredPrevMembers = useMemo(() => {
    const q = prevMemberSearch.trim().toLowerCase();
    if (!q) return sortedMembers;
    return sortedMembers.filter(
      (m) =>
        m.full_name.toLowerCase().includes(q) ||
        m.serial_number.toLowerCase().includes(q) ||
        m.mobile_number.toLowerCase().includes(q)
    );
  }, [prevMemberSearch, sortedMembers]);

  const selectedPrevMember = useMemo(
    () => members.find((m) => m.id === selectedPrevMemberId) ?? null,
    [members, selectedPrevMemberId]
  );

  const prevMemberMonths = useMemo(() => {
    if (!selectedPrevMember) return [];
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;

    let joinPeriodKey = '2026-01';
    if (selectedPrevMember.registration_date) {
      const reg = new Date(selectedPrevMember.registration_date);
      if (!Number.isNaN(reg.getTime())) {
        joinPeriodKey = getPeriodKey(reg.getFullYear(), reg.getMonth() + 1);
      }
    }

    const periodByKey = new Map(monthlyPeriods.map((p) => [p.period_key, p]));
    return listPeriodsFromStart(curYear, curMonth)
      .filter((entry) => entry.key >= joinPeriodKey)
      .map((entry) => {
        const period = periodByKey.get(entry.key);
        const monthPayments = period
          ? payments.filter(
              (p) =>
                p.member_id === selectedPrevMember.id &&
                p.monthly_period_id === period.id &&
                isCountedPayment(p)
            )
          : [];
        const paid = monthPayments.reduce((sum, p) => sum + Number(p.amount), 0);
        const hasAdjustment = monthPayments.some((p) => isPreviousPaymentAdjustment(p));
        return {
          key: entry.key,
          year: entry.year,
          month: entry.month,
          label: getMonthLabel(entry.year, entry.month),
          paid,
          hasAdjustment,
          isClosed: period?.status === 'closed',
        };
      });
  }, [monthlyPeriods, payments, selectedPrevMember]);

  useEffect(() => {
    setSelectedPrevPeriodKeys([]);
  }, [selectedPrevMemberId]);

  const handleTogglePrevSystem = async () => {
    if (!canEdit) return;
    setTogglingPrevSystem(true);
    try {
      await setPreviousPaymentAdjustmentEnabled(!previousPaymentAdjustmentEnabled);
    } finally {
      setTogglingPrevSystem(false);
    }
  };

  const handleApplyPrevBulk = async () => {
    if (!selectedPrevMember) return;
    const numericAmt = Number(prevBulkAmount);
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
      showToast('error', 'Enter a valid amount greater than ₹0.');
      return;
    }
    const entries = prevMemberMonths
      .filter((m) => selectedPrevPeriodKeys.includes(m.key) && !m.isClosed)
      .map((m) => ({
        year: m.year,
        month: m.month,
        amount: numericAmt,
      }));
    if (entries.length === 0) {
      showToast('error', 'Select at least one open month to update.');
      return;
    }
    setSavingPrevAdjustments(true);
    try {
      const ok = await savePreviousPaymentAdjustments({
        member_id: selectedPrevMember.id,
        entries,
      });
      if (ok) {
        setSelectedPrevPeriodKeys([]);
      }
    } finally {
      setSavingPrevAdjustments(false);
    }
  };

  // Member Notifications state
  const [notifications, setNotifications] = useState<MemberNotification[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifMissingTable, setNotifMissingTable] = useState(false);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [sendingNotif, setSendingNotif] = useState(false);
  const [deletingNotifId, setDeletingNotifId] = useState<string | null>(null);
  const [rulesExpanded, setRulesExpanded] = useState(false);
  const [notificationsExpanded, setNotificationsExpanded] = useState(false);

  const loadNotifications = async () => {
    if (!supabase) return;
    setNotifLoading(true);
    try {
      const { data, error } = await supabase
        .from('member_notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) {
        if (error.code === '42P01' || error.message.includes('does not exist')) {
          setNotifMissingTable(true);
          return;
        }
        showToast('error', `Could not load notifications: ${error.message}`);
        return;
      }
      setNotifMissingTable(false);
      setNotifications((data ?? []) as MemberNotification[]);
    } finally {
      setNotifLoading(false);
    }
  };

  useEffect(() => {
    void loadNotifications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !canEdit || !currentOrganiser) return;
    if (!notifTitle.trim() || !notifMessage.trim()) {
      showToast('error', 'Please enter both a title and a message.');
      return;
    }
    setSendingNotif(true);
    try {
      const { error } = await supabase.from('member_notifications').insert({
        title: notifTitle.trim(),
        message: notifMessage.trim(),
        created_by: currentOrganiser.id,
        created_by_name: currentOrganiser.full_name,
      });
      if (error) {
        showToast(
          'error',
          error.code === '42P01'
            ? 'Run updated supabase/member_portal.sql in Supabase SQL Editor first.'
            : error.message
        );
        return;
      }
      setNotifTitle('');
      setNotifMessage('');
      showToast('success', 'Notification sent to all members.');
      await loadNotifications();
    } finally {
      setSendingNotif(false);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    if (!supabase || !canEdit) return;
    setDeletingNotifId(id);
    try {
      const { error } = await supabase.from('member_notifications').delete().eq('id', id);
      if (error) {
        showToast('error', error.message);
        return;
      }
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      showToast('info', 'Notification deleted.');
    } finally {
      setDeletingNotifId(null);
    }
  };

  useEffect(() => {
    setQrUrl(settings.member_portal_qr_url ?? '');
    setUpiId(settings.member_portal_upi_id ?? '');
    setPayeeName(settings.member_portal_payee_name ?? '');
    setPaymentNote(settings.member_portal_payment_note ?? '');
    setWhatsapp(settings.member_portal_whatsapp ?? '');
    setLoanRules(settings.member_portal_loan_rules ?? '');
    setScreenshotTemplate(
      settings.member_portal_screenshot_template ?? DEFAULT_PORTAL_SCREENSHOT_TEMPLATE
    );
    setLoanApplyTemplate(
      settings.member_portal_loan_apply_template ?? DEFAULT_PORTAL_LOAN_APPLY_TEMPLATE
    );
  }, [
    settings.member_portal_qr_url,
    settings.member_portal_upi_id,
    settings.member_portal_payee_name,
    settings.member_portal_payment_note,
    settings.member_portal_whatsapp,
    settings.member_portal_loan_rules,
    settings.member_portal_screenshot_template,
    settings.member_portal_loan_apply_template,
  ]);

  const portalLink =
    typeof window !== 'undefined' ? `${window.location.origin}/` : '/';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(portalLink);
      setCopiedLink(true);
      showToast('success', 'Member Portal link copied.');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      showToast('error', 'Could not copy link.');
    }
  };

  const buildSettingsPayload = (overrideQr?: string | null) => ({
    member_portal_qr_url:
      overrideQr !== undefined ? overrideQr : qrUrl.trim() || null,
    member_portal_upi_id: upiId.trim() || null,
    member_portal_payee_name: payeeName.trim() || null,
    member_portal_payment_note: paymentNote.trim() || null,
    member_portal_whatsapp: whatsapp.trim() ? normalizeMobileNumber(whatsapp) : null,
    member_portal_loan_rules: loanRules.trim() || null,
    member_portal_screenshot_template: screenshotTemplate.trim() || null,
    member_portal_loan_apply_template: loanApplyTemplate.trim() || null,
  });

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingQr(true);
    try {
      const url = await uploadBrandingImage(file, 'qr');
      if (url) {
        setQrUrl(url);
        await updateMemberPortalSettings(buildSettingsPayload(url));
      }
    } finally {
      setUploadingQr(false);
    }
  };

  const handleSavePortalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateMemberPortalSettings(buildSettingsPayload());
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRulesAndTemplates = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTemplates(true);
    try {
      await updateMemberPortalSettings(buildSettingsPayload());
    } finally {
      setSavingTemplates(false);
    }
  };

  const phoneGroups = useMemo(() => {
    const map = new Map<string, { phone: string; names: string[]; serials: string[] }>();
    for (const m of members) {
      const phone = normalizeMobileNumber(m.mobile_number);
      if (phone.length < 10) continue;
      const existing = map.get(phone);
      if (existing) {
        existing.names.push(m.full_name);
        existing.serials.push(m.serial_number);
      } else {
        map.set(phone, { phone, names: [m.full_name], serials: [m.serial_number] });
      }
    }
    const q = search.trim().toLowerCase();
    const list = [...map.values()].sort((a, b) => a.names[0].localeCompare(b.names[0]));
    if (!q) return list;
    return list.filter(
      (g) =>
        g.phone.includes(q) ||
        g.names.some((n) => n.toLowerCase().includes(q)) ||
        g.serials.some((s) => s.toLowerCase().includes(q))
    );
  }, [members, search]);

  const handleReset = async (phone: string) => {
    setResettingPhone(phone);
    try {
      await resetMemberPortalPassword(phone);
    } finally {
      setResettingPhone(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/admin/settings')}
            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
            aria-label="Back to Settings"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Members Portal</h1>
            <p className="text-xs text-slate-500">
              Manage the separate member-only page, payment QR code, UPI ID, and WhatsApp number
            </p>
          </div>
        </div>
      </div>

      {/* Shareable Member-Only Link Card */}
      <div className="bg-white rounded-3xl border border-blue-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
            Member-Only Login Link
          </div>
          <div className="text-sm font-bold text-slate-900 truncate mt-0.5">{portalLink}</div>
          <p className="text-xs text-slate-500 mt-0.5">
            Share this link with members. It contains no links or information about the admin app.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedLink ? 'Copied' : 'Copy Link'}
          </button>
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open
          </a>
        </div>
      </div>

      {/* Payment QR, UPI ID & Admin WhatsApp Form */}
      <form
        onSubmit={handleSavePortalSettings}
        className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-6 space-y-5 shadow-2xs"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Payment QR, UPI &amp; WhatsApp Settings
              </h2>
              <p className="text-xs text-slate-500">
                Shown on the Member Portal so members can pay and send screenshots for verification
              </p>
            </div>
          </div>
          {!canEdit && (
            <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full shrink-0">
              Viewers read-only
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* QR Upload & Preview */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-700">
              Committee Payment QR Code
            </label>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center justify-center gap-3">
              {qrUrl ? (
                <>
                  <img
                    src={qrUrl}
                    alt="Committee QR Code Preview"
                    className="w-44 h-44 object-contain rounded-xl bg-white p-2 border border-slate-200"
                  />
                  {canEdit && (
                    <div className="flex items-center gap-2">
                      <label className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer inline-flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingQr ? 'Uploading...' : 'Replace QR'}
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingQr}
                          onChange={(e) => void handleQrUpload(e)}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setQrUrl('');
                          void updateMemberPortalSettings(buildSettingsPayload(null));
                        }}
                        className="px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <label
                  className={`w-full py-8 rounded-xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center gap-2 text-slate-500 ${
                    canEdit ? 'cursor-pointer hover:border-blue-400 hover:text-blue-600' : 'opacity-60'
                  }`}
                >
                  <QrCode className="w-8 h-8" />
                  <span className="text-xs font-bold">
                    {uploadingQr ? 'Uploading QR Code...' : 'Upload UPI QR Code Image (PNG/JPG)'}
                  </span>
                  {canEdit && (
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingQr}
                      onChange={(e) => void handleQrUpload(e)}
                      className="hidden"
                    />
                  )}
                </label>
              )}
            </div>
          </div>

          {/* UPI ID & Admin WhatsApp */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                UPI ID
              </label>
              <div className="relative">
                <Smartphone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  disabled={!canEdit}
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="e.g. kshemanidhi@okaxis"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 disabled:bg-slate-50 text-sm"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Used for the GPay, PhonePe, Paytm, and &ldquo;Open UPI App&rdquo; buttons on the member page.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Account-Holder / Payee Name (UPI Display Name)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={payeeName}
                onChange={(e) => setPayeeName(e.target.value)}
                placeholder={settings.organisation_name}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 disabled:bg-slate-50 text-sm"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Shown as the recipient name inside UPI apps (defaults to organisation name if blank).
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                UPI Payment Description / Note
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                placeholder="Kshemanidhi #{{serial_number}} {{month_label}}"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 disabled:bg-slate-50 text-sm"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Placeholders: <code>{'{{serial_number}}'}</code>, <code>{'{{member_name}}'}</code>,{' '}
                <code>{'{{month_label}}'}</code>
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Admin WhatsApp Number
              </label>
              <div className="relative">
                <MessageCircle className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  disabled={!canEdit}
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="10-digit WhatsApp number"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 disabled:bg-slate-50 text-sm"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Members will send payment screenshots and loan inquiries to this WhatsApp number.
              </p>
            </div>

            {canEdit && (
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold"
              >
                {saving ? 'Saving...' : 'Save Portal Settings'}
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Loan Application Rules & WhatsApp Message Templates */}
      <form
        onSubmit={handleSaveRulesAndTemplates}
        className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs"
      >
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 truncate">
                Loan Application Rules &amp; WhatsApp Templates
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRulesExpanded((prev) => !prev)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors shrink-0 ${
              rulesExpanded
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
            }`}
          >
            {rulesExpanded ? 'Hide' : 'Edit Rules & Templates'}
          </button>
        </div>

        {rulesExpanded && (
          <div className="px-4 sm:px-6 pb-5 pt-3 border-t border-slate-100 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Apply for Loan — Rules Text (Malayalam / English)
              </label>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setLoanRules(DEFAULT_PORTAL_LOAN_RULES_TEMPLATE)}
                  className="text-[11px] font-bold text-blue-600 hover:underline"
                >
                  Use Default Malayalam
                </button>
              )}
            </div>
            <textarea
              rows={5}
              disabled={!canEdit}
              value={loanRules}
              onChange={(e) => setLoanRules(e.target.value)}
              placeholder="ഒഴിച്ചിട്ടാൽ സിസ്റ്റത്തിലെ വ്യവസ്ഥകൾ മലയാളത്തിൽ കാണിക്കും. സ്വന്തം വ്യവസ്ഥകൾ ചേർക്കാൻ ഇവിടെ എഴുതുക..."
              className="w-full p-3 rounded-2xl border border-slate-200 disabled:bg-slate-50 text-xs sm:text-sm font-banner-malayalam leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Payment Screenshot WhatsApp Template
                </label>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setScreenshotTemplate(DEFAULT_PORTAL_SCREENSHOT_TEMPLATE)}
                    className="text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    Use Default
                  </button>
                )}
              </div>
              <textarea
                rows={6}
                disabled={!canEdit}
                value={screenshotTemplate}
                onChange={(e) => setScreenshotTemplate(e.target.value)}
                className="w-full p-3 rounded-2xl border border-slate-200 disabled:bg-slate-50 text-xs font-banner-malayalam leading-relaxed"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Placeholders: <code>{'{{serial_number}}'}</code>, <code>{'{{member_name}}'}</code>,{' '}
                <code>{'{{month_label}}'}</code>, <code>{'{{mobile_number}}'}</code>
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Loan Application WhatsApp Template
                </label>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setLoanApplyTemplate(DEFAULT_PORTAL_LOAN_APPLY_TEMPLATE)}
                    className="text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    Use Default
                  </button>
                )}
              </div>
              <textarea
                rows={6}
                disabled={!canEdit}
                value={loanApplyTemplate}
                onChange={(e) => setLoanApplyTemplate(e.target.value)}
                className="w-full p-3 rounded-2xl border border-slate-200 disabled:bg-slate-50 text-xs font-banner-malayalam leading-relaxed"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Placeholders: <code>{'{{serial_number}}'}</code>, <code>{'{{member_name}}'}</code>,{' '}
                <code>{'{{mobile_number}}'}</code>
              </p>
            </div>
          </div>

          {canEdit && (
            <button
              type="submit"
              disabled={savingTemplates}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold"
            >
              {savingTemplates ? 'Saving...' : 'Save Rules & Templates'}
            </button>
          )}
          </div>
        )}
      </form>

      {/* Member Notifications Manager */}
      <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 truncate">
                Member Notifications ({notifications.length})
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNotificationsExpanded((prev) => !prev)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors shrink-0 ${
              notificationsExpanded
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
            }`}
          >
            {notificationsExpanded ? 'Hide' : 'Send / Manage'}
          </button>
        </div>

        {notificationsExpanded && (
          <div className="p-4 sm:p-6 border-t border-slate-100 space-y-5">
          {notifMissingTable ? (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
              Notifications table not found yet. Run the updated{' '}
              <code className="px-1 py-0.5 rounded bg-amber-100">supabase/member_portal.sql</code>{' '}
              script in your Supabase SQL Editor to enable member notifications.
            </div>
          ) : (
            <>
              {canEdit && (
                <form
                  onSubmit={handleSendNotification}
                  className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
                >
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Notification Title
                    </label>
                    <input
                      type="text"
                      required
                      value={notifTitle}
                      onChange={(e) => setNotifTitle(e.target.value)}
                      placeholder="e.g. പ്രധാന അറിയിപ്പ് / Monthly Payment Reminder"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-banner-malayalam font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Message (displayed in Anek Malayalam font)
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={notifMessage}
                      onChange={(e) => setNotifMessage(e.target.value)}
                      placeholder="അംഗങ്ങൾക്കുള്ള അറിയിപ്പ് ഇവിടെ എഴുതുക..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-banner-malayalam leading-relaxed"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={sendingNotif}
                      className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sendingNotif ? 'Sending...' : 'Send Notification'}
                    </button>
                  </div>
                </form>
              )}

              {notifLoading ? (
                <div className="text-xs text-slate-500 text-center py-4">
                  Loading notifications...
                </div>
              ) : notifications.length === 0 ? (
                <div className="text-xs text-slate-500 text-center py-4">
                  No notifications posted yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className="p-4 flex items-start justify-between gap-3 bg-white"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-bold text-slate-900 font-banner-malayalam">
                          {n.title}
                        </div>
                        <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-line font-banner-malayalam leading-relaxed">
                          {n.message}
                        </p>
                        <div className="text-[11px] text-slate-400">
                          {formatDateTime(n.created_at)}
                          {n.created_by_name ? ` • By ${n.created_by_name}` : ''}
                        </div>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          disabled={deletingNotifId === n.id}
                          onClick={() => void handleDeleteNotification(n.id)}
                          title="Delete notification"
                          aria-label="Delete notification"
                          className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 disabled:opacity-50 shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          </div>
        )}
      </div>

      {/* Previous Payment System (Bulk Month Editor) */}
      <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
        <div className="px-4 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <CalendarRange className="w-4 h-4 text-blue-600" />
              Previous Payment System (Bulk Month Editor)
            </h2>
            <p className="text-xs text-slate-500">
              Adjust previous months&apos; amounts from a member&apos;s joining date to the current month in bulk (shown in history without a payment date).
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              disabled={togglingPrevSystem}
              onClick={() => void handleTogglePrevSystem()}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors shrink-0 disabled:opacity-60 ${
                previousPaymentAdjustmentEnabled
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
              }`}
            >
              {togglingPrevSystem
                ? 'Saving...'
                : previousPaymentAdjustmentEnabled
                  ? 'System Active (Click to Disable)'
                  : 'Activate Previous Payment System'}
            </button>
          )}
        </div>

        {!previousPaymentAdjustmentEnabled ? (
          <div className="p-5 text-xs text-slate-500 bg-slate-50/70">
            Previous payment adjustment system is currently inactive. Activate it above to select a member and set previous months&apos; amounts in bulk.
          </div>
        ) : (
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Search Member
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={prevMemberSearch}
                    onChange={(e) => setPrevMemberSearch(e.target.value)}
                    placeholder="Search by serial #, name or mobile..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Select Member
                </label>
                <select
                  value={selectedPrevMemberId}
                  onChange={(e) => setSelectedPrevMemberId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-blue-500"
                >
                  <option value="">-- Choose a member --</option>
                  {filteredPrevMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      #{m.serial_number} • {m.full_name} ({m.mobile_number})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedPrevMember && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800">
                    #{selectedPrevMember.serial_number} {selectedPrevMember.full_name}{' '}
                    <span className="font-medium text-slate-500">
                      (Joined:{' '}
                      {selectedPrevMember.registration_date
                        ? getMonthLabel(
                            new Date(selectedPrevMember.registration_date).getFullYear(),
                            new Date(selectedPrevMember.registration_date).getMonth() + 1
                          )
                        : 'Jan 2026'}
                      )
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPrevPeriodKeys(
                          prevMemberMonths.filter((m) => !m.isClosed).map((m) => m.key)
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPrevPeriodKeys(
                          prevMemberMonths
                            .filter((m) => !m.isClosed && m.paid === 0)
                            .map((m) => m.key)
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700"
                    >
                      Select Unpaid
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPrevPeriodKeys(
                          prevMemberMonths
                            .filter((m) => !m.isClosed)
                            .slice(0, 6)
                            .map((m) => m.key)
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700"
                    >
                      First 6 Months
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPrevPeriodKeys([])}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-500"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {prevMemberMonths.length === 0 ? (
                  <div className="text-xs text-slate-500 py-3">
                    No months found from this member&apos;s joining date to the current month.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-64 overflow-y-auto pr-1">
                    {prevMemberMonths.map((m) => {
                      const checked = selectedPrevPeriodKeys.includes(m.key);
                      return (
                        <label
                          key={m.key}
                          className={`flex items-start gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                            m.isClosed
                              ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                              : checked
                                ? 'bg-blue-50 border-blue-400 text-blue-950'
                                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={m.isClosed}
                            checked={checked}
                            onChange={(e) => {
                              const isChecked = e.target.checked;
                              setSelectedPrevPeriodKeys((prev) =>
                                isChecked
                                  ? [...prev, m.key]
                                  : prev.filter((k) => k !== m.key)
                              );
                            }}
                            className="mt-0.5 accent-blue-600 rounded shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-bold truncate">{m.label}</div>
                            <div className="text-[11px] tabular-nums mt-0.5">
                              {m.paid > 0 ? (
                                <span className="text-emerald-700 font-bold">
                                  {formatINR(m.paid)}
                                  {m.hasAdjustment ? ' • Adj' : ''}
                                </span>
                              ) : (
                                <span className="text-slate-400">₹0 (Unpaid)</span>
                              )}
                              {m.isClosed && <span className="text-red-500 ml-1">(Closed)</span>}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}

                {canEdit && prevMemberMonths.length > 0 && (
                  <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-slate-200/80">
                    <div className="flex flex-wrap items-center gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Amount for Selected Months (₹)
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={prevBulkAmount}
                          onChange={(e) => setPrevBulkAmount(e.target.value)}
                          className="w-28 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-sm font-extrabold text-slate-900 tabular-nums outline-none focus:border-blue-500"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1 pt-4">
                        {[200, 300, 500, 1000].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setPrevBulkAmount(String(preset))}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                              Number(prevBulkAmount) === preset
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            ₹{preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingPrevAdjustments || selectedPrevPeriodKeys.length === 0}
                      onClick={() => void handleApplyPrevBulk()}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                    >
                      {savingPrevAdjustments
                        ? 'Saving...'
                        : `Apply ${formatINR(Number(prevBulkAmount) || 0)} to ${selectedPrevPeriodKeys.length} Month(s)`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Member Portal Password Resets */}
      <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
        <div className="px-4 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-blue-600" />
              Member Login Password Resets ({phoneGroups.length})
            </h2>
            <p className="text-xs text-slate-500">
              Reset a member&apos;s password back to the default (last 4 digits of their phone number).
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, serial or phone..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
          {phoneGroups.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No members match your search.
            </div>
          ) : (
            phoneGroups.map((group) => (
              <div
                key={group.phone}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {group.names.join(', ')}
                  </div>
                  <div className="text-xs text-slate-500">
                    Phone: <strong>{group.phone}</strong> • Serial #{group.serials.join(', #')}
                    {group.names.length > 1 ? ` • ${group.names.length} accounts linked` : ''}
                  </div>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    disabled={resettingPhone === group.phone}
                    onClick={() => void handleReset(group.phone)}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {resettingPhone === group.phone ? 'Resetting...' : 'Reset to Last 4 Digits'}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
