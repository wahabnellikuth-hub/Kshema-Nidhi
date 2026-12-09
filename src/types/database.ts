export type OrganiserRole = 'super_admin' | 'organiser' | 'viewer';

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
  reminder_template: string;
  updated_at: string;
  updated_by: string | null;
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
