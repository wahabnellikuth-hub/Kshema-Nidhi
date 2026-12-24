import { useMemo, useState } from 'react';
import {
  IndianRupee,
  CheckCircle2,
  AlertCircle,
  Users,
  Send,
  FileText,
  Eye,
  CalendarDays,
  Smartphone,
  Banknote,
  Copy,
  Check,
  Coins,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  computeDailyReport,
  computeMemberAdvanceInfo,
  computeMemberMonthlyStatuses,
  computeMonthlySummary,
} from '../../utils/calculations';
import {
  buildMemberLoanStatusMap,
  computeDailyLoanReport,
  computeMonthlyLoanSummary,
} from '../../utils/loanCalculations';
import { formatDate, formatINR, toLocalDateKey } from '../../utils/formatters';
import { getMonthLabel } from '../../utils/periods';
import { buildCategoryMembersWhatsAppText } from '../../utils/whatsapp';
import { MonthSelector } from '../common/MonthSelector';
import { DailyReportModal } from './DailyReportModal';

interface DashboardViewProps {
  onOpenReminders: () => void;
  onOpenStatusGenerator: () => void;
  onGoToPayments: (filter?: 'paid' | 'pending') => void;
  onGoToMembers: () => void;
}

export function DashboardView({
  onOpenReminders,
  onOpenStatusGenerator,
  onGoToPayments,
  onGoToMembers,
}: DashboardViewProps) {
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
    canEdit,
    showToast,
  } = useApp();

  const [selectedDateKey, setSelectedDateKey] = useState(() => toLocalDateKey(new Date()));
  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [copiedCategory, setCopiedCategory] = useState<'paid' | 'pending' | 'all' | null>(null);

  const minimumAmount = Number(
    selectedPeriod?.minimum_amount ?? settings.default_minimum_contribution ?? 200
  );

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
    if (!loanManagementEnabled || !loanStatusMap) return null;
    return computeMonthlyLoanSummary({
      loanStatusMap,
      allLoanPayments: loanPayments,
      selectedPeriodId: selectedPeriod?.id ?? null,
    });
  }, [loanManagementEnabled, loanPayments, loanStatusMap, selectedPeriod?.id]);

  const dailyLoanReport = useMemo(() => {
    if (!loanManagementEnabled) return null;
    return computeDailyLoanReport(selectedDateKey, loanPayments, members);
  }, [loanManagementEnabled, loanPayments, members, selectedDateKey]);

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

  const handleCopyMemberList = async (category: 'paid' | 'pending' | 'all') => {
    const statusesForWhatsApp = loanStatusMap
      ? memberStatuses.map((s) => ({
          ...s,
          loanStatus: s.loanStatus ?? loanStatusMap.get(s.member.id) ?? null,
        }))
      : memberStatuses;
    const text = buildCategoryMembersWhatsAppText({
      category,
      monthLabel,
      statuses: statusesForWhatsApp,
      totalActiveMembers: summary.totalActiveMembers,
      advanceAmountsByMember,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCategory(category);
      showToast(
        'success',
        category === 'all'
          ? 'Complete members status list copied for WhatsApp.'
          : `${category === 'paid' ? 'Paid' : 'Pending'} members list copied for WhatsApp.`
      );
      window.setTimeout(() => setCopiedCategory(null), 2000);
    } catch {
      showToast('error', 'Clipboard copy was blocked by the browser.');
    }
  };

  const dailyReport = useMemo(
    () => computeDailyReport(selectedDateKey, payments, members),
    [members, payments, selectedDateKey]
  );

  const monthLabel = getMonthLabel(selectedYear, selectedMonth);

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* Top Organisation Heading & Optional Banner */}
      <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        {settings.banner_url && (
          <div className="h-28 sm:h-40 w-full overflow-hidden bg-slate-100">
            <img
              src={settings.banner_url}
              alt="Organisation banner"
              className="w-full h-full object-cover"
            />
          </div>
        )}
        <div className="p-3.5 sm:p-6 bg-gradient-to-r from-blue-900 via-blue-800 to-blue-700 text-white font-banner-malayalam">
          <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
            <div>
              <p className="text-base sm:text-2xl font-bold tracking-normal leading-snug text-white">
                ചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി
              </p>
              <h1 className="text-xs sm:text-lg font-extrabold tracking-tight leading-tight uppercase text-blue-100 mt-0.5">
                CHUNDAMANNA MAHALLU{' '}
                <span className="text-emerald-300">KSHEMANIDHI</span>
              </h1>
              <p className="text-[11px] sm:text-sm font-normal text-blue-100/95 mt-1">
                നമ്മുടെ നാടിന്റെ നന്മയ്ക്കായുള്ള ഒരു കൂട്ടായ്മ • {settings.subtitle}
              </p>
            </div>
            <div className="text-left sm:text-right flex sm:block items-center gap-2">
              <span className="inline-block px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full bg-white/15 text-[10px] sm:text-xs font-semibold text-white">
                Est. {settings.established_label}
              </span>
              <div className="text-[10px] sm:text-[11px] text-blue-100 sm:mt-1.5">
                Min: {formatINR(minimumAmount)} • Due: {settings.payment_deadline_text}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Month & Year Selector */}
      <MonthSelector />

      {/* Four Colourful Dashboard Cards (2x2 on mobile & desktop for minimal scrolling) */}
      <section className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
        {/* A. Total Collected (Green) */}
        <div className="rounded-2xl sm:rounded-3xl bg-gradient-to-br from-emerald-500 to-emerald-600 text-white p-3.5 sm:p-5 shadow-md shadow-emerald-600/15 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-1.5">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-emerald-100 leading-tight">
              Collected
              <span className="hidden sm:inline"> ({monthLabel})</span>
            </span>
            <button
              type="button"
              onClick={() => onGoToPayments()}
              className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-white/20 hover:bg-white/30 active:scale-95 flex items-center justify-center shrink-0 transition-all cursor-pointer"
              title="View payment records"
              aria-label="View payment records"
            >
              <IndianRupee className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
          <div className="text-2xl sm:text-4xl font-extrabold mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {formatINR(summary.totalCollected)}
          </div>
          <div className="mt-2.5 sm:mt-3 pt-2 sm:pt-3 border-t border-white/20 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] sm:text-xs font-semibold text-emerald-50">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Smartphone className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              {formatINR(summary.upiCollected)}
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Banknote className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              {formatINR(summary.cashCollected)}
            </span>
          </div>
          {loanManagementEnabled && monthlyLoanSummary && (
            <div className="mt-1.5 pt-1.5 border-t border-white/15 flex items-center justify-between gap-1 text-[10px] sm:text-xs font-bold text-amber-200 tabular-nums">
              <span className="inline-flex items-center gap-1 truncate">
                <Coins className="w-3 h-3 shrink-0" />
                Loan Collected
              </span>
              <span>{formatINR(monthlyLoanSummary.totalLoanCollected)}</span>
            </div>
          )}
        </div>

        {/* D. Total Active Members (Indigo/Slate) */}
        <div className="text-left rounded-2xl sm:rounded-3xl bg-white border border-slate-200 text-slate-900 p-3.5 sm:p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-start justify-between gap-1">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 leading-tight">
              Total Members
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyMemberList('all')}
                className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 flex items-center justify-center transition-all cursor-pointer"
                title="Copy Complete Members Status list for WhatsApp"
                aria-label="Copy Complete Members Status list for WhatsApp"
              >
                {copiedCategory === 'all' ? (
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={onGoToMembers}
                className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-blue-50 hover:bg-blue-100 active:scale-95 text-blue-600 flex items-center justify-center transition-all cursor-pointer"
                title="View members list"
                aria-label="View members list"
              >
                <Users className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
          </div>
          <div className="text-2xl sm:text-4xl font-extrabold mt-1.5 sm:mt-2 text-slate-900 tabular-nums leading-tight">
            {summary.totalActiveMembers}
          </div>
          <p className="mt-2.5 sm:mt-3 pt-2 sm:pt-3 border-t border-slate-100 text-[10px] sm:text-xs font-medium text-slate-500 truncate">
            {loanManagementEnabled && monthlyLoanSummary
              ? `Loan Members: ${monthlyLoanSummary.totalLoanMembers}`
              : summary.inactiveMembersCount > 0
                ? `${summary.inactiveMembersCount} inactive excluded`
                : 'Active members'}
          </p>
        </div>

        {/* B. Paid Members (Blue) */}
        <div className="text-left rounded-2xl sm:rounded-3xl bg-gradient-to-br from-blue-600 to-blue-700 text-white p-3.5 sm:p-5 shadow-md shadow-blue-600/15 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-1">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-blue-100 leading-tight">
              Paid
              <span className="hidden sm:inline"> Members</span>
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyMemberList('paid')}
                className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-white/20 hover:bg-white/30 active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                title="Copy Paid Members list for WhatsApp"
                aria-label="Copy Paid Members list for WhatsApp"
              >
                {copiedCategory === 'paid' ? (
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                ) : (
                  <Copy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onGoToPayments('paid')}
                className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-white/20 hover:bg-white/30 active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                title="View paid members"
                aria-label="View paid members"
              >
                <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
          </div>
          <div className="text-2xl sm:text-4xl font-extrabold mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {summary.paidMembersCount}
          </div>
          <p className="mt-2.5 sm:mt-3 pt-2 sm:pt-3 border-t border-white/20 text-[10px] sm:text-xs font-medium text-blue-100 truncate">
            {loanManagementEnabled && monthlyLoanSummary
              ? `Paid Loan Members: ${monthlyLoanSummary.paidLoanMembersCount}`
              : `Min ${formatINR(minimumAmount)}+ paid`}
          </p>
        </div>

        {/* C. Pending Members (Red) */}
        <div className="text-left rounded-2xl sm:rounded-3xl bg-gradient-to-br from-red-500 to-rose-600 text-white p-3.5 sm:p-5 shadow-md shadow-red-600/15 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-1">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-red-100 leading-tight">
              Pending
              <span className="hidden sm:inline"> Members</span>
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyMemberList('pending')}
                className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-white/20 hover:bg-white/30 active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                title="Copy Pending Members list for WhatsApp"
                aria-label="Copy Pending Members list for WhatsApp"
              >
                {copiedCategory === 'pending' ? (
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                ) : (
                  <Copy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onGoToPayments('pending')}
                className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-white/20 hover:bg-white/30 active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                title="View pending members"
                aria-label="View pending members"
              >
                <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
          </div>
          <div className="text-2xl sm:text-4xl font-extrabold mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {summary.pendingMembersCount}
          </div>
          <p className="mt-2.5 sm:mt-3 pt-2 sm:pt-3 border-t border-white/20 text-[10px] sm:text-xs font-medium text-red-100 truncate">
            {loanManagementEnabled && monthlyLoanSummary
              ? `Pending Loan Members: ${monthlyLoanSummary.pendingLoanMembersCount}`
              : summary.partialMembersCount > 0
                ? `${summary.partialMembersCount} partial payer(s)`
                : `Below ${formatINR(minimumAmount)}`}
          </p>
        </div>
      </section>

      {/* Progress Indicator */}
      <section className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 p-3.5 sm:p-5 shadow-2xs space-y-2.5 sm:space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs sm:text-sm font-bold text-slate-900">Monthly Collection Progress</h2>
            <p className="text-[11px] sm:text-xs text-slate-500">
              {summary.paidMembersCount} of {summary.totalActiveMembers} active members completed
            </p>
          </div>
          <span className="text-lg sm:text-xl font-extrabold text-emerald-600 tabular-nums">
            {summary.completionPercentage}%
          </span>
        </div>

        <div className="w-full h-3 sm:h-3.5 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-blue-600 transition-all duration-500"
            style={{ width: `${Math.min(100, summary.completionPercentage)}%` }}
          />
        </div>
      </section>

      {/* Two Large Dashboard Action Buttons */}
      <section className="grid grid-cols-2 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onOpenReminders}
          className="w-full py-3 sm:py-4 px-3 sm:px-5 rounded-2xl bg-amber-400 hover:bg-amber-500 active:scale-[0.99] text-slate-950 font-extrabold text-xs sm:text-base shadow-sm shadow-amber-500/20 flex items-center justify-center gap-1.5 sm:gap-2.5 transition-all"
        >
          <Send className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
          <span>SEND REMINDERS</span>
          {summary.pendingMembersCount > 0 && (
            <span className="px-1.5 sm:px-2 py-0.5 rounded-full bg-slate-950/15 text-[10px] sm:text-xs font-extrabold tabular-nums">
              {summary.pendingMembersCount}
            </span>
          )}
          {loanManagementEnabled &&
            monthlyLoanSummary &&
            monthlyLoanSummary.pendingLoanMembersCount > 0 && (
              <span
                className="px-1.5 sm:px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 text-[10px] sm:text-xs font-extrabold tabular-nums inline-flex items-center gap-0.5"
                title="Pending loan members"
              >
                <Coins className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                {monthlyLoanSummary.pendingLoanMembersCount}
              </span>
            )}
        </button>

        <button
          type="button"
          onClick={onOpenStatusGenerator}
          className="w-full py-3 sm:py-4 px-3 sm:px-5 rounded-2xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-extrabold text-xs sm:text-base shadow-sm shadow-blue-600/20 flex items-center justify-center gap-1.5 sm:gap-2.5 transition-all"
        >
          <FileText className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
          <span>GENERATE STATUS</span>
        </button>
      </section>

      {/* Daily Report Section */}
      <section className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Daily Report</h2>
              <p className="text-xs text-slate-500">{formatDate(selectedDateKey)}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={selectedDateKey}
              onChange={(e) => {
                if (e.target.value) setSelectedDateKey(e.target.value);
              }}
              aria-label="Select daily report date"
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => setDailyModalOpen(true)}
              className="p-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-colors"
              title="View daily transactions"
              aria-label="View daily report details"
            >
              <Eye className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-100">
            <div className="text-[11px] font-semibold text-emerald-800">Day Collection</div>
            <div className="text-lg font-extrabold text-emerald-700 mt-0.5 tabular-nums">
              {formatINR(dailyReport.totalCollected)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-100">
            <div className="text-[11px] font-semibold text-blue-800">Members Paid</div>
            <div className="text-lg font-extrabold text-blue-700 mt-0.5 tabular-nums">
              {dailyReport.payingMembersCount}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-600">UPI Collection</div>
            <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
              {formatINR(dailyReport.upiCollected)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-600">Cash Collection</div>
            <div className="text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
              {formatINR(dailyReport.cashCollected)}
            </div>
          </div>
        </div>

        {loanManagementEnabled && dailyLoanReport && (
          <div className="p-3 rounded-2xl bg-amber-50/80 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="inline-flex items-center gap-1.5 font-bold text-amber-900">
              <Coins className="w-4 h-4 text-amber-700" />
              Day Loan Collection (Separate)
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-bold text-amber-900 tabular-nums">
              <span>{formatINR(dailyLoanReport.totalLoanCollected)}</span>
              <span className="text-amber-700 font-semibold">
                • {dailyLoanReport.payingLoanMembersCount} member(s)
              </span>
              <span className="text-slate-600 font-medium">
                UPI {formatINR(dailyLoanReport.upiLoanCollected)}
              </span>
              <span className="text-slate-600 font-medium">
                Cash {formatINR(dailyLoanReport.cashLoanCollected)}
              </span>
            </div>
          </div>
        )}

        {!canEdit && (
          <p className="text-[11px] text-slate-400">
            Viewer access: read-only financial summary.
          </p>
        )}
      </section>

      <DailyReportModal
        isOpen={dailyModalOpen}
        onClose={() => setDailyModalOpen(false)}
        report={dailyReport}
        loanReport={dailyLoanReport}
      />
    </div>
  );
}
