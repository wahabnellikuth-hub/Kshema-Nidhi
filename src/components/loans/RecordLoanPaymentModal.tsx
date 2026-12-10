import React, { useEffect, useMemo, useState } from 'react';
import { UserCheck, CalendarCheck2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import type {
  LoanPayment,
  Member,
  MemberLoanMonthStatus,
  PaymentMode,
} from '../../types/database';
import { useApp } from '../../context/AppContext';
import { formatINR, toLocalDateTimeInputValue } from '../../utils/formatters';
import { getMonthLabel } from '../../utils/periods';

interface RecordLoanPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: Member | null;
  loanStatus: MemberLoanMonthStatus | null;
  editingLoanPayment?: LoanPayment | null;
}

export function RecordLoanPaymentModal({
  isOpen,
  onClose,
  member,
  loanStatus,
  editingLoanPayment = null,
}: RecordLoanPaymentModalProps) {
  const { selectedYear, selectedMonth, currentOrganiser, recordLoanPayment, updateLoanPayment } =
    useApp();

  const [amount, setAmount] = useState('1000');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [paymentDate, setPaymentDate] = useState(toLocalDateTimeInputValue());
  const [notes, setNotes] = useState('');
  const [clientRequestId, setClientRequestId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !loanStatus) return;
    setError(null);
    if (editingLoanPayment) {
      setAmount(String(editingLoanPayment.amount));
      setPaymentMode(editingLoanPayment.payment_mode);
      setPaymentDate(toLocalDateTimeInputValue(new Date(editingLoanPayment.payment_date)));
      setNotes(editingLoanPayment.notes ?? '');
      setClientRequestId('');
      return;
    }
    const defaultAmt =
      loanStatus.remainingInSelectedMonth > 0
        ? Math.min(loanStatus.remainingInSelectedMonth, loanStatus.remainingLoanBalance)
        : Math.min(Number(loanStatus.loan.monthly_installment), loanStatus.remainingLoanBalance);
    setAmount(String(defaultAmt || 1000));
    setPaymentMode('UPI');
    setPaymentDate(toLocalDateTimeInputValue());
    setNotes('');
    setClientRequestId(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `loan-${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
  }, [editingLoanPayment, isOpen, loanStatus]);

  const schedule = loanStatus?.schedule ?? [];
  const remainingLoanBalance = loanStatus?.remainingLoanBalance ?? 0;

  const unpaidSlots = useMemo(
    () => schedule.filter((s) => s.expectedAmount - s.paidAmount > 0.001),
    [schedule]
  );

  const numericAmount = Number(amount);

  // Preview which months an entered amount will cover in advance
  const coveragePreview = useMemo(() => {
    if (
      !loanStatus ||
      editingLoanPayment ||
      !Number.isFinite(numericAmount) ||
      numericAmount <= 0 ||
      unpaidSlots.length === 0
    ) {
      return null;
    }
    let left = numericAmount;
    const covered: Array<{ num: number; label: string; full: boolean; remainingAfter: number }> = [];
    for (const slot of unpaidSlots) {
      if (left <= 0.001) break;
      const need = slot.expectedAmount - slot.paidAmount;
      const take = Math.min(left, need);
      const remainingAfter = Math.max(0, need - take);
      covered.push({
        num: slot.installmentNumber,
        label: slot.label,
        full: remainingAfter <= 0.001,
        remainingAfter,
      });
      left -= take;
    }
    if (covered.length === 0) return null;
    const fullCovered = covered.filter((c) => c.full);
    const first = covered[0];
    const lastFull = fullCovered.length > 0 ? fullCovered[fullCovered.length - 1] : null;
    const completesFullLoan = numericAmount + 0.001 >= remainingLoanBalance;
    const rangeText =
      lastFull && lastFull.num !== first.num ? `M${first.num}–M${lastFull.num}` : `M${first.num}`;
    const lastSlot = covered[covered.length - 1];
    return {
      coveredCount: covered.length,
      completesFullLoan,
      rangeText,
      deadlineText: completesFullLoan
        ? 'Loan will be marked PAID'
        : lastFull
          ? `No loan dues till ${lastFull.label}${!lastSlot.full ? ` (+₹${Math.round(lastSlot.remainingAfter)} left in M${lastSlot.num})` : ''}`
          : `Partial payment toward M${first.num} (${first.label})`,
    };
  }, [editingLoanPayment, loanStatus, numericAmount, remainingLoanBalance, unpaidSlots]);

  if (!member || !loanStatus) return null;

  const { loan, installmentNumberInSelectedMonth } = loanStatus;
  const firstUnpaidSlotNum = unpaidSlots[0]?.installmentNumber;
  const installmentNum =
    firstUnpaidSlotNum ?? installmentNumberInSelectedMonth ?? loanStatus.totalPaidMonths + 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter a valid loan installment amount.');
      return;
    }

    setSaving(true);
    try {
      const ok = editingLoanPayment
        ? await updateLoanPayment(editingLoanPayment.id, {
            amount: numericAmount,
            payment_mode: paymentMode,
            payment_date: new Date(paymentDate).toISOString(),
            notes,
          })
        : await recordLoanPayment({
            loan_id: loan.id,
            member_id: member.id,
            year: selectedYear,
            month: selectedMonth,
            installment_number: installmentNum,
            amount: numericAmount,
            payment_mode: paymentMode,
            payment_date: new Date(paymentDate).toISOString(),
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
      title={editingLoanPayment ? 'Edit Loan Installment' : 'Record Loan Installment'}
      subtitle={`#${member.serial_number} • ${member.full_name}`}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && (
          <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
            {error}
          </div>
        )}

        {/* Loan Month & Remaining Balance Strip */}
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-extrabold text-amber-950 text-xs sm:text-sm">
              Month {installmentNum} of {loan.total_months} • {getMonthLabel(selectedYear, selectedMonth)}
            </div>
            <div className="text-[11px] text-amber-800 inline-flex items-center gap-1 mt-0.5">
              <UserCheck className="w-3 h-3" />
              By: {currentOrganiser?.full_name || 'Organiser'}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] text-amber-800">Loan Balance</div>
            <div className="font-extrabold text-amber-950 text-sm tabular-nums">
              {formatINR(remainingLoanBalance)}
            </div>
          </div>
        </div>

        {/* Amount + Quick Presets (1000, 2000, Full Balance) */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Installment Amount (₹) *
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="1"
              step="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-32 px-3 py-2 rounded-xl border border-slate-200 focus:border-amber-500 outline-none text-base sm:text-lg font-extrabold text-slate-900 tabular-nums shrink-0"
            />
            <div className="flex flex-wrap gap-1">
              {[1000, 2000, 5000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                    Number(amount) === preset
                      ? 'bg-amber-400 text-slate-950 border-amber-500'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  ₹{preset}
                </button>
              ))}
              {remainingLoanBalance > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(remainingLoanBalance))}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                    Number(amount) === remainingLoanBalance
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  Full {formatINR(remainingLoanBalance)}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Advance Months Quick Selector & Coverage Preview */}
        {!editingLoanPayment && unpaidSlots.length > 1 && (
          <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700">
                Pay Advance Months ({unpaidSlots.length} pending)
              </span>
              <span className="text-[10px] font-semibold text-slate-500">
                M{unpaidSlots[0].installmentNumber}–M{unpaidSlots[unpaidSlots.length - 1].installmentNumber}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5, 6]
                .filter((m) => m < unpaidSlots.length)
                .map((monthsCount) => {
                  const sumAmount = unpaidSlots
                    .slice(0, monthsCount)
                    .reduce((sum, s) => sum + (s.expectedAmount - s.paidAmount), 0);
                  const active = Math.abs(numericAmount - sumAmount) < 0.01;
                  return (
                    <button
                      key={monthsCount}
                      type="button"
                      onClick={() => setAmount(String(sumAmount))}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                        active
                          ? 'bg-amber-400 text-slate-950 border-amber-500'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                      }`}
                    >
                      {monthsCount === 1
                        ? '1 Month'
                        : `${monthsCount}m (M${unpaidSlots[0].installmentNumber}–M${unpaidSlots[monthsCount - 1].installmentNumber})`}
                    </button>
                  );
                })}
              <button
                type="button"
                onClick={() => setAmount(String(remainingLoanBalance))}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                  numericAmount + 0.001 >= remainingLoanBalance
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                All M{unpaidSlots[0].installmentNumber}–M{unpaidSlots[unpaidSlots.length - 1].installmentNumber}
              </button>
            </div>
            {coveragePreview && (coveragePreview.coveredCount > 1 || coveragePreview.completesFullLoan) && (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-2.5 py-1.5">
                <CalendarCheck2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  {coveragePreview.rangeText} • {coveragePreview.deadlineText}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Mode & Date/Time */}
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
                  onClick={() => setPaymentMode(mode)}
                  className={`py-2 rounded-xl border text-xs sm:text-sm font-bold transition-all ${
                    paymentMode === mode
                      ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-xs'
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
              Date & Time
            </label>
            <input
              type="datetime-local"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-amber-500 outline-none text-xs sm:text-sm"
            />
          </div>
        </div>

        <div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes / Reference (Optional)"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-amber-500 outline-none text-xs sm:text-sm"
          />
        </div>

        <div className="flex flex-col items-center gap-1.5 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="w-full max-w-xs py-2.5 px-5 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-60 text-slate-950 font-extrabold text-sm shadow-xs"
          >
            {saving
              ? 'Saving...'
              : editingLoanPayment
                ? 'Save Loan Changes'
                : 'Save Loan Installment'}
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
