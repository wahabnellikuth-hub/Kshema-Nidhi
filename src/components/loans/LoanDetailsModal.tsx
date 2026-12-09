import { useState } from 'react';
import { CheckCircle2, Clock, RotateCcw, Plus } from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { Member, MemberLoanMonthStatus } from '../../types/database';
import { useApp } from '../../context/AppContext';
import { formatDateTime, formatINR } from '../../utils/formatters';
import { getMonthLabel } from '../../utils/periods';

interface LoanDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: Member | null;
  loanStatus: MemberLoanMonthStatus | null;
  onRecordLoanInstallment: (member: Member, loanStatus: MemberLoanMonthStatus) => void;
}

export function LoanDetailsModal({
  isOpen,
  onClose,
  member,
  loanStatus,
  onRecordLoanInstallment,
}: LoanDetailsModalProps) {
  const { canEdit, loanManagementEnabled, loanPayments, reverseLoanPayment } = useApp();
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');

  if (!member || !loanStatus) return null;

  const { loan, totalPaidMonths, remainingMonths, totalPaidAllTime, remainingLoanBalance, schedule } =
    loanStatus;

  const allLoanTxs = loanPayments
    .filter((lp) => lp.loan_id === loan.id)
    .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());

  const handleConfirmReverse = async (id: string) => {
    const ok = await reverseLoanPayment(id, reversalReason);
    if (ok) {
      setReversingId(null);
      setReversalReason('');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Loan Schedule & History"
      subtitle={`#${member.serial_number} • ${member.full_name} (Received ${getMonthLabel(loan.disbursed_year, loan.disbursed_month)})`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Summary Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
            <div className="text-[11px] font-semibold text-amber-800">Loan Amount</div>
            <div className="text-base font-extrabold text-amber-950 tabular-nums">
              {formatINR(Number(loan.loan_amount))}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
            <div className="text-[11px] font-semibold text-emerald-800">Total Paid</div>
            <div className="text-base font-extrabold text-emerald-700 tabular-nums">
              {formatINR(totalPaidAllTime)}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-red-50 border border-red-200">
            <div className="text-[11px] font-semibold text-red-800">Balance</div>
            <div className="text-base font-extrabold text-red-600 tabular-nums">
              {formatINR(remainingLoanBalance)}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200">
            <div className="text-[11px] font-semibold text-blue-800">Months</div>
            <div className="text-base font-extrabold text-blue-700 tabular-nums">
              {totalPaidMonths}/{loan.total_months} ({remainingMonths} left)
            </div>
          </div>
        </div>

        {loanManagementEnabled && canEdit && !loanStatus.isLoanFullyPaid && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                onClose();
                onRecordLoanInstallment(member, loanStatus);
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Loan Record
            </button>
          </div>
        )}

        {/* Month-by-Month Schedule */}
        <div>
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
            Repayment Schedule ({loan.total_months} Months)
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {schedule.map((slot) => {
              const slotStyle =
                slot.state === 'paid' || slot.state === 'prior_paid'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : slot.state === 'partial'
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : slot.state === 'due'
                      ? 'bg-rose-50 border-rose-300 text-rose-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600';

              return (
                <div key={slot.installmentNumber} className={`p-2.5 rounded-xl border text-xs ${slotStyle}`}>
                  <div className="flex items-center justify-between font-bold">
                    <span>M{slot.installmentNumber}</span>
                    {slot.state === 'paid' || slot.state === 'prior_paid' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 opacity-60" />
                    )}
                  </div>
                  <div className="text-[11px] font-semibold mt-0.5 truncate">{slot.label}</div>
                  <div className="text-[10px] mt-0.5 tabular-nums">
                    {slot.state === 'prior_paid'
                      ? `Prior: ${formatINR(slot.paidAmount)}`
                      : slot.paidAmount > 0
                        ? `Paid: ${formatINR(slot.paidAmount)}`
                        : `Due: ${formatINR(slot.expectedAmount)}`}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recorded App Transactions */}
        {allLoanTxs.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Recorded Installments
            </h3>
            {allLoanTxs.map((lp) => (
              <div
                key={lp.id}
                className={`p-3 rounded-2xl border text-xs ${
                  lp.is_reversed ? 'bg-slate-50 border-slate-200 opacity-70' : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-extrabold text-sm text-slate-900 tabular-nums">
                      {formatINR(Number(lp.amount))}
                    </span>
                    <span className="ml-2 px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">
                      M{lp.installment_number} • {lp.payment_mode}
                    </span>
                    {lp.is_reversed && (
                      <span className="ml-1.5 px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-bold text-[10px]">
                        REVERSED
                      </span>
                    )}
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {formatDateTime(lp.payment_date)} • By {lp.recorded_by_name}
                    </div>
                  </div>
                  {loanManagementEnabled && canEdit && !lp.is_reversed && (
                    <button
                      type="button"
                      onClick={() => {
                        setReversingId(lp.id);
                        setReversalReason('');
                      }}
                      className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                      title="Reverse loan payment"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {reversingId === lp.id && (
                  <div className="mt-2 pt-2 border-t border-slate-100 flex gap-2">
                    <input
                      type="text"
                      value={reversalReason}
                      onChange={(e) => setReversalReason(e.target.value)}
                      placeholder="Reversal reason..."
                      className="flex-1 px-2.5 py-1 rounded-lg border border-red-200 text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleConfirmReverse(lp.id)}
                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-bold"
                    >
                      Reverse
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
