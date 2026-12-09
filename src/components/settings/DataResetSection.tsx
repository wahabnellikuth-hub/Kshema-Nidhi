import { useMemo, useState } from 'react';
import { Lock, Unlock, Trash2, AlertTriangle, Search, CheckSquare } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getMonthLabel } from '../../utils/periods';

const UNLOCK_PIN = '1234';

export function DataResetSection() {
  const {
    isSuperAdmin,
    members,
    payments,
    memberLoans,
    loanPayments,
    reminderLogs,
    activityLogs,
    monthlyPeriods,
    wipeRecordsAndMembers,
  } = useApp();

  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);

  const [wipeMode, setWipeMode] = useState<'selective' | 'full'>('selective');
  const [selectiveScope, setSelectiveScope] = useState<'categories' | 'members'>('categories');
  const [periodId, setPeriodId] = useState<string>('');

  const [delPayments, setDelPayments] = useState(true);
  const [delLoans, setDelLoans] = useState(false);
  const [delMembers, setDelMembers] = useState(false);
  const [delLogs, setDelLogs] = useState(false);

  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<Set<string>>(new Set());
  const [memberAction, setMemberAction] = useState<'records_only' | 'members_and_records'>(
    'members_and_records'
  );

  const [confirming, setConfirming] = useState(false);
  const [processing, setProcessing] = useState(false);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (!q) return true;
      return (
        m.full_name.toLowerCase().includes(q) ||
        m.serial_number.toLowerCase().includes(q) ||
        m.mobile_number.includes(q)
      );
    });
  }, [memberSearch, members]);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    if (pinInput.trim() === UNLOCK_PIN) {
      setUnlocked(true);
      setPinError(null);
      setConfirming(false);
    } else {
      setPinError('Incorrect PIN. Enter 1234 to unlock.');
    }
  };

  const handleLock = () => {
    setUnlocked(false);
    setPinInput('');
    setPinError(null);
    setConfirming(false);
  };

  const toggleMember = (id: string) => {
    setSelectedMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setConfirming(false);
  };

  const hasAnyTargetedData =
    wipeMode === 'full'
      ? members.length + payments.length + memberLoans.length + loanPayments.length + reminderLogs.length + activityLogs.length > 0
      : selectiveScope === 'members'
        ? selectedMemberIds.size > 0
        : delPayments || delLoans || delMembers || delLogs;

  const handleExecute = async () => {
    if (!unlocked || !isSuperAdmin) return;
    setProcessing(true);
    try {
      const ok =
        wipeMode === 'full'
          ? await wipeRecordsAndMembers({
              mode: 'full',
              pin: UNLOCK_PIN,
            })
          : selectiveScope === 'members'
            ? await wipeRecordsAndMembers({
                mode: 'selective',
                pin: UNLOCK_PIN,
                categories: {
                  payments: true,
                  loans: true,
                  logs: true,
                  members: memberAction === 'members_and_records',
                },
                memberIds: Array.from(selectedMemberIds),
              })
            : await wipeRecordsAndMembers({
                mode: 'selective',
                pin: UNLOCK_PIN,
                categories: {
                  payments: delPayments,
                  loans: delLoans,
                  members: !periodId && delMembers,
                  logs: delLogs,
                },
                periodId: periodId || null,
              });

      if (ok) {
        setSelectedMemberIds(new Set());
        setConfirming(false);
        handleLock();
      }
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="pt-3 border-t border-slate-200/80 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              unlocked
                ? 'bg-red-100 text-red-700 border border-red-200'
                : 'bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            {unlocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">
              Delete Records &amp; Members
            </div>
            <p className="text-[11px] text-slate-500">
              Locked with PIN • Select specific data/members or wipe all records
            </p>
          </div>
        </div>

        {unlocked && (
          <button
            type="button"
            onClick={handleLock}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock
          </button>
        )}
      </div>

      {!unlocked ? (
        <form
          onSubmit={handleUnlock}
          className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex-1 min-w-[160px]">
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              disabled={!isSuperAdmin}
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setPinError(null);
              }}
              placeholder={isSuperAdmin ? 'Enter PIN to unlock' : 'Super Admin only'}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white disabled:bg-slate-100 text-xs sm:text-sm outline-none focus:border-blue-500 tabular-nums tracking-widest"
            />
            {pinError && <p className="text-[11px] text-red-600 font-semibold mt-1">{pinError}</p>}
          </div>
          <button
            type="submit"
            disabled={!isSuperAdmin || !pinInput.trim()}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Unlock className="w-3.5 h-3.5" />
            Unlock
          </button>
        </form>
      ) : (
        <div className="p-3.5 rounded-2xl bg-red-50/50 border border-red-200 space-y-3">
          {/* Mode Switch */}
          <div className="grid grid-cols-2 gap-1.5 bg-white p-1 rounded-xl border border-red-200/80">
            <button
              type="button"
              onClick={() => {
                setWipeMode('selective');
                setConfirming(false);
              }}
              className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                wipeMode === 'selective' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Delete by Selecting
            </button>
            <button
              type="button"
              onClick={() => {
                setWipeMode('full');
                setConfirming(false);
              }}
              className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                wipeMode === 'full' ? 'bg-red-600 text-white' : 'text-red-700 hover:bg-red-50'
              }`}
            >
              Delete All (Full Reset)
            </button>
          </div>

          {wipeMode === 'selective' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectiveScope('categories');
                    setConfirming(false);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                    selectiveScope === 'categories'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  By Category / Month
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectiveScope('members');
                    setConfirming(false);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                    selectiveScope === 'members'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  Select Specific Members
                </button>
              </div>

              {selectiveScope === 'categories' ? (
                <div className="space-y-2.5 bg-white p-3 rounded-2xl border border-slate-200">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Month Scope
                    </label>
                    <select
                      value={periodId}
                      onChange={(e) => {
                        setPeriodId(e.target.value);
                        if (e.target.value) setDelMembers(false);
                        setConfirming(false);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold outline-none focus:border-blue-500"
                    >
                      <option value="">All Months</option>
                      {monthlyPeriods.map((p) => (
                        <option key={p.id} value={p.id}>
                          {getMonthLabel(p.year, p.month)} ({p.period_key})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <label className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 cursor-pointer">
                      <span className="font-semibold text-slate-800">
                        Monthly Payments ({payments.length})
                      </span>
                      <input
                        type="checkbox"
                        checked={delPayments}
                        onChange={(e) => {
                          setDelPayments(e.target.checked);
                          setConfirming(false);
                        }}
                        className="w-4 h-4 accent-red-600 rounded"
                      />
                    </label>

                    <label className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 cursor-pointer">
                      <span className="font-semibold text-slate-800">
                        {periodId
                          ? `Loan Repayments in Selected Month (${loanPayments.filter((lp) => lp.monthly_period_id === periodId).length})`
                          : `Loans & Loan Repayments (${memberLoans.length} loans • ${loanPayments.length} installments)`}
                      </span>
                      <input
                        type="checkbox"
                        checked={delLoans}
                        onChange={(e) => {
                          setDelLoans(e.target.checked);
                          setConfirming(false);
                        }}
                        className="w-4 h-4 accent-red-600 rounded"
                      />
                    </label>

                    <label className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 cursor-pointer">
                      <span className="font-semibold text-slate-800">
                        Reminder &amp; Audit Logs ({reminderLogs.length} reminders • {activityLogs.length} logs)
                      </span>
                      <input
                        type="checkbox"
                        checked={delLogs}
                        onChange={(e) => {
                          setDelLogs(e.target.checked);
                          setConfirming(false);
                        }}
                        className="w-4 h-4 accent-red-600 rounded"
                      />
                    </label>

                    {!periodId && (
                      <label className="flex items-center justify-between p-2 rounded-xl hover:bg-red-50/70 cursor-pointer border-t border-slate-100 pt-2.5">
                        <div>
                          <span className="font-bold text-red-700 block">
                            All Registered Members ({members.length})
                          </span>
                          <span className="text-[10px] text-slate-500">
                            Also clears dependent payments and loans so members can be removed cleanly
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={delMembers}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setDelMembers(checked);
                            if (checked) {
                              setDelPayments(true);
                              setDelLoans(true);
                            }
                            setConfirming(false);
                          }}
                          className="w-4 h-4 accent-red-600 rounded"
                        />
                      </label>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 bg-white p-3 rounded-2xl border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[160px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                        placeholder="Search member to select..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedMemberIds(new Set(filteredMembers.map((m) => m.id)))
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1"
                      >
                        <CheckSquare className="w-3 h-3" />
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedMemberIds(new Set())}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {filteredMembers.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-500">No members found.</div>
                    ) : (
                      filteredMembers.map((m) => (
                        <label
                          key={m.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
                        >
                          <span className="truncate font-semibold text-slate-800">
                            <span className="text-blue-700 font-extrabold mr-1.5">
                              #{m.serial_number}
                            </span>
                            {m.full_name}
                          </span>
                          <input
                            type="checkbox"
                            checked={selectedMemberIds.has(m.id)}
                            onChange={() => toggleMember(m.id)}
                            className="w-4 h-4 accent-red-600 rounded shrink-0"
                          />
                        </label>
                      ))
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setMemberAction('members_and_records')}
                      className={`py-2 px-2 rounded-xl font-bold border ${
                        memberAction === 'members_and_records'
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      Delete Members + Records ({selectedMemberIds.size})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemberAction('records_only')}
                      className={`py-2 px-2 rounded-xl font-bold border ${
                        memberAction === 'records_only'
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      Clear Their Payments/Loans Only
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-white border border-red-200 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-extrabold text-red-700">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Permanent Full Wipe
              </div>
              <p className="text-slate-600 leading-relaxed">
                This will permanently delete <strong>{members.length} members</strong>,{' '}
                <strong>{payments.length} payments</strong>,{' '}
                <strong>{memberLoans.length} loans</strong>,{' '}
                <strong>{loanPayments.length} loan repayments</strong>, and all logs. Committee team
                accounts, settings, and monthly periods remain intact.
              </p>
            </div>
          )}

          {!confirming ? (
            <button
              type="button"
              disabled={!hasAnyTargetedData || processing}
              onClick={() => setConfirming(true)}
              className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              {wipeMode === 'full' ? 'Delete All Records & Members' : 'Delete Selected'}
            </button>
          ) : (
            <div className="p-3 rounded-2xl bg-white border border-red-300 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-red-800">
                This action cannot be undone. Proceed permanently?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => setConfirming(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => void handleExecute()}
                  className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {processing ? 'Deleting...' : 'Confirm Permanent Delete'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
