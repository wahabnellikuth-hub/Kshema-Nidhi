import { useEffect, useMemo, useState } from 'react';
import { Copy, Share2, Download, Check, RefreshCw, Palette } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { Modal } from '../ui/Modal';
import { useApp } from '../../context/AppContext';
import {
  computeMemberAdvanceInfo,
  computeMemberMonthlyStatuses,
  computeMonthlySummary,
} from '../../utils/calculations';
import { buildMemberLoanStatusMap, computeMonthlyLoanSummary } from '../../utils/loanCalculations';
import { getMonthLabel } from '../../utils/periods';
import {
  buildCategoryMembersWhatsAppText,
  buildStatusText,
  downloadStatusReportImage,
  STATUS_IMAGE_THEMES,
  type StatusImageThemeId,
} from '../../utils/whatsapp';
import { formatExactDateTime } from '../../utils/formatters';

interface StatusGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function StatusGeneratorModal({ isOpen, onClose }: StatusGeneratorModalProps) {
  const {
    settings,
    members,
    payments,
    memberLoans,
    loanPayments,
    monthlyPeriods,
    selectedPeriod,
    selectedPeriodKey,
    selectedYear,
    selectedMonth,
    loanManagementEnabled,
    showToast,
  } = useApp();

  const [copied, setCopied] = useState(false);
  const [textMode, setTextMode] = useState<'summary' | 'members'>('summary');
  const [includeTimestamp, setIncludeTimestamp] = useState(true);
  const [includeCollectedAmount, setIncludeCollectedAmount] = useState(false);
  const [includeSubtitle, setIncludeSubtitle] = useState(false);
  const [generatedAt, setGeneratedAt] = useState<Date>(() => new Date());
  const [imageThemeId, setImageThemeId] = useState<StatusImageThemeId>('royal_blue');

  useEffect(() => {
    if (isOpen) {
      setGeneratedAt(new Date());
    }
  }, [isOpen]);

  const minimumAmount = Number(
    selectedPeriod?.minimum_amount ?? settings.default_minimum_contribution ?? 200
  );
  const monthLabel = getMonthLabel(selectedYear, selectedMonth);

  const periodPayments = useMemo(() => {
    if (!selectedPeriod) return [];
    return payments.filter((p) => p.monthly_period_id === selectedPeriod.id);
  }, [payments, selectedPeriod]);

  const loanStatusMap = useMemo(() => {
    if (memberLoans.length === 0) return undefined;
    return buildMemberLoanStatusMap({
      members,
      loans: memberLoans,
      allLoanPayments: loanPayments,
      monthlyPeriods,
      selectedYear,
      selectedMonth,
      selectedPeriodId: selectedPeriod?.id ?? null,
      cooldownMonths: settings.loan_cooldown_months ?? 3,
    });
  }, [
    loanPayments,
    memberLoans,
    members,
    monthlyPeriods,
    selectedMonth,
    selectedPeriod?.id,
    selectedYear,
    settings.loan_cooldown_months,
  ]);

  const memberStatuses = useMemo(
    () => computeMemberMonthlyStatuses(members, periodPayments, minimumAmount, loanStatusMap),
    [loanStatusMap, members, minimumAmount, periodPayments]
  );

  const summary = useMemo(
    () =>
      computeMonthlySummary(
        members,
        periodPayments,
        {
          period_key: selectedPeriodKey,
          minimum_amount: minimumAmount,
        },
        loanStatusMap
      ),
    [loanStatusMap, members, minimumAmount, periodPayments, selectedPeriodKey]
  );

  const monthlyLoanSummary = useMemo(() => {
    if (!loanManagementEnabled || !loanStatusMap) return undefined;
    return computeMonthlyLoanSummary({
      loanStatusMap,
      allLoanPayments: loanPayments,
      selectedPeriodId: selectedPeriod?.id ?? null,
    });
  }, [loanManagementEnabled, loanPayments, loanStatusMap, selectedPeriod?.id]);

  const whatsappLoanSummary = useMemo(() => {
    if (!loanStatusMap) return undefined;
    return computeMonthlyLoanSummary({
      loanStatusMap,
      allLoanPayments: loanPayments,
      selectedPeriodId: selectedPeriod?.id ?? null,
    });
  }, [loanPayments, loanStatusMap, selectedPeriod?.id]);

  const whatsappMemberStatuses = useMemo(
    () =>
      loanStatusMap
        ? memberStatuses.map((s) => ({
            ...s,
            loanStatus: s.loanStatus ?? loanStatusMap.get(s.member.id) ?? null,
          }))
        : memberStatuses,
    [loanStatusMap, memberStatuses]
  );

  const advanceAmountsByMember = useMemo(() => {
    const infoMap = computeMemberAdvanceInfo(payments, monthlyPeriods, selectedPeriodKey);
    const map = new Map<string, number[]>();
    for (const [memberId, info] of infoMap.entries()) {
      if (info.futureAmounts.length > 0) {
        map.set(memberId, info.futureAmounts);
      }
    }
    return map;
  }, [monthlyPeriods, payments, selectedPeriodKey]);

  const activeTimestamp = includeTimestamp ? generatedAt : null;

  const statusText = useMemo(
    () =>
      textMode === 'members'
        ? buildCategoryMembersWhatsAppText({
            category: 'all',
            monthLabel,
            statuses: whatsappMemberStatuses,
            totalActiveMembers: summary.totalActiveMembers,
            generatedAt: activeTimestamp,
            advanceAmountsByMember,
          })
        : buildStatusText({
            organisationName: settings.organisation_name,
            monthLabel,
            summary,
            loanSummary: whatsappLoanSummary,
            includeCollectedAmount,
            generatedAt: activeTimestamp,
          }),
    [
      activeTimestamp,
      includeCollectedAmount,
      monthLabel,
      settings.organisation_name,
      summary,
      textMode,
      whatsappLoanSummary,
      whatsappMemberStatuses,
    ]
  );

  const chartData = [
    { name: 'Paid Members', count: summary.paidMembersCount, fill: '#16a34a' },
    { name: 'Pending Members', count: summary.pendingMembersCount, fill: '#ef4444' },
  ];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(statusText);
      setCopied(true);
      showToast('success', 'Status text copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('error', 'Clipboard copy was blocked. Please select and copy manually.');
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `${settings.organisation_name} — ${monthLabel}`,
          text: statusText,
        });
      } catch {
        // User cancelled share dialog
      }
    } else {
      await handleCopy();
    }
  };

  const handleDownloadImage = async () => {
    await downloadStatusReportImage({
      organisationName: settings.organisation_name,
      subtitle: settings.subtitle,
      monthLabel,
      summary,
      loanSummary: monthlyLoanSummary,
      includeCollectedAmount,
      includeSubtitle,
      generatedAt: activeTimestamp,
      themeId: imageThemeId,
    });
    showToast('success', 'Status report JPG downloaded.');
  };

  const shareSupported = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Generate WhatsApp Status"
      subtitle={`Live figures for ${monthLabel}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Live Metrics Summary */}
        <div className="grid grid-cols-3 gap-2">
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
            <div className="text-[11px] font-semibold text-emerald-800">Paid</div>
            <div className="text-sm sm:text-base font-extrabold text-emerald-700 tabular-nums">
              {summary.paidMembersCount} / {summary.totalActiveMembers}
            </div>
            {loanManagementEnabled && monthlyLoanSummary && (
              <div className="text-[10px] font-bold text-emerald-700/90 mt-1 tabular-nums truncate">
                Paid Loan: {monthlyLoanSummary.paidLoanMembersCount}
              </div>
            )}
          </div>
          <div className="p-3 rounded-2xl bg-red-50 border border-red-200">
            <div className="text-[11px] font-semibold text-red-800">Pending</div>
            <div className="text-sm sm:text-base font-extrabold text-red-600 tabular-nums">
              {summary.pendingMembersCount}
            </div>
            {loanManagementEnabled && monthlyLoanSummary && (
              <div className="text-[10px] font-bold text-red-700/90 mt-1 tabular-nums truncate">
                Pending Loan: {monthlyLoanSummary.pendingLoanMembersCount}
              </div>
            )}
          </div>
          <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200">
            <div className="text-[11px] font-semibold text-blue-800">Completion</div>
            <div className="text-sm sm:text-base font-extrabold text-blue-700 tabular-nums">
              {summary.completionPercentage}%
            </div>
            {loanManagementEnabled && monthlyLoanSummary && (
              <div className="text-[10px] font-bold text-blue-800/90 mt-1 tabular-nums truncate">
                Loan Members: {monthlyLoanSummary.totalLoanMembers}
              </div>
            )}
          </div>
        </div>

        {loanManagementEnabled && monthlyLoanSummary && (
          <div className="px-3 py-2 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-amber-900 tabular-nums">
            <span>Loan Members: {monthlyLoanSummary.totalLoanMembers}</span>
            <span>Paid Loan: {monthlyLoanSummary.paidLoanMembersCount}</span>
            <span>Pending Loan: {monthlyLoanSummary.pendingLoanMembersCount}</span>
            <span>Loan Collected: ₹{monthlyLoanSummary.totalLoanCollected.toLocaleString('en-IN')}</span>
          </div>
        )}

        {/* Status Options */}
        <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={includeTimestamp}
                onChange={(e) => setIncludeTimestamp(e.target.checked)}
                className="w-4 h-4 accent-blue-600 rounded"
              />
              Include generated date & exact time
            </label>

            {textMode === 'summary' && (
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCollectedAmount}
                  onChange={(e) => setIncludeCollectedAmount(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 rounded"
                />
                Show total collected amount
              </label>
            )}

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={includeSubtitle}
                onChange={(e) => setIncludeSubtitle(e.target.checked)}
                className="w-4 h-4 accent-blue-600 rounded"
              />
              Show subtitle on status poster
            </label>
          </div>

          {includeTimestamp && (
            <button
              type="button"
              onClick={() => setGeneratedAt(new Date())}
              className="px-2.5 py-1 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1"
              title="Update to current exact time"
            >
              <RefreshCw className="w-3 h-3" />
              {formatExactDateTime(generatedAt)}
            </button>
          )}
        </div>

        {/* Status Image Colour Theme */}
        <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
            <Palette className="w-4 h-4 text-blue-600" />
            Status Image Colour
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {STATUS_IMAGE_THEMES.map((theme) => {
              const active = theme.id === imageThemeId;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => setImageThemeId(theme.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all ${
                    active
                      ? 'bg-white border-slate-900 text-slate-900 shadow-2xs ring-2 ring-slate-900/15'
                      : 'bg-white/70 border-slate-200 text-slate-600 hover:bg-white'
                  }`}
                  title={theme.label}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/10 shrink-0"
                    style={{ backgroundColor: theme.swatch }}
                  />
                  <span>{theme.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Paid vs Pending Bar Chart */}
        <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
            Paid vs Pending Members
          </h3>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#334155' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#334155' }} />
                <Tooltip />
                <Bar dataKey="count" radius={[10, 10, 0, 0]} maxBarSize={72}>
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Status Text Preview */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-bold text-slate-700">
              Ready-to-Share WhatsApp Text
            </label>
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setTextMode('summary')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  textMode === 'summary' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Summary
              </button>
              <button
                type="button"
                onClick={() => setTextMode('members')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  textMode === 'members' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                All Members List
              </button>
            </div>
          </div>
          <textarea
            readOnly
            rows={11}
            value={statusText}
            className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 font-mono leading-relaxed outline-none"
          />
        </div>

        {/* Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied!' : 'Copy Status Text'}
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Share2 className="w-4 h-4" />
            {shareSupported ? 'Share Text' : 'Copy & Share'}
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadImage()}
            className="py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            Download JPG
          </button>
        </div>
      </div>
    </Modal>
  );
}
