import type {
  DailyReportSummary,
  Member,
  MemberLoanMonthStatus,
  MemberMonthlyStatus,
  MonthlyPeriod,
  MonthlySummary,
  Payment,
} from '../types/database';
import { compareSerialNumbers, toLocalDateKey } from './formatters';

export const PREVIOUS_PAYMENT_ADJUSTMENT_NOTE = 'Previous payment adjustment (no date)';

export function isPreviousPaymentAdjustment(payment: Pick<Payment, 'notes'>): boolean {
  return (payment.notes ?? '').startsWith('Previous payment adjustment');
}

export function isCountedPayment(payment: Payment): boolean {
  return payment.verification_status === 'verified' && !payment.is_reversed;
}

export function computeMemberMonthlyStatuses(
  members: Member[],
  periodPayments: Payment[],
  minimumAmount: number,
  loanStatusMap?: Map<string, MemberLoanMonthStatus>
): MemberMonthlyStatus[] {
  const paymentsByMember = new Map<string, Payment[]>();
  for (const payment of periodPayments) {
    const existing = paymentsByMember.get(payment.member_id);
    if (existing) {
      existing.push(payment);
    } else {
      paymentsByMember.set(payment.member_id, [payment]);
    }
  }

  const sortedMembers = [...members].sort((a, b) =>
    compareSerialNumbers(a.serial_number, b.serial_number)
  );

  return sortedMembers.map((member) => {
    const memberPayments = (paymentsByMember.get(member.id) ?? []).sort(
      (a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime()
    );

    let verifiedTotal = 0;
    let pendingVerificationTotal = 0;
    let instalmentCount = 0;

    for (const payment of memberPayments) {
      if (payment.is_reversed) continue;
      if (payment.verification_status === 'verified') {
        verifiedTotal += Number(payment.amount);
        instalmentCount += 1;
      } else if (payment.verification_status === 'pending') {
        pendingVerificationTotal += Number(payment.amount);
      }
    }

    const loanStatus = loanStatusMap?.get(member.id) ?? null;

    if (!member.is_active) {
      return {
        member,
        verifiedTotal,
        pendingVerificationTotal,
        remainingBalance: 0,
        classification: 'inactive',
        isPartial: false,
        instalmentCount,
        payments: memberPayments,
        loanStatus,
      };
    }

    const isSubPaid = verifiedTotal >= minimumAmount;
    const isLoanCleared = loanStatus ? loanStatus.isMonthLoanPaid : true;
    const isPaid = isSubPaid && isLoanCleared;
    const remainingBalance = isSubPaid ? 0 : Math.max(0, minimumAmount - verifiedTotal);
    const isPartial = verifiedTotal > 0 && verifiedTotal < minimumAmount;

    return {
      member,
      verifiedTotal,
      pendingVerificationTotal,
      remainingBalance,
      classification: isPaid ? 'paid' : 'pending',
      isPartial,
      instalmentCount,
      payments: memberPayments,
      loanStatus,
    };
  });
}

export function computeMonthlySummary(
  members: Member[],
  periodPayments: Payment[],
  period: Pick<MonthlyPeriod, 'period_key' | 'minimum_amount'>,
  loanStatusMap?: Map<string, MemberLoanMonthStatus>
): MonthlySummary {
  const statuses = computeMemberMonthlyStatuses(
    members,
    periodPayments,
    Number(period.minimum_amount),
    loanStatusMap
  );

  let totalActiveMembers = 0;
  let inactiveMembersCount = 0;
  let paidMembersCount = 0;
  let pendingMembersCount = 0;
  let partialMembersCount = 0;

  for (const status of statuses) {
    if (status.classification === 'inactive') {
      inactiveMembersCount += 1;
      continue;
    }
    totalActiveMembers += 1;
    if (status.classification === 'paid') {
      paidMembersCount += 1;
    } else {
      pendingMembersCount += 1;
      if (status.isPartial) {
        partialMembersCount += 1;
      }
    }
  }

  let totalCollected = 0;
  let upiCollected = 0;
  let cashCollected = 0;

  for (const payment of periodPayments) {
    if (!isCountedPayment(payment)) continue;
    const amt = Number(payment.amount);
    totalCollected += amt;
    if (payment.payment_mode === 'UPI') {
      upiCollected += amt;
    } else if (payment.payment_mode === 'Cash') {
      cashCollected += amt;
    }
  }

  const completionPercentage =
    totalActiveMembers > 0
      ? Math.round((paidMembersCount / totalActiveMembers) * 1000) / 10
      : 0;

  return {
    periodKey: period.period_key,
    minimumAmount: Number(period.minimum_amount),
    totalActiveMembers,
    inactiveMembersCount,
    paidMembersCount,
    pendingMembersCount,
    partialMembersCount,
    totalCollected,
    upiCollected,
    cashCollected,
    completionPercentage,
  };
}

export function computeDailyReport(
  dateKey: string,
  allPayments: Payment[],
  members: Member[]
): DailyReportSummary {
  const memberMap = new Map<string, Member>();
  for (const m of members) {
    memberMap.set(m.id, m);
  }

  const matching = allPayments
    .filter((payment) => isCountedPayment(payment) && toLocalDateKey(payment.payment_date) === dateKey)
    .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());

  let totalCollected = 0;
  let upiCollected = 0;
  let cashCollected = 0;
  const payingMemberIds = new Set<string>();

  for (const payment of matching) {
    const amt = Number(payment.amount);
    totalCollected += amt;
    if (payment.payment_mode === 'UPI') {
      upiCollected += amt;
    } else if (payment.payment_mode === 'Cash') {
      cashCollected += amt;
    }
    payingMemberIds.add(payment.member_id);
  }

  return {
    dateKey,
    totalCollected,
    payingMembersCount: payingMemberIds.size,
    upiCollected,
    cashCollected,
    transactions: matching.map((payment) => ({
      payment,
      member: memberMap.get(payment.member_id),
    })),
  };
}

export interface MemberAdvanceInfo {
  futureAmounts: number[];
  futureTotal: number;
  hasSelectedMonthAdvancePayment: boolean;
}

/**
 * Computes per-member future advance payment amounts (chronological by period_key)
 * and whether the member's selected-month payment was made in advance.
 */
export function computeMemberAdvanceInfo(
  payments: Payment[],
  monthlyPeriods: MonthlyPeriod[],
  selectedPeriodKey: string
): Map<string, MemberAdvanceInfo> {
  const periodById = new Map(monthlyPeriods.map((p) => [p.id, p]));
  const futureByMemberPeriod = new Map<string, Map<string, number>>();
  const selectedAdvanceMembers = new Set<string>();

  for (const p of payments) {
    if (!isCountedPayment(p)) continue;
    const period = periodById.get(p.monthly_period_id);
    if (!period) continue;

    if (period.period_key === selectedPeriodKey) {
      const noteText = (p.notes ?? '').toLowerCase();
      const payDate = new Date(p.payment_date);
      const payMonthKey = Number.isNaN(payDate.getTime())
        ? null
        : `${payDate.getFullYear()}-${String(payDate.getMonth() + 1).padStart(2, '0')}`;
      if (
        noteText.includes('advance') ||
        (payMonthKey !== null && payMonthKey < selectedPeriodKey)
      ) {
        selectedAdvanceMembers.add(p.member_id);
      }
      continue;
    }

    if (period.period_key > selectedPeriodKey) {
      let byPeriod = futureByMemberPeriod.get(p.member_id);
      if (!byPeriod) {
        byPeriod = new Map<string, number>();
        futureByMemberPeriod.set(p.member_id, byPeriod);
      }
      byPeriod.set(
        period.period_key,
        (byPeriod.get(period.period_key) ?? 0) + Number(p.amount)
      );
    }
  }

  const result = new Map<string, MemberAdvanceInfo>();
  const allMemberIds = new Set<string>([
    ...futureByMemberPeriod.keys(),
    ...selectedAdvanceMembers,
  ]);

  for (const memberId of allMemberIds) {
    const byPeriod = futureByMemberPeriod.get(memberId);
    const futureAmounts = byPeriod
      ? Array.from(byPeriod.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([, amt]) => amt)
          .filter((amt) => amt > 0)
      : [];
    const futureTotal = futureAmounts.reduce((sum, amt) => sum + amt, 0);
    result.set(memberId, {
      futureAmounts,
      futureTotal,
      hasSelectedMonthAdvancePayment: selectedAdvanceMembers.has(memberId),
    });
  }

  return result;
}
