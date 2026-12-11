import type {
  AdvancePaymentDetail,
  DailyLoanReportSummary,
  LoanPayment,
  LoanScheduleItem,
  Member,
  MemberLoan,
  MemberLoanMonthStatus,
  MonthlyLoanSummary,
  MonthlyPeriod,
  NextLoanCooldownInfo,
} from '../types/database';
import { toLocalDateKey } from './formatters';
import { getMonthLabel, getNextPeriod, getPeriodKey } from './periods';

export function getMemberTenureMonths(
  registrationDate: string,
  refDate: Date = new Date()
): number {
  const reg = new Date(registrationDate);
  if (Number.isNaN(reg.getTime())) return 0;

  let months =
    (refDate.getFullYear() - reg.getFullYear()) * 12 +
    (refDate.getMonth() - reg.getMonth());
  if (refDate.getDate() < reg.getDate()) {
    months -= 1;
  }
  return Math.max(0, months);
}

export function isMemberEligibleForLoan(
  member: Member,
  refDate: Date = new Date(),
  minTenureMonths: number = 4
): boolean {
  return (
    member.is_active &&
    getMemberTenureMonths(member.registration_date, refDate) >= Math.max(0, minTenureMonths)
  );
}

export function getFirstInstallmentPeriod(
  disbursedYear: number,
  disbursedMonth: number
): { year: number; month: number } {
  return getNextPeriod(disbursedYear, disbursedMonth);
}

export function suggestPriorPaidMonths(
  disbursedYear: number,
  disbursedMonth: number,
  selectedYear: number,
  selectedMonth: number,
  totalMonths: number
): number {
  const first = getFirstInstallmentPeriod(disbursedYear, disbursedMonth);
  const diff = (selectedYear - first.year) * 12 + (selectedMonth - first.month);
  if (diff <= 0) return 0;
  return Math.min(totalMonths, diff);
}

export function computeMemberLoanMonthStatus(params: {
  loan: MemberLoan;
  allLoanPayments: LoanPayment[];
  monthlyPeriods: MonthlyPeriod[];
  selectedYear: number;
  selectedMonth: number;
  selectedPeriodId: string | null;
  cooldownMonths?: number;
}): MemberLoanMonthStatus {
  const {
    loan,
    allLoanPayments,
    monthlyPeriods,
    selectedYear,
    selectedMonth,
    selectedPeriodId,
    cooldownMonths = 3,
  } = params;

  const periodById = new Map(monthlyPeriods.map((p) => [p.id, p]));
  const activePaymentsDesc = allLoanPayments
    .filter((lp) => lp.loan_id === loan.id && !lp.is_reversed)
    .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());
  const activePaymentsAsc = [...activePaymentsDesc].reverse();

  const first = getFirstInstallmentPeriod(loan.disbursed_year, loan.disbursed_month);
  const selectedKey = getPeriodKey(selectedYear, selectedMonth);

  const monthDiffFromFirst =
    (selectedYear - first.year) * 12 + (selectedMonth - first.month);
  const installmentNumberInSelectedMonth =
    monthDiffFromFirst >= 0 && monthDiffFromFirst < loan.total_months
      ? monthDiffFromFirst + 1
      : null;

  const totalLoanAmount = Number(loan.loan_amount);
  const baseInstallment = Math.max(1, Number(loan.monthly_installment));

  interface InternalSlot {
    installmentNumber: number;
    year: number;
    month: number;
    periodKey: string;
    label: string;
    isPrior: boolean;
    expectedAmount: number;
    paidAmount: number;
    advanceBeforeSelected: number;
    coveredByLabel: string | null;
  }

  const slots: InternalSlot[] = [];
  let cursor = { ...first };
  let cumulativeExpected = 0;
  for (let i = 1; i <= loan.total_months; i += 1) {
    const key = getPeriodKey(cursor.year, cursor.month);
    const label = getMonthLabel(cursor.year, cursor.month);
    const isLast = i === loan.total_months;
    const remainingTotal = Math.max(0, totalLoanAmount - cumulativeExpected);
    const expected = isLast ? remainingTotal : Math.min(baseInstallment, remainingTotal);
    cumulativeExpected += expected;
    const isPrior = i <= loan.prior_paid_months;

    slots.push({
      installmentNumber: i,
      year: cursor.year,
      month: cursor.month,
      periodKey: key,
      label,
      isPrior,
      expectedAmount: expected,
      paidAmount: isPrior ? expected : 0,
      advanceBeforeSelected: 0,
      coveredByLabel: null,
    });
    cursor = getNextPeriod(cursor.year, cursor.month);
  }

  // Cascade every chronological payment across unpaid schedule slots (handling advance months cleanly)
  const advancePaidRecords: AdvancePaymentDetail[] = [];
  for (const lp of activePaymentsAsc) {
    const lpPeriod = periodById.get(lp.monthly_period_id);
    const lpYear = lpPeriod?.year ?? new Date(lp.payment_date).getFullYear();
    const lpMonth = lpPeriod?.month ?? new Date(lp.payment_date).getMonth() + 1;
    const lpKey = lpPeriod?.period_key ?? getPeriodKey(lpYear, lpMonth);
    const lpLabel = getMonthLabel(lpYear, lpMonth);

    let left = Number(lp.amount);
    const touchedSlots: Array<{ slot: InternalSlot; partialLeft: number }> = [];

    for (const slot of slots) {
      if (left <= 0.001) break;
      const need = slot.expectedAmount - slot.paidAmount;
      if (need <= 0.001) continue;
      const take = Math.min(left, need);
      slot.paidAmount += take;
      if (slot.periodKey > lpKey) {
        slot.coveredByLabel = slot.coveredByLabel ?? lpLabel;
      }
      if (lpKey < selectedKey) {
        slot.advanceBeforeSelected += take;
      }
      touchedSlots.push({ slot, partialLeft: Math.max(0, slot.expectedAmount - slot.paidAmount) });
      left -= take;
    }

    const coversFutureSlot = touchedSlots.some((t) => t.slot.periodKey > lpKey);
    if (touchedSlots.length > 1 || coversFutureSlot) {
      const firstTouched = touchedSlots[0].slot;
      const fullTouched = touchedSlots.filter((t) => t.partialLeft <= 0.001);
      const lastTouched = touchedSlots[touchedSlots.length - 1];
      const rangeEnd = fullTouched.length > 0 ? fullTouched[fullTouched.length - 1].slot : lastTouched.slot;
      const coveredRange =
        firstTouched.installmentNumber === rangeEnd.installmentNumber
          ? `M${firstTouched.installmentNumber}`
          : `M${firstTouched.installmentNumber}–M${rangeEnd.installmentNumber}`;
      const deadlineLabel =
        lastTouched.partialLeft > 0.001
          ? `Till ${rangeEnd.label} (M${lastTouched.slot.installmentNumber} partial)`
          : `Covered till ${lastTouched.slot.label}`;

      advancePaidRecords.push({
        payment: lp,
        coveredRange,
        deadlineLabel,
      });
    }
  }

  const appPaidTotal = activePaymentsDesc.reduce((sum, lp) => sum + Number(lp.amount), 0);
  const totalPaidAllTime = Number(loan.prior_paid_amount) + appPaidTotal;
  const remainingLoanBalance = Math.max(0, totalLoanAmount - totalPaidAllTime);
  const isLoanFullyPaid = remainingLoanBalance <= 0.001 || loan.status === 'completed';

  const monthPayments = selectedPeriodId
    ? activePaymentsDesc.filter((lp) => lp.monthly_period_id === selectedPeriodId)
    : [];
  const paidInSelectedMonth = monthPayments.reduce((sum, lp) => sum + Number(lp.amount), 0);

  const selectedSlot =
    installmentNumberInSelectedMonth !== null
      ? slots[installmentNumberInSelectedMonth - 1]
      : null;

  const isInActiveSchedule =
    loan.status !== 'cancelled' &&
    selectedSlot !== null &&
    !selectedSlot.isPrior &&
    !isLoanFullyPaid;

  const dueAfterPriorAdvance = selectedSlot
    ? Math.max(0, selectedSlot.expectedAmount - selectedSlot.advanceBeforeSelected)
    : 0;

  const isAdvanceCoveredInSelectedMonth = Boolean(
    selectedSlot &&
      !selectedSlot.isPrior &&
      selectedSlot.advanceBeforeSelected > 0.001 &&
      dueAfterPriorAdvance <= 0.001
  );

  const dueAmountInSelectedMonth =
    isInActiveSchedule && dueAfterPriorAdvance > 0.001 ? dueAfterPriorAdvance : 0;

  const isDueInSelectedMonth = isInActiveSchedule && dueAmountInSelectedMonth > 0.001;
  const remainingInSelectedMonth = Math.max(0, dueAmountInSelectedMonth - paidInSelectedMonth);
  const isMonthLoanPaid = isDueInSelectedMonth
    ? paidInSelectedMonth + 0.001 >= dueAmountInSelectedMonth
    : true;

  const totalPaidMonths = isLoanFullyPaid
    ? loan.total_months
    : Math.min(loan.total_months, Math.floor(totalPaidAllTime / baseInstallment));
  const remainingMonths = Math.max(0, loan.total_months - totalPaidMonths);

  // Build final schedule items
  const schedule: LoanScheduleItem[] = slots.map((slot) => {
    let state: LoanScheduleItem['state'];
    if (slot.isPrior) {
      state = 'prior_paid';
    } else if (slot.paidAmount + 0.001 >= slot.expectedAmount) {
      state = slot.coveredByLabel ? 'advance_paid' : 'paid';
    } else if (slot.paidAmount > 0.001) {
      state = 'partial';
    } else if (slot.periodKey <= selectedKey) {
      state = 'due';
    } else {
      state = 'upcoming';
    }

    return {
      installmentNumber: slot.installmentNumber,
      year: slot.year,
      month: slot.month,
      periodKey: slot.periodKey,
      label: slot.label,
      state,
      paidAmount: slot.paidAmount,
      expectedAmount: slot.expectedAmount,
      coveredByLabel: slot.coveredByLabel,
    };
  });

  // Compute advance deadline & next due month across full schedule
  let lastCoveredSlot: InternalSlot | null = null;
  let firstUnpaidSlot: InternalSlot | null = null;
  for (const slot of slots) {
    if (slot.paidAmount + 0.001 >= slot.expectedAmount) {
      lastCoveredSlot = slot;
    } else if (!firstUnpaidSlot) {
      firstUnpaidSlot = slot;
    }
  }
  const hasFutureCoverageBeyondSelected = Boolean(
    !isLoanFullyPaid &&
      lastCoveredSlot &&
      !lastCoveredSlot.isPrior &&
      (lastCoveredSlot.periodKey > selectedKey || isAdvanceCoveredInSelectedMonth)
  );
  const advanceDeadlineLabel = hasFutureCoverageBeyondSelected && lastCoveredSlot
    ? `${lastCoveredSlot.label} (M${lastCoveredSlot.installmentNumber})`
    : null;
  const nextDueLabel =
    !isLoanFullyPaid && firstUnpaidSlot
      ? `${firstUnpaidSlot.label} (M${firstUnpaidSlot.installmentNumber})`
      : null;

  // Compute configurable cooldown waiting period after loan completion
  const safeCooldown = Math.max(0, Math.floor(cooldownMonths));
  let cooldownInfo: NextLoanCooldownInfo | null = null;
  if (isLoanFullyPaid && loan.status !== 'cancelled' && safeCooldown > 0) {
    let completedYear = loan.disbursed_year;
    let completedMonth = loan.disbursed_month;
    if (activePaymentsDesc.length > 0) {
      const latestLp = activePaymentsDesc[0];
      const lpPeriod = periodById.get(latestLp.monthly_period_id);
      completedYear = lpPeriod?.year ?? new Date(latestLp.payment_date).getFullYear();
      completedMonth = lpPeriod?.month ?? new Date(latestLp.payment_date).getMonth() + 1;
    } else if (loan.prior_paid_months > 0) {
      let c = { year: loan.disbursed_year, month: loan.disbursed_month };
      for (let k = 0; k < loan.prior_paid_months; k += 1) {
        c = getNextPeriod(c.year, c.month);
      }
      completedYear = c.year;
      completedMonth = c.month;
    }

    const requiredDiff = safeCooldown + 1;
    let eligible = { year: completedYear, month: completedMonth };
    for (let k = 0; k < requiredDiff; k += 1) {
      eligible = getNextPeriod(eligible.year, eligible.month);
    }

    const monthsDiff = (selectedYear - completedYear) * 12 + (selectedMonth - completedMonth);
    const isBlocked = monthsDiff < requiredDiff;
    const monthsRemaining = monthsDiff <= 0 ? safeCooldown : Math.max(0, requiredDiff - monthsDiff);
    const completedMonthLabel = getMonthLabel(completedYear, completedMonth);
    const eligibleFromLabel = getMonthLabel(eligible.year, eligible.month);

    cooldownInfo = {
      isBlocked,
      completedMonthLabel,
      eligibleFromLabel,
      monthsRemaining,
      reason: isBlocked
        ? `Previous loan completed in ${completedMonthLabel}. Member must complete ${safeCooldown} waiting month${safeCooldown === 1 ? '' : 's'} (${monthsRemaining} month${monthsRemaining === 1 ? '' : 's'} remaining; eligible from ${eligibleFromLabel}).`
        : `${safeCooldown}-month waiting period completed (eligible since ${eligibleFromLabel}).`,
    };
  }

  return {
    loan,
    installmentNumberInSelectedMonth,
    isDueInSelectedMonth,
    isAdvanceCoveredInSelectedMonth,
    paidInSelectedMonth,
    dueAmountInSelectedMonth,
    remainingInSelectedMonth,
    isMonthLoanPaid,
    totalPaidMonths,
    remainingMonths,
    totalPaidAllTime,
    remainingLoanBalance,
    isLoanFullyPaid,
    advanceDeadlineLabel,
    nextDueLabel,
    advancePaidRecords,
    cooldownInfo,
    monthPayments,
    schedule,
  };
}

export function buildMemberLoanStatusMap(params: {
  members: Member[];
  loans: MemberLoan[];
  allLoanPayments: LoanPayment[];
  monthlyPeriods: MonthlyPeriod[];
  selectedYear: number;
  selectedMonth: number;
  selectedPeriodId: string | null;
  cooldownMonths?: number;
}): Map<string, MemberLoanMonthStatus> {
  const {
    members,
    loans,
    allLoanPayments,
    monthlyPeriods,
    selectedYear,
    selectedMonth,
    selectedPeriodId,
    cooldownMonths = 3,
  } = params;

  const activeMemberIds = new Set(members.filter((m) => m.is_active).map((m) => m.id));
  const map = new Map<string, MemberLoanMonthStatus>();

  // Prefer active loans over completed ones if a member had multiple loans over time
  const sortedLoans = [...loans]
    .filter((l) => l.status !== 'cancelled' && activeMemberIds.has(l.member_id))
    .sort((a, b) => {
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (a.status !== 'active' && b.status === 'active') return 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  for (const loan of sortedLoans) {
    if (map.has(loan.member_id)) continue;
    const status = computeMemberLoanMonthStatus({
      loan,
      allLoanPayments,
      monthlyPeriods,
      selectedYear,
      selectedMonth,
      selectedPeriodId,
      cooldownMonths,
    });
    map.set(loan.member_id, status);
  }

  return map;
}

export function computeMonthlyLoanSummary(params: {
  loanStatusMap: Map<string, MemberLoanMonthStatus>;
  allLoanPayments: LoanPayment[];
  selectedPeriodId: string | null;
}): MonthlyLoanSummary {
  const { loanStatusMap, allLoanPayments, selectedPeriodId } = params;

  let totalLoanMembers = 0;
  let paidLoanMembersCount = 0;
  let pendingLoanMembersCount = 0;

  for (const status of loanStatusMap.values()) {
    if (
      !status.isDueInSelectedMonth &&
      !status.isAdvanceCoveredInSelectedMonth &&
      status.paidInSelectedMonth <= 0
    ) {
      continue;
    }
    totalLoanMembers += 1;
    if (status.isMonthLoanPaid) {
      paidLoanMembersCount += 1;
    } else {
      pendingLoanMembersCount += 1;
    }
  }

  let totalLoanCollected = 0;
  let upiLoanCollected = 0;
  let cashLoanCollected = 0;

  if (selectedPeriodId) {
    for (const lp of allLoanPayments) {
      if (lp.is_reversed || lp.monthly_period_id !== selectedPeriodId) continue;
      const amt = Number(lp.amount);
      totalLoanCollected += amt;
      if (lp.payment_mode === 'UPI') upiLoanCollected += amt;
      else if (lp.payment_mode === 'Cash') cashLoanCollected += amt;
    }
  }

  return {
    totalLoanMembers,
    paidLoanMembersCount,
    pendingLoanMembersCount,
    totalLoanCollected,
    upiLoanCollected,
    cashLoanCollected,
  };
}

export function computeDailyLoanReport(
  dateKey: string,
  allLoanPayments: LoanPayment[],
  members: Member[]
): DailyLoanReportSummary {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const matching = allLoanPayments
    .filter((lp) => !lp.is_reversed && toLocalDateKey(lp.payment_date) === dateKey)
    .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());

  let totalLoanCollected = 0;
  let upiLoanCollected = 0;
  let cashLoanCollected = 0;
  const payingIds = new Set<string>();

  for (const lp of matching) {
    const amt = Number(lp.amount);
    totalLoanCollected += amt;
    if (lp.payment_mode === 'UPI') upiLoanCollected += amt;
    else if (lp.payment_mode === 'Cash') cashLoanCollected += amt;
    payingIds.add(lp.member_id);
  }

  return {
    dateKey,
    totalLoanCollected,
    payingLoanMembersCount: payingIds.size,
    upiLoanCollected,
    cashLoanCollected,
    transactions: matching.map((payment) => ({
      payment,
      member: memberMap.get(payment.member_id),
    })),
  };
}
