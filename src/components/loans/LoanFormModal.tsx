import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, UserCheck, Hourglass } from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { Member, NextLoanCooldownInfo } from '../../types/database';
import { useApp } from '../../context/AppContext';
import { formatINR, toLocalDateTimeInputValue } from '../../utils/formatters';
import {
  getMemberTenureMonths,
  isMemberEligibleForLoan,
  suggestPriorPaidMonths,
} from '../../utils/loanCalculations';
import { getMonthLabel, getPeriodKey, listPeriodsFromStart } from '../../utils/periods';

interface LoanFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: Member | null;
  cooldownInfo?: NextLoanCooldownInfo | null;
}

export function LoanFormModal({
  isOpen,
  onClose,
  member,
  cooldownInfo = null,
}: LoanFormModalProps) {
  const { selectedYear, selectedMonth, currentOrganiser, settings, issueLoan } = useApp();

  const defaultLoanAmount = Number(settings.default_loan_amount ?? 10000);
  const defaultLoanMonths = Number(settings.default_loan_months ?? 10);
  const minEligibilityMonths = Number(settings.loan_eligibility_months ?? 4);
  const cooldownMonths = Number(settings.loan_cooldown_months ?? 3);

  const [loanAmount, setLoanAmount] = useState(String(defaultLoanAmount));
  const [totalMonths, setTotalMonths] = useState(String(defaultLoanMonths));
  const [disbursedYear, setDisbursedYear] = useState(selectedYear);
  const [disbursedMonth, setDisbursedMonth] = useState(selectedMonth);
  const [priorPaidMonths, setPriorPaidMonths] = useState('0');
  const [disbursedDate, setDisbursedDate] = useState(toLocalDateTimeInputValue());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setLoanAmount(String(defaultLoanAmount));
    setTotalMonths(String(defaultLoanMonths));
    setDisbursedYear(selectedYear);
    setDisbursedMonth(selectedMonth);
    setPriorPaidMonths('0');
    setDisbursedDate(toLocalDateTimeInputValue());
    setNotes('');
  }, [defaultLoanAmount, defaultLoanMonths, isOpen, selectedMonth, selectedYear]);

  const now = new Date();
  const periodOptions = listPeriodsFromStart(
    Math.max(now.getFullYear(), selectedYear, 2026),
    Math.max(now.getMonth() + 1, selectedMonth, 12)
  );

  const numericAmount = Math.max(1, Number(loanAmount) || 0);
  const numericMonths = Math.max(1, Math.round(Number(totalMonths) || defaultLoanMonths || 10));
  const monthlyInstallment = Math.ceil(numericAmount / numericMonths);
  const numericPriorMonths = Math.max(
    0,
    Math.min(numericMonths, Math.round(Number(priorPaidMonths) || 0))
  );
  const priorPaidAmount = Math.min(numericAmount, numericPriorMonths * monthlyInstallment);
  const remainingMonthsPreview = Math.max(0, numericMonths - numericPriorMonths);

  const suggestedPrior = useMemo(
    () =>
      suggestPriorPaidMonths(
        disbursedYear,
        disbursedMonth,
        selectedYear,
        selectedMonth,
        numericMonths
      ),
    [disbursedMonth, disbursedYear, numericMonths, selectedMonth, selectedYear]
  );

  const handleReceivedPeriodChange = (periodKey: string) => {
    const [y, m] = periodKey.split('-').map(Number);
    if (!y || !m) return;
    setDisbursedYear(y);
    setDisbursedMonth(m);
    const autoPrior = suggestPriorPaidMonths(y, m, selectedYear, selectedMonth, numericMonths);
    setPriorPaidMonths(String(autoPrior));
  };

  if (!member) return null;

  const tenureMonths = getMemberTenureMonths(member.registration_date);
  const eligible = isMemberEligibleForLoan(member, new Date(), minEligibilityMonths);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (cooldownInfo?.isBlocked) {
      setError(cooldownInfo.reason);
      return;
    }
    if (numericAmount <= 0 || numericMonths <= 0) {
      setError('Enter a valid loan amount and number of months.');
      return;
    }

    setSaving(true);
    try {
      const ok = await issueLoan({
        member_id: member.id,
        loan_amount: numericAmount,
        total_months: numericMonths,
        monthly_installment: monthlyInstallment,
        disbursed_year: disbursedYear,
        disbursed_month: disbursedMonth,
        disbursed_date: new Date(disbursedDate).toISOString(),
        prior_paid_months: numericPriorMonths,
        prior_paid_amount: priorPaidAmount,
        notes,
      });
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Assign Interest-Free Loan"
      subtitle={`#${member.serial_number} • ${member.full_name}`}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && (
          <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
            {error}
          </div>
        )}

        {cooldownInfo?.isBlocked && (
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1">
            <div className="flex items-center gap-1.5 font-extrabold text-amber-900">
              <Hourglass className="w-4 h-4 text-amber-700 shrink-0" />
              Next Loan Restricted ({cooldownMonths}-Month Waiting Period)
            </div>
            <p>{cooldownInfo.reason}</p>
          </div>
        )}

        {/* Member, Eligibility & Organiser Strip */}
        <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-bold text-slate-900 text-sm truncate">
              #{member.serial_number} — {member.full_name}
            </div>
            <div className="text-[11px] text-slate-600 inline-flex items-center gap-1 mt-0.5">
              <UserCheck className="w-3 h-3 text-amber-700" />
              By: {currentOrganiser?.full_name || 'Organiser'}
            </div>
          </div>

          <span
            className={`px-2 py-1 rounded-full text-[10px] font-bold inline-flex items-center gap-1 shrink-0 ${
              eligible
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-200 text-amber-900'
            }`}
          >
            {eligible ? (
              <>
                <CheckCircle2 className="w-3 h-3" /> {tenureMonths}m Eligible
              </>
            ) : (
              <>
                <AlertCircle className="w-3 h-3" /> {tenureMonths}m (&lt;{minEligibilityMonths}m)
              </>
            )}
          </span>
        </div>

        {/* Loan Amount & Months */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Loan Amount (₹)
            </label>
            <input
              type="number"
              min="100"
              step="100"
              required
              value={loanAmount}
              onChange={(e) => setLoanAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-amber-500 outline-none text-sm font-extrabold tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Repayment Months
            </label>
            <input
              type="number"
              min="1"
              max="60"
              required
              value={totalMonths}
              onChange={(e) => setTotalMonths(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-amber-500 outline-none text-sm font-extrabold tabular-nums"
            />
          </div>
        </div>

        {/* Loan Received Month & Date/Time */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Received Month & Year
            </label>
            <select
              value={getPeriodKey(disbursedYear, disbursedMonth)}
              onChange={(e) => handleReceivedPeriodChange(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold outline-none focus:border-amber-500"
            >
              {periodOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Date & Time
            </label>
            <input
              type="datetime-local"
              required
              value={disbursedDate}
              onChange={(e) => setDisbursedDate(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 focus:border-amber-500 outline-none text-xs sm:text-sm"
            />
          </div>
        </div>

        {/* Prior Paid Months & Live Summary */}
        <div className="grid grid-cols-2 gap-2.5 items-end">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-semibold text-slate-600">
                Already Paid Months
              </label>
              {suggestedPrior > 0 && Number(priorPaidMonths) !== suggestedPrior && (
                <button
                  type="button"
                  onClick={() => setPriorPaidMonths(String(suggestedPrior))}
                  className="text-[10px] font-bold text-blue-600 hover:underline"
                >
                  Auto ({suggestedPrior})
                </button>
              )}
            </div>
            <input
              type="number"
              min="0"
              max={numericMonths}
              value={priorPaidMonths}
              onChange={(e) => setPriorPaidMonths(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-amber-500 outline-none text-sm font-bold tabular-nums"
            />
          </div>

          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] leading-snug">
            <div className="font-bold text-slate-800 tabular-nums">
              {formatINR(monthlyInstallment)} / month
            </div>
            <div className="text-slate-500 tabular-nums">
              Paid: {numericPriorMonths} • Pending: {remainingMonthsPreview}m
            </div>
          </div>
        </div>

        {/* Notes */}
        <div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={`Notes (e.g. Received in ${getMonthLabel(disbursedYear, disbursedMonth)})`}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-amber-500 outline-none text-xs sm:text-sm"
          />
        </div>

        <div className="flex flex-col items-center gap-1.5 pt-1">
          <button
            type="submit"
            disabled={saving || Boolean(cooldownInfo?.isBlocked)}
            className="w-full max-w-xs py-2.5 px-5 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-50 text-slate-950 font-extrabold text-sm shadow-xs"
          >
            {saving ? 'Saving Loan...' : 'Save & Activate Loan'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 py-1 px-4"
          >
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
