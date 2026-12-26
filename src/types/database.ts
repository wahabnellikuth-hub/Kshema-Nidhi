export type OrganiserRole = 'super_admin' | 'organiser' | 'viewer';

export type OrganiserApprovalStatus = 'pending' | 'approved' | 'rejected';

export type PaymentMode = 'UPI' | 'Cash';

export type VerificationStatus = 'verified' | 'pending' | 'rejected';

export type PeriodStatus = 'open' | 'closed';

export type MemberMonthClassification = 'paid' | 'pending' | 'inactive';

export interface Organiser {
  id: string;
  auth_user_id: string | null;
  full_name: string;
  email: string;
  mobile_number: string | null;
  role: OrganiserRole;
  is_active: boolean;
  approval_status?: OrganiserApprovalStatus;
  created_at: string;
  updated_at: string;
}

export interface Member {
  id: string;
  serial_number: string;
  full_name: string;
  mobile_number: string;
  registration_date: string;
  is_active: boolean;
  inactive_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MonthlyPeriod {
  id: string;
  year: number;
  month: number;
  period_key: string;
  minimum_amount: number;
  status: PeriodStatus;
  closed_at: string | null;
  closed_by: string | null;
  notes: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  member_id: string;
  monthly_period_id: string;
  amount: number;
  payment_mode: PaymentMode;
  payment_date: string;
  verification_status: VerificationStatus;
  recorded_by: string | null;
  recorded_by_name: string;
  verified_by: string | null;
  verified_at: string | null;
  notes: string | null;
  client_request_id: string | null;
  is_reversed: boolean;
  reversed_by: string | null;
  reversed_at: string | null;
  reversal_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityLog {
  id: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

export interface ReminderLog {
  id: string;
  member_id: string;
  monthly_period_id: string;
  sent_by: string | null;
  sent_by_name: string;
  channel: string;
  message_text: string;
  created_at: string;
}

export interface OrganisationSettings {
  id: number;
  organisation_name: string;
  subtitle: string;
  established_label: string;
  logo_url: string | null;
  banner_url: string | null;
  default_minimum_contribution: number;
  payment_deadline_text: string;
  loan_management_enabled: boolean;
  default_loan_amount: number;
  default_loan_months: number;
  loan_eligibility_months: number;
  loan_cooldown_months: number;
  reminder_template: string;
  member_portal_qr_url?: string | null;
  member_portal_upi_id?: string | null;
  member_portal_whatsapp?: string | null;
  member_portal_loan_rules?: string | null;
  member_portal_screenshot_template?: string | null;
  member_portal_loan_apply_template?: string | null;
  member_portal_payee_name?: string | null;
  member_portal_payment_note?: string | null;
  previous_payment_adjustment_enabled?: boolean;
  updated_at: string;
  updated_by: string | null;
}

export interface MemberPortalSettings {
  organisation_name: string;
  subtitle: string;
  logo_url: string | null;
  default_minimum_contribution: number;
  payment_deadline_text: string;
  loan_management_enabled: boolean;
  default_loan_amount: number;
  default_loan_months: number;
  loan_eligibility_months: number;
  loan_cooldown_months: number;
  member_portal_qr_url: string | null;
  member_portal_upi_id: string | null;
  member_portal_whatsapp: string | null;
  member_portal_loan_rules: string | null;
  member_portal_screenshot_template: string | null;
  member_portal_loan_apply_template: string | null;
  member_portal_payee_name: string | null;
  member_portal_payment_note: string | null;
  previous_payment_adjustment_enabled?: boolean;
}

export interface MemberNotification {
  id: string;
  title: string;
  message: string;
  created_by?: string | null;
  created_by_name: string;
  created_at: string;
}

export interface MemberPortalPayload {
  ok: boolean;
  error?: string;
  phone?: string;
  is_default_password?: boolean;
  portal?: MemberPortalSettings;
  members?: Member[];
  monthly_periods?: MonthlyPeriod[];
  payments?: Payment[];
  member_loans?: MemberLoan[];
  loan_payments?: LoanPayment[];
  notifications?: MemberNotification[];
}

export type LoanStatus = 'active' | 'completed' | 'cancelled';

export interface MemberLoan {
  id: string;
  member_id: string;
  loan_amount: number;
  total_months: number;
  monthly_installment: number;
  disbursed_year: number;
  disbursed_month: number;
  disbursed_date: string;
  prior_paid_months: number;
  prior_paid_amount: number;
  status: LoanStatus;
  notes: string | null;
  recorded_by: string | null;
  recorded_by_name: string;
  created_at: string;
  updated_at: string;
}

export interface LoanPayment {
  id: string;
  loan_id: string;
  member_id: string;
  monthly_period_id: string;
  installment_number: number;
  amount: number;
  payment_mode: PaymentMode;
  payment_date: string;
  recorded_by: string | null;
  recorded_by_name: string;
  notes: string | null;
  client_request_id: string | null;
  is_reversed: boolean;
  reversed_by: string | null;
  reversed_at: string | null;
  reversal_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface LoanScheduleItem {
  installmentNumber: number;
  year: number;
  month: number;
  periodKey: string;
  label: string;
  state: 'prior_paid' | 'paid' | 'advance_paid' | 'partial' | 'due' | 'upcoming';
  paidAmount: number;
  expectedAmount: number;
  coveredByLabel?: string | null;
}

export interface AdvancePaymentDetail {
  payment: LoanPayment;
  coveredRange: string;
  deadlineLabel: string;
}

export interface NextLoanCooldownInfo {
  isBlocked: boolean;
  completedMonthLabel: string;
  eligibleFromLabel: string;
  monthsRemaining: number;
  reason: string;
}

export interface MemberLoanMonthStatus {
  loan: MemberLoan;
  installmentNumberInSelectedMonth: number | null; // null if selected month is outside schedule or before start
  isDueInSelectedMonth: boolean;
  isAdvanceCoveredInSelectedMonth: boolean;
  paidInSelectedMonth: number;
  dueAmountInSelectedMonth: number;
  remainingInSelectedMonth: number;
  isMonthLoanPaid: boolean;
  totalPaidMonths: number;
  remainingMonths: number;
  totalPaidAllTime: number;
  remainingLoanBalance: number;
  isLoanFullyPaid: boolean;
  advanceDeadlineLabel: string | null;
  nextDueLabel: string | null;
  advancePaidRecords: AdvancePaymentDetail[];
  cooldownInfo: NextLoanCooldownInfo | null;
  monthPayments: LoanPayment[];
  schedule: LoanScheduleItem[];
}

export interface MonthlyLoanSummary {
  totalLoanMembers: number;
  paidLoanMembersCount: number;
  pendingLoanMembersCount: number;
  totalLoanCollected: number;
  upiLoanCollected: number;
  cashLoanCollected: number;
}

export interface DailyLoanReportSummary {
  dateKey: string;
  totalLoanCollected: number;
  payingLoanMembersCount: number;
  upiLoanCollected: number;
  cashLoanCollected: number;
  transactions: Array<{
    payment: LoanPayment;
    member: Member | undefined;
  }>;
}

export interface MemberMonthlyStatus {
  member: Member;
  verifiedTotal: number;
  pendingVerificationTotal: number;
  remainingBalance: number;
  classification: MemberMonthClassification;
  isPartial: boolean;
  instalmentCount: number;
  payments: Payment[];
  loanStatus?: MemberLoanMonthStatus | null;
}

export interface MonthlySummary {
  periodKey: string;
  minimumAmount: number;
  totalActiveMembers: number;
  inactiveMembersCount: number;
  paidMembersCount: number;
  pendingMembersCount: number;
  partialMembersCount: number;
  totalCollected: number;
  upiCollected: number;
  cashCollected: number;
  completionPercentage: number;
}

export interface DailyReportSummary {
  dateKey: string;
  totalCollected: number;
  payingMembersCount: number;
  upiCollected: number;
  cashCollected: number;
  transactions: Array<{
    payment: Payment;
    member: Member | undefined;
  }>;
}
