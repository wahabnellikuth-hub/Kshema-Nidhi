import { useMemo, useState } from 'react';
import { Send, CheckSquare, Square, ExternalLink, Info, MessageCircle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useApp } from '../../context/AppContext';
import { computeMemberMonthlyStatuses } from '../../utils/calculations';
import { formatINR } from '../../utils/formatters';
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
    selectedPeriod,
    selectedYear,
    selectedMonth,
    settings,
    reminderLogs,
    canEdit,
    logReminderOpened,
  } = useApp();

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [openedIds, setOpenedIds] = useState<Set<string>>(new Set());
  const [previewMemberId, setPreviewMemberId] = useState<string | null>(null);

  const minimumAmount = Number(
    selectedPeriod?.minimum_amount ?? settings.default_minimum_contribution ?? 200
  );
  const monthLabel = getMonthLabel(selectedYear, selectedMonth);

  const periodPayments = useMemo(() => {
    if (!selectedPeriod) return [];
    return payments.filter((p) => p.monthly_period_id === selectedPeriod.id);
  }, [payments, selectedPeriod]);

  // Automatically identify all pending active members (excludes paid and inactive automatically)
  const pendingMembers = useMemo(() => {
    const statuses = computeMemberMonthlyStatuses(members, periodPayments, minimumAmount);
    return statuses.filter((s) => s.classification === 'pending');
  }, [members, minimumAmount, periodPayments]);

  const reminderCountByMember = useMemo(() => {
    const map = new Map<string, number>();
    if (!selectedPeriod) return map;
    for (const log of reminderLogs) {
      if (log.monthly_period_id === selectedPeriod.id) {
        map.set(log.member_id, (map.get(log.member_id) ?? 0) + 1);
      }
    }
    return map;
  }, [reminderLogs, selectedPeriod]);

  const allSelected =
    pendingMembers.length > 0 && pendingMembers.every((p) => selectedIds.has(p.member.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(pendingMembers.map((p) => p.member.id)));
    }
  };

  const toggleMember = (memberId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  };

  const handleOpenWhatsApp = (item: (typeof pendingMembers)[number]) => {
    const msg = buildReminderMessage(settings.reminder_template, {
      memberName: item.member.full_name,
      minimumAmount,
      monthLabel,
      deadline: settings.payment_deadline_text,
      paidSoFar: item.verifiedTotal,
      remainingBalance: item.remainingBalance,
    });
    const url = buildWhatsAppClickToChatUrl(item.member.mobile_number, msg);
    window.open(url, '_blank', 'noopener,noreferrer');
    setOpenedIds((prev) => new Set(prev).add(item.member.id));
    if (selectedPeriod && canEdit) {
      void logReminderOpened(item.member.id, selectedPeriod.id, msg);
    }
  };

  const selectedList = pendingMembers.filter((p) => selectedIds.has(p.member.id));
  const nextPendingInQueue = selectedList.find((p) => !openedIds.has(p.member.id));

  const previewTarget =
    pendingMembers.find((p) => p.member.id === previewMemberId) ?? pendingMembers[0];

  const previewMessage = previewTarget
    ? buildReminderMessage(settings.reminder_template, {
        memberName: previewTarget.member.full_name,
        minimumAmount,
        monthLabel,
        deadline: settings.payment_deadline_text,
        paidSoFar: previewTarget.verifiedTotal,
        remainingBalance: previewTarget.remainingBalance,
      })
    : '';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="WhatsApp Reminders"
      subtitle={`${monthLabel} • ${pendingMembers.length} pending active member(s) (paid members excluded)`}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex items-start gap-2">
          <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Clicking a reminder opens WhatsApp with a personalised prefilled message. WhatsApp
            requires you to tap Send inside WhatsApp — this system records when the link was
            opened and never claims message delivery confirmation.
          </span>
        </div>

        {pendingMembers.length === 0 ? (
          <div className="p-8 text-center bg-emerald-50 border border-emerald-200 rounded-2xl space-y-1">
            <h3 className="text-base font-bold text-emerald-900">All Active Members Have Paid!</h3>
            <p className="text-xs text-emerald-700">
              There are zero pending members for {monthLabel}.
            </p>
          </div>
        ) : (
          <>
            {/* Selection & Batch Queue Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 hover:text-blue-700"
              >
                {allSelected ? (
                  <CheckSquare className="w-4 h-4 text-blue-600" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                {allSelected
                  ? `Deselect All (${pendingMembers.length})`
                  : `Select All Pending (${pendingMembers.length})`}
              </button>

              {selectedList.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-600 font-medium">
                    Selected: {selectedList.length} (
                    {selectedList.filter((p) => openedIds.has(p.member.id)).length} link(s) opened)
                  </span>
                  {nextPendingInQueue ? (
                    <button
                      type="button"
                      onClick={() => handleOpenWhatsApp(nextPendingInQueue)}
                      className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-2xs"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Open Next ({nextPendingInQueue.member.full_name})
                    </button>
                  ) : (
                    <span className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-bold">
                      All Selected Links Opened
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Pending Members Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-2xl max-h-72">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-100 text-slate-600 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2.5 w-10"></th>
                    <th className="px-3 py-2.5 font-semibold">Sl</th>
                    <th className="px-3 py-2.5 font-semibold">Member</th>
                    <th className="px-3 py-2.5 font-semibold">Mobile</th>
                    <th className="px-3 py-2.5 font-semibold">Paid</th>
                    <th className="px-3 py-2.5 font-semibold">Remaining</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {pendingMembers.map((item) => {
                    const checked = selectedIds.has(item.member.id);
                    const linkOpened = openedIds.has(item.member.id);
                    const loggedCount = reminderCountByMember.get(item.member.id) ?? 0;

                    return (
                      <tr key={item.member.id} className={checked ? 'bg-amber-50/40' : ''}>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => toggleMember(item.member.id)}
                            className="text-slate-500 hover:text-blue-600"
                            aria-label={`Select ${item.member.full_name}`}
                          >
                            {checked ? (
                              <CheckSquare className="w-4 h-4 text-blue-600" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 font-bold text-blue-700 tabular-nums">
                          #{item.member.serial_number}
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => setPreviewMemberId(item.member.id)}
                            className="font-semibold text-slate-900 hover:text-blue-700 text-left"
                          >
                            {item.member.full_name}
                          </button>
                          {loggedCount > 0 && (
                            <span className="ml-1.5 text-[10px] text-slate-400">
                              ({loggedCount} opened)
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 tabular-nums">
                          {item.member.mobile_number}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-emerald-700 tabular-nums">
                          {formatINR(item.verifiedTotal)}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-red-600 tabular-nums">
                          {formatINR(item.remainingBalance)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleOpenWhatsApp(item)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 ${
                              linkOpened
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-400 hover:bg-amber-500 text-slate-950'
                            }`}
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            {linkOpened ? 'Opened' : 'Remind'}
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Live Message Preview */}
            {previewTarget && (
              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3.5 space-y-1.5">
                <div className="text-xs font-bold text-slate-700">
                  Message Preview for #{previewTarget.member.serial_number}{' '}
                  {previewTarget.member.full_name}
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 bg-white p-3 rounded-xl border border-slate-200 leading-relaxed">
                  {previewMessage}
                </pre>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
