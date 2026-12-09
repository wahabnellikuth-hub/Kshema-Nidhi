import React, { useEffect, useState } from 'react';
import { UserCheck } from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { Member, MemberLoanMonthStatus, PaymentMode } from '../../types/database';
import { useApp } from '../../context/AppContext';
import { formatINR, toLocalDateTimeInputValue } from '../../utils/formatters';
import { getMonthLabel } from '../../utils/periods';

interface RecordLoanPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: Member | null;
  loanStatus: MemberLoanMonthStatus | null;
}

export function RecordLoanPaymentModal({
  isOpen,
  onClose,
  member,
  loanStatus,
}: RecordLoanPaymentModalProps) {
  const { selectedYear, selectedMonth, currentOrganiser, recordLoanPayment } = useApp();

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
  }, [isOpen, loanStatus]);

  if (!member || !loanStatus) return null;

  const { loan, installmentNumberInSelectedMonth, remainingLoanBalance } = loanStatus;
  const installmentNum = installmentNumberInSelectedMonth ?? loanStatus.totalPaidMonths + 1;
  const numericAmount = Number(amount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter a valid loan installment amount.');
      return;
    }

    setSaving(true);
    try {
      const ok = await recordLoanPayment({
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
      title="Record Loan Installment"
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
            {saving ? 'Saving...' : 'Save Loan Installment'}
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
