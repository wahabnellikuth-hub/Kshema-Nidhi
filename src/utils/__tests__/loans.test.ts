import { describe, expect, it } from 'vitest';
import type { LoanPayment, Member, MemberLoan, MonthlyPeriod, Payment } from '../../types/database';
import {
  buildMemberLoanStatusMap,
  computeDailyLoanReport,
  computeMemberLoanMonthStatus,
  computeMonthlyLoanSummary,
  getMemberTenureMonths,
  isMemberEligibleForLoan,
  suggestPriorPaidMonths,
} from '../loanCalculations';
import { computeMemberMonthlyStatuses, computeMonthlySummary } from '../calculations';
import {
  buildCategoryMembersWhatsAppText,
  buildReminderMessage,
  DEFAULT_REMINDER_TEMPLATE,
} from '../whatsapp';

const baseMember = (overrides: Partial<Member> & { id: string; serial_number: string }): Member => ({
  full_name: 'Member',
  mobile_number: '9876543210',
  registration_date: '2026-04-01',
  is_active: true,
  inactive_reason: null,
  created_by: null,
  created_at: '2026-04-01T00:00:00Z',
  updated_at: '2026-04-01T00:00:00Z',
  ...overrides,
});

const periods: MonthlyPeriod[] = [
  {
    id: 'p-2026-12',
    year: 2026,
    month: 12,
    period_key: '2026-12',
    minimum_amount: 200,
    status: 'open',
    closed_at: null,
    closed_by: null,
    notes: null,
    created_at: '2026-12-01T00:00:00Z',
  },
];

describe('Interest-free community loan calculations', () => {
  it('checks 4-month community membership eligibility accurately', () => {
    const aprilMember = baseMember({ id: 'm1', serial_number: '1', registration_date: '2026-04-01' });
    const octMember = baseMember({ id: 'm2', serial_number: '2', registration_date: '2026-10-15' });

    const decRef = new Date('2026-12-09T10:00:00');
    expect(getMemberTenureMonths(aprilMember.registration_date, decRef)).toBe(8);
    expect(isMemberEligibleForLoan(aprilMember, decRef)).toBe(true);
    expect(getMemberTenureMonths(octMember.registration_date, decRef)).toBe(1);
    expect(isMemberEligibleForLoan(octMember, decRef)).toBe(false);
  });

  it('calculates July 2026 loan viewed in December 2026 as 5th month with 4 paid and 6 remaining', () => {
    expect(suggestPriorPaidMonths(2026, 7, 2026, 12, 10)).toBe(4);

    const loan: MemberLoan = {
      id: 'loan-1',
      member_id: 'm1',
      loan_amount: 10000,
      total_months: 10,
      monthly_installment: 1000,
      disbursed_year: 2026,
      disbursed_month: 7,
      disbursed_date: '2026-07-05T10:00:00Z',
      prior_paid_months: 4,
      prior_paid_amount: 4000,
      status: 'active',
      notes: null,
      recorded_by: 'org-1',
      recorded_by_name: 'Wahab',
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
    };

    const beforeDec = computeMemberLoanMonthStatus({
      loan,
      allLoanPayments: [],
      monthlyPeriods: periods,
      selectedYear: 2026,
      selectedMonth: 12,
      selectedPeriodId: 'p-2026-12',
    });

    expect(beforeDec.installmentNumberInSelectedMonth).toBe(5);
    expect(beforeDec.isDueInSelectedMonth).toBe(true);
    expect(beforeDec.dueAmountInSelectedMonth).toBe(1000);
    expect(beforeDec.totalPaidMonths).toBe(4);
    expect(beforeDec.remainingMonths).toBe(6);
    expect(beforeDec.remainingLoanBalance).toBe(6000);
    expect(beforeDec.isMonthLoanPaid).toBe(false);

    // Now pay Dec 5th instalment of ₹1,000
    const decLoanPayment: LoanPayment = {
      id: 'lp-1',
      loan_id: 'loan-1',
      member_id: 'm1',
      monthly_period_id: 'p-2026-12',
      installment_number: 5,
      amount: 1000,
      payment_mode: 'UPI',
      payment_date: '2026-12-09T11:00:00',
      recorded_by: 'org-1',
      recorded_by_name: 'Wahab',
      notes: null,
      client_request_id: null,
      is_reversed: false,
      reversed_by: null,
      reversed_at: null,
      reversal_reason: null,
      created_at: '2026-12-09T11:00:00Z',
      updated_at: '2026-12-09T11:00:00Z',
    };

    const afterDec = computeMemberLoanMonthStatus({
      loan,
      allLoanPayments: [decLoanPayment],
      monthlyPeriods: periods,
      selectedYear: 2026,
      selectedMonth: 12,
      selectedPeriodId: 'p-2026-12',
    });

    expect(afterDec.isMonthLoanPaid).toBe(true);
    expect(afterDec.totalPaidMonths).toBe(5);
    expect(afterDec.remainingMonths).toBe(5);
    expect(afterDec.remainingLoanBalance).toBe(5000);
  });

  it('requires both subscription and loan installment to become Paid and formats 200+1000 in WhatsApp list', () => {
    const basheer = baseMember({ id: 'm5', serial_number: '5', full_name: 'Basheer' });
    const loan: MemberLoan = {
      id: 'loan-5',
      member_id: 'm5',
      loan_amount: 10000,
      total_months: 10,
      monthly_installment: 1000,
      disbursed_year: 2026,
      disbursed_month: 7,
      disbursed_date: '2026-07-05T10:00:00Z',
      prior_paid_months: 4,
      prior_paid_amount: 4000,
      status: 'active',
      notes: null,
      recorded_by: 'org-1',
      recorded_by_name: 'Wahab',
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
    };

    const subPayment: Payment = {
      id: 'sub-5',
      member_id: 'm5',
      monthly_period_id: 'p-2026-12',
      amount: 200,
      payment_mode: 'Cash',
      payment_date: '2026-12-09T10:00:00',
      verification_status: 'verified',
      recorded_by: 'org-1',
      recorded_by_name: 'Wahab',
      verified_by: 'org-1',
      verified_at: '2026-12-09T10:00:00',
      notes: null,
      client_request_id: null,
      is_reversed: false,
      reversed_by: null,
      reversed_at: null,
      reversal_reason: null,
      created_at: '2026-12-09T10:00:00Z',
      updated_at: '2026-12-09T10:00:00Z',
    };

    // Only subscription paid, loan unpaid -> still PENDING
    const mapUnpaid = buildMemberLoanStatusMap({
      members: [basheer],
      loans: [loan],
      allLoanPayments: [],
      monthlyPeriods: periods,
      selectedYear: 2026,
      selectedMonth: 12,
      selectedPeriodId: 'p-2026-12',
    });
    const pendingStatuses = computeMemberMonthlyStatuses([basheer], [subPayment], 200, mapUnpaid);
    expect(pendingStatuses[0].classification).toBe('pending');

    // Now loan installment also paid -> PAID, and subscription total stays 200 (loan tracked separately)
    const loanPayment: LoanPayment = {
      id: 'lp-5',
      loan_id: 'loan-5',
      member_id: 'm5',
      monthly_period_id: 'p-2026-12',
      installment_number: 5,
      amount: 1000,
      payment_mode: 'UPI',
      payment_date: '2026-12-09T11:30:00',
      recorded_by: 'org-1',
      recorded_by_name: 'Wahab',
      notes: null,
      client_request_id: null,
      is_reversed: false,
      reversed_by: null,
      reversed_at: null,
      reversal_reason: null,
      created_at: '2026-12-09T11:30:00Z',
      updated_at: '2026-12-09T11:30:00Z',
    };

    const mapPaid = buildMemberLoanStatusMap({
      members: [basheer],
      loans: [loan],
      allLoanPayments: [loanPayment],
      monthlyPeriods: periods,
      selectedYear: 2026,
      selectedMonth: 12,
      selectedPeriodId: 'p-2026-12',
    });
    const paidStatuses = computeMemberMonthlyStatuses([basheer], [subPayment], 200, mapPaid);
    expect(paidStatuses[0].classification).toBe('paid');

    const subSummary = computeMonthlySummary(
      [basheer],
      [subPayment],
      { period_key: '2026-12', minimum_amount: 200 },
      mapPaid
    );
    expect(subSummary.totalCollected).toBe(200);
    expect(subSummary.paidMembersCount).toBe(1);

    const loanSummary = computeMonthlyLoanSummary({
      loanStatusMap: mapPaid,
      allLoanPayments: [loanPayment],
      selectedPeriodId: 'p-2026-12',
    });
    expect(loanSummary.totalLoanCollected).toBe(1000);
    expect(loanSummary.paidLoanMembersCount).toBe(1);
    expect(loanSummary.pendingLoanMembersCount).toBe(0);

    const dailyLoan = computeDailyLoanReport('2026-12-09', [loanPayment], [basheer]);
    expect(dailyLoan.totalLoanCollected).toBe(1000);
    expect(dailyLoan.payingLoanMembersCount).toBe(1);

    const unpaidMember = baseMember({ id: 'm6', serial_number: '6', full_name: 'Kareem' });
    const unpaidStatuses = computeMemberMonthlyStatuses([unpaidMember], [], 200);
    const unpaidWaText = buildCategoryMembersWhatsAppText({
      category: 'all',
      monthLabel: 'December 2026',
      statuses: unpaidStatuses,
      totalActiveMembers: 1,
    });
    expect(unpaidWaText).toContain('\n6. Kareem\n');

    const pendingWaText = buildCategoryMembersWhatsAppText({
      category: 'all',
      monthLabel: 'December 2026',
      statuses: pendingStatuses,
      totalActiveMembers: 1,
    });
    expect(pendingWaText).toContain('5. Basheer 200✅');
    expect(pendingWaText).not.toContain('[Loan');

    const waText = buildCategoryMembersWhatsAppText({
      category: 'all',
      monthLabel: 'December 2026',
      statuses: paidStatuses,
      totalActiveMembers: 1,
    });
    expect(waText).toContain('5. Basheer 🆑 200+1000✅');
    expect(waText).not.toContain('Loan Paid:');

    // First loan installment (prior_paid_months = 0, installmentNumberInSelectedMonth = 1) adds +50 charge
    const firstInstStatus = paidStatuses.map((s) =>
      s.loanStatus
        ? {
            ...s,
            loanStatus: {
              ...s.loanStatus,
              installmentNumberInSelectedMonth: 1,
              loan: { ...s.loanStatus.loan, prior_paid_months: 0 },
            },
          }
        : s
    );
    const firstInstWaText = buildCategoryMembersWhatsAppText({
      category: 'all',
      monthLabel: 'December 2026',
      statuses: firstInstStatus,
      totalActiveMembers: 1,
    });
    expect(firstInstWaText).toContain('5. Basheer 🆑 200+1000+50✅');
  });

  it('includes Malayalam loan month reminder alongside subscription when due', () => {
    const bothDueMsg = buildReminderMessage(DEFAULT_REMINDER_TEMPLATE, {
      serialNumber: '7',
      memberName: 'Basheer',
      minimumAmount: 200,
      monthLabel: 'December 2026',
      deadline: '1st–10th',
      paidSoFar: 0,
      remainingBalance: 200,
      todayDate: '09 Dec 2026',
      loanDueAmount: 1000,
      loanInstallmentMonth: 7,
      loanTotalMonths: 10,
    });
    expect(bothDueMsg).toContain('വരിസംഖ്യ (₹200), 7-ാം മാസത്തെ വായ്പ തിരിച്ചടവ് (₹1,000)');

    const onlyLoanDueMsg = buildReminderMessage(DEFAULT_REMINDER_TEMPLATE, {
      serialNumber: '7',
      memberName: 'Basheer',
      minimumAmount: 200,
      monthLabel: 'December 2026',
      deadline: '1st–10th',
      paidSoFar: 200,
      remainingBalance: 0,
      todayDate: '09 Dec 2026',
      loanDueAmount: 1000,
      loanInstallmentMonth: 7,
      loanTotalMonths: 10,
    });
    expect(onlyLoanDueMsg).toContain('7-ാം മാസത്തെ വായ്പ തിരിച്ചടവ് (₹1,000)');
    expect(onlyLoanDueMsg).not.toContain('വരിസംഖ്യ (₹200)');
  });

  it('cascades partial advance payments across future months, clears M5-M10 when paid in full, and enforces 3-month cooldown', () => {
    const periodsExtended: MonthlyPeriod[] = [
      ...periods,
      { id: 'p-2027-01', year: 2027, month: 1, period_key: '2027-01', minimum_amount: 200, status: 'open', closed_at: null, closed_by: null, notes: null, created_at: '' },
      { id: 'p-2027-02', year: 2027, month: 2, period_key: '2027-02', minimum_amount: 200, status: 'open', closed_at: null, closed_by: null, notes: null, created_at: '' },
      { id: 'p-2027-03', year: 2027, month: 3, period_key: '2027-03', minimum_amount: 200, status: 'open', closed_at: null, closed_by: null, notes: null, created_at: '' },
      { id: 'p-2027-04', year: 2027, month: 4, period_key: '2027-04', minimum_amount: 200, status: 'open', closed_at: null, closed_by: null, notes: null, created_at: '' },
    ];

    const loan: MemberLoan = {
      id: 'loan-adv',
      member_id: 'm1',
      loan_amount: 10000,
      total_months: 10,
      monthly_installment: 1000,
      disbursed_year: 2026,
      disbursed_month: 7,
      disbursed_date: '2026-07-05T10:00:00Z',
      prior_paid_months: 4,
      prior_paid_amount: 4000,
      status: 'active',
      notes: null,
      recorded_by: 'org-1',
      recorded_by_name: 'Wahab',
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
    };

    // 1. Pay 3 months in Dec 2026 (₹3,000 covers M5 Dec, M6 Jan 2027, M7 Feb 2027)
    const advPay3m: LoanPayment = {
      id: 'lp-adv-3m',
      loan_id: 'loan-adv',
      member_id: 'm1',
      monthly_period_id: 'p-2026-12',
      installment_number: 5,
      amount: 3000,
      payment_mode: 'UPI',
      payment_date: '2026-12-10T10:00:00Z',
      recorded_by: 'org-1',
      recorded_by_name: 'Wahab',
      notes: null,
      client_request_id: null,
      is_reversed: false,
      reversed_by: null,
      reversed_at: null,
      reversal_reason: null,
      created_at: '2026-12-10T10:00:00Z',
      updated_at: '2026-12-10T10:00:00Z',
    };

    const janStatus = computeMemberLoanMonthStatus({
      loan,
      allLoanPayments: [advPay3m],
      monthlyPeriods: periodsExtended,
      selectedYear: 2027,
      selectedMonth: 1,
      selectedPeriodId: 'p-2027-01',
    });

    expect(janStatus.isAdvanceCoveredInSelectedMonth).toBe(true);
    expect(janStatus.isDueInSelectedMonth).toBe(false);
    expect(janStatus.remainingInSelectedMonth).toBe(0);
    expect(janStatus.isMonthLoanPaid).toBe(true);
    expect(janStatus.advanceDeadlineLabel).toContain('February 2027');
    expect(janStatus.nextDueLabel).toContain('March 2027 (M8)');
    expect(janStatus.advancePaidRecords[0].coveredRange).toBe('M5–M7');
    expect(janStatus.schedule[5].state).toBe('advance_paid');

    // March 2027 (M8) resumes as due
    const marStatus = computeMemberLoanMonthStatus({
      loan,
      allLoanPayments: [advPay3m],
      monthlyPeriods: periodsExtended,
      selectedYear: 2027,
      selectedMonth: 3,
      selectedPeriodId: 'p-2027-03',
    });
    expect(marStatus.isDueInSelectedMonth).toBe(true);
    expect(marStatus.dueAmountInSelectedMonth).toBe(1000);

    // 2. Pay M5-M10 in full (₹6,000 in Dec 2026) -> Loan Paid + 3-month cooldown till April 2027
    const fullPayDec: LoanPayment = {
      ...advPay3m,
      id: 'lp-full',
      amount: 6000,
    };

    const decFullStatus = computeMemberLoanMonthStatus({
      loan,
      allLoanPayments: [fullPayDec],
      monthlyPeriods: periodsExtended,
      selectedYear: 2026,
      selectedMonth: 12,
      selectedPeriodId: 'p-2026-12',
    });
    expect(decFullStatus.isLoanFullyPaid).toBe(true);
    expect(decFullStatus.advancePaidRecords[0].coveredRange).toBe('M5–M10');
    expect(decFullStatus.cooldownInfo?.isBlocked).toBe(true);
    expect(decFullStatus.cooldownInfo?.monthsRemaining).toBe(3);
    expect(decFullStatus.cooldownInfo?.eligibleFromLabel).toBe('April 2027');

    // Check Feb 2027 (still blocked, 2 months left) vs April 2027 (unlocked after 3 waiting months Jan, Feb, Mar)
    const febCooldown = computeMemberLoanMonthStatus({
      loan,
      allLoanPayments: [fullPayDec],
      monthlyPeriods: periodsExtended,
      selectedYear: 2027,
      selectedMonth: 2,
      selectedPeriodId: 'p-2027-02',
    });
    expect(febCooldown.cooldownInfo?.isBlocked).toBe(true);
    expect(febCooldown.cooldownInfo?.monthsRemaining).toBe(2);

    const aprUnlocked = computeMemberLoanMonthStatus({
      loan,
      allLoanPayments: [fullPayDec],
      monthlyPeriods: periodsExtended,
      selectedYear: 2027,
      selectedMonth: 4,
      selectedPeriodId: 'p-2027-04',
    });
    expect(aprUnlocked.cooldownInfo?.isBlocked).toBe(false);
    expect(aprUnlocked.cooldownInfo?.monthsRemaining).toBe(0);
  });

  it('supports configurable tenure eligibility, repayment months, and cooldown waiting periods', () => {
    const member = baseMember({
      id: 'm10',
      serial_number: '10',
      registration_date: '2026-07-01',
    });
    const ref = new Date('2026-12-10T10:00:00Z'); // 5 months tenure
    expect(isMemberEligibleForLoan(member, ref, 4)).toBe(true);
    expect(isMemberEligibleForLoan(member, ref, 6)).toBe(false);

    const loan12: MemberLoan = {
      id: 'loan-12m',
      member_id: 'm10',
      loan_amount: 12000,
      total_months: 12,
      monthly_installment: 1000,
      disbursed_year: 2026,
      disbursed_month: 11,
      disbursed_date: '2026-11-15T10:00:00Z',
      prior_paid_months: 0,
      prior_paid_amount: 0,
      status: 'completed',
      notes: null,
      recorded_by: 'org-1',
      recorded_by_name: 'Wahab',
      created_at: '2026-11-15T10:00:00Z',
      updated_at: '2026-11-15T10:00:00Z',
    };

    const fullPay: LoanPayment = {
      id: 'lp-12',
      loan_id: 'loan-12m',
      member_id: 'm10',
      monthly_period_id: 'p-2026-12',
      installment_number: 1,
      amount: 12000,
      payment_mode: 'UPI',
      payment_date: '2026-12-10T10:00:00Z',
      recorded_by: 'org-1',
      recorded_by_name: 'Wahab',
      notes: null,
      client_request_id: null,
      is_reversed: false,
      reversed_by: null,
      reversed_at: null,
      reversal_reason: null,
      created_at: '2026-12-10T10:00:00Z',
      updated_at: '2026-12-10T10:00:00Z',
    };

    const status = computeMemberLoanMonthStatus({
      loan: loan12,
      allLoanPayments: [fullPay],
      monthlyPeriods: [
        {
          id: 'p-2026-12',
          year: 2026,
          month: 12,
          period_key: '2026-12',
          minimum_amount: 200,
          status: 'open',
          closed_at: null,
          closed_by: null,
          notes: null,
          created_at: '2026-12-01T00:00:00Z',
        },
      ],
      selectedYear: 2026,
      selectedMonth: 12,
      selectedPeriodId: 'p-2026-12',
      cooldownMonths: 5,
    });
    expect(status.schedule).toHaveLength(12);
    expect(status.isLoanFullyPaid).toBe(true);
    expect(status.cooldownInfo?.isBlocked).toBe(true);
    expect(status.cooldownInfo?.monthsRemaining).toBe(5);
    expect(status.cooldownInfo?.eligibleFromLabel).toBe('June 2027');
  });
});
