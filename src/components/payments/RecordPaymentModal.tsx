import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, UserCheck } from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { Member, Payment, PaymentMode, VerificationStatus } from '../../types/database';
import { useApp } from '../../context/AppContext';
import { formatINR, toLocalDateTimeInputValue } from '../../utils/formatters';
import { getMonthLabel, getPeriodKey, listPeriodsFromStart } from '../../utils/periods';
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
    updatePayment,
  } = useApp();

  const [year, setYear] = useState(selectedYear);
  const [month, setMonth] = useState(selectedMonth);
  const [amount, setAmount] = useState('200');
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
  const periodOptions = listPeriodsFromStart(
    Math.max(now.getFullYear(), selectedYear, 2026),
    Math.max(now.getMonth() + 1, selectedMonth, 12)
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

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Please enter a valid payment amount greater than ₹0.');
      return;
    }

    if (activePeriod?.status === 'closed') {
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
      const ok = editingPayment
        ? await updatePayment(editingPayment.id, {
            amount: numericAmount,
            payment_mode: paymentMode,
            payment_date: isoDate,
            verification_status: verificationStatus,
            notes,
          })
        : await recordPayment({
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
              Amount (₹) *
            </label>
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
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="1"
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
