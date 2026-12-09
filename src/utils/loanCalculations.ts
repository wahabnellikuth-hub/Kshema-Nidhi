import type {
  DailyLoanReportSummary,
  LoanPayment,
  LoanScheduleItem,
  Member,
  MemberLoan,
  MemberLoanMonthStatus,
  MonthlyLoanSummary,
  MonthlyPeriod,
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
  refDate: Date = new Date()
): boolean {
  return member.is_active && getMemberTenureMonths(member.registration_date, refDate) >= 4;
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
}): MemberLoanMonthStatus {
  const {
    loan,
    allLoanPayments,
    monthlyPeriods,
    selectedYear,
    selectedMonth,
    selectedPeriodId,
  } = params;

  const periodById = new Map(monthlyPeriods.map((p) => [p.id, p]));
  const activePayments = allLoanPayments
    .filter((lp) => lp.loan_id === loan.id && !lp.is_reversed)
    .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());

  const first = getFirstInstallmentPeriod(loan.disbursed_year, loan.disbursed_month);
  const selectedKey = getPeriodKey(selectedYear, selectedMonth);

  const monthDiffFromFirst =
    (selectedYear - first.year) * 12 + (selectedMonth - first.month);
  const installmentNumberInSelectedMonth =
    monthDiffFromFirst >= 0 && monthDiffFromFirst < loan.total_months
      ? monthDiffFromFirst + 1
      : null;

  // Payments grouped by period key
  const paidByPeriodKey = new Map<string, number>();
  for (const lp of activePayments) {
    const p = periodById.get(lp.monthly_period_id);
    if (!p) continue;
    paidByPeriodKey.set(
      p.period_key,
      (paidByPeriodKey.get(p.period_key) ?? 0) + Number(lp.amount)
    );
  }

  const appPaidTotal = activePayments.reduce((sum, lp) => sum + Number(lp.amount), 0);
  const totalPaidAllTime = Number(loan.prior_paid_amount) + appPaidTotal;
  const remainingLoanBalance = Math.max(0, Number(loan.loan_amount) - totalPaidAllTime);
  const isLoanFullyPaid = remainingLoanBalance <= 0.001 || loan.status === 'completed';

  // Calculate how much balance remained entering the selected month
  let paidBeforeSelectedMonth = Number(loan.prior_paid_amount);
  for (const lp of activePayments) {
    const p = periodById.get(lp.monthly_period_id);
    if (!p) continue;
    if (p.year < selectedYear || (p.year === selectedYear && p.month < selectedMonth)) {
      paidBeforeSelectedMonth += Number(lp.amount);
    }
  }
  const remainingEnteringSelectedMonth = Math.max(
    0,
    Number(loan.loan_amount) - paidBeforeSelectedMonth
  );

  const monthPayments = selectedPeriodId
    ? activePayments.filter((lp) => lp.monthly_period_id === selectedPeriodId)
    : [];
  const paidInSelectedMonth = monthPayments.reduce((sum, lp) => sum + Number(lp.amount), 0);

  const isInActiveSchedule =
    loan.status !== 'cancelled' &&
    installmentNumberInSelectedMonth !== null &&
    installmentNumberInSelectedMonth > loan.prior_paid_months &&
    remainingEnteringSelectedMonth > 0.001;

  const dueAmountInSelectedMonth = isInActiveSchedule
    ? Math.min(Number(loan.monthly_installment), remainingEnteringSelectedMonth)
    : 0;

  const isDueInSelectedMonth = isInActiveSchedule && dueAmountInSelectedMonth > 0.001;
  const remainingInSelectedMonth = Math.max(0, dueAmountInSelectedMonth - paidInSelectedMonth);
  const isMonthLoanPaid = isDueInSelectedMonth
    ? paidInSelectedMonth + 0.001 >= dueAmountInSelectedMonth
    : true;

  const totalPaidMonths = isLoanFullyPaid
    ? loan.total_months
    : Math.min(
        loan.total_months,
        Math.floor(totalPaidAllTime / Math.max(1, Number(loan.monthly_installment)))
      );
  const remainingMonths = Math.max(0, loan.total_months - totalPaidMonths);

  // Build N-month schedule
  const schedule: LoanScheduleItem[] = [];
  let cursor = { ...first };
  for (let i = 1; i <= loan.total_months; i += 1) {
    const key = getPeriodKey(cursor.year, cursor.month);
    const label = getMonthLabel(cursor.year, cursor.month);
    const isPrior = i <= loan.prior_paid_months;
    const paidInSlot = isPrior
      ? Number(loan.monthly_installment)
      : paidByPeriodKey.get(key) ?? 0;

    let state: LoanScheduleItem['state'];
    if (isPrior) {
      state = 'prior_paid';
    } else if (paidInSlot + 0.001 >= Number(loan.monthly_installment)) {
      state = 'paid';
    } else if (paidInSlot > 0) {
      state = 'partial';
    } else if (key <= selectedKey) {
      state = 'due';
    } else {
      state = 'upcoming';
    }

    schedule.push({
      installmentNumber: i,
      year: cursor.year,
      month: cursor.month,
      periodKey: key,
      label,
      state,
      paidAmount: paidInSlot,
      expectedAmount: Number(loan.monthly_installment),
    });

    cursor = getNextPeriod(cursor.year, cursor.month);
  }

  return {
    loan,
    installmentNumberInSelectedMonth,
    isDueInSelectedMonth,
    paidInSelectedMonth,
    dueAmountInSelectedMonth,
    remainingInSelectedMonth,
    isMonthLoanPaid,
    totalPaidMonths,
    remainingMonths,
    totalPaidAllTime,
    remainingLoanBalance,
    isLoanFullyPaid,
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
}): Map<string, MemberLoanMonthStatus> {
  const {
    members,
    loans,
    allLoanPayments,
    monthlyPeriods,
    selectedYear,
    selectedMonth,
    selectedPeriodId,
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
    if (!status.isDueInSelectedMonth && status.paidInSelectedMonth <= 0) {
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
