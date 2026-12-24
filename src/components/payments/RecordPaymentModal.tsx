import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarPlus, CheckCircle2, UserCheck } from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { Member, Payment, PaymentMode, VerificationStatus } from '../../types/database';
import { useApp } from '../../context/AppContext';
import { formatINR, toLocalDateTimeInputValue } from '../../utils/formatters';
import {
  computeAdvanceTargetPeriods,
  getMonthLabel,
  getPeriodKey,
  listPeriodsFromStart,
} from '../../utils/periods';
import { isCountedPayment } from '../../utils/calculations';

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: Member | null;
  editingPayment?: Payment | null;
}

export function RecordPaymentModal({
  isOpen,
  onClose,
  member,
  editingPayment,
}: RecordPaymentModalProps) {
  const {
    selectedYear,
    selectedMonth,
    monthlyPeriods,
    payments,
    settings,
    currentOrganiser,
    recordPayment,
    recordAdvancePayments,
    updatePayment,
  } = useApp();

  const [year, setYear] = useState(selectedYear);
  const [month, setMonth] = useState(selectedMonth);
  const [amount, setAmount] = useState('200');
  const [payAdvance, setPayAdvance] = useState(false);
  const [advanceMonthsCount, setAdvanceMonthsCount] = useState(1);
  const [advancePerMonthAmount, setAdvancePerMonthAmount] = useState('200');
  const [customizeAdvanceAmounts, setCustomizeAdvanceAmounts] = useState(false);
  const [customAdvanceAmounts, setCustomAdvanceAmounts] = useState<Record<string, string>>({});
  const [skipAlreadyPaidAdvance, setSkipAlreadyPaidAdvance] = useState(true);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [paymentDate, setPaymentDate] = useState(toLocalDateTimeInputValue());
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>('verified');
  const [notes, setNotes] = useState('');
  const [clientRequestId, setClientRequestId] = useState('');
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setConfirmDuplicate(false);
    setPayAdvance(false);
    setAdvanceMonthsCount(1);
    setSkipAlreadyPaidAdvance(true);
    setCustomizeAdvanceAmounts(false);
    setCustomAdvanceAmounts({});
    setAdvancePerMonthAmount(String(settings.default_minimum_contribution || 200));
    setClientRequestId(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    );

    if (editingPayment) {
      const period = monthlyPeriods.find((p) => p.id === editingPayment.monthly_period_id);
      setYear(period?.year ?? selectedYear);
      setMonth(period?.month ?? selectedMonth);
      setAmount(String(editingPayment.amount));
      setPaymentMode(editingPayment.payment_mode);
      setPaymentDate(toLocalDateTimeInputValue(new Date(editingPayment.payment_date)));
      setVerificationStatus(editingPayment.verification_status);
      setNotes(editingPayment.notes ?? '');
    } else {
      setYear(selectedYear);
      setMonth(selectedMonth);
      setAmount(String(settings.default_minimum_contribution || 200));
      setPaymentMode('UPI');
      setPaymentDate(toLocalDateTimeInputValue());
      setVerificationStatus('verified');
      setNotes('');
    }
  }, [editingPayment, isOpen, monthlyPeriods, selectedMonth, selectedYear, settings.default_minimum_contribution]);

  const now = new Date();
  const maxExistingYear = monthlyPeriods.reduce(
    (max, p) => Math.max(max, p.year),
    2026
  );
  const maxOptionYear = Math.max(now.getFullYear(), selectedYear, maxExistingYear, 2026);
  const maxExistingMonthInYear = monthlyPeriods
    .filter((p) => p.year === maxOptionYear)
    .reduce((max, p) => Math.max(max, p.month), 1);
  const periodOptions = listPeriodsFromStart(
    maxOptionYear,
    Math.max(now.getMonth() + 1, selectedMonth, maxExistingMonthInYear, 12)
  );

  const activePeriodKey = getPeriodKey(year, month);
  const activePeriod = monthlyPeriods.find((p) => p.period_key === activePeriodKey);
  const minimumAmount = Number(
    activePeriod?.minimum_amount ?? settings.default_minimum_contribution ?? 200
  );

  const memberMonthPayments = useMemo(() => {
    if (!member || !activePeriod) return [];
    return payments.filter(
      (p) =>
        p.member_id === member.id &&
        p.monthly_period_id === activePeriod.id &&
        p.id !== editingPayment?.id
    );
  }, [activePeriod, editingPayment?.id, member, payments]);

  const alreadyVerifiedTotal = useMemo(
    () =>
      memberMonthPayments
        .filter(isCountedPayment)
        .reduce((sum, p) => sum + Number(p.amount), 0),
    [memberMonthPayments]
  );

  const remainingBeforeThis = Math.max(0, minimumAmount - alreadyVerifiedTotal);

  const numericAmount = Number(amount);
  const numericAdvancePerMonth = Number(advancePerMonthAmount);
  const safeAdvanceCount = Math.max(1, Math.min(24, Math.floor(Number(advanceMonthsCount) || 1)));

  const advanceTargets = useMemo(() => {
    if (editingPayment || !payAdvance || !member) return [];
    return computeAdvanceTargetPeriods({
      startYear: year,
      startMonth: month,
      count: safeAdvanceCount,
      skipAlreadyPaid: skipAlreadyPaidAdvance,
      memberId: member.id,
      monthlyPeriods,
      payments,
      defaultMinimumContribution: settings.default_minimum_contribution ?? 200,
    });
  }, [
    editingPayment,
    member,
    monthlyPeriods,
    month,
    payAdvance,
    payments,
    safeAdvanceCount,
    settings.default_minimum_contribution,
    skipAlreadyPaidAdvance,
    year,
  ]);

  const closedAdvanceTargets = useMemo(
    () => advanceTargets.filter((t) => t.isClosed),
    [advanceTargets]
  );

  const getTargetAdvanceAmount = (key: string): number => {
    if (customizeAdvanceAmounts && customAdvanceAmounts[key] !== undefined) {
      const parsed = Number(customAdvanceAmounts[key]);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
    return Number.isFinite(numericAdvancePerMonth) && numericAdvancePerMonth > 0
      ? numericAdvancePerMonth
      : 0;
  };

  const advanceTotalAmount =
    payAdvance && !editingPayment
      ? advanceTargets.reduce((sum, t) => sum + getTargetAdvanceAmount(t.key), 0)
      : 0;
  const currentMonthPortion =
    Number.isFinite(numericAmount) && numericAmount > 0 ? numericAmount : 0;
  const grandTotalAmount = currentMonthPortion + advanceTotalAmount;

  const recentIdenticalEntry = useMemo(() => {
    if (editingPayment || !Number.isFinite(numericAmount) || numericAmount <= 0) return null;
    const cutoff = Date.now() - 5 * 60 * 1000;
    return memberMonthPayments.find(
      (p) =>
        !p.is_reversed &&
        Number(p.amount) === numericAmount &&
        p.payment_mode === paymentMode &&
        new Date(p.created_at).getTime() >= cutoff
    );
  }, [editingPayment, memberMonthPayments, numericAmount, paymentMode]);

  if (!member) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const isAdvanceMode = Boolean(payAdvance && !editingPayment);

    if (!isAdvanceMode && (!Number.isFinite(numericAmount) || numericAmount <= 0)) {
      setError('Please enter a valid payment amount greater than ₹0.');
      return;
    }

    if (isAdvanceMode) {
      if (!Number.isFinite(numericAmount) || numericAmount < 0) {
        setError('Current month amount cannot be negative.');
        return;
      }
      if (advanceTargets.length === 0) {
        setError('Please choose at least 1 advance month.');
        return;
      }
      if (!customizeAdvanceAmounts && (!Number.isFinite(numericAdvancePerMonth) || numericAdvancePerMonth <= 0)) {
        setError('Please enter a valid advance amount per month greater than ₹0.');
        return;
      }
      if (customizeAdvanceAmounts) {
        const invalidTarget = advanceTargets.find((t) => getTargetAdvanceAmount(t.key) <= 0);
        if (invalidTarget) {
          setError(`Please enter a valid amount greater than ₹0 for ${invalidTarget.label}.`);
          return;
        }
      }
      if (closedAdvanceTargets.length > 0) {
        setError(
          `${closedAdvanceTargets[0].label} is closed and cannot accept advance payments.`
        );
        return;
      }
    }

    if (currentMonthPortion > 0 && activePeriod?.status === 'closed') {
      setError(`${getMonthLabel(year, month)} is closed and cannot accept changes.`);
      return;
    }

    if (recentIdenticalEntry && !confirmDuplicate) {
      setConfirmDuplicate(true);
      return;
    }

    const isoDate = new Date(paymentDate).toISOString();

    setSaving(true);
    try {
      let ok = false;
      if (editingPayment) {
        ok = await updatePayment(editingPayment.id, {
          amount: numericAmount,
          payment_mode: paymentMode,
          payment_date: isoDate,
          verification_status: verificationStatus,
          notes,
        });
      } else if (isAdvanceMode) {
        const entries: Array<{
          year: number;
          month: number;
          amount: number;
          is_advance: boolean;
        }> = [];
        if (currentMonthPortion > 0) {
          entries.push({
            year,
            month,
            amount: currentMonthPortion,
            is_advance: false,
          });
        }
        for (const t of advanceTargets) {
          entries.push({
            year: t.year,
            month: t.month,
            amount: getTargetAdvanceAmount(t.key),
            is_advance: true,
          });
        }
        ok = await recordAdvancePayments({
          member_id: member.id,
          entries,
          source_label: getMonthLabel(year, month),
          payment_mode: paymentMode,
          payment_date: isoDate,
          verification_status: verificationStatus,
          notes,
          client_request_id: clientRequestId,
        });
      } else {
        ok = await recordPayment({
          member_id: member.id,
          year,
          month,
          amount: numericAmount,
          payment_mode: paymentMode,
          payment_date: isoDate,
          verification_status: verificationStatus,
          notes,
          client_request_id: clientRequestId,
        });
      }

      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingPayment ? 'Edit Payment Record' : 'Record Monthly Payment'}
      subtitle={`#${member.serial_number} • ${member.full_name}`}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && (
          <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
            {error}
          </div>
        )}

        {/* Compact Member + Verified + Recording Organiser Strip */}
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-bold text-slate-900 text-sm truncate">
                #{member.serial_number} — {member.full_name}
              </div>
              <div className="text-[11px] text-blue-800 font-semibold inline-flex items-center gap-1 mt-0.5">
                <UserCheck className="w-3 h-3 text-blue-600" />
                By:{' '}
                {editingPayment
                  ? editingPayment.recorded_by_name || currentOrganiser?.full_name || 'Organiser'
                  : currentOrganiser?.full_name || 'Organiser'}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[10px] text-slate-500">{getMonthLabel(year, month)}</div>
              <div className="font-extrabold text-emerald-700 text-sm tabular-nums">
                {formatINR(alreadyVerifiedTotal)} / {formatINR(minimumAmount)}
              </div>
            </div>
          </div>
        </div>

        {/* Month & Date/Time in 2 Columns */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Payment Month
            </label>
            <select
              value={activePeriodKey}
              disabled={Boolean(editingPayment)}
              onChange={(e) => {
                const [y, m] = e.target.value.split('-').map(Number);
                if (y && m) setYear(y);
                if (y && m) setMonth(m);
              }}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white disabled:bg-slate-100 text-xs sm:text-sm font-semibold outline-none focus:border-blue-500"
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
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 focus:border-blue-500 outline-none text-xs sm:text-sm"
            />
          </div>
        </div>

        {/* Amount + Quick Chips */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-semibold text-slate-600">
              {payAdvance && !editingPayment
                ? `${getMonthLabel(year, month)} Amount (₹)`
                : 'Amount (₹) *'}
            </label>
            <div className="flex items-center gap-2">
              {payAdvance && !editingPayment && alreadyVerifiedTotal >= minimumAmount && (
                <button
                  type="button"
                  onClick={() => setAmount('0')}
                  className="text-[11px] font-bold text-emerald-700 hover:underline"
                >
                  ₹0 (Already paid)
                </button>
              )}
              {remainingBeforeThis > 0 && remainingBeforeThis < minimumAmount && (
                <button
                  type="button"
                  onClick={() => setAmount(String(remainingBeforeThis))}
                  className="text-[11px] font-bold text-blue-600 hover:underline"
                >
                  Fill remaining {formatINR(remainingBeforeThis)}
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={payAdvance && !editingPayment ? '0' : '1'}
              step="1"
              required
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setConfirmDuplicate(false);
              }}
              className="w-28 sm:w-32 px-3 py-2 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none text-base sm:text-lg font-extrabold text-slate-900 tabular-nums shrink-0"
            />
            <div className="flex flex-wrap gap-1">
              {[100, 200, 300, 500, 1000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                    Number(amount) === preset
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  ₹{preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Optional Advance Payment for Next Months */}
        {!editingPayment && (
          <div
            className={`rounded-2xl border p-3 transition-colors space-y-2.5 ${
              payAdvance
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-800">
                <CalendarPlus
                  className={`w-4 h-4 shrink-0 ${
                    payAdvance ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                />
                <span>
                  Pay in Advance for Next Months{' '}
                  <span className="font-medium text-slate-500">(Optional)</span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={payAdvance}
                onChange={(e) => {
                  const next = e.target.checked;
                  setPayAdvance(next);
                  if (next && alreadyVerifiedTotal >= minimumAmount) {
                    setAmount('0');
                  } else if (!next && Number(amount) <= 0) {
                    setAmount(String(minimumAmount));
                  }
                }}
                className="w-4 h-4 accent-emerald-600 rounded shrink-0"
              />
            </label>

            {payAdvance && (
              <div className="space-y-2.5 pt-1 border-t border-emerald-200/80">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Next Months Count
                    </label>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[1, 2, 3, 6, 12].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setAdvanceMonthsCount(cnt)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            safeAdvanceCount === cnt
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          +{cnt}M
                        </button>
                      ))}
                      <input
                        type="number"
                        min="1"
                        max="24"
                        value={advanceMonthsCount}
                        onChange={(e) =>
                          setAdvanceMonthsCount(
                            Math.max(1, Math.min(24, Number(e.target.value) || 1))
                          )
                        }
                        aria-label="Advance months count"
                        className="w-14 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-extrabold text-center tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Amount per Advance Month (₹)
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={advancePerMonthAmount}
                      onChange={(e) => setAdvancePerMonthAmount(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-sm font-extrabold text-slate-900 tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipAlreadyPaidAdvance}
                      onChange={(e) => setSkipAlreadyPaidAdvance(e.target.checked)}
                      className="w-3.5 h-3.5 accent-emerald-600 rounded"
                    />
                    Skip upcoming months that are already paid
                  </label>

                  {advanceTargets.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomizeAdvanceAmounts((prev) => {
                          const next = !prev;
                          if (next) {
                            setCustomAdvanceAmounts((existing) => {
                              const updated = { ...existing };
                              for (const t of advanceTargets) {
                                if (updated[t.key] === undefined) {
                                  updated[t.key] = String(
                                    Number.isFinite(numericAdvancePerMonth) && numericAdvancePerMonth > 0
                                      ? numericAdvancePerMonth
                                      : settings.default_minimum_contribution || 200
                                  );
                                }
                              }
                              return updated;
                            });
                          }
                          return next;
                        });
                      }}
                      className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 underline underline-offset-2"
                    >
                      {customizeAdvanceAmounts ? 'Use same amount for all' : 'Different amount per month?'}
                    </button>
                  )}
                </div>

                <div className="rounded-xl bg-white border border-emerald-200 p-2.5 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2 font-bold text-emerald-900">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      Will Mark Paid ({(currentMonthPortion > 0 ? 1 : 0) + advanceTargets.length}{' '}
                      month
                      {(currentMonthPortion > 0 ? 1 : 0) + advanceTargets.length === 1 ? '' : 's'})
                    </span>
                    <span className="text-xs font-extrabold tabular-nums">
                      Total: {formatINR(grandTotalAmount)}
                    </span>
                  </div>

                  {customizeAdvanceAmounts ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                      {currentMonthPortion > 0 && (
                        <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-blue-50 text-blue-900 border border-blue-200">
                          <span className="font-semibold truncate">{getMonthLabel(year, month)}</span>
                          <span className="font-extrabold tabular-nums shrink-0">
                            {formatINR(currentMonthPortion)}
                          </span>
                        </div>
                      )}
                      {advanceTargets.map((t) => (
                        <div
                          key={t.key}
                          className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg border ${
                            t.isClosed
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-emerald-50/70 text-emerald-900 border-emerald-200'
                          }`}
                        >
                          <span className="font-semibold truncate">
                            {t.label}
                            {t.isClosed ? ' (Closed)' : ''}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[11px] font-bold text-slate-500">₹</span>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              aria-label={`Amount for ${t.label}`}
                              value={
                                customAdvanceAmounts[t.key] ??
                                String(
                                  Number.isFinite(numericAdvancePerMonth) && numericAdvancePerMonth > 0
                                    ? numericAdvancePerMonth
                                    : ''
                                )
                              }
                              onChange={(e) =>
                                setCustomAdvanceAmounts((prev) => ({
                                  ...prev,
                                  [t.key]: e.target.value,
                                }))
                              }
                              className="w-20 px-2 py-0.5 rounded-md border border-emerald-300 bg-white text-xs font-extrabold text-slate-900 text-right tabular-nums outline-none focus:border-emerald-600"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {currentMonthPortion > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 font-semibold border border-blue-200 tabular-nums">
                          {getMonthLabel(year, month)}: {formatINR(currentMonthPortion)}
                        </span>
                      )}
                      {advanceTargets.map((t) => (
                        <span
                          key={t.key}
                          className={`px-2 py-0.5 rounded-md font-semibold border tabular-nums ${
                            t.isClosed
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          }`}
                        >
                          {t.label}: {formatINR(getTargetAdvanceAmount(t.key))}
                          {t.isClosed ? ' (Closed)' : ''}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Payment Mode & Optional Notes in 2 Columns on wider / stacked compact */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Payment Mode *
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['UPI', 'Cash'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setPaymentMode(mode);
                    setConfirmDuplicate(false);
                  }}
                  className={`py-2 rounded-xl border text-xs sm:text-sm font-bold transition-all ${
                    paymentMode === mode
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. GPay ref / 2nd instalment"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-blue-500 outline-none text-xs sm:text-sm"
            />
          </div>
        </div>

        {recentIdenticalEntry && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-0.5">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              Possible Duplicate Detected
            </div>
            <p>
              Identical {formatINR(numericAmount)} ({paymentMode}) recorded within 5 mins. Tap{' '}
              <strong>Confirm Separate Instalment</strong> if intentional.
            </p>
          </div>
        )}

        <div className="flex flex-col items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={saving}
            className={`w-full max-w-xs py-2.5 px-5 rounded-xl text-white font-bold text-sm shadow-sm disabled:opacity-60 ${
              recentIdenticalEntry
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {saving
              ? 'Saving...'
              : editingPayment
                ? 'Save Changes'
                : recentIdenticalEntry
                  ? 'Confirm Separate Instalment'
                  : payAdvance
                    ? `Save & Mark ${(currentMonthPortion > 0 ? 1 : 0) + advanceTargets.length} Months Paid (${formatINR(grandTotalAmount)})`
                    : 'Save & Verify Payment'}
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
