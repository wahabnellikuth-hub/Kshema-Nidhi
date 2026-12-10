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
