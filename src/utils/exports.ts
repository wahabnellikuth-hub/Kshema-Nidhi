import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  ActivityLog,
  LoanPayment,
  Member,
  MemberLoan,
  MemberMonthlyStatus,
  MonthlyPeriod,
  MonthlySummary,
  OrganisationSettings,
  Payment,
  ReminderLog,
} from '../types/database';
import {
  compareSerialNumbers,
  formatDate,
  formatDateTime,
  formatINR,
} from './formatters';
import { getMonthLabel } from './periods';

export interface FullExcelExportData {
  members: Member[];
  monthlyPeriods: MonthlyPeriod[];
  payments: Payment[];
  memberLoans: MemberLoan[];
  loanPayments: LoanPayment[];
}

function getDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function appendSheet(
  workbook: XLSX.WorkBook,
  rows: Array<Record<string, string | number>>,
  sheetName: string,
  emptyHeaders: string[]
): void {
  const worksheet =
    rows.length > 0
      ? XLSX.utils.json_to_sheet(rows)
      : XLSX.utils.aoa_to_sheet([emptyHeaders]);
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
}

function sortMembersBySerial(members: Member[]): Member[] {
  return [...members].sort((a, b) =>
    compareSerialNumbers(a.serial_number, b.serial_number)
  );
}

function resolvePeriodInfo(
  periodId: string,
  fallbackIsoDate: string,
  periodsById: Map<string, MonthlyPeriod>
): { periodKey: string; monthLabel: string } {
  const period = periodsById.get(periodId);
  if (period) {
    return {
      periodKey: period.period_key,
      monthLabel: getMonthLabel(period.year, period.month),
    };
  }
  const d = new Date(fallbackIsoDate);
  if (!Number.isNaN(d.getTime())) {
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    return {
      periodKey: `${year}-${String(month).padStart(2, '0')}`,
      monthLabel: getMonthLabel(year, month),
    };
  }
  return { periodKey: '-', monthLabel: '-' };
}

function buildSubscriptionPaymentRows(
  payments: Payment[],
  membersById: Map<string, Member>,
  periodsById: Map<string, MonthlyPeriod>
): Array<Record<string, string | number>> {
  const sorted = [...payments].sort(
    (a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime()
  );

  return sorted.map((p) => {
    const member = membersById.get(p.member_id);
    const { periodKey, monthLabel } = resolvePeriodInfo(
      p.monthly_period_id,
      p.payment_date,
      periodsById
    );
    return {
      'Serial Number': member?.serial_number ?? '-',
      'Member Name': member?.full_name ?? '-',
      'Mobile Number': member?.mobile_number ?? '-',
      'Period Key': periodKey,
      Month: monthLabel,
      'Amount (₹)': Number(p.amount),
      Mode: p.payment_mode,
      'Payment Date': formatDateTime(p.payment_date),
      Verification: p.verification_status.toUpperCase(),
      Reversed: p.is_reversed ? 'YES' : 'NO',
      'Reversal Reason': p.reversal_reason ?? '',
      Organiser: p.recorded_by_name,
      Notes: p.notes ?? '',
    };
  });
}

function buildSubscriptionSummaryRows(
  payments: Payment[],
  periodsById: Map<string, MonthlyPeriod>
): Array<Record<string, string | number>> {
  const buckets = new Map<
    string,
    {
      periodKey: string;
      monthLabel: string;
      totalCollected: number;
      upiCollected: number;
      cashCollected: number;
      verifiedCount: number;
      reversedCount: number;
    }
  >();

  for (const p of payments) {
    const { periodKey, monthLabel } = resolvePeriodInfo(
      p.monthly_period_id,
      p.payment_date,
      periodsById
    );
    const current = buckets.get(periodKey) ?? {
      periodKey,
      monthLabel,
      totalCollected: 0,
      upiCollected: 0,
      cashCollected: 0,
      verifiedCount: 0,
      reversedCount: 0,
    };

    if (p.is_reversed) {
      current.reversedCount += 1;
    } else if (p.verification_status === 'verified') {
      const amt = Number(p.amount);
      current.totalCollected += amt;
      current.verifiedCount += 1;
      if (p.payment_mode === 'UPI') {
        current.upiCollected += amt;
      } else {
        current.cashCollected += amt;
      }
    }
    buckets.set(periodKey, current);
  }

  const ordered = [...buckets.values()].sort((a, b) =>
    b.periodKey.localeCompare(a.periodKey)
  );

  const totalRow = ordered.reduce(
    (acc, row) => {
      acc['Verified Payments'] = Number(acc['Verified Payments']) + row.verifiedCount;
      acc['Reversed Payments'] = Number(acc['Reversed Payments']) + row.reversedCount;
      acc['UPI Collection (₹)'] = Number(acc['UPI Collection (₹)']) + row.upiCollected;
      acc['Cash Collection (₹)'] = Number(acc['Cash Collection (₹)']) + row.cashCollected;
      acc['Total Collected (₹)'] = Number(acc['Total Collected (₹)']) + row.totalCollected;
      return acc;
    },
    {
      'Period Key': 'ALL',
      Month: 'All Months Total',
      'Verified Payments': 0,
      'Reversed Payments': 0,
      'UPI Collection (₹)': 0,
      'Cash Collection (₹)': 0,
      'Total Collected (₹)': 0,
    } as Record<string, string | number>
  );

  const monthRows: Array<Record<string, string | number>> = ordered.map((row) => ({
    'Period Key': row.periodKey,
    Month: row.monthLabel,
    'Verified Payments': row.verifiedCount,
    'Reversed Payments': row.reversedCount,
    'UPI Collection (₹)': row.upiCollected,
    'Cash Collection (₹)': row.cashCollected,
    'Total Collected (₹)': row.totalCollected,
  }));

  return ordered.length > 0 ? [totalRow, ...monthRows] : [];
}

function buildLoanMasterRows(
  memberLoans: MemberLoan[],
  loanPayments: LoanPayment[],
  membersById: Map<string, Member>
): Array<Record<string, string | number>> {
  const appPaidByLoanId = new Map<string, number>();
  const paymentCountByLoanId = new Map<string, number>();
  for (const lp of loanPayments) {
    if (lp.is_reversed) continue;
    appPaidByLoanId.set(
      lp.loan_id,
      (appPaidByLoanId.get(lp.loan_id) ?? 0) + Number(lp.amount)
    );
    paymentCountByLoanId.set(lp.loan_id, (paymentCountByLoanId.get(lp.loan_id) ?? 0) + 1);
  }

  const sorted = [...memberLoans].sort((a, b) => {
    const mA = membersById.get(a.member_id)?.serial_number ?? '';
    const mB = membersById.get(b.member_id)?.serial_number ?? '';
    const cmp = compareSerialNumbers(mA, mB);
    return cmp !== 0
      ? cmp
      : new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  return sorted.map((loan) => {
    const member = membersById.get(loan.member_id);
    const appPaid = appPaidByLoanId.get(loan.id) ?? 0;
    const priorPaid = Number(loan.prior_paid_amount);
    const totalPaid = priorPaid + appPaid;
    const balance = Math.max(0, Number(loan.loan_amount) - totalPaid);

    return {
      'Serial Number': member?.serial_number ?? '-',
      'Member Name': member?.full_name ?? '-',
      'Mobile Number': member?.mobile_number ?? '-',
      'Loan Amount (₹)': Number(loan.loan_amount),
      'Monthly Installment (₹)': Number(loan.monthly_installment),
      'Total Months': loan.total_months,
      'Disbursed Month': getMonthLabel(loan.disbursed_year, loan.disbursed_month),
      'Disbursed Date': loan.disbursed_date,
      'Prior Paid Months': loan.prior_paid_months,
      'Prior Paid Amount (₹)': priorPaid,
      'App Repayments Count': paymentCountByLoanId.get(loan.id) ?? 0,
      'App Paid Amount (₹)': appPaid,
      'Total Paid (₹)': totalPaid,
      'Remaining Balance (₹)': balance,
      'Loan Status': loan.status.toUpperCase(),
      'Recorded By': loan.recorded_by_name,
      Notes: loan.notes ?? '',
    };
  });
}

function buildLoanPaymentRows(
  loanPayments: LoanPayment[],
  loansById: Map<string, MemberLoan>,
  membersById: Map<string, Member>,
  periodsById: Map<string, MonthlyPeriod>
): Array<Record<string, string | number>> {
  const sorted = [...loanPayments].sort(
    (a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime()
  );

  return sorted.map((lp) => {
    const member = membersById.get(lp.member_id);
    const loan = loansById.get(lp.loan_id);
    const { periodKey, monthLabel } = resolvePeriodInfo(
      lp.monthly_period_id,
      lp.payment_date,
      periodsById
    );
    return {
      'Serial Number': member?.serial_number ?? '-',
      'Member Name': member?.full_name ?? '-',
      'Mobile Number': member?.mobile_number ?? '-',
      'Period Key': periodKey,
      Month: monthLabel,
      'Installment #': lp.installment_number,
      'Loan Amount (₹)': loan ? Number(loan.loan_amount) : '-',
      'Amount (₹)': Number(lp.amount),
      Mode: lp.payment_mode,
      'Payment Date': formatDateTime(lp.payment_date),
      Reversed: lp.is_reversed ? 'YES' : 'NO',
      'Reversal Reason': lp.reversal_reason ?? '',
      Organiser: lp.recorded_by_name,
      Notes: lp.notes ?? '',
    };
  });
}

function buildCombinedLedgerRows(
  data: FullExcelExportData,
  membersById: Map<string, Member>,
  periodsById: Map<string, MonthlyPeriod>
): Array<Record<string, string | number>> {
  const entries: Array<{
    timestamp: number;
    row: Record<string, string | number>;
  }> = [];

  for (const p of data.payments) {
    const member = membersById.get(p.member_id);
    const { periodKey, monthLabel } = resolvePeriodInfo(
      p.monthly_period_id,
      p.payment_date,
      periodsById
    );
    entries.push({
      timestamp: new Date(p.payment_date).getTime(),
      row: {
        'Record Type': 'Subscription Payment',
        'Serial Number': member?.serial_number ?? '-',
        'Member Name': member?.full_name ?? '-',
        'Mobile Number': member?.mobile_number ?? '-',
        'Period Key': periodKey,
        Month: monthLabel,
        'Installment #': '-',
        'Amount (₹)': Number(p.amount),
        Mode: p.payment_mode,
        'Payment Date': formatDateTime(p.payment_date),
        Status: p.verification_status.toUpperCase(),
        Reversed: p.is_reversed ? 'YES' : 'NO',
        Organiser: p.recorded_by_name,
        Notes: p.notes ?? '',
      },
    });
  }

  for (const lp of data.loanPayments) {
    const member = membersById.get(lp.member_id);
    const { periodKey, monthLabel } = resolvePeriodInfo(
      lp.monthly_period_id,
      lp.payment_date,
      periodsById
    );
    entries.push({
      timestamp: new Date(lp.payment_date).getTime(),
      row: {
        'Record Type': 'Loan Repayment',
        'Serial Number': member?.serial_number ?? '-',
        'Member Name': member?.full_name ?? '-',
        'Mobile Number': member?.mobile_number ?? '-',
        'Period Key': periodKey,
        Month: monthLabel,
        'Installment #': `M${lp.installment_number}`,
        'Amount (₹)': Number(lp.amount),
        Mode: lp.payment_mode,
        'Payment Date': formatDateTime(lp.payment_date),
        Status: 'RECORDED',
        Reversed: lp.is_reversed ? 'YES' : 'NO',
        Organiser: lp.recorded_by_name,
        Notes: lp.notes ?? '',
      },
    });
  }

  entries.sort((a, b) => b.timestamp - a.timestamp);
  return entries.map((e) => e.row);
}

function buildMemberSummaryRows(
  data: FullExcelExportData
): Array<Record<string, string | number>> {
  const subTotalByMember = new Map<string, number>();
  const subCountByMember = new Map<string, number>();
  for (const p of data.payments) {
    if (p.is_reversed || p.verification_status !== 'verified') continue;
    subTotalByMember.set(
      p.member_id,
      (subTotalByMember.get(p.member_id) ?? 0) + Number(p.amount)
    );
    subCountByMember.set(p.member_id, (subCountByMember.get(p.member_id) ?? 0) + 1);
  }

  const appLoanPaidByLoanId = new Map<string, number>();
  for (const lp of data.loanPayments) {
    if (lp.is_reversed) continue;
    appLoanPaidByLoanId.set(
      lp.loan_id,
      (appLoanPaidByLoanId.get(lp.loan_id) ?? 0) + Number(lp.amount)
    );
  }

  const loansByMember = new Map<string, MemberLoan[]>();
  for (const loan of data.memberLoans) {
    const existing = loansByMember.get(loan.member_id);
    if (existing) existing.push(loan);
    else loansByMember.set(loan.member_id, [loan]);
  }

  return sortMembersBySerial(data.members).map((m) => {
    const memberLoans = (loansByMember.get(m.id) ?? []).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    const activeOrLatestLoan =
      memberLoans.find((l) => l.status === 'active') ?? memberLoans[0] ?? null;

    let latestLoanPaid = 0;
    let latestLoanBalance = 0;
    if (activeOrLatestLoan) {
      latestLoanPaid =
        Number(activeOrLatestLoan.prior_paid_amount) +
        (appLoanPaidByLoanId.get(activeOrLatestLoan.id) ?? 0);
      latestLoanBalance = Math.max(
        0,
        Number(activeOrLatestLoan.loan_amount) - latestLoanPaid
      );
    }

    return {
      'Serial Number': m.serial_number,
      'Full Name': m.full_name,
      'Mobile Number': m.mobile_number,
      'Registration Date': m.registration_date,
      Status: m.is_active ? 'Active' : 'Inactive / Exempt',
      'Inactive Reason': m.inactive_reason ?? '',
      'Subscription Payments': subCountByMember.get(m.id) ?? 0,
      'Total Subscription Paid (₹)': subTotalByMember.get(m.id) ?? 0,
      'Loans Taken': memberLoans.length,
      'Active/Latest Loan Status': activeOrLatestLoan
        ? activeOrLatestLoan.status.toUpperCase()
        : 'NONE',
      'Loan Amount (₹)': activeOrLatestLoan ? Number(activeOrLatestLoan.loan_amount) : 0,
      'Loan Paid (₹)': latestLoanPaid,
      'Loan Balance (₹)': latestLoanBalance,
    };
  });
}

export function exportMembersToExcel(members: Member[]): void {
  const rows = sortMembersBySerial(members).map((m) => ({
    'Serial Number': m.serial_number,
    'Full Name': m.full_name,
    'Mobile Number': m.mobile_number,
    'Registration Date': m.registration_date,
    Status: m.is_active ? 'Active' : 'Inactive / Exempt',
    'Inactive Reason': m.inactive_reason ?? '',
  }));

  const workbook = XLSX.utils.book_new();
  appendSheet(workbook, rows, 'Members', [
    'Serial Number',
    'Full Name',
    'Mobile Number',
    'Registration Date',
    'Status',
    'Inactive Reason',
  ]);
  XLSX.writeFile(workbook, `kshemanidhi-members-${getDateStamp()}.xlsx`);
}

export function exportAllPaymentRecordsToExcel(data: FullExcelExportData): void {
  const membersById = new Map(data.members.map((m) => [m.id, m]));
  const periodsById = new Map(data.monthlyPeriods.map((p) => [p.id, p]));

  const summaryRows = buildSubscriptionSummaryRows(data.payments, periodsById);
  const paymentRows = buildSubscriptionPaymentRows(
    data.payments,
    membersById,
    periodsById
  );

  const workbook = XLSX.utils.book_new();
  appendSheet(workbook, summaryRows, 'Subscription Summary', [
    'Period Key',
    'Month',
    'Verified Payments',
    'Reversed Payments',
    'UPI Collection (₹)',
    'Cash Collection (₹)',
    'Total Collected (₹)',
  ]);
  appendSheet(workbook, paymentRows, 'Payment Records', [
    'Serial Number',
    'Member Name',
    'Mobile Number',
    'Period Key',
    'Month',
    'Amount (₹)',
    'Mode',
    'Payment Date',
    'Verification',
    'Reversed',
    'Reversal Reason',
    'Organiser',
    'Notes',
  ]);
  XLSX.writeFile(workbook, `kshemanidhi-payment-records-${getDateStamp()}.xlsx`);
}

export function exportAllLoanRecordsToExcel(data: FullExcelExportData): void {
  const membersById = new Map(data.members.map((m) => [m.id, m]));
  const periodsById = new Map(data.monthlyPeriods.map((p) => [p.id, p]));
  const loansById = new Map(data.memberLoans.map((l) => [l.id, l]));

  const loanMasterRows = buildLoanMasterRows(
    data.memberLoans,
    data.loanPayments,
    membersById
  );
  const loanPaymentRows = buildLoanPaymentRows(
    data.loanPayments,
    loansById,
    membersById,
    periodsById
  );

  const workbook = XLSX.utils.book_new();
  appendSheet(workbook, loanMasterRows, 'Loans Master', [
    'Serial Number',
    'Member Name',
    'Mobile Number',
    'Loan Amount (₹)',
    'Monthly Installment (₹)',
    'Total Months',
    'Disbursed Month',
    'Disbursed Date',
    'Prior Paid Months',
    'Prior Paid Amount (₹)',
    'App Repayments Count',
    'App Paid Amount (₹)',
    'Total Paid (₹)',
    'Remaining Balance (₹)',
    'Loan Status',
    'Recorded By',
    'Notes',
  ]);
  appendSheet(workbook, loanPaymentRows, 'Loan Repayments', [
    'Serial Number',
    'Member Name',
    'Mobile Number',
    'Period Key',
    'Month',
    'Installment #',
    'Loan Amount (₹)',
    'Amount (₹)',
    'Mode',
    'Payment Date',
    'Reversed',
    'Reversal Reason',
    'Organiser',
    'Notes',
  ]);
  XLSX.writeFile(workbook, `kshemanidhi-loan-records-${getDateStamp()}.xlsx`);
}

export function exportPaymentsAndLoansTogetherToExcel(data: FullExcelExportData): void {
  const membersById = new Map(data.members.map((m) => [m.id, m]));
  const periodsById = new Map(data.monthlyPeriods.map((p) => [p.id, p]));
  const loansById = new Map(data.memberLoans.map((l) => [l.id, l]));

  const combinedRows = buildCombinedLedgerRows(data, membersById, periodsById);
  const paymentRows = buildSubscriptionPaymentRows(
    data.payments,
    membersById,
    periodsById
  );
  const loanMasterRows = buildLoanMasterRows(
    data.memberLoans,
    data.loanPayments,
    membersById
  );
  const loanPaymentRows = buildLoanPaymentRows(
    data.loanPayments,
    loansById,
    membersById,
    periodsById
  );

  const workbook = XLSX.utils.book_new();
  appendSheet(workbook, combinedRows, 'Combined Ledger', [
    'Record Type',
    'Serial Number',
    'Member Name',
    'Mobile Number',
    'Period Key',
    'Month',
    'Installment #',
    'Amount (₹)',
    'Mode',
    'Payment Date',
    'Status',
    'Reversed',
    'Organiser',
    'Notes',
  ]);
  appendSheet(workbook, paymentRows, 'Subscription Payments', [
    'Serial Number',
    'Member Name',
    'Mobile Number',
    'Period Key',
    'Month',
    'Amount (₹)',
    'Mode',
    'Payment Date',
    'Verification',
    'Reversed',
    'Reversal Reason',
    'Organiser',
    'Notes',
  ]);
  appendSheet(workbook, loanMasterRows, 'Loans Master', [
    'Serial Number',
    'Member Name',
    'Mobile Number',
    'Loan Amount (₹)',
    'Monthly Installment (₹)',
    'Total Months',
    'Disbursed Month',
    'Disbursed Date',
    'Prior Paid Months',
    'Prior Paid Amount (₹)',
    'App Repayments Count',
    'App Paid Amount (₹)',
    'Total Paid (₹)',
    'Remaining Balance (₹)',
    'Loan Status',
    'Recorded By',
    'Notes',
  ]);
  appendSheet(workbook, loanPaymentRows, 'Loan Repayments', [
    'Serial Number',
    'Member Name',
    'Mobile Number',
    'Period Key',
    'Month',
    'Installment #',
    'Loan Amount (₹)',
    'Amount (₹)',
    'Mode',
    'Payment Date',
    'Reversed',
    'Reversal Reason',
    'Organiser',
    'Notes',
  ]);
  XLSX.writeFile(workbook, `kshemanidhi-payments-and-loans-${getDateStamp()}.xlsx`);
}

export function exportAllDataTogetherToExcel(data: FullExcelExportData): void {
  const membersById = new Map(data.members.map((m) => [m.id, m]));
  const periodsById = new Map(data.monthlyPeriods.map((p) => [p.id, p]));
  const loansById = new Map(data.memberLoans.map((l) => [l.id, l]));

  const combinedRows = buildCombinedLedgerRows(data, membersById, periodsById);
  const memberSummaryRows = buildMemberSummaryRows(data);
  const summaryRows = buildSubscriptionSummaryRows(data.payments, periodsById);
  const paymentRows = buildSubscriptionPaymentRows(
    data.payments,
    membersById,
    periodsById
  );
  const loanMasterRows = buildLoanMasterRows(
    data.memberLoans,
    data.loanPayments,
    membersById
  );
  const loanPaymentRows = buildLoanPaymentRows(
    data.loanPayments,
    loansById,
    membersById,
    periodsById
  );

  const workbook = XLSX.utils.book_new();
  appendSheet(workbook, combinedRows, 'Combined Ledger', [
    'Record Type',
    'Serial Number',
    'Member Name',
    'Mobile Number',
    'Period Key',
    'Month',
    'Installment #',
    'Amount (₹)',
    'Mode',
    'Payment Date',
    'Status',
    'Reversed',
    'Organiser',
    'Notes',
  ]);
  appendSheet(workbook, memberSummaryRows, 'Members List', [
    'Serial Number',
    'Full Name',
    'Mobile Number',
    'Registration Date',
    'Status',
    'Inactive Reason',
    'Subscription Payments',
    'Total Subscription Paid (₹)',
    'Loans Taken',
    'Active/Latest Loan Status',
    'Loan Amount (₹)',
    'Loan Paid (₹)',
    'Loan Balance (₹)',
  ]);
  appendSheet(workbook, summaryRows, 'Monthly Summary', [
    'Period Key',
    'Month',
    'Verified Payments',
    'Reversed Payments',
    'UPI Collection (₹)',
    'Cash Collection (₹)',
    'Total Collected (₹)',
  ]);
  appendSheet(workbook, paymentRows, 'Subscription Payments', [
    'Serial Number',
    'Member Name',
    'Mobile Number',
    'Period Key',
    'Month',
    'Amount (₹)',
    'Mode',
    'Payment Date',
    'Verification',
    'Reversed',
    'Reversal Reason',
    'Organiser',
    'Notes',
  ]);
  appendSheet(workbook, loanMasterRows, 'Loans Master', [
    'Serial Number',
    'Member Name',
    'Mobile Number',
    'Loan Amount (₹)',
    'Monthly Installment (₹)',
    'Total Months',
    'Disbursed Month',
    'Disbursed Date',
    'Prior Paid Months',
    'Prior Paid Amount (₹)',
    'App Repayments Count',
    'App Paid Amount (₹)',
    'Total Paid (₹)',
    'Remaining Balance (₹)',
    'Loan Status',
    'Recorded By',
    'Notes',
  ]);
  appendSheet(workbook, loanPaymentRows, 'Loan Repayments', [
    'Serial Number',
    'Member Name',
    'Mobile Number',
    'Period Key',
    'Month',
    'Installment #',
    'Loan Amount (₹)',
    'Amount (₹)',
    'Mode',
    'Payment Date',
    'Reversed',
    'Reversal Reason',
    'Organiser',
    'Notes',
  ]);
  XLSX.writeFile(workbook, `kshemanidhi-all-data-${getDateStamp()}.xlsx`);
}

export function exportMonthlyReportToExcel(params: {
  monthLabel: string;
  periodKey: string;
  summary: MonthlySummary;
  memberStatuses: MemberMonthlyStatus[];
  payments: Payment[];
  membersById: Map<string, Member>;
  loanPayments?: LoanPayment[];
  loansById?: Map<string, MemberLoan>;
}): void {
  const {
    monthLabel,
    periodKey,
    summary,
    memberStatuses,
    payments,
    membersById,
    loanPayments = [],
    loansById = new Map(),
  } = params;

  const summaryRows = [
    { Metric: 'Month', Value: monthLabel },
    { Metric: 'Minimum Contribution (₹)', Value: summary.minimumAmount },
    { Metric: 'Total Active Members', Value: summary.totalActiveMembers },
    { Metric: 'Inactive / Exempt Members', Value: summary.inactiveMembersCount },
    { Metric: 'Paid Members', Value: summary.paidMembersCount },
    { Metric: 'Pending Members', Value: summary.pendingMembersCount },
    { Metric: 'Partial Payers (Included in Pending)', Value: summary.partialMembersCount },
    { Metric: 'Completion Percentage (%)', Value: summary.completionPercentage },
    { Metric: 'Total Collected (₹)', Value: summary.totalCollected },
    { Metric: 'UPI Collection (₹)', Value: summary.upiCollected },
    { Metric: 'Cash Collection (₹)', Value: summary.cashCollected },
  ];

  const statusRows = memberStatuses.map((s) => ({
    'Serial Number': s.member.serial_number,
    'Member Name': s.member.full_name,
    'Mobile Number': s.member.mobile_number,
    'Member Status': s.member.is_active ? 'Active' : 'Inactive',
    'Monthly Classification': s.classification.toUpperCase(),
    'Verified Paid (₹)': s.verifiedTotal,
    'Remaining Balance (₹)': s.remainingBalance,
    Instalments: s.instalmentCount,
    'Pending Verification (₹)': s.pendingVerificationTotal,
    'Loan Status': s.loanStatus
      ? s.loanStatus.isLoanFullyPaid
        ? 'LOAN PAID'
        : s.loanStatus.isDueInSelectedMonth
          ? `M${s.loanStatus.installmentNumberInSelectedMonth} (${s.loanStatus.isMonthLoanPaid ? 'PAID' : 'DUE'})`
          : 'NO DUE THIS MONTH'
      : '-',
    'Loan Paid This Month (₹)': s.loanStatus ? s.loanStatus.paidInSelectedMonth : 0,
    'Loan Due This Month (₹)': s.loanStatus ? s.loanStatus.dueAmountInSelectedMonth : 0,
  }));

  const txRows = payments.map((p) => {
    const member = membersById.get(p.member_id);
    return {
      'Serial Number': member?.serial_number ?? '-',
      'Member Name': member?.full_name ?? '-',
      'Amount (₹)': Number(p.amount),
      Mode: p.payment_mode,
      'Payment Date': formatDateTime(p.payment_date),
      Verification: p.verification_status.toUpperCase(),
      Reversed: p.is_reversed ? 'YES' : 'NO',
      Organiser: p.recorded_by_name,
      Notes: p.notes ?? '',
    };
  });

  const loanTxRows = loanPayments.map((lp) => {
    const member = membersById.get(lp.member_id);
    const loan = loansById.get(lp.loan_id);
    return {
      'Serial Number': member?.serial_number ?? '-',
      'Member Name': member?.full_name ?? '-',
      'Installment #': lp.installment_number,
      'Loan Amount (₹)': loan ? Number(loan.loan_amount) : '-',
      'Amount (₹)': Number(lp.amount),
      Mode: lp.payment_mode,
      'Payment Date': formatDateTime(lp.payment_date),
      Reversed: lp.is_reversed ? 'YES' : 'NO',
      Organiser: lp.recorded_by_name,
      Notes: lp.notes ?? '',
    };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summaryRows), 'Summary');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(statusRows), 'Member Status');
  appendSheet(workbook, txRows, 'Transactions', [
    'Serial Number',
    'Member Name',
    'Amount (₹)',
    'Mode',
    'Payment Date',
    'Verification',
    'Reversed',
    'Organiser',
    'Notes',
  ]);
  if (loanTxRows.length > 0) {
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(loanTxRows),
      'Loan Repayments'
    );
  }
  XLSX.writeFile(workbook, `kshemanidhi-report-${periodKey}.xlsx`);
}

export function exportMonthlyReportToPDF(params: {
  organisationName: string;
  monthLabel: string;
  periodKey: string;
  summary: MonthlySummary;
  memberStatuses: MemberMonthlyStatus[];
}): void {
  const { organisationName, monthLabel, periodKey, summary, memberStatuses } = params;
  const doc = new jsPDF();

  doc.setFontSize(15);
  doc.text(organisationName, 14, 18);
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text(`Monthly Collection Report — ${monthLabel}`, 14, 26);
  doc.text(`Generated: ${formatDate(new Date())}`, 14, 32);

  autoTable(doc, {
    startY: 38,
    head: [['Metric', 'Value']],
    body: [
      ['Total Active Members', String(summary.totalActiveMembers)],
      ['Paid Members', String(summary.paidMembersCount)],
      ['Pending Members (Partial)', `${summary.pendingMembersCount} (${summary.partialMembersCount})`],
      ['Completion Percentage', `${summary.completionPercentage}%`],
      ['Total Collected', formatINR(summary.totalCollected)],
      ['UPI Collection', formatINR(summary.upiCollected)],
      ['Cash Collection', formatINR(summary.cashCollected)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 64, 175] },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 110;

  autoTable(doc, {
    startY: finalY + 8,
    head: [['Sl No', 'Member Name', 'Mobile', 'Paid', 'Balance', 'Status']],
    body: memberStatuses.map((s) => [
      s.member.serial_number,
      s.member.full_name,
      s.member.mobile_number,
      formatINR(s.verifiedTotal),
      s.classification === 'inactive' ? '-' : formatINR(s.remainingBalance),
      s.classification.toUpperCase(),
    ]),
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  doc.save(`kshemanidhi-report-${periodKey}.pdf`);
}

export function exportFullBackupJSON(data: {
  settings: OrganisationSettings | null;
  members: Member[];
  monthlyPeriods: MonthlyPeriod[];
  payments: Payment[];
  memberLoans?: MemberLoan[];
  loanPayments?: LoanPayment[];
  activityLogs: ActivityLog[];
  reminderLogs: ReminderLog[];
}): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    system: 'Chundamanna Mahallu Kshemanidhi',
    ...data,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `kshemanidhi-backup-${getDateStamp()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
