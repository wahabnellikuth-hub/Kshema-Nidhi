import type { MonthlyPeriod, Payment } from '../types/database';

export const INITIATIVE_START_YEAR = 2026;
export const INITIATIVE_START_MONTH = 1; // January 2026

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function getPeriodKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function parsePeriodKey(periodKey: string): { year: number; month: number } {
  const [yStr, mStr] = periodKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return { year: INITIATIVE_START_YEAR, month: INITIATIVE_START_MONTH };
  }
  return { year, month };
}

export function isPeriodAtOrAfterStart(year: number, month: number): boolean {
  return year > INITIATIVE_START_YEAR || (year === INITIATIVE_START_YEAR && month >= INITIATIVE_START_MONTH);
}

export function getMonthLabel(year: number, month: number): string {
  const name = MONTH_NAMES[month - 1] ?? 'Month';
  return `${name} ${year}`;
}

export function getShortMonthLabel(year: number, month: number): string {
  const name = MONTH_NAMES[month - 1] ?? 'Mon';
  return `${name.slice(0, 3)} ${String(year).slice(-2)}`;
}

export function getPreviousPeriod(year: number, month: number): { year: number; month: number } | null {
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  if (!isPeriodAtOrAfterStart(prevYear, prevMonth)) {
    return null;
  }
  return { year: prevYear, month: prevMonth };
}

export function getNextPeriod(year: number, month: number): { year: number; month: number } {
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return { year: nextYear, month: nextMonth };
}

export function getDefaultSelectedPeriod(now: Date = new Date()): { year: number; month: number } {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  if (isPeriodAtOrAfterStart(y, m)) {
    return { year: y, month: m };
  }
  return { year: INITIATIVE_START_YEAR, month: INITIATIVE_START_MONTH };
}

export function listPeriodsFromStart(endYear: number, endMonth: number): Array<{ year: number; month: number; key: string; label: string }> {
  const result: Array<{ year: number; month: number; key: string; label: string }> = [];
  let y = INITIATIVE_START_YEAR;
  let m = INITIATIVE_START_MONTH;
  while (y < endYear || (y === endYear && m <= endMonth)) {
    result.push({
      year: y,
      month: m,
      key: getPeriodKey(y, m),
      label: getMonthLabel(y, m),
    });
    const next = getNextPeriod(y, m);
    y = next.year;
    m = next.month;
  }
  return result;
}

export interface AdvanceTargetPeriod {
  year: number;
  month: number;
  key: string;
  label: string;
  isClosed: boolean;
  alreadyPaid: number;
}

export function computeAdvanceTargetPeriods(params: {
  startYear: number;
  startMonth: number;
  count: number;
  skipAlreadyPaid: boolean;
  memberId: string;
  monthlyPeriods: MonthlyPeriod[];
  payments: Payment[];
  defaultMinimumContribution: number;
}): AdvanceTargetPeriod[] {
  const {
    startYear,
    startMonth,
    count,
    skipAlreadyPaid,
    memberId,
    monthlyPeriods,
    payments,
    defaultMinimumContribution,
  } = params;

  const safeCount = Math.max(0, Math.min(24, Math.floor(count)));
  if (safeCount === 0) return [];

  const periodByKey = new Map(monthlyPeriods.map((p) => [p.period_key, p]));
  const paidByPeriodId = new Map<string, number>();
  for (const p of payments) {
    if (
      p.member_id === memberId &&
      !p.is_reversed &&
      p.verification_status === 'verified'
    ) {
      paidByPeriodId.set(
        p.monthly_period_id,
        (paidByPeriodId.get(p.monthly_period_id) ?? 0) + Number(p.amount)
      );
    }
  }

  const targets: AdvanceTargetPeriod[] = [];
  let cursor = getNextPeriod(startYear, startMonth);
  let safety = 0;
  while (targets.length < safeCount && safety < 48) {
    safety += 1;
    const key = getPeriodKey(cursor.year, cursor.month);
    const dbPeriod = periodByKey.get(key);
    const minRequired = Number(
      dbPeriod?.minimum_amount ?? defaultMinimumContribution ?? 200
    );
    const alreadyPaid = dbPeriod ? (paidByPeriodId.get(dbPeriod.id) ?? 0) : 0;
    const isAlreadyCovered = alreadyPaid >= minRequired;

    if (!skipAlreadyPaid || !isAlreadyCovered) {
      targets.push({
        year: cursor.year,
        month: cursor.month,
        key,
        label: getMonthLabel(cursor.year, cursor.month),
        isClosed: dbPeriod?.status === 'closed',
        alreadyPaid,
      });
    }
    cursor = getNextPeriod(cursor.year, cursor.month);
  }

  return targets;
}
