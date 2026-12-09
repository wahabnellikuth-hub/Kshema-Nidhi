import { Modal } from '../ui/Modal';
import type { DailyLoanReportSummary, DailyReportSummary } from '../../types/database';
import { formatDate, formatINR, formatTime } from '../../utils/formatters';

interface DailyReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: DailyReportSummary;
  loanReport?: DailyLoanReportSummary | null;
}

export function DailyReportModal({ isOpen, onClose, report, loanReport }: DailyReportModalProps) {
  const totalTxCount = report.transactions.length + (loanReport?.transactions.length ?? 0);
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Daily Collection Transactions"
      subtitle={`${formatDate(report.dateKey)} • ${totalTxCount} verified transaction(s)`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2.5">
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
            <div className="text-[11px] font-semibold text-emerald-800">Total Collected</div>
            <div className="text-base sm:text-lg font-extrabold text-emerald-700 tabular-nums">
              {formatINR(report.totalCollected)}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200">
            <div className="text-[11px] font-semibold text-blue-800">UPI</div>
            <div className="text-base sm:text-lg font-extrabold text-blue-700 tabular-nums">
              {formatINR(report.upiCollected)}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
            <div className="text-[11px] font-semibold text-amber-800">Cash</div>
            <div className="text-base sm:text-lg font-extrabold text-amber-700 tabular-nums">
              {formatINR(report.cashCollected)}
            </div>
          </div>
        </div>

        {report.transactions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 bg-slate-50 rounded-2xl border border-slate-200">
            No verified payments recorded on {formatDate(report.dateKey)}.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Sl No</th>
                  <th className="px-3 py-2.5 font-semibold">Member Name</th>
                  <th className="px-3 py-2.5 font-semibold">Amount</th>
                  <th className="px-3 py-2.5 font-semibold">Mode</th>
                  <th className="px-3 py-2.5 font-semibold">Time</th>
                  <th className="px-3 py-2.5 font-semibold">Organiser</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {report.transactions.map(({ payment, member }) => (
                  <tr key={payment.id}>
                    <td className="px-3 py-2.5 font-bold text-blue-700 tabular-nums">
                      #{member?.serial_number ?? '-'}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">
                      {member?.full_name ?? 'Unknown Member'}
                    </td>
                    <td className="px-3 py-2.5 font-extrabold text-emerald-700 tabular-nums">
                      {formatINR(Number(payment.amount))}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[11px] font-bold">
                        {payment.payment_mode}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 tabular-nums">
                      {formatTime(payment.payment_date)}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {payment.recorded_by_name || 'Organiser'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {loanReport && (loanReport.totalLoanCollected > 0 || loanReport.transactions.length > 0) && (
          <div className="space-y-2.5 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-800">
                Loan Installments Collected ({loanReport.transactions.length})
              </h3>
              <div className="flex items-center gap-3 text-xs font-bold text-amber-900 tabular-nums">
                <span>Total: {formatINR(loanReport.totalLoanCollected)}</span>
                <span className="text-slate-600 font-semibold">
                  UPI: {formatINR(loanReport.upiLoanCollected)}
                </span>
                <span className="text-slate-600 font-semibold">
                  Cash: {formatINR(loanReport.cashLoanCollected)}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto border border-amber-200 rounded-2xl">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-amber-50 text-amber-900">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Sl No</th>
                    <th className="px-3 py-2.5 font-semibold">Member Name</th>
                    <th className="px-3 py-2.5 font-semibold">Loan Amount</th>
                    <th className="px-3 py-2.5 font-semibold">Mode</th>
                    <th className="px-3 py-2.5 font-semibold">Time</th>
                    <th className="px-3 py-2.5 font-semibold">Organiser</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-100 bg-white">
                  {loanReport.transactions.map(({ payment, member }) => (
                    <tr key={payment.id}>
                      <td className="px-3 py-2.5 font-bold text-blue-700 tabular-nums">
                        #{member?.serial_number ?? '-'}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {member?.full_name ?? 'Unknown Member'}
                      </td>
                      <td className="px-3 py-2.5 font-extrabold text-amber-700 tabular-nums">
                        {formatINR(Number(payment.amount))}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[11px] font-bold">
                          {payment.payment_mode}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 tabular-nums">
                        {formatTime(payment.payment_date)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {payment.recorded_by_name || 'Organiser'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
