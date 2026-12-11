import { useMemo } from 'react';
import { FileSpreadsheet, FileText, Lock, Printer } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { computeMemberMonthlyStatuses, computeMonthlySummary } from '../../utils/calculations';
import { buildMemberLoanStatusMap } from '../../utils/loanCalculations';
import { formatINR } from '../../utils/formatters';
import { getMonthLabel, getShortMonthLabel, listPeriodsFromStart } from '../../utils/periods';
import { exportMonthlyReportToExcel, exportMonthlyReportToPDF } from '../../utils/exports';
import type { Member } from '../../types/database';

export function MonthlyReportsPanel() {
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
    setSelectedMonthYear,
  } = useApp();

  const minimumAmount = Number(
    selectedPeriod?.minimum_amount ?? settings.default_minimum_contribution ?? 200
  );
  const monthLabel = getMonthLabel(selectedYear, selectedMonth);

  const memberMap = useMemo(() => {
    const map = new Map<string, Member>();
    for (const m of members) map.set(m.id, m);
    return map;
  }, [members]);

  const periodPayments = useMemo(() => {
    if (!selectedPeriod) return [];
    return payments.filter((p) => p.monthly_period_id === selectedPeriod.id);
  }, [payments, selectedPeriod]);

  const periodLoanPayments = useMemo(() => {
    if (!selectedPeriod) return [];
    return loanPayments.filter((lp) => lp.monthly_period_id === selectedPeriod.id);
  }, [loanPayments, selectedPeriod]);

  const loansById = useMemo(
    () => new Map(memberLoans.map((l) => [l.id, l])),
    [memberLoans]
  );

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

  // Build permanent archive list from January 2026 onwards
  const archiveRows = useMemo(() => {
    const now = new Date();
    const maxPeriodYear = monthlyPeriods.reduce(
      (max, p) => Math.max(max, p.year),
      Math.max(now.getFullYear(), selectedYear, 2026)
    );
    const maxPeriodMonth = monthlyPeriods
      .filter((p) => p.year === maxPeriodYear)
      .reduce((max, p) => Math.max(max, p.month), now.getFullYear() === maxPeriodYear ? now.getMonth() + 1 : 4);

    const timeline = listPeriodsFromStart(maxPeriodYear, Math.max(maxPeriodMonth, selectedMonth));
    const periodByKey = new Map(monthlyPeriods.map((p) => [p.period_key, p]));

    return timeline.map((entry) => {
      const dbPeriod = periodByKey.get(entry.key);
      const pPayments = dbPeriod
        ? payments.filter((p) => p.monthly_period_id === dbPeriod.id)
        : [];
      const minAmt = Number(dbPeriod?.minimum_amount ?? settings.default_minimum_contribution ?? 200);
      const monthLoanMap =
        memberLoans.length > 0
          ? buildMemberLoanStatusMap({
              members,
              loans: memberLoans,
              allLoanPayments: loanPayments,
              monthlyPeriods,
              selectedYear: entry.year,
              selectedMonth: entry.month,
              selectedPeriodId: dbPeriod?.id ?? null,
              cooldownMonths: settings.loan_cooldown_months ?? 3,
            })
          : undefined;
      const monthSummary = computeMonthlySummary(
        members,
        pPayments,
        {
          period_key: entry.key,
          minimum_amount: minAmt,
        },
        monthLoanMap
      );

      return {
        ...entry,
        shortLabel: getShortMonthLabel(entry.year, entry.month),
        dbPeriod,
        summary: monthSummary,
      };
    });
  }, [
    loanPayments,
    memberLoans,
    members,
    monthlyPeriods,
    payments,
    selectedMonth,
    selectedYear,
    settings.default_minimum_contribution,
    settings.loan_cooldown_months,
  ]);

  const chartData = useMemo(
    () =>
      archiveRows.map((row) => ({
        name: row.shortLabel,
        UPI: row.summary.upiCollected,
        Cash: row.summary.cashCollected,
        Paid: row.summary.paidMembersCount,
        Pending: row.summary.pendingMembersCount,
      })),
    [archiveRows]
  );

  return (
    <div className="space-y-5">
      {/* Selected Month Report Card */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              Monthly Report — {monthLabel}
            </h2>
            <p className="text-xs text-slate-500">
              Calculated from verified database records
            </p>
          </div>

          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={() =>
                exportMonthlyReportToExcel({
                  monthLabel,
                  periodKey: selectedPeriodKey,
                  summary,
                  memberStatuses,
                  payments: periodPayments,
                  membersById: memberMap,
                  loanPayments: periodLoanPayments,
                  loansById,
                })
              }
              className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Excel
            </button>

            <button
              type="button"
              onClick={() =>
                exportMonthlyReportToPDF({
                  organisationName: settings.organisation_name,
                  monthLabel,
                  periodKey: selectedPeriodKey,
                  summary,
                  memberStatuses,
                })
              }
              className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4" />
              PDF
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5"
              title="Browser print-to-PDF preserves Malayalam text natively"
            >
              <Printer className="w-4 h-4" />
              Print
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
            <div className="text-[11px] font-semibold text-emerald-800">Total Collected</div>
            <div className="text-base font-extrabold text-emerald-700 tabular-nums mt-0.5">
              {formatINR(summary.totalCollected)}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-600">UPI</div>
            <div className="text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
              {formatINR(summary.upiCollected)}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-600">Cash</div>
            <div className="text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
              {formatINR(summary.cashCollected)}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200">
            <div className="text-[11px] font-semibold text-blue-800">Paid Members</div>
            <div className="text-base font-extrabold text-blue-700 tabular-nums mt-0.5">
              {summary.paidMembersCount}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-red-50 border border-red-200">
            <div className="text-[11px] font-semibold text-red-800">Pending</div>
            <div className="text-base font-extrabold text-red-600 tabular-nums mt-0.5">
              {summary.pendingMembersCount}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
            <div className="text-[11px] font-semibold text-amber-800">Partial Payers</div>
            <div className="text-base font-extrabold text-amber-700 tabular-nums mt-0.5">
              {summary.partialMembersCount}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
            <div className="text-[11px] font-semibold text-emerald-800">Completion %</div>
            <div className="text-base font-extrabold text-emerald-700 tabular-nums mt-0.5">
              {summary.completionPercentage}%
            </div>
          </div>
        </div>
      </div>

      {/* Month-wise Comparison Chart */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs space-y-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900">
            Month-wise Collection Comparison (UPI vs Cash)
          </h3>
          <p className="text-xs text-slate-500">Permanent archive starting January 2026</p>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
              <Tooltip
                formatter={(value: number) => formatINR(value)}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="UPI" stackId="a" fill="#2563eb" radius={[0, 0, 0, 0]} />
              <Bar dataKey="Cash" stackId="a" fill="#10b981" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Permanent Monthly Archive Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
        <div className="px-4 py-3.5 border-b border-slate-100">
          <h3 className="text-sm font-extrabold text-slate-900">
            Monthly Archive (January 2026 Onwards)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Month</th>
                <th className="px-4 py-2.5 font-semibold">Collected</th>
                <th className="px-4 py-2.5 font-semibold">UPI / Cash</th>
                <th className="px-4 py-2.5 font-semibold">Paid / Pending</th>
                <th className="px-4 py-2.5 font-semibold">%</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...archiveRows].reverse().map((row) => {
                const isSelected = row.key === selectedPeriodKey;
                return (
                  <tr
                    key={row.key}
                    onClick={() => setSelectedMonthYear(row.year, row.month)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-bold text-slate-900">{row.label}</td>
                    <td className="px-4 py-2.5 font-extrabold text-emerald-700 tabular-nums">
                      {formatINR(row.summary.totalCollected)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 tabular-nums">
                      {formatINR(row.summary.upiCollected)} / {formatINR(row.summary.cashCollected)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      <span className="text-blue-700 font-bold">{row.summary.paidMembersCount}</span>
                      {' / '}
                      <span className="text-red-600 font-bold">{row.summary.pendingMembersCount}</span>
                    </td>
                    <td className="px-4 py-2.5 font-bold text-slate-800 tabular-nums">
                      {row.summary.completionPercentage}%
                    </td>
                    <td className="px-4 py-2.5">
                      {row.dbPeriod?.status === 'closed' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[11px] font-bold">
                          <Lock className="w-3 h-3" />
                          Closed
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                          Open
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
