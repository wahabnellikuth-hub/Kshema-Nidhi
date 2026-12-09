import { useMemo, useState } from 'react';
import { Send, CheckCircle2, MessageCircle, Coins } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useApp } from '../../context/AppContext';
import { computeMemberMonthlyStatuses } from '../../utils/calculations';
import { buildMemberLoanStatusMap } from '../../utils/loanCalculations';
import { formatINR, toLocalDateKey } from '../../utils/formatters';
import { getMonthLabel } from '../../utils/periods';
import { buildReminderMessage, buildWhatsAppClickToChatUrl } from '../../utils/whatsapp';

interface RemindersModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RemindersModal({ isOpen, onClose }: RemindersModalProps) {
  const {
    members,
    payments,
    memberLoans,
    loanPayments,
    monthlyPeriods,
    selectedPeriod,
    selectedYear,
    selectedMonth,
    settings,
    loanManagementEnabled,
    reminderLogs,
    canEdit,
    logReminderOpened,
  } = useApp();

  const [openedIds, setOpenedIds] = useState<Set<string>>(new Set());
  const [includeLoanReminder, setIncludeLoanReminder] = useState(true);

  const minimumAmount = Number(
    selectedPeriod?.minimum_amount ?? settings.default_minimum_contribution ?? 200
  );
  const monthLabel = getMonthLabel(selectedYear, selectedMonth);
  const todayKey = toLocalDateKey(new Date());

  const periodPayments = useMemo(() => {
    if (!selectedPeriod) return [];
    return payments.filter((p) => p.monthly_period_id === selectedPeriod.id);
  }, [payments, selectedPeriod]);

  const loanStatusMap = useMemo(() => {
    if (!loanManagementEnabled) return undefined;
    return buildMemberLoanStatusMap({
      members,
      loans: memberLoans,
      allLoanPayments: loanPayments,
      monthlyPeriods,
      selectedYear,
      selectedMonth,
      selectedPeriodId: selectedPeriod?.id ?? null,
    });
  }, [
    loanManagementEnabled,
    loanPayments,
    memberLoans,
    members,
    monthlyPeriods,
    selectedMonth,
    selectedPeriod?.id,
    selectedYear,
  ]);

  // Automatically identify all pending active members (excludes paid and inactive automatically)
  const pendingMembers = useMemo(() => {
    const statuses = computeMemberMonthlyStatuses(
      members,
      periodPayments,
      minimumAmount,
      loanManagementEnabled && includeLoanReminder ? loanStatusMap : undefined
    );
    return statuses.filter((s) => s.classification === 'pending');
  }, [
    includeLoanReminder,
    loanManagementEnabled,
    loanStatusMap,
    members,
    minimumAmount,
    periodPayments,
  ]);

  // Members already reminded today in this month move to the bottom "Sent Reminders" list
  const remindedTodayIds = useMemo(() => {
    const set = new Set<string>(openedIds);
    if (selectedPeriod) {
      for (const log of reminderLogs) {
        if (
          log.monthly_period_id === selectedPeriod.id &&
          toLocalDateKey(log.created_at) === todayKey
        ) {
          set.add(log.member_id);
        }
      }
    }
    return set;
  }, [openedIds, reminderLogs, selectedPeriod, todayKey]);

  const toRemindMembers = useMemo(
    () => pendingMembers.filter((p) => !remindedTodayIds.has(p.member.id)),
    [pendingMembers, remindedTodayIds]
  );

  const sentMembers = useMemo(
    () => pendingMembers.filter((p) => remindedTodayIds.has(p.member.id)),
    [pendingMembers, remindedTodayIds]
  );

  const handleOpenWhatsApp = (item: (typeof pendingMembers)[number]) => {
    const activeLoanDue =
      loanManagementEnabled &&
      includeLoanReminder &&
      item.loanStatus &&
      item.loanStatus.isDueInSelectedMonth &&
      !item.loanStatus.isMonthLoanPaid
        ? item.loanStatus.remainingInSelectedMonth
        : 0;
    const msg = buildReminderMessage(settings.reminder_template, {
      serialNumber: item.member.serial_number,
      memberName: item.member.full_name,
      minimumAmount,
      monthLabel,
      deadline: settings.payment_deadline_text,
      paidSoFar: item.verifiedTotal,
      remainingBalance: item.remainingBalance,
      loanDueAmount: activeLoanDue,
      loanInstallmentMonth:
        activeLoanDue > 0 ? (item.loanStatus?.installmentNumberInSelectedMonth ?? null) : null,
      loanTotalMonths: activeLoanDue > 0 ? (item.loanStatus?.loan.total_months ?? null) : null,
    });
    const url = buildWhatsAppClickToChatUrl(item.member.mobile_number, msg);
    window.open(url, '_blank', 'noopener,noreferrer');
    setOpenedIds((prev) => new Set(prev).add(item.member.id));
    if (selectedPeriod && canEdit) {
      void logReminderOpened(item.member.id, selectedPeriod.id, msg);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="WhatsApp Reminders"
      subtitle={`${monthLabel} • ${pendingMembers.length} pending`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {loanManagementEnabled && (
          <label className="p-2.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
            <span className="inline-flex items-center gap-1.5">
              <Coins className="w-4 h-4 text-amber-700 shrink-0" />
              Include pending loan installment (വായ്പ തിരിച്ചടവ്) in reminders
            </span>
            <input
              type="checkbox"
              checked={includeLoanReminder}
              onChange={(e) => setIncludeLoanReminder(e.target.checked)}
              className="w-4 h-4 accent-amber-600 rounded"
            />
          </label>
        )}
        {pendingMembers.length === 0 ? (
          <div className="p-8 text-center bg-emerald-50 border border-emerald-200 rounded-2xl space-y-1">
            <h3 className="text-base font-bold text-emerald-900">All Active Members Have Paid!</h3>
            <p className="text-xs text-emerald-700">
              There are zero pending members for {monthLabel}.
            </p>
          </div>
        ) : (
          <>
            {/* Pending Members To Remind */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-600 px-1">
                <span>To Remind ({toRemindMembers.length})</span>
                <span>Edit message in Settings</span>
              </div>

              {toRemindMembers.length === 0 ? (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold text-center">
                  All pending members have been reminded today.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl bg-white overflow-hidden">
                  {toRemindMembers.map((item) => {
                    const loanMonthNo =
                      loanManagementEnabled &&
                      includeLoanReminder &&
                      item.loanStatus?.isDueInSelectedMonth &&
                      !item.loanStatus.isMonthLoanPaid
                        ? item.loanStatus.installmentNumberInSelectedMonth
                        : null;
                    const loanDue = loanMonthNo
                      ? (item.loanStatus?.remainingInSelectedMonth ?? 0)
                      : 0;
                    const totalDue = item.remainingBalance + loanDue;

                    return (
                      <div
                        key={item.member.id}
                        className="px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-800 font-extrabold text-xs tabular-nums shrink-0">
                            {item.member.serial_number}
                          </span>
                          <span className="font-semibold text-slate-900 text-sm truncate">
                            {item.member.full_name}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {loanMonthNo && (
                            <span
                              className="px-1.5 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold tabular-nums"
                              title={`Pending loan month ${loanMonthNo}`}
                            >
                              M{loanMonthNo}
                            </span>
                          )}
                          <span className="font-extrabold text-red-600 text-xs sm:text-sm tabular-nums">
                            {item.remainingBalance > 0 && loanDue > 0
                              ? `${item.remainingBalance}+${loanDue}`
                              : formatINR(totalDue)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenWhatsApp(item)}
                            className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-500 active:scale-95 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 transition-all"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Send
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sent Reminders Section Below */}
            {sentMembers.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 px-1">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Sent Reminders ({sentMembers.length})</span>
                </div>

                <div className="divide-y divide-slate-100 border border-emerald-200/80 rounded-2xl bg-emerald-50/40 overflow-hidden">
                  {sentMembers.map((item) => {
                    const loanMonthNo =
                      loanManagementEnabled &&
                      includeLoanReminder &&
                      item.loanStatus?.isDueInSelectedMonth &&
                      !item.loanStatus.isMonthLoanPaid
                        ? item.loanStatus.installmentNumberInSelectedMonth
                        : null;
                    const loanDue = loanMonthNo
                      ? (item.loanStatus?.remainingInSelectedMonth ?? 0)
                      : 0;
                    const totalDue = item.remainingBalance + loanDue;

                    return (
                      <div
                        key={item.member.id}
                        className="px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 font-extrabold text-xs tabular-nums shrink-0">
                            {item.member.serial_number}
                          </span>
                          <span className="font-semibold text-slate-800 text-sm truncate">
                            {item.member.full_name}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {loanMonthNo && (
                            <span
                              className="px-1.5 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold tabular-nums"
                              title={`Pending loan month ${loanMonthNo}`}
                            >
                              M{loanMonthNo}
                            </span>
                          )}
                          <span className="font-bold text-slate-700 text-xs tabular-nums">
                            {item.remainingBalance > 0 && loanDue > 0
                              ? `${item.remainingBalance}+${loanDue}`
                              : formatINR(totalDue)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenWhatsApp(item)}
                            className="px-2.5 py-1 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-[11px] font-bold inline-flex items-center gap-1"
                            title="Send reminder again"
                          >
                            <MessageCircle className="w-3 h-3" />
                            Sent
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
