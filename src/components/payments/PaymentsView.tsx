import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  IndianRupee,
  CheckCircle2,
  Clock,
  XCircle,
  History,
  BarChart3,
  ListChecks,
  Copy,
  Check,
  Coins,
  Edit3,
  Undo2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { LoanPayment, Member, MemberLoanMonthStatus, Payment } from '../../types/database';
import {
  computeMemberAdvanceInfo,
  computeMemberMonthlyStatuses,
  computeMonthlySummary,
} from '../../utils/calculations';
import { buildMemberLoanStatusMap } from '../../utils/loanCalculations';
import {
  formatDate,
  formatDateTime,
  formatINR,
  getShortOrganiserName,
  normalizeMobileNumber,
} from '../../utils/formatters';
import { getMonthLabel, getShortMonthLabel } from '../../utils/periods';
import { buildCategoryMembersWhatsAppText } from '../../utils/whatsapp';
import { MonthSelector } from '../common/MonthSelector';
import { MonthlyReportsPanel } from '../reports/MonthlyReportsPanel';
import { LoanDetailsModal } from '../loans/LoanDetailsModal';
import { RecordLoanPaymentModal } from '../loans/RecordLoanPaymentModal';

type PaymentStatusFilter =
  | 'all'
  | 'pending'
  | 'paid'
  | 'inactive'
  | 'loan'
  | 'loan_due';

const VALID_PAYMENT_FILTERS = new Set<string>([
  'all',
  'pending',
  'paid',
  'inactive',
  'loan',
  'loan_due',
]);

interface PaymentsViewProps {
  onRecordPayment: (member: Member) => void;
  onEditPayment: (member: Member, payment: Payment) => void;
  onViewHistory: (member: Member) => void;
}

export function PaymentsView({
  onRecordPayment,
  onEditPayment,
  onViewHistory,
}: PaymentsViewProps) {
  const {
    members,
    payments,
    memberLoans,
    loanPayments,
    monthlyPeriods,
    selectedPeriod,
    selectedPeriodKey,
    selectedYear,
    selectedMonth,
    settings,
    loanManagementEnabled,
    canEdit,
    verifyPayment,
    reversePayment,
    reverseLoanPayment,
    showToast,
  } = useApp();

  const [searchParams] = useSearchParams();
  const initialFilterParam = searchParams.get('filter');

  const [subTab, setSubTab] = useState<'tracking' | 'transactions' | 'reports'>('tracking');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<PaymentStatusFilter>(
    initialFilterParam && VALID_PAYMENT_FILTERS.has(initialFilterParam)
      ? (initialFilterParam as PaymentStatusFilter)
      : 'all'
  );

  useEffect(() => {
    if (initialFilterParam && VALID_PAYMENT_FILTERS.has(initialFilterParam)) {
      setStatusFilter(initialFilterParam as PaymentStatusFilter);
      setSubTab('tracking');
    }
  }, [initialFilterParam]);
  const [copiedCategory, setCopiedCategory] = useState<'paid' | 'pending' | 'all' | null>(null);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [editRecordsMode, setEditRecordsMode] = useState(false);
  const [viewingLoanMember, setViewingLoanMember] = useState<Member | null>(null);
  const [recordingLoanState, setRecordingLoanState] = useState<{
    member: Member;
    loanStatus: MemberLoanMonthStatus;
    editingLoanPayment?: LoanPayment | null;
  } | null>(null);
  const [confirmUndo, setConfirmUndo] = useState<{
    kind: 'sub' | 'loan';
    id: string;
    label: string;
  } | null>(null);
  const [undoing, setUndoing] = useState(false);

  const minimumAmount = Number(
    selectedPeriod?.minimum_amount ?? settings.default_minimum_contribution ?? 200
  );

  const periodPayments = useMemo(() => {
    if (!selectedPeriod) return [];
    return payments.filter((p) => !p.is_reversed && p.monthly_period_id === selectedPeriod.id);
  }, [payments, selectedPeriod]);

  const periodLoanPayments = useMemo(() => {
    if (!selectedPeriod) return [];
    return loanPayments.filter((lp) => !lp.is_reversed && lp.monthly_period_id === selectedPeriod.id);
  }, [loanPayments, selectedPeriod]);

  const memberMap = useMemo(() => {
    const map = new Map<string, Member>();
    for (const m of members) map.set(m.id, m);
    return map;
  }, [members]);

  const advancePaidTillByMember = useMemo(() => {
    const periodById = new Map(monthlyPeriods.map((p) => [p.id, p]));
    const paidPerMemberPeriod = new Map<string, Map<string, number>>();
    for (const p of payments) {
      if (p.is_reversed || p.verification_status !== 'verified') continue;
      const period = periodById.get(p.monthly_period_id);
      if (!period || period.period_key <= selectedPeriodKey) continue;
      let byPeriod = paidPerMemberPeriod.get(p.member_id);
      if (!byPeriod) {
        byPeriod = new Map<string, number>();
        paidPerMemberPeriod.set(p.member_id, byPeriod);
      }
      byPeriod.set(period.id, (byPeriod.get(period.id) ?? 0) + Number(p.amount));
    }

    const result = new Map<string, string>();
    for (const [memberId, byPeriod] of paidPerMemberPeriod.entries()) {
      let latestPeriod: (typeof monthlyPeriods)[number] | null = null;
      for (const [periodId, totalPaid] of byPeriod.entries()) {
        const period = periodById.get(periodId);
        if (!period) continue;
        const minReq = Number(
          period.minimum_amount ?? settings.default_minimum_contribution ?? 200
        );
        if (totalPaid < minReq) continue;
        if (!latestPeriod || period.period_key > latestPeriod.period_key) {
          latestPeriod = period;
        }
      }
      if (latestPeriod) {
        result.set(memberId, getShortMonthLabel(latestPeriod.year, latestPeriod.month));
      }
    }
    return result;
  }, [monthlyPeriods, payments, selectedPeriodKey, settings.default_minimum_contribution]);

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

  const statuses = useMemo(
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

  const monthLabel = getMonthLabel(selectedYear, selectedMonth);

  const advanceInfoByMember = useMemo(
    () => computeMemberAdvanceInfo(payments, monthlyPeriods, selectedPeriodKey),
    [monthlyPeriods, payments, selectedPeriodKey]
  );

  const advanceAmountsByMember = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const [memberId, info] of advanceInfoByMember.entries()) {
      if (info.futureAmounts.length > 0) {
        map.set(memberId, info.futureAmounts);
      }
    }
    return map;
  }, [advanceInfoByMember]);

  const handleCopyList = async (category: 'paid' | 'pending' | 'all') => {
    const statusesForWhatsApp = loanStatusMap
      ? statuses.map((s) => ({
          ...s,
          loanStatus: s.loanStatus ?? loanStatusMap.get(s.member.id) ?? null,
        }))
      : statuses;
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

  const handleConfirmUndo = async () => {
    if (!confirmUndo) return;
    setUndoing(true);
    try {
      const ok =
        confirmUndo.kind === 'sub'
          ? await reversePayment(confirmUndo.id, 'Undone by organiser')
          : await reverseLoanPayment(confirmUndo.id, 'Undone by organiser');
      if (ok) setConfirmUndo(null);
    } finally {
      setUndoing(false);
    }
  };

  const pendingVerificationPayments = useMemo(
    () => periodPayments.filter((p) => !p.is_reversed && p.verification_status === 'pending'),
    [periodPayments]
  );

  const loanMembersCount = useMemo(
    () => statuses.filter((s) => Boolean(s.loanStatus ?? loanStatusMap?.get(s.member.id))).length,
    [loanStatusMap, statuses]
  );

  const loanDueCount = useMemo(
    () =>
      statuses.filter((s) => {
        const ls = s.loanStatus ?? loanStatusMap?.get(s.member.id);
        return Boolean(ls && ls.isDueInSelectedMonth && !ls.isMonthLoanPaid);
      }).length,
    [loanStatusMap, statuses]
  );

  const filteredStatuses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = normalizeMobileNumber(searchQuery);

    return statuses.filter((s) => {
      const ls = s.loanStatus ?? loanStatusMap?.get(s.member.id);
      if (statusFilter === 'pending' && s.classification !== 'pending') return false;
      if (statusFilter === 'paid' && s.classification !== 'paid') return false;
      if (statusFilter === 'inactive' && s.classification !== 'inactive') return false;
      if (statusFilter === 'loan' && !ls) return false;
      if (statusFilter === 'loan_due' && (!ls || !ls.isDueInSelectedMonth || ls.isMonthLoanPaid)) {
        return false;
      }

      if (!q) return true;
      return (
        s.member.full_name.toLowerCase().includes(q) ||
        s.member.serial_number.toLowerCase().includes(q) ||
        s.member.mobile_number.includes(q) ||
        (qDigits.length >= 3 && s.member.mobile_number.includes(qDigits))
      );
    });
  }, [loanStatusMap, searchQuery, statusFilter, statuses]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Payments & Reports</h1>
          <p className="text-xs text-slate-500">
            Minimum monthly contribution: {formatINR(minimumAmount)} • Multiple instalments supported
          </p>
        </div>

        <div className="flex rounded-2xl bg-white border border-slate-200 p-1 shadow-2xs self-start">
          <button
            type="button"
            onClick={() => setSubTab('tracking')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'tracking' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            Tracking
          </button>
          <button
            type="button"
            onClick={() => setSubTab('transactions')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'transactions' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Log ({periodPayments.length})
            {pendingVerificationPayments.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[10px]">
                {pendingVerificationPayments.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reports')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'reports' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Reports
          </button>
        </div>
      </div>

      <MonthSelector />

      {subTab === 'reports' ? (
        <MonthlyReportsPanel />
      ) : subTab === 'transactions' ? (
        <div className="space-y-3">
          {pendingVerificationPayments.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
              <h3 className="text-sm font-bold text-amber-900">
                Pending Verification ({pendingVerificationPayments.length})
              </h3>
              <p className="text-xs text-amber-800">
                These payments are not counted in totals until verified by an organiser.
              </p>
            </div>
          )}

          {periodPayments.length === 0 && periodLoanPayments.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No transactions recorded for this month yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {periodPayments.map((payment) => {
                const member = memberMap.get(payment.member_id);
                const badge = payment.is_reversed
                  ? 'bg-slate-200 text-slate-700'
                  : payment.verification_status === 'verified'
                    ? 'bg-emerald-100 text-emerald-800'
                    : payment.verification_status === 'pending'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-red-100 text-red-700';

                return (
                  <div
                    key={payment.id}
                    className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 tabular-nums">
                            #{member?.serial_number ?? '-'}
                          </span>
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {member?.full_name ?? 'Unknown Member'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          {formatDateTime(payment.payment_date)} • {payment.payment_mode} • By{' '}
                          {payment.recorded_by_name}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="font-extrabold text-sm text-slate-900 tabular-nums mr-1">
                          {formatINR(Number(payment.amount))}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${badge}`}>
                          {payment.is_reversed
                            ? 'REVERSED'
                            : payment.verification_status.toUpperCase()}
                        </span>

                        {canEdit && !payment.is_reversed && selectedPeriod?.status !== 'closed' && (
                          <div className="flex items-center gap-1 ml-1">
                            {payment.verification_status !== 'verified' && (
                              <button
                                type="button"
                                onClick={() => void verifyPayment(payment.id, 'verified')}
                                className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                title="Verify"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                            )}
                            {payment.verification_status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => void verifyPayment(payment.id, 'rejected')}
                                className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                                title="Reject"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            )}
                            {member && (
                              <button
                                type="button"
                                onClick={() => onEditPayment(member, payment)}
                                className="p-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                                title="Edit monthly payment"
                                aria-label="Edit monthly payment"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmUndo({
                                  kind: 'sub',
                                  id: payment.id,
                                  label: `${formatINR(Number(payment.amount))} sub`,
                                })
                              }
                              className="p-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700"
                              title="Undo monthly payment"
                              aria-label="Undo monthly payment"
                            >
                              <Undo2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {confirmUndo?.kind === 'sub' && confirmUndo.id === payment.id && (
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-red-700">
                          Undo {confirmUndo.label}?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={undoing}
                            onClick={() => setConfirmUndo(null)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={undoing}
                            onClick={() => void handleConfirmUndo()}
                            className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-bold"
                          >
                            {undoing ? 'Undoing...' : 'Yes, Undo'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {periodLoanPayments.map((lp) => {
                const member = memberMap.get(lp.member_id);
                const memberLoanStatus = loanStatusMap?.get(lp.member_id);
                return (
                  <div
                    key={lp.id}
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      lp.is_reversed
                        ? 'bg-slate-50 border-slate-200 opacity-75'
                        : 'bg-amber-50/40 border-amber-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 tabular-nums">
                            #{member?.serial_number ?? '-'}
                          </span>
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {member?.full_name ?? 'Unknown Member'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold">
                            LOAN M{lp.installment_number}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          {formatDateTime(lp.payment_date)} • {lp.payment_mode} • By{' '}
                          {lp.recorded_by_name}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="font-extrabold text-sm text-amber-900 tabular-nums mr-1">
                          {formatINR(Number(lp.amount))}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            lp.is_reversed
                              ? 'bg-slate-200 text-slate-700'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {lp.is_reversed ? 'REVERSED' : 'VERIFIED'}
                        </span>

                        {canEdit && !lp.is_reversed && selectedPeriod?.status !== 'closed' && (
                          <div className="flex items-center gap-1 ml-1">
                            {member && memberLoanStatus && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRecordingLoanState({
                                    member,
                                    loanStatus: memberLoanStatus,
                                    editingLoanPayment: lp,
                                  })
                                }
                                className="p-1.5 rounded-lg bg-amber-400 text-slate-950 hover:bg-amber-500"
                                title="Edit loan payment"
                                aria-label="Edit loan payment"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmUndo({
                                  kind: 'loan',
                                  id: lp.id,
                                  label: `${formatINR(Number(lp.amount))} loan`,
                                })
                              }
                              className="p-1.5 rounded-lg bg-orange-600 text-white hover:bg-orange-700"
                              title="Undo loan payment"
                              aria-label="Undo loan payment"
                            >
                              <Undo2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {confirmUndo?.kind === 'loan' && confirmUndo.id === lp.id && (
                      <div className="pt-2 border-t border-amber-200/70 flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-red-700">
                          Undo {confirmUndo.label}?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={undoing}
                            onClick={() => setConfirmUndo(null)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={undoing}
                            onClick={() => void handleConfirmUndo()}
                            className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-bold"
                          >
                            {undoing ? 'Undoing...' : 'Yes, Undo'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Quick Mini Summary */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
              <div className="text-[11px] font-semibold text-emerald-800">Collected</div>
              <div className="text-base sm:text-lg font-extrabold text-emerald-700 tabular-nums">
                {formatINR(summary.totalCollected)}
              </div>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-blue-800">Paid</span>
                <button
                  type="button"
                  onClick={() => void handleCopyList('paid')}
                  className="p-1 rounded-lg bg-blue-100 hover:bg-blue-200 text-blue-700 transition-colors"
                  title="Copy Paid Members list for WhatsApp"
                  aria-label="Copy Paid Members list for WhatsApp"
                >
                  {copiedCategory === 'paid' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <div className="text-base sm:text-lg font-extrabold text-blue-700 tabular-nums">
                {summary.paidMembersCount} / {summary.totalActiveMembers}
              </div>
            </div>
            <div className="bg-red-50 border border-red-200 rounded-2xl p-3">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-red-800">Pending</span>
                <button
                  type="button"
                  onClick={() => void handleCopyList('pending')}
                  className="p-1 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 transition-colors"
                  title="Copy Pending Members list for WhatsApp"
                  aria-label="Copy Pending Members list for WhatsApp"
                >
                  {copiedCategory === 'pending' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <div className="text-base sm:text-lg font-extrabold text-red-600 tabular-nums">
                {summary.pendingMembersCount}
              </div>
            </div>
          </div>

          {/* Search & Filter */}
          {(() => {
            const filterOptions: Array<{
              id: PaymentStatusFilter;
              shortLabel: string;
              label: string;
              isLoan: boolean;
            }> = [
              { id: 'all', shortLabel: 'All', label: 'All', isLoan: false },
              {
                id: 'pending',
                shortLabel: 'Pending',
                label: `Pending (${summary.pendingMembersCount})`,
                isLoan: false,
              },
              {
                id: 'paid',
                shortLabel: 'Paid',
                label: `Paid (${summary.paidMembersCount})`,
                isLoan: false,
              },
              {
                id: 'inactive',
                shortLabel: 'Inactive',
                label: `Inactive (${summary.inactiveMembersCount})`,
                isLoan: false,
              },
              ...(loanManagementEnabled || loanMembersCount > 0
                ? [
                    {
                      id: 'loan' as const,
                      shortLabel: 'Loan',
                      label: `Loan (${loanMembersCount})`,
                      isLoan: true,
                    },
                    {
                      id: 'loan_due' as const,
                      shortLabel: 'Loan Due',
                      label: `Loan Due (${loanDueCount})`,
                      isLoan: true,
                    },
                  ]
                : []),
            ];

            const activeFilterOption =
              statusFilter !== 'all'
                ? filterOptions.find((opt) => opt.id === statusFilter) ?? null
                : null;

            return (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search member by name, serial number, or mobile..."
                    className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-500 outline-none text-sm"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      title="Clear search"
                      className="absolute right-2.5 top-2.5 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setFilterMenuOpen((prev) => !prev)}
                      aria-expanded={filterMenuOpen}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                        filterMenuOpen || statusFilter !== 'all'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Filter
                    </button>

                    {activeFilterOption && (
                      <span
                        className={`inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl text-xs font-bold border ${
                          activeFilterOption.isLoan
                            ? 'bg-amber-100 text-amber-950 border-amber-300'
                            : activeFilterOption.id === 'paid'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : activeFilterOption.id === 'pending'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-slate-100 text-slate-800 border-slate-300'
                        }`}
                      >
                        <span>{activeFilterOption.shortLabel}</span>
                        <button
                          type="button"
                          onClick={() => setStatusFilter('all')}
                          aria-label={`Clear ${activeFilterOption.shortLabel} filter`}
                          title={`Clear ${activeFilterOption.shortLabel} filter`}
                          className="p-0.5 rounded-lg hover:bg-black/10 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {canEdit && selectedPeriod?.status !== 'closed' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditRecordsMode((prev) => !prev);
                          setConfirmUndo(null);
                        }}
                        aria-pressed={editRecordsMode}
                        title={
                          editRecordsMode
                            ? 'Finish editing payment records'
                            : 'Edit recorded monthly & loan payments'
                        }
                        aria-label={
                          editRecordsMode
                            ? 'Finish editing payment records'
                            : 'Edit recorded monthly & loan payments'
                        }
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                          editRecordsMode
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200'
                        }`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{editRecordsMode ? 'Done' : 'Edit'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleCopyList('all')}
                      className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      title="Copy complete order-wise members status for WhatsApp"
                    >
                      {copiedCategory === 'all' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedCategory === 'all' ? 'Copied All' : 'Copy All Status'}
                    </button>
                  </div>
                </div>

                {editRecordsMode && canEdit && selectedPeriod?.status !== 'closed' && (
                  <div className="px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-2 text-xs text-blue-900">
                    <span className="font-semibold">
                      Edit mode active: edit or undo recorded monthly &amp; loan payments below.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditRecordsMode(false);
                        setConfirmUndo(null);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-white border border-blue-200 text-blue-700 font-bold shrink-0"
                    >
                      Done
                    </button>
                  </div>
                )}

                {filterMenuOpen && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                    {filterOptions.map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => {
                          setStatusFilter(chip.id);
                          setFilterMenuOpen(false);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                          statusFilter === chip.id
                            ? chip.isLoan
                              ? 'bg-amber-400 text-slate-950 font-bold'
                              : 'bg-slate-900 text-white'
                            : chip.isLoan
                              ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 font-bold'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {filteredStatuses.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No matching members for this filter.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredStatuses.map((status) => {
                const {
                  member,
                  verifiedTotal,
                  pendingVerificationTotal,
                  classification,
                  isPartial,
                  instalmentCount,
                  payments: memberMonthTxs,
                  loanStatus,
                } = status;

                const verifiedTxs = memberMonthTxs.filter(
                  (p) => !p.is_reversed && p.verification_status === 'verified'
                );
                const shortOrganisers = Array.from(
                  new Set(
                    verifiedTxs
                      .filter((p) => p.recorded_by_name)
                      .map((p) => getShortOrganiserName(p.recorded_by_name))
                  )
                ).join(', ');
                const latestPaidDate = verifiedTxs[0]?.payment_date ?? null;

                const badge =
                  classification === 'paid'
                    ? 'bg-emerald-100 text-emerald-800'
                    : classification === 'inactive'
                      ? 'bg-slate-200 text-slate-600'
                      : isPartial
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-red-100 text-red-700';

                const activeLoanStatus = loanStatus ?? loanStatusMap?.get(member.id) ?? null;
                const hasVisibleLoan = Boolean(activeLoanStatus);
                const advancePaidTill = advancePaidTillByMember.get(member.id) ?? null;
                const advanceInfo = advanceInfoByMember.get(member.id);
                const hasAdvanceHighlight = Boolean(
                  advanceInfo &&
                    (advanceInfo.futureTotal > 0 || advanceInfo.hasSelectedMonthAdvancePayment)
                );
                const displayTotalAmount = verifiedTotal + (advanceInfo?.futureTotal ?? 0);
                const cardStyle =
                  classification === 'paid'
                    ? hasAdvanceHighlight
                      ? `bg-teal-50/75 border-teal-300/80 ${hasVisibleLoan ? 'ring-1 ring-amber-300/70' : ''}`
                      : `bg-emerald-50/75 border-emerald-200 ${hasVisibleLoan ? 'ring-1 ring-amber-300/70' : ''}`
                    : classification === 'inactive'
                      ? 'bg-slate-50 border-slate-200'
                      : hasVisibleLoan
                        ? `bg-amber-50/45 border-amber-300 ${hasAdvanceHighlight ? 'ring-1 ring-teal-300/80' : ''}`
                        : hasAdvanceHighlight
                          ? 'bg-teal-50/55 border-teal-300/80'
                          : 'bg-rose-50/65 border-rose-200';

                return (
                  <div
                    key={member.id}
                    className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs ${cardStyle}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-800 font-extrabold text-xs tabular-nums">
                          #{member.serial_number}
                        </span>
                        <span className="font-bold text-slate-900 text-sm sm:text-base">
                          {member.full_name}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${badge}`}>
                          {classification === 'paid'
                            ? 'PAID'
                            : classification === 'inactive'
                              ? 'INACTIVE'
                              : isPartial
                                ? 'PARTIAL'
                                : 'PENDING'}
                        </span>
                        {advancePaidTill && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                            Adv till {advancePaidTill}
                          </span>
                        )}
                        {hasVisibleLoan && activeLoanStatus && (
                          <button
                            type="button"
                            onClick={() => setViewingLoanMember(member)}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold border inline-flex items-center gap-1 tabular-nums ${
                              activeLoanStatus.isAdvanceCoveredInSelectedMonth ||
                              activeLoanStatus.isLoanFullyPaid
                                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                                : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300'
                            }`}
                            title={
                              activeLoanStatus.advanceDeadlineLabel
                                ? `Advance paid till ${activeLoanStatus.advanceDeadlineLabel}`
                                : `Loan pending: ${activeLoanStatus.remainingMonths}/${activeLoanStatus.loan.total_months} months`
                            }
                          >
                            <Coins className="w-3 h-3 shrink-0" />
                            {activeLoanStatus.isLoanFullyPaid
                              ? 'Loan Paid'
                              : activeLoanStatus.isAdvanceCoveredInSelectedMonth &&
                                  activeLoanStatus.installmentNumberInSelectedMonth
                                ? `Loan M${activeLoanStatus.installmentNumberInSelectedMonth}/${activeLoanStatus.loan.total_months} Adv`
                                : loanManagementEnabled &&
                                    activeLoanStatus.installmentNumberInSelectedMonth
                                  ? `Loan M${activeLoanStatus.installmentNumberInSelectedMonth}/${activeLoanStatus.loan.total_months}`
                                  : `Loan ${activeLoanStatus.remainingMonths}/${activeLoanStatus.loan.total_months}`}
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs text-slate-600">
                        <span>
                          Amount:{' '}
                          <strong
                            className={`tabular-nums ${
                              hasAdvanceHighlight ? 'text-teal-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatINR(displayTotalAmount)}
                          </strong>
                          {advanceInfo && advanceInfo.futureAmounts.length > 0 && verifiedTotal > 0 && (
                            <span className="text-teal-700/85 font-medium tabular-nums">
                              {' '}
                              ({[verifiedTotal, ...advanceInfo.futureAmounts].join('+')})
                            </span>
                          )}
                          {instalmentCount > 1 && (
                            <span className="text-slate-400"> ({instalmentCount} instalments)</span>
                          )}
                        </span>
                        {hasVisibleLoan && activeLoanStatus && (
                          <span className="font-semibold text-amber-800 tabular-nums">
                            {activeLoanStatus.isLoanFullyPaid
                              ? 'Loan Settled'
                              : activeLoanStatus.isAdvanceCoveredInSelectedMonth
                                ? `Advance Paid (No due till ${activeLoanStatus.advanceDeadlineLabel ?? 'covered'})`
                                : !loanManagementEnabled
                                  ? `Loan Pending: ${activeLoanStatus.remainingMonths}/${activeLoanStatus.loan.total_months} (${formatINR(activeLoanStatus.remainingLoanBalance)})`
                                  : activeLoanStatus.isMonthLoanPaid
                                    ? `Loan M${activeLoanStatus.installmentNumberInSelectedMonth ?? '-'}: ${formatINR(activeLoanStatus.paidInSelectedMonth)} paid${activeLoanStatus.advanceDeadlineLabel ? ` • Adv till ${activeLoanStatus.advanceDeadlineLabel}` : ''}`
                                    : activeLoanStatus.isDueInSelectedMonth
                                      ? `Loan M${activeLoanStatus.installmentNumberInSelectedMonth}/${activeLoanStatus.loan.total_months} due: ${formatINR(activeLoanStatus.remainingInSelectedMonth)} (${activeLoanStatus.remainingMonths}/${activeLoanStatus.loan.total_months} left)`
                                      : `Loan Pending: ${activeLoanStatus.remainingMonths}/${activeLoanStatus.loan.total_months} (${formatINR(activeLoanStatus.remainingLoanBalance)})`}
                          </span>
                        )}
                        {classification === 'paid' && latestPaidDate && (
                          <span className="text-[11px] text-emerald-700/85 font-medium tabular-nums">
                            Paid on {formatDate(latestPaidDate)}
                          </span>
                        )}
                        {pendingVerificationTotal > 0 && (
                          <span className="text-amber-700 font-semibold">
                            Pending verification: {formatINR(pendingVerificationTotal)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => onViewHistory(member)}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <History className="w-3.5 h-3.5" />
                        History
                      </button>

                      {canEdit &&
                        editRecordsMode &&
                        verifiedTxs.length > 0 &&
                        selectedPeriod?.status !== 'closed' && (
                          <div
                            className="inline-flex items-center gap-1 p-1 rounded-xl bg-blue-50 border border-blue-200"
                            title="Monthly subscription payment actions"
                          >
                            <span className="px-1 text-[10px] font-extrabold text-blue-700 select-none">
                              ₹
                            </span>
                            <button
                              type="button"
                              onClick={() => onEditPayment(member, verifiedTxs[0])}
                              className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-2xs"
                              title="Edit minimum/monthly payment"
                              aria-label={`Edit monthly payment for ${member.full_name}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmUndo({
                                  kind: 'sub',
                                  id: verifiedTxs[0].id,
                                  label: `${formatINR(Number(verifiedTxs[0].amount))} monthly payment`,
                                })
                              }
                              className="p-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white shadow-2xs"
                              title="Undo minimum/monthly payment"
                              aria-label={`Undo monthly payment for ${member.full_name}`}
                            >
                              <Undo2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                      {canEdit &&
                        editRecordsMode &&
                        hasVisibleLoan &&
                        activeLoanStatus &&
                        activeLoanStatus.monthPayments.length > 0 &&
                        selectedPeriod?.status !== 'closed' && (
                          <div
                            className="inline-flex items-center gap-1 p-1 rounded-xl bg-amber-50 border border-amber-300"
                            title="Loan installment actions"
                          >
                            <span className="px-1 text-amber-700 inline-flex items-center select-none">
                              <Coins className="w-3 h-3" />
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRecordingLoanState({
                                  member,
                                  loanStatus: activeLoanStatus,
                                  editingLoanPayment: activeLoanStatus.monthPayments[0],
                                })
                              }
                              className="p-1.5 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 shadow-2xs"
                              title="Edit loan payment"
                              aria-label={`Edit loan payment for ${member.full_name}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmUndo({
                                  kind: 'loan',
                                  id: activeLoanStatus.monthPayments[0].id,
                                  label: `${formatINR(Number(activeLoanStatus.monthPayments[0].amount))} loan installment`,
                                })
                              }
                              className="p-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white shadow-2xs"
                              title="Undo loan payment"
                              aria-label={`Undo loan payment for ${member.full_name}`}
                            >
                              <Undo2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                      {!editRecordsMode &&
                        (verifiedTxs.length > 0 ||
                          Boolean(
                            hasVisibleLoan &&
                              activeLoanStatus &&
                              activeLoanStatus.monthPayments.length > 0
                          )) &&
                        (classification === 'paid' ? (
                          <span className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Records Done
                          </span>
                        ) : (
                          <>
                            {verifiedTxs.length > 0 && verifiedTotal >= minimumAmount && (
                              <span className="px-2.5 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                Sub Done
                              </span>
                            )}
                            {hasVisibleLoan &&
                              activeLoanStatus &&
                              activeLoanStatus.monthPayments.length > 0 &&
                              activeLoanStatus.isMonthLoanPaid && (
                                <span className="px-2.5 py-1.5 rounded-xl bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Loan Done
                                </span>
                              )}
                          </>
                        ))}

                      {canEdit &&
                        member.is_active &&
                        verifiedTotal < minimumAmount &&
                        selectedPeriod?.status !== 'closed' && (
                          <button
                            type="button"
                            onClick={() => onRecordPayment(member)}
                            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1 shadow-xs"
                          >
                            <IndianRupee className="w-3.5 h-3.5" />
                            Record Payment
                          </button>
                        )}

                      {canEdit &&
                        hasVisibleLoan &&
                        activeLoanStatus &&
                        member.is_active &&
                        activeLoanStatus.isDueInSelectedMonth &&
                        !activeLoanStatus.isMonthLoanPaid &&
                        selectedPeriod?.status !== 'closed' && (
                          <button
                            type="button"
                            onClick={() =>
                              setRecordingLoanState({ member, loanStatus: activeLoanStatus })
                            }
                            className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold inline-flex items-center gap-1 shadow-xs"
                          >
                            <Coins className="w-3.5 h-3.5" />
                            Loan Record
                          </button>
                        )}
                      </div>
                      {shortOrganisers && (
                        <span className="text-[10px] font-medium text-slate-400 leading-none">
                          by {shortOrganisers}
                        </span>
                      )}
                      {((confirmUndo?.kind === 'sub' &&
                        verifiedTxs[0]?.id === confirmUndo.id) ||
                        (confirmUndo?.kind === 'loan' &&
                          activeLoanStatus?.monthPayments[0]?.id === confirmUndo.id)) && (
                        <div className="mt-1 p-2 rounded-xl bg-white border border-red-200 flex items-center gap-2 text-xs shadow-2xs">
                          <span className="font-semibold text-red-700">
                            Undo {confirmUndo.label}?
                          </span>
                          <button
                            type="button"
                            disabled={undoing}
                            onClick={() => setConfirmUndo(null)}
                            className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={undoing}
                            onClick={() => void handleConfirmUndo()}
                            className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-bold"
                          >
                            {undoing ? 'Undoing...' : 'Yes, Undo'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <LoanDetailsModal
        isOpen={Boolean(viewingLoanMember)}
        onClose={() => setViewingLoanMember(null)}
        member={viewingLoanMember}
        loanStatus={viewingLoanMember ? loanStatusMap?.get(viewingLoanMember.id) ?? null : null}
        onRecordLoanInstallment={(targetMember, targetLoanStatus) =>
          setRecordingLoanState({ member: targetMember, loanStatus: targetLoanStatus })
        }
        onEditLoanPayment={(targetMember, targetLoanStatus, targetLoanPayment) =>
          setRecordingLoanState({
            member: targetMember,
            loanStatus: targetLoanStatus,
            editingLoanPayment: targetLoanPayment,
          })
        }
      />

      <RecordLoanPaymentModal
        isOpen={Boolean(recordingLoanState)}
        onClose={() => setRecordingLoanState(null)}
        member={recordingLoanState?.member ?? null}
        loanStatus={recordingLoanState?.loanStatus ?? null}
        editingLoanPayment={recordingLoanState?.editingLoanPayment ?? null}
      />
    </div>
  );
}
