import { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  RotateCcw,
  Plus,
  Edit3,
  CalendarCheck2,
  Hourglass,
  Trash2,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { LoanPayment, Member, MemberLoanMonthStatus } from '../../types/database';
import { useApp } from '../../context/AppContext';
import { formatDateTime, formatINR } from '../../utils/formatters';
import { getMonthLabel } from '../../utils/periods';

interface LoanDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: Member | null;
  loanStatus: MemberLoanMonthStatus | null;
  onRecordLoanInstallment: (member: Member, loanStatus: MemberLoanMonthStatus) => void;
  onEditLoanPayment?: (
    member: Member,
    loanStatus: MemberLoanMonthStatus,
    loanPayment: LoanPayment
  ) => void;
}

export function LoanDetailsModal({
  isOpen,
  onClose,
  member,
  loanStatus,
  onRecordLoanInstallment,
  onEditLoanPayment,
}: LoanDetailsModalProps) {
  const { canEdit, loanPayments, reverseLoanPayment, deleteLoan, settings } = useApp();
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [confirmingDeleteLoan, setConfirmingDeleteLoan] = useState(false);
  const [deletingLoan, setDeletingLoan] = useState(false);

  const handleConfirmDeleteLoan = async () => {
    if (!loanStatus) return;
    setDeletingLoan(true);
    try {
      const ok = await deleteLoan(loanStatus.loan.id);
      if (ok) {
        setConfirmingDeleteLoan(false);
        onClose();
      }
    } finally {
      setDeletingLoan(false);
    }
  };

  if (!member || !loanStatus) return null;

  const {
    loan,
    totalPaidMonths,
    remainingMonths,
    totalPaidAllTime,
    remainingLoanBalance,
    isLoanFullyPaid,
    advanceDeadlineLabel,
    nextDueLabel,
    advancePaidRecords,
    cooldownInfo,
    schedule,
  } = loanStatus;

  const allLoanTxs = loanPayments
    .filter((lp) => lp.loan_id === loan.id && !lp.is_reversed)
    .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());

  const handleConfirmReverse = async (id: string) => {
    const ok = await reverseLoanPayment(id, reversalReason.trim() || 'Undone by organiser');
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

        {isLoanFullyPaid && (
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-extrabold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Loan Paid in Full ({loan.total_months}/{loan.total_months} Months Completed)</span>
            </div>
            {cooldownInfo && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  cooldownInfo.isBlocked
                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {cooldownInfo.isBlocked
                  ? `Next Loan Locked (${cooldownInfo.monthsRemaining}m left)`
                  : 'Eligible for Next Loan'}
              </span>
            )}
          </div>
        )}

        {cooldownInfo && cooldownInfo.isBlocked && (
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1">
            <div className="flex items-center gap-1.5 font-extrabold text-amber-900">
              <Hourglass className="w-4 h-4 text-amber-700 shrink-0" />
              {Number(settings.loan_cooldown_months ?? 3)}-Month Waiting Period Before Next Loan
            </div>
            <p className="text-amber-900 leading-relaxed">{cooldownInfo.reason}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-bold text-amber-800 pt-0.5 tabular-nums">
              <span>Completed: {cooldownInfo.completedMonthLabel}</span>
              <span>Remaining: {cooldownInfo.monthsRemaining} month(s)</span>
              <span>Next Loan From: {cooldownInfo.eligibleFromLabel}</span>
            </div>
          </div>
        )}

        {!isLoanFullyPaid && advanceDeadlineLabel && (
          <div className="p-3 rounded-2xl bg-teal-50 border border-teal-200 text-xs text-teal-950 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              <CalendarCheck2 className="w-4 h-4 text-teal-700 shrink-0" />
              <span>Advance Paid Deadline: {advanceDeadlineLabel} (No dues till then)</span>
            </div>
            {nextDueLabel && (
              <span className="px-2 py-0.5 rounded-full bg-white border border-teal-200 text-[11px] font-bold text-teal-800">
                Next Due: {nextDueLabel}
              </span>
            )}
          </div>
        )}

        {advancePaidRecords.length > 0 && (
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <h3 className="text-[11px] font-extrabold text-slate-700 uppercase tracking-wider">
              Advance Payment Details
            </h3>
            <div className="space-y-1.5">
              {advancePaidRecords.map(({ payment, coveredRange, deadlineLabel }) => (
                <div
                  key={payment.id}
                  className="p-2.5 rounded-xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-extrabold text-emerald-700 tabular-nums">
                      {formatINR(Number(payment.amount))}
                    </span>
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-teal-100 text-teal-900 font-bold text-[10px]">
                      {coveredRange}
                    </span>
                    <span className="ml-1.5 text-[11px] font-semibold text-slate-600">
                      • {deadlineLabel}
                    </span>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Paid on {formatDateTime(payment.payment_date)} • {payment.payment_mode} • By{' '}
                      {payment.recorded_by_name}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              {confirmingDeleteLoan ? (
                <div className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-red-50 border border-red-200">
                  <span className="text-[11px] font-bold text-red-800 px-1">
                    Delete loan &amp; all repayments?
                  </span>
                  <button
                    type="button"
                    disabled={deletingLoan}
                    onClick={() => void handleConfirmDeleteLoan()}
                    className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold"
                  >
                    {deletingLoan ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    disabled={deletingLoan}
                    onClick={() => setConfirmingDeleteLoan(false)}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDeleteLoan(true)}
                  className="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Loan
                </button>
              )}
            </div>

            {!loanStatus.isLoanFullyPaid && (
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
            )}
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
                  : slot.state === 'advance_paid'
                    ? 'bg-teal-50 border-teal-200 text-teal-900'
                    : slot.state === 'partial'
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : slot.state === 'due'
                        ? 'bg-rose-50 border-rose-300 text-rose-900'
                        : 'bg-slate-50 border-slate-200 text-slate-600';

              return (
                <div key={slot.installmentNumber} className={`p-2.5 rounded-xl border text-xs ${slotStyle}`}>
                  <div className="flex items-center justify-between font-bold">
                    <span>M{slot.installmentNumber}</span>
                    {slot.state === 'paid' ||
                    slot.state === 'prior_paid' ||
                    slot.state === 'advance_paid' ? (
                      <CheckCircle2
                        className={`w-3.5 h-3.5 ${
                          slot.state === 'advance_paid' ? 'text-teal-600' : 'text-emerald-600'
                        }`}
                      />
                    ) : (
                      <Clock className="w-3.5 h-3.5 opacity-60" />
                    )}
                  </div>
                  <div className="text-[11px] font-semibold mt-0.5 truncate">{slot.label}</div>
                  <div className="text-[10px] mt-0.5 tabular-nums">
                    {slot.state === 'prior_paid'
                      ? `Prior: ${formatINR(slot.paidAmount)}`
                      : slot.state === 'advance_paid'
                        ? `Adv: ${formatINR(slot.paidAmount)}${slot.coveredByLabel ? ` (${slot.coveredByLabel})` : ''}`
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
                  {canEdit && !lp.is_reversed && (
                    <div className="flex items-center gap-1">
                      {onEditLoanPayment && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onEditLoanPayment(member, loanStatus, lp);
                          }}
                          className="p-1.5 rounded-lg bg-amber-400 text-slate-950 hover:bg-amber-500"
                          title="Edit loan payment"
                          aria-label="Edit loan payment"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setReversingId(lp.id);
                          setReversalReason('');
                        }}
                        className="p-1.5 rounded-lg bg-orange-600 text-white hover:bg-orange-700"
                        title="Undo / Reverse loan payment"
                        aria-label="Undo loan payment"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {reversingId === lp.id && (
                  <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={reversalReason}
                      onChange={(e) => setReversalReason(e.target.value)}
                      placeholder="Reason (optional, defaults to Undone)..."
                      className="flex-1 min-w-[140px] px-2.5 py-1 rounded-lg border border-red-200 text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setReversingId(null)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmReverse(lp.id)}
                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-bold"
                    >
                      Confirm Undo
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
