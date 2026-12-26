import { useMemo, useState } from 'react';
import { CheckCircle2, XCircle, RotateCcw, Edit3, Plus } from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { Member, Payment } from '../../types/database';
import { useApp } from '../../context/AppContext';
import { isPreviousPaymentAdjustment } from '../../utils/calculations';
import { formatDateTime, formatINR } from '../../utils/formatters';
import { getMonthLabel } from '../../utils/periods';

interface MemberHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: Member | null;
  onRecordNew: (member: Member) => void;
  onEditPayment: (member: Member, payment: Payment) => void;
}

export function MemberHistoryModal({
  isOpen,
  onClose,
  member,
  onRecordNew,
  onEditPayment,
}: MemberHistoryModalProps) {
  const { payments, monthlyPeriods, canEdit, verifyPayment, reversePayment } = useApp();
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');

  const periodMap = useMemo(() => {
    const map = new Map<string, { label: string; status: string }>();
    for (const p of monthlyPeriods) {
      map.set(p.id, {
        label: getMonthLabel(p.year, p.month),
        status: p.status,
      });
    }
    return map;
  }, [monthlyPeriods]);

  const memberPayments = useMemo(() => {
    if (!member) return [];
    return payments
      .filter((p) => p.member_id === member.id && !p.is_reversed)
      .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());
  }, [member, payments]);

  const lifetimeVerified = useMemo(
    () =>
      memberPayments
        .filter((p) => p.verification_status === 'verified' && !p.is_reversed)
        .reduce((sum, p) => sum + Number(p.amount), 0),
    [memberPayments]
  );

  if (!member) return null;

  const handleConfirmReverse = async (paymentId: string) => {
    const ok = await reversePayment(paymentId, reversalReason);
    if (ok) {
      setReversingId(null);
      setReversalReason('');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Member Payment History"
      subtitle={`#${member.serial_number} • ${member.full_name} (${member.mobile_number})`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
          <div>
            <div className="text-xs font-medium text-emerald-800">Lifetime Verified Total</div>
            <div className="text-xl font-extrabold text-emerald-700 tabular-nums">
              {formatINR(lifetimeVerified)}
            </div>
          </div>

          {canEdit && member.is_active && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRecordNew(member);
              }}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Add Extra / Record Payment
            </button>
          )}
        </div>

        {memberPayments.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 bg-slate-50 rounded-2xl border border-slate-200">
            No payment records found for this member yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {memberPayments.map((payment) => {
              const periodInfo = periodMap.get(payment.monthly_period_id);
              const isPeriodOpen = periodInfo?.status !== 'closed';
              const statusBadge = payment.is_reversed
                ? 'bg-slate-200 text-slate-700'
                : payment.verification_status === 'verified'
                  ? 'bg-emerald-100 text-emerald-800'
                  : payment.verification_status === 'pending'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-red-100 text-red-700';

              return (
                <div
                  key={payment.id}
                  className={`p-3.5 rounded-2xl border ${
                    payment.is_reversed
                      ? 'bg-slate-50 border-slate-200 opacity-75'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-base text-slate-900 tabular-nums">
                          {formatINR(Number(payment.amount))}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[11px] font-bold">
                          {payment.payment_mode}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${statusBadge}`}>
                          {payment.is_reversed
                            ? 'REVERSED'
                            : payment.verification_status.toUpperCase()}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        <span className="font-semibold">{periodInfo?.label ?? 'Month'}</span>
                        {!isPreviousPaymentAdjustment(payment) &&
                          ` • ${formatDateTime(payment.payment_date)}`}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Recorded by: {payment.recorded_by_name || 'Organiser'}
                        {payment.notes ? ` • Note: ${payment.notes}` : ''}
                      </div>
                      {payment.is_reversed && payment.reversal_reason && (
                        <div className="text-[11px] text-red-600 mt-1">
                          Reversal reason: {payment.reversal_reason}
                        </div>
                      )}
                    </div>

                    {canEdit && !payment.is_reversed && isPeriodOpen && (
                      <div className="flex items-center gap-1">
                        {payment.verification_status !== 'verified' && (
                          <button
                            type="button"
                            onClick={() => void verifyPayment(payment.id, 'verified')}
                            className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            title="Verify payment"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                        {payment.verification_status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => void verifyPayment(payment.id, 'rejected')}
                            className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                            title="Reject payment"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onEditPayment(member, payment);
                          }}
                          className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                          title="Edit payment"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReversingId(payment.id);
                            setReversalReason('');
                          }}
                          className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                          title="Reverse payment"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {reversingId === payment.id && (
                    <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={reversalReason}
                        onChange={(e) => setReversalReason(e.target.value)}
                        placeholder="Mandatory reason for reversal..."
                        className="flex-1 px-3 py-1.5 rounded-xl border border-red-200 text-xs outline-none"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReversingId(null)}
                          className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleConfirmReverse(payment.id)}
                          className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold"
                        >
                          Confirm Reverse
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
