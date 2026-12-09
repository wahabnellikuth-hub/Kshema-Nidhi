import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  ActivityLog,
  Member,
  MemberMonthlyStatus,
  MonthlyPeriod,
  MonthlySummary,
  OrganisationSettings,
  Payment,
  ReminderLog,
} from '../types/database';
import { formatDate, formatDateTime, formatINR } from './formatters';

export function exportMembersToExcel(members: Member[]): void {
  const rows = members.map((m) => ({
    'Serial Number': m.serial_number,
    'Full Name': m.full_name,
    'Mobile Number': m.mobile_number,
    'Registration Date': m.registration_date,
    Status: m.is_active ? 'Active' : 'Inactive / Exempt',
    'Inactive Reason': m.inactive_reason ?? '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Members');
  XLSX.writeFile(workbook, `kshemanidhi-members-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportMonthlyReportToExcel(params: {
  monthLabel: string;
  periodKey: string;
  summary: MonthlySummary;
  memberStatuses: MemberMonthlyStatus[];
  payments: Payment[];
  membersById: Map<string, Member>;
}): void {
  const { monthLabel, periodKey, summary, memberStatuses, payments, membersById } = params;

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

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summaryRows), 'Summary');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(statusRows), 'Member Status');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(txRows), 'Transactions');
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
  link.download = `kshemanidhi-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
