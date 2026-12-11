import { describe, expect, it } from 'vitest';
import type { Member, MonthlyPeriod, Payment } from '../../types/database';
import {
  computeDailyReport,
  computeMemberMonthlyStatuses,
  computeMonthlySummary,
} from '../calculations';
import {
  computeAdvanceTargetPeriods,
  getPreviousPeriod,
  isPeriodAtOrAfterStart,
  listPeriodsFromStart,
} from '../periods';
import { compareSerialNumbers, formatINR, normalizeMobileNumber } from '../formatters';

function makeMember(overrides: Partial<Member> & { id: string; serial_number: string }): Member {
  return {
    full_name: 'Test Member',
    mobile_number: '9876543210',
    registration_date: '2026-04-01',
    is_active: true,
    inactive_reason: null,
    created_by: null,
    created_at: '2026-04-01T10:00:00Z',
    updated_at: '2026-04-01T10:00:00Z',
    ...overrides,
  };
}

function makePayment(
  overrides: Partial<Payment> & { id: string; member_id: string; amount: number }
): Payment {
  return {
    monthly_period_id: 'period-2026-04',
    payment_mode: 'UPI',
    payment_date: '2026-04-05T10:30:00.000Z',
    verification_status: 'verified',
    recorded_by: 'org-1',
    recorded_by_name: 'Organiser A',
    verified_by: 'org-1',
    verified_at: '2026-04-05T10:30:00.000Z',
    notes: null,
    client_request_id: null,
    is_reversed: false,
    reversed_by: null,
    reversed_at: null,
    reversal_reason: null,
    created_at: '2026-04-05T10:30:00.000Z',
    updated_at: '2026-04-05T10:30:00.000Z',
    ...overrides,
  };
}

describe('Kshemanidhi payment calculations and business rules', () => {
  it('combines multiple verified instalments in the same month and excludes unverified/reversed payments', () => {
    const members: Member[] = [
      makeMember({ id: 'm1', serial_number: '1', full_name: 'അബ്ദുൽ റഹ്മാൻ' }),
      makeMember({ id: 'm2', serial_number: '2', full_name: 'Muhammed Ali' }),
      makeMember({ id: 'm3', serial_number: '3', full_name: 'Fathima' }),
      makeMember({
        id: 'm4',
        serial_number: '4',
        full_name: 'Exempt Member',
        is_active: false,
        inactive_reason: 'Relocated',
      }),
    ];

    const payments: Payment[] = [
      // Member 1: 2 verified instalments (100 Cash + 100 UPI = 200 -> PAID)
      makePayment({ id: 'p1', member_id: 'm1', amount: 100, payment_mode: 'Cash' }),
      makePayment({ id: 'p2', member_id: 'm1', amount: 100, payment_mode: 'UPI' }),
      // Member 2: 120 verified + 80 pending verification -> PENDING (partial, remaining 80)
      makePayment({ id: 'p3', member_id: 'm2', amount: 120, payment_mode: 'UPI' }),
      makePayment({
        id: 'p4',
        member_id: 'm2',
        amount: 80,
        payment_mode: 'Cash',
        verification_status: 'pending',
      }),
      // Member 3: 200 reversed + 200 rejected -> PENDING (0 counted, remaining 200)
      makePayment({ id: 'p5', member_id: 'm3', amount: 200, is_reversed: true }),
      makePayment({
        id: 'p6',
        member_id: 'm3',
        amount: 200,
        verification_status: 'rejected',
      }),
    ];

    const statuses = computeMemberMonthlyStatuses(members, payments, 200);
    expect(statuses[0].classification).toBe('paid');
    expect(statuses[0].verifiedTotal).toBe(200);
    expect(statuses[0].remainingBalance).toBe(0);
    expect(statuses[0].instalmentCount).toBe(2);

    expect(statuses[1].classification).toBe('pending');
    expect(statuses[1].verifiedTotal).toBe(120);
    expect(statuses[1].pendingVerificationTotal).toBe(80);
    expect(statuses[1].remainingBalance).toBe(80);
    expect(statuses[1].isPartial).toBe(true);

    expect(statuses[2].classification).toBe('pending');
    expect(statuses[2].verifiedTotal).toBe(0);
    expect(statuses[2].remainingBalance).toBe(200);
    expect(statuses[2].isPartial).toBe(false);

    expect(statuses[3].classification).toBe('inactive');

    const summary = computeMonthlySummary(members, payments, {
      period_key: '2026-04',
      minimum_amount: 200,
    });
    expect(summary.totalActiveMembers).toBe(3);
    expect(summary.inactiveMembersCount).toBe(1);
    expect(summary.paidMembersCount).toBe(1);
    expect(summary.pendingMembersCount).toBe(2);
    expect(summary.partialMembersCount).toBe(1);
    expect(summary.totalCollected).toBe(320);
    expect(summary.upiCollected).toBe(220);
    expect(summary.cashCollected).toBe(100);
    expect(summary.completionPercentage).toBe(33.3);
  });

  it('supports voluntary contributions above ₹200', () => {
    const members = [makeMember({ id: 'm1', serial_number: '1' })];
    const payments = [makePayment({ id: 'p1', member_id: 'm1', amount: 500, payment_mode: 'UPI' })];

    const summary = computeMonthlySummary(members, payments, {
      period_key: '2026-04',
      minimum_amount: 200,
    });
    expect(summary.paidMembersCount).toBe(1);
    expect(summary.totalCollected).toBe(500);
  });

  it('computes daily report totals and distinct paying members accurately', () => {
    const members = [
      makeMember({ id: 'm1', serial_number: '1' }),
      makeMember({ id: 'm2', serial_number: '2' }),
    ];
    const payments = [
      makePayment({
        id: 'p1',
        member_id: 'm1',
        amount: 100,
        payment_mode: 'UPI',
        payment_date: '2026-04-06T09:00:00',
      }),
      makePayment({
        id: 'p2',
        member_id: 'm1',
        amount: 150,
        payment_mode: 'Cash',
        payment_date: '2026-04-06T14:00:00',
      }),
      makePayment({
        id: 'p3',
        member_id: 'm2',
        amount: 200,
        payment_mode: 'UPI',
        payment_date: '2026-04-06T16:00:00',
      }),
      makePayment({
        id: 'p4',
        member_id: 'm2',
        amount: 200,
        payment_mode: 'UPI',
        payment_date: '2026-04-07T10:00:00',
      }),
    ];

    const report = computeDailyReport('2026-04-06', payments, members);
    expect(report.totalCollected).toBe(450);
    expect(report.upiCollected).toBe(300);
    expect(report.cashCollected).toBe(150);
    expect(report.payingMembersCount).toBe(2);
    expect(report.transactions).toHaveLength(3);
  });

  it('enforces January 2026 start period and formatting helpers', () => {
    expect(isPeriodAtOrAfterStart(2025, 12)).toBe(false);
    expect(isPeriodAtOrAfterStart(2026, 1)).toBe(true);
    expect(getPreviousPeriod(2026, 1)).toBeNull();
    expect(getPreviousPeriod(2026, 2)).toEqual({ year: 2026, month: 1 });
    expect(listPeriodsFromStart(2026, 3)).toHaveLength(3);

    expect(normalizeMobileNumber('+91 98765-43210')).toBe('9876543210');
    expect(formatINR(1200)).toBe('₹1,200');
    expect(['10', '2', '1'].sort(compareSerialNumbers)).toEqual(['1', '2', '10']);
  });

  it('computes upcoming advance payment months and skips already-paid future months when requested', () => {
    const monthlyPeriods: MonthlyPeriod[] = [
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
      {
        id: 'p-2027-01',
        year: 2027,
        month: 1,
        period_key: '2027-01',
        minimum_amount: 200,
        status: 'open',
        closed_at: null,
        closed_by: null,
        notes: null,
        created_at: '2026-12-01T00:00:00Z',
      },
    ];
    const payments = [
      makePayment({
        id: 'pay-jan',
        member_id: 'm1',
        monthly_period_id: 'p-2027-01',
        amount: 200,
      }),
    ];

    const skippedTargets = computeAdvanceTargetPeriods({
      startYear: 2026,
      startMonth: 12,
      count: 2,
      skipAlreadyPaid: true,
      memberId: 'm1',
      monthlyPeriods,
      payments,
      defaultMinimumContribution: 200,
    });
    expect(skippedTargets.map((t) => t.key)).toEqual(['2027-02', '2027-03']);

    const consecutiveTargets = computeAdvanceTargetPeriods({
      startYear: 2026,
      startMonth: 12,
      count: 2,
      skipAlreadyPaid: false,
      memberId: 'm1',
      monthlyPeriods,
      payments,
      defaultMinimumContribution: 200,
    });
    expect(consecutiveTargets.map((t) => t.key)).toEqual(['2027-01', '2027-02']);
  });
});
