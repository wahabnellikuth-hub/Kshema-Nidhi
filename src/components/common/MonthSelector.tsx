import { ChevronLeft, ChevronRight, Calendar, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  getMonthLabel,
  getPeriodKey,
  INITIATIVE_START_MONTH,
  INITIATIVE_START_YEAR,
  listPeriodsFromStart,
} from '../../utils/periods';

export function MonthSelector() {
  const {
    selectedYear,
    selectedMonth,
    selectedPeriod,
    monthlyPeriods,
    canGoPreviousMonth,
    goToPreviousMonth,
    goToNextMonth,
    setSelectedMonthYear,
  } = useApp();

  const now = new Date();
  const maxExistingYear = monthlyPeriods.reduce(
    (max, p) => Math.max(max, p.year),
    INITIATIVE_START_YEAR
  );
  const maxYear = Math.max(now.getFullYear(), selectedYear, maxExistingYear, INITIATIVE_START_YEAR);
  const maxExistingMonthInMaxYear = monthlyPeriods
    .filter((p) => p.year === maxYear)
    .reduce((max, p) => Math.max(max, p.month), 1);
  const maxMonth =
    maxYear === now.getFullYear()
      ? Math.max(now.getMonth() + 1, selectedMonth, maxExistingMonthInMaxYear, INITIATIVE_START_MONTH)
      : Math.max(selectedMonth, maxExistingMonthInMaxYear, 12);

  const periodOptions = listPeriodsFromStart(maxYear, maxMonth);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-slate-200/80 p-2.5 sm:px-4 shadow-2xs">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={goToPreviousMonth}
          disabled={!canGoPreviousMonth}
          className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none active:scale-95 transition-all"
          aria-label="Previous month"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 px-2">
          <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
          <select
            value={getPeriodKey(selectedYear, selectedMonth)}
            onChange={(e) => {
              const [y, m] = e.target.value.split('-').map(Number);
              if (y && m) setSelectedMonthYear(y, m);
            }}
            aria-label="Select month and year"
            className="text-sm sm:text-base font-bold text-slate-900 bg-transparent outline-none cursor-pointer"
          >
            {periodOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={goToNextMonth}
          className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 active:scale-95 transition-all"
          aria-label="Next month"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-slate-500 hidden sm:inline">
          {getMonthLabel(selectedYear, selectedMonth)}
        </span>
        {selectedPeriod?.status === 'closed' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-200 text-slate-800">
            <Lock className="w-3 h-3" />
            Closed
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Collection Open
          </span>
        )}
      </div>
    </div>
  );
}
