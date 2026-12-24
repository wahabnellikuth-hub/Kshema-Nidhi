import { useMemo, useState } from 'react';
import {
  Search,
  UserPlus,
  FileUp,
  Download,
  Phone,
  Edit3,
  History,
  Users,
  Coins,
  SlidersHorizontal,
  X,
  Calendar,
  CheckSquare,
  Square,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  LoanPayment,
  Member,
  MemberLoanMonthStatus,
  MemberMonthlyStatus,
} from '../../types/database';
import { computeMemberAdvanceInfo, computeMemberMonthlyStatuses } from '../../utils/calculations';
import { buildMemberLoanStatusMap } from '../../utils/loanCalculations';
import {
  formatINR,
  getShortOrganiserName,
  normalizeMobileNumber,
} from '../../utils/formatters';
import { exportMembersToExcel } from '../../utils/exports';
import { MonthSelector } from '../common/MonthSelector';
import { MemberFormModal } from './MemberFormModal';
import { PdfImportModal } from './PdfImportModal';
import { LoanFormModal } from '../loans/LoanFormModal';
import { LoanDetailsModal } from '../loans/LoanDetailsModal';
import { RecordLoanPaymentModal } from '../loans/RecordLoanPaymentModal';

interface MembersViewProps {
  onViewMemberHistory: (member: Member) => void;
}

export function MembersView({ onViewMemberHistory }: MembersViewProps) {
  const {
    members,
    payments,
    memberLoans,
    loanPayments,
    monthlyPeriods,
    selectedPeriod,
    selectedPeriodKey,
    selectedYear,
    selectedMonth,
    settings,
    loanManagementEnabled,
    canEdit,
    bulkUpdateJoiningDate,
    showToast,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [loanFilter, setLoanFilter] = useState<'all' | 'loan' | 'loan_due'>('all');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);

  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [assignLoanMode, setAssignLoanMode] = useState(false);
  const [bulkDateMode, setBulkDateMode] = useState(false);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [bulkJoiningDate, setBulkJoiningDate] = useState('');
  const [savingBulkDate, setSavingBulkDate] = useState(false);
  const [loanModalMember, setLoanModalMember] = useState<Member | null>(null);
  const [viewingLoanMember, setViewingLoanMember] = useState<Member | null>(null);
  const [recordingLoanState, setRecordingLoanState] = useState<{
    member: Member;
    loanStatus: MemberLoanMonthStatus;
    editingLoanPayment?: LoanPayment | null;
  } | null>(null);

  const minimumAmount = Number(
    selectedPeriod?.minimum_amount ?? settings.default_minimum_contribution ?? 200
  );

  const periodPayments = useMemo(() => {
    if (!selectedPeriod) return [];
    return payments.filter((p) => p.monthly_period_id === selectedPeriod.id);
  }, [payments, selectedPeriod]);

  const loanStatusMap = useMemo(() => {
    if (memberLoans.length === 0) return undefined;
    return buildMemberLoanStatusMap({
      members,
      loans: memberLoans,
      allLoanPayments: loanPayments,
      monthlyPeriods,
      selectedYear,
      selectedMonth,
      selectedPeriodId: selectedPeriod?.id ?? null,
      cooldownMonths: settings.loan_cooldown_months ?? 3,
    });
  }, [
    loanPayments,
    memberLoans,
    members,
    monthlyPeriods,
    selectedMonth,
    selectedPeriod?.id,
    selectedYear,
    settings.loan_cooldown_months,
  ]);

  const advanceInfoByMember = useMemo(
    () => computeMemberAdvanceInfo(payments, monthlyPeriods, selectedPeriodKey),
    [monthlyPeriods, payments, selectedPeriodKey]
  );

  const memberStatuses: MemberMonthlyStatus[] = useMemo(
    () => computeMemberMonthlyStatuses(members, periodPayments, minimumAmount, loanStatusMap),
    [loanStatusMap, members, minimumAmount, periodPayments]
  );

  const loanMembersCount = useMemo(
    () => memberStatuses.filter((item) => Boolean(item.loanStatus)).length,
    [memberStatuses]
  );

  const loanDueCount = useMemo(
    () =>
      memberStatuses.filter(
        (item) =>
          Boolean(
            item.loanStatus &&
              item.loanStatus.isDueInSelectedMonth &&
              !item.loanStatus.isMonthLoanPaid
          )
      ).length,
    [memberStatuses]
  );

  const filteredStatuses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = normalizeMobileNumber(searchQuery);

    return memberStatuses.filter((item) => {
      const { member, classification, loanStatus } = item;
      if (activeFilter === 'active' && !member.is_active) return false;
      if (activeFilter === 'inactive' && member.is_active) return false;

      if (paymentFilter === 'paid' && classification !== 'paid') return false;
      if (paymentFilter === 'pending' && classification !== 'pending') return false;

      if (loanFilter === 'loan' && !loanStatus) return false;
      if (
        loanFilter === 'loan_due' &&
        (!loanStatus || !loanStatus.isDueInSelectedMonth || loanStatus.isMonthLoanPaid)
      ) {
        return false;
      }

      if (!q) return true;
      const matchesName = member.full_name.toLowerCase().includes(q);
      const matchesSerial = member.serial_number.toLowerCase().includes(q);
      const matchesMobile =
        member.mobile_number.includes(q) || (qDigits.length >= 3 && member.mobile_number.includes(qDigits));

      return matchesName || matchesSerial || matchesMobile;
    });
  }, [activeFilter, loanFilter, memberStatuses, paymentFilter, searchQuery]);

  const suggestedSerial = useMemo(() => {
    const numericSerials = members
      .map((m) => Number(m.serial_number))
      .filter((n) => Number.isInteger(n) && n > 0);
    if (numericSerials.length === 0) return String(members.length + 1);
    return String(Math.max(...numericSerials) + 1);
  }, [members]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Members Management</h1>
          <p className="text-xs text-slate-500">
            Registered Mahallu members ({members.length} total •{' '}
            {members.filter((m) => m.is_active).length} active)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportMembersToExcel(members)}
            disabled={members.length === 0}
            title="Export members to Excel"
            aria-label="Export members to Excel"
            className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50 shrink-0 shadow-2xs"
          >
            <Download className="w-4 h-4" />
          </button>

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setPdfModalOpen(true)}
                title="Import members from PDF"
                aria-label="Import members from PDF"
                className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 shrink-0 shadow-2xs"
              >
                <FileUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkDateMode((prev) => !prev);
                  setSelectedMemberIds([]);
                }}
                title="Bulk edit joining date"
                className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border shadow-2xs transition-colors ${
                  bulkDateMode
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Calendar className="w-4 h-4" />
                {bulkDateMode ? 'Done Dates' : 'Joining Date'}
              </button>
              {loanManagementEnabled && (
                <button
                  type="button"
                  onClick={() => setAssignLoanMode((prev) => !prev)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors ${
                    assignLoanMode
                      ? 'bg-amber-500 text-slate-950 ring-2 ring-amber-300'
                      : 'bg-amber-400 hover:bg-amber-500 text-slate-950'
                  }`}
                >
                  <Coins className="w-4 h-4" />
                  {assignLoanMode ? 'Done Assigning' : 'Add Loan'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingMember(null);
                  setMemberModalOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-xs"
              >
                <UserPlus className="w-4 h-4" />
                Add Member
              </button>
            </>
          )}
        </div>
      </div>

      {/* Bulk Joining Date Bar */}
      {canEdit && bulkDateMode && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-extrabold text-blue-950">
              {selectedMemberIds.length} selected
            </span>
            <button
              type="button"
              onClick={() => setSelectedMemberIds(filteredStatuses.map((s) => s.member.id))}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-bold"
            >
              Select All ({filteredStatuses.length})
            </button>
            {selectedMemberIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedMemberIds([])}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-bold text-blue-950">New Joining Date:</label>
            <input
              type="date"
              value={bulkJoiningDate}
              onChange={(e) => setBulkJoiningDate(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-blue-200 bg-white text-xs font-bold text-slate-800"
            />
            <button
              type="button"
              disabled={savingBulkDate || selectedMemberIds.length === 0 || !bulkJoiningDate}
              onClick={async () => {
                setSavingBulkDate(true);
                try {
                  const ok = await bulkUpdateJoiningDate(selectedMemberIds, bulkJoiningDate);
                  if (ok) {
                    setSelectedMemberIds([]);
                    setBulkDateMode(false);
                  }
                } finally {
                  setSavingBulkDate(false);
                }
              }}
              className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold"
            >
              {savingBulkDate ? 'Applying...' : 'Apply Joining Date'}
            </button>
          </div>
        </div>
      )}

      {assignLoanMode && loanManagementEnabled && canEdit && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-amber-900">
          <span className="font-semibold">
            Loan mode active: tap the gold <strong>Loan</strong> button on any active member card to assign an interest-free loan.
          </span>
          <button
            type="button"
            onClick={() => setAssignLoanMode(false)}
            className="p-1 rounded-lg hover:bg-amber-100 text-amber-800 shrink-0"
            aria-label="Close loan mode"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <MonthSelector />

      {/* Search and Filters */}
      {(() => {
        const hasAnyFilter =
          activeFilter !== 'all' || paymentFilter !== 'all' || loanFilter !== 'all';

        return (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-2.5 shadow-2xs">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name (English / മലയാളം), serial number, or mobile..."
                className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-500 outline-none text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  title="Clear search"
                  className="absolute right-2.5 top-2.5 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilterMenuOpen((prev) => !prev)}
                  aria-expanded={filterMenuOpen}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                    filterMenuOpen || hasAnyFilter
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Filter
                </button>

                {activeFilter !== 'all' && (
                  <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl text-xs font-bold bg-slate-100 text-slate-800 border border-slate-300">
                    <span>{activeFilter === 'active' ? 'Active' : 'Inactive'}</span>
                    <button
                      type="button"
                      onClick={() => setActiveFilter('all')}
                      aria-label="Clear member status filter"
                      title="Clear member status filter"
                      className="p-0.5 rounded-lg hover:bg-black/10 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}

                {paymentFilter !== 'all' && (
                  <span
                    className={`inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl text-xs font-bold border ${
                      paymentFilter === 'paid'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-red-50 text-red-700 border-red-200'
                    }`}
                  >
                    <span>{paymentFilter === 'paid' ? 'Paid' : 'Pending'}</span>
                    <button
                      type="button"
                      onClick={() => setPaymentFilter('all')}
                      aria-label="Clear payment status filter"
                      title="Clear payment status filter"
                      className="p-0.5 rounded-lg hover:bg-black/10 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}

                {loanFilter !== 'all' && (
                  <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl text-xs font-bold bg-amber-100 text-amber-950 border border-amber-300">
                    <span>{loanFilter === 'loan' ? 'Loan' : 'Loan Due'}</span>
                    <button
                      type="button"
                      onClick={() => setLoanFilter('all')}
                      aria-label="Clear loan filter"
                      title="Clear loan filter"
                      className="p-0.5 rounded-lg hover:bg-black/10 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
              </div>

              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                Showing {filteredStatuses.length} of {memberStatuses.length}
              </span>
            </div>

            {filterMenuOpen && (
              <div className="pt-2.5 border-t border-slate-100 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {(['all', 'active', 'inactive'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => {
                        setActiveFilter(status);
                        setFilterMenuOpen(false);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                        activeFilter === status
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {status === 'all' ? 'All Members' : status === 'active' ? 'Active' : 'Inactive'}
                    </button>
                  ))}

                  {(['all', 'paid', 'pending'] as const).map((status) => (
                    <button
                      key={`pay-${status}`}
                      type="button"
                      onClick={() => {
                        setPaymentFilter(status);
                        setFilterMenuOpen(false);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                        paymentFilter === status
                          ? status === 'paid'
                            ? 'bg-emerald-600 text-white'
                            : status === 'pending'
                              ? 'bg-red-600 text-white'
                              : 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {status === 'all'
                        ? 'All Months Status'
                        : status === 'paid'
                          ? 'Paid'
                          : 'Pending'}
                    </button>
                  ))}

                  {(loanManagementEnabled || loanMembersCount > 0) && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setLoanFilter((prev) => (prev === 'loan' ? 'all' : 'loan'));
                          setFilterMenuOpen(false);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-colors ${
                          loanFilter === 'loan'
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                        }`}
                      >
                        <Coins className="w-3.5 h-3.5" />
                        Loan ({loanMembersCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLoanFilter((prev) => (prev === 'loan_due' ? 'all' : 'loan_due'));
                          setFilterMenuOpen(false);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                          loanFilter === 'loan_due'
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                        }`}
                      >
                        Loan Due ({loanDueCount})
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Member List */}
      {filteredStatuses.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center space-y-2">
          <Users className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">No members found</h3>
          <p className="text-sm text-slate-500">
            {members.length === 0
              ? 'Register your first Mahallu member manually or import an existing PDF list.'
              : 'Try adjusting your search query or filters.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredStatuses.map(
            ({
              member,
              verifiedTotal,
              classification,
              isPartial,
              payments: memberMonthTxs,
              loanStatus,
            }) => {
              const shortOrganisers = Array.from(
                new Set(
                  memberMonthTxs
                    .filter((p) => !p.is_reversed && p.verification_status === 'verified' && p.recorded_by_name)
                    .map((p) => getShortOrganiserName(p.recorded_by_name))
                )
              ).join(', ');
              const badge =
              classification === 'paid'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : classification === 'pending'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200';
              const activeLoanStatus = loanStatus ?? loanStatusMap?.get(member.id) ?? null;
              const hasVisibleLoan = Boolean(activeLoanStatus);
              const advanceInfo = advanceInfoByMember.get(member.id);
              const hasAdvanceHighlight = Boolean(
                advanceInfo &&
                  (advanceInfo.futureTotal > 0 || advanceInfo.hasSelectedMonthAdvancePayment)
              );
              const displayTotalAmount = verifiedTotal + (advanceInfo?.futureTotal ?? 0);

            return (
              <div
                key={member.id}
                className={`rounded-2xl border p-4 sm:p-5 shadow-2xs flex flex-col justify-between gap-3.5 ${
                  hasVisibleLoan
                    ? `bg-gradient-to-br from-amber-50/55 via-white to-white border-amber-300 ${hasAdvanceHighlight ? 'ring-1 ring-teal-300/80' : ''}`
                    : hasAdvanceHighlight
                      ? 'bg-teal-50/55 border-teal-300/80'
                      : 'bg-white border-slate-200/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {bulkDateMode && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedMemberIds((prev) =>
                            prev.includes(member.id)
                              ? prev.filter((id) => id !== member.id)
                              : [...prev, member.id]
                          )
                        }
                        aria-label={`Select ${member.full_name}`}
                        className="mt-0.5 text-blue-600 hover:text-blue-800 shrink-0"
                      >
                        {selectedMemberIds.includes(member.id) ? (
                          <CheckSquare className="w-5 h-5" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-400" />
                        )}
                      </button>
                    )}
                    <span className="px-2.5 py-1 rounded-xl bg-blue-50 text-blue-800 font-extrabold text-xs border border-blue-100 shrink-0 tabular-nums">
                      #{member.serial_number}
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900 text-sm sm:text-base break-words leading-snug">
                        {member.full_name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs text-slate-500">
                        <a
                          href={`tel:${member.mobile_number}`}
                          className="inline-flex items-center gap-1 hover:text-blue-600 tabular-nums"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          {member.mobile_number}
                        </a>
                      </div>
                      {!member.is_active && member.inactive_reason && (
                        <p className="text-xs text-slate-500 mt-1.5 italic">
                          Inactive: {member.inactive_reason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {hasVisibleLoan && activeLoanStatus && (
                        <button
                          type="button"
                          onClick={() => setViewingLoanMember(member)}
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border inline-flex items-center gap-1 tabular-nums ${
                            activeLoanStatus.isAdvanceCoveredInSelectedMonth ||
                            activeLoanStatus.isLoanFullyPaid
                              ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300'
                          }`}
                          title={
                            activeLoanStatus.cooldownInfo?.isBlocked
                              ? activeLoanStatus.cooldownInfo.reason
                              : activeLoanStatus.advanceDeadlineLabel
                                ? `Advance paid till ${activeLoanStatus.advanceDeadlineLabel}`
                                : `Loan pending: ${activeLoanStatus.remainingMonths}/${activeLoanStatus.loan.total_months} months`
                          }
                        >
                          <Coins className="w-3 h-3 shrink-0" />
                          {activeLoanStatus.isLoanFullyPaid
                            ? activeLoanStatus.cooldownInfo?.isBlocked
                              ? `LOAN PAID (${activeLoanStatus.cooldownInfo.monthsRemaining}m wait)`
                              : 'LOAN PAID'
                            : activeLoanStatus.isAdvanceCoveredInSelectedMonth &&
                                activeLoanStatus.installmentNumberInSelectedMonth
                              ? `M${activeLoanStatus.installmentNumberInSelectedMonth}/${activeLoanStatus.loan.total_months} Adv`
                              : loanManagementEnabled &&
                                  activeLoanStatus.installmentNumberInSelectedMonth
                                ? `M${activeLoanStatus.installmentNumberInSelectedMonth}/${activeLoanStatus.loan.total_months}`
                                : `Loan ${activeLoanStatus.remainingMonths}/${activeLoanStatus.loan.total_months}`}
                        </button>
                      )}
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${badge}`}
                      >
                        {classification === 'paid'
                          ? 'PAID'
                          : classification === 'inactive'
                            ? 'INACTIVE'
                            : isPartial
                              ? 'PARTIAL'
                              : 'PENDING'}
                      </span>
                    </div>
                    {shortOrganisers && (
                      <span className="text-[10px] font-medium text-slate-400 leading-none">
                        by {shortOrganisers}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <div className="text-xs space-y-1 min-w-0">
                    <div>
                      <span className="text-slate-500">Amount: </span>
                      <span
                        className={`font-bold tabular-nums ${
                          hasAdvanceHighlight ? 'text-teal-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(displayTotalAmount)}
                      </span>
                      {advanceInfo && advanceInfo.futureAmounts.length > 0 && verifiedTotal > 0 && (
                        <span className="text-[11px] text-teal-700/85 font-medium tabular-nums">
                          {' '}
                          ({[verifiedTotal, ...advanceInfo.futureAmounts].join('+')})
                        </span>
                      )}
                    </div>
                    {hasVisibleLoan && activeLoanStatus && (
                      <div className="text-[11px] text-amber-800 font-semibold tabular-nums">
                        {activeLoanStatus.isLoanFullyPaid
                          ? activeLoanStatus.cooldownInfo?.isBlocked
                            ? `Loan Settled • Next loan locked (${activeLoanStatus.cooldownInfo.monthsRemaining}m left till ${activeLoanStatus.cooldownInfo.eligibleFromLabel})`
                            : `Loan Settled (${activeLoanStatus.loan.total_months}/${activeLoanStatus.loan.total_months})`
                          : activeLoanStatus.isAdvanceCoveredInSelectedMonth
                            ? `Advance Paid • No due (${activeLoanStatus.advanceDeadlineLabel ? `till ${activeLoanStatus.advanceDeadlineLabel}` : 'covered'})`
                            : activeLoanStatus.advanceDeadlineLabel && activeLoanStatus.isMonthLoanPaid
                              ? `Loan Paid • Advance till ${activeLoanStatus.advanceDeadlineLabel}`
                              : `Loan Pending: ${activeLoanStatus.remainingMonths}/${activeLoanStatus.loan.total_months} (${formatINR(activeLoanStatus.remainingLoanBalance)})`}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onViewMemberHistory(member)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <History className="w-3.5 h-3.5" />
                      History
                    </button>

                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMember(member);
                            setMemberModalOpen(true);
                          }}
                          className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
                          title="Edit member"
                          aria-label={`Edit ${member.full_name}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        {loanManagementEnabled &&
                          assignLoanMode &&
                          member.is_active &&
                          (!activeLoanStatus || activeLoanStatus.isLoanFullyPaid) && (
                            <button
                              type="button"
                              aria-disabled={Boolean(activeLoanStatus?.cooldownInfo?.isBlocked)}
                              onClick={() => {
                                if (activeLoanStatus?.cooldownInfo?.isBlocked) {
                                  showToast('info', activeLoanStatus.cooldownInfo.reason);
                                  setViewingLoanMember(member);
                                  return;
                                }
                                setLoanModalMember(member);
                              }}
                              title={
                                activeLoanStatus?.cooldownInfo?.isBlocked
                                  ? activeLoanStatus.cooldownInfo.reason
                                  : 'Assign new interest-free loan'
                              }
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 shadow-xs ${
                                activeLoanStatus?.cooldownInfo?.isBlocked
                                  ? 'bg-slate-200 text-slate-500 border border-slate-300 cursor-not-allowed'
                                  : 'bg-amber-400 hover:bg-amber-500 text-slate-950'
                              }`}
                            >
                              <Coins className="w-3.5 h-3.5" />
                              Loan
                            </button>
                          )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <MemberFormModal
        isOpen={memberModalOpen}
        onClose={() => setMemberModalOpen(false)}
        editingMember={editingMember}
        suggestedSerial={suggestedSerial}
      />

      <PdfImportModal isOpen={pdfModalOpen} onClose={() => setPdfModalOpen(false)} />

      <LoanFormModal
        isOpen={Boolean(loanModalMember)}
        onClose={() => setLoanModalMember(null)}
        member={loanModalMember}
        cooldownInfo={
          loanModalMember ? loanStatusMap?.get(loanModalMember.id)?.cooldownInfo ?? null : null
        }
      />

      <LoanDetailsModal
        isOpen={Boolean(viewingLoanMember)}
        onClose={() => setViewingLoanMember(null)}
        member={viewingLoanMember}
        loanStatus={viewingLoanMember ? loanStatusMap?.get(viewingLoanMember.id) ?? null : null}
        onRecordLoanInstallment={(targetMember, targetLoanStatus) =>
          setRecordingLoanState({ member: targetMember, loanStatus: targetLoanStatus })
        }
        onEditLoanPayment={(targetMember, targetLoanStatus, targetLoanPayment) =>
          setRecordingLoanState({
            member: targetMember,
            loanStatus: targetLoanStatus,
            editingLoanPayment: targetLoanPayment,
          })
        }
      />

      <RecordLoanPaymentModal
        isOpen={Boolean(recordingLoanState)}
        onClose={() => setRecordingLoanState(null)}
        member={recordingLoanState?.member ?? null}
        loanStatus={recordingLoanState?.loanStatus ?? null}
        editingLoanPayment={recordingLoanState?.editingLoanPayment ?? null}
      />
    </div>
  );
}
