-- ============================================================================
-- CHUNDAMANNA MAHALLU KSHEMANIDHI MANAGEMENT SYSTEM
-- Supabase PostgreSQL Schema, Triggers, Indexes & Row Level Security
-- Established: January 2026
-- ============================================================================

create extension if not exists "pgcrypto";

-- Private non-exposed schema for SECURITY DEFINER RLS helpers
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ----------------------------------------------------------------------------
-- 1. ORGANISERS
-- ----------------------------------------------------------------------------
create table if not exists public.organisers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  email text not null unique,
  mobile_number text,
  role text not null default 'organiser' check (role in ('super_admin', 'organiser', 'viewer')),
  is_active boolean not null default true,
  approval_status text not null default 'approved' check (approval_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.organisers
  add column if not exists approval_status text not null default 'approved';

create index if not exists idx_organisers_auth_user_id on public.organisers(auth_user_id);
create index if not exists idx_organisers_email on public.organisers(lower(email));

-- ----------------------------------------------------------------------------
-- 2. MEMBERS
-- ----------------------------------------------------------------------------
create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  serial_number text not null unique,
  full_name text not null,
  mobile_number text not null,
  registration_date date not null default current_date,
  is_active boolean not null default true,
  inactive_reason text,
  created_by uuid references public.organisers(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_members_serial_number on public.members(serial_number);
create index if not exists idx_members_mobile_number on public.members(mobile_number);
create index if not exists idx_members_is_active on public.members(is_active);
create index if not exists idx_members_full_name on public.members(full_name);

-- ----------------------------------------------------------------------------
-- 3. MONTHLY PERIODS (Starts January 2026)
-- ----------------------------------------------------------------------------
create table if not exists public.monthly_periods (
  id uuid primary key default gen_random_uuid(),
  year integer not null check (year >= 2026),
  month integer not null check (month between 1 and 12),
  period_key text not null unique,
  minimum_amount numeric(10, 2) not null default 200.00 check (minimum_amount > 0),
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_at timestamptz,
  closed_by uuid references public.organisers(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  constraint chk_kshemanidhi_start_jan_2026 check (year > 2026 or (year = 2026 and month >= 1))
);

alter table public.monthly_periods
  drop constraint if exists chk_kshemanidhi_start_april_2026;
alter table public.monthly_periods
  drop constraint if exists chk_kshemanidhi_start_jan_2026;
alter table public.monthly_periods
  add constraint chk_kshemanidhi_start_jan_2026 check (year > 2026 or (year = 2026 and month >= 1));

create index if not exists idx_monthly_periods_year_month on public.monthly_periods(year, month);

-- ----------------------------------------------------------------------------
-- 4. PAYMENTS (Supports multiple instalments, verification, and reversals)
-- ----------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete restrict,
  monthly_period_id uuid not null references public.monthly_periods(id) on delete restrict,
  amount numeric(10, 2) not null check (amount > 0),
  payment_mode text not null check (payment_mode in ('UPI', 'Cash')),
  payment_date timestamptz not null default now(),
  verification_status text not null default 'verified' check (verification_status in ('verified', 'pending', 'rejected')),
  recorded_by uuid references public.organisers(id) on delete set null,
  recorded_by_name text not null default '',
  verified_by uuid references public.organisers(id) on delete set null,
  verified_at timestamptz,
  notes text,
  client_request_id text unique,
  is_reversed boolean not null default false,
  reversed_by uuid references public.organisers(id) on delete set null,
  reversed_at timestamptz,
  reversal_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payments_period_member on public.payments(monthly_period_id, member_id);
create index if not exists idx_payments_member_id on public.payments(member_id);
create index if not exists idx_payments_payment_date on public.payments(payment_date);
create index if not exists idx_payments_status on public.payments(verification_status, is_reversed);

-- ----------------------------------------------------------------------------
-- 5. ACTIVITY LOGS (Immutable audit trail)
-- ----------------------------------------------------------------------------
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.organisers(id) on delete set null,
  actor_name text not null,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  summary text not null,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_logs_created_at on public.activity_logs(created_at desc);
create index if not exists idx_activity_logs_entity on public.activity_logs(entity_type, entity_id);

-- ----------------------------------------------------------------------------
-- 6. REMINDER LOGS
-- ----------------------------------------------------------------------------
create table if not exists public.reminder_logs (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  monthly_period_id uuid not null references public.monthly_periods(id) on delete cascade,
  sent_by uuid references public.organisers(id) on delete set null,
  sent_by_name text not null,
  channel text not null default 'whatsapp_link',
  message_text text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_reminder_logs_period_member on public.reminder_logs(monthly_period_id, member_id);

-- ----------------------------------------------------------------------------
-- 7. ORGANISATION SETTINGS (Singleton row id = 1)
-- ----------------------------------------------------------------------------
create table if not exists public.organisation_settings (
  id integer primary key default 1 check (id = 1),
  organisation_name text not null default 'CHUNDAMANNA MAHALLU KSHEMANIDHI',
  subtitle text not null default 'A Collective Initiative for the Well-being of Our Village.',
  established_label text not null default 'January 2026',
  logo_url text,
  banner_url text,
  default_minimum_contribution numeric(10, 2) not null default 200.00 check (default_minimum_contribution > 0),
  payment_deadline_text text not null default '1st–10th',
  loan_management_enabled boolean not null default false,
  default_loan_amount numeric(10, 2) not null default 10000.00 check (default_loan_amount > 0),
  default_loan_months integer not null default 10 check (default_loan_months between 1 and 60),
  loan_eligibility_months integer not null default 4 check (loan_eligibility_months >= 0),
  loan_cooldown_months integer not null default 3 check (loan_cooldown_months >= 0),
  reminder_template text not null default E'*അറിയിപ്പ്*\n\nപ്രിയ {{serial_number}}. {{member_name}},\n\nഇന്ന് {{today_date}}. {{month_label}} മാസത്തെ ക്ഷേമനിധി വരിസംഖ്യ (₹{{minimum_amount}}) പെട്ടെന്ന് അടച്ചു തീർക്കുക.\n\n{{balance_note}}\n\nNB: Gpay ചെയ്യുകയാണെങ്കിൽ ഗ്രൂപ്പിൽ വിട്ട QR Code ഉപയോഗിച്ച് മാത്രം Payment ചെയ്യുക.\n\nചുണ്ടമണ്ണ മഹല്ല് ക്ഷേമനിധി കമ്മിറ്റി.',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.organisers(id) on delete set null
);

alter table public.organisation_settings
  add column if not exists loan_management_enabled boolean not null default false;
alter table public.organisation_settings
  add column if not exists default_loan_amount numeric(10, 2) not null default 10000.00;
alter table public.organisation_settings
  add column if not exists default_loan_months integer not null default 10;
alter table public.organisation_settings
  add column if not exists loan_eligibility_months integer not null default 4;
alter table public.organisation_settings
  add column if not exists loan_cooldown_months integer not null default 3;

alter table public.organisation_settings
  alter column established_label set default 'January 2026';

update public.organisation_settings
  set established_label = 'January 2026'
  where id = 1 and established_label = 'April 2026';

insert into public.organisation_settings (id)
values (1)
on conflict (id) do nothing;

insert into public.monthly_periods (year, month, period_key, minimum_amount, status)
values (2026, 1, '2026-01', 200.00, 'open')
on conflict (period_key) do nothing;

-- ----------------------------------------------------------------------------
-- HELPER FUNCTIONS & TRIGGERS
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_organisers_updated_at on public.organisers;
create trigger trg_organisers_updated_at
  before update on public.organisers
  for each row execute function public.set_updated_at();

drop trigger if exists trg_members_updated_at on public.members;
create trigger trg_members_updated_at
  before update on public.members
  for each row execute function public.set_updated_at();

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- Private SECURITY DEFINER helpers (non-exposed schema, checks auth.uid() explicitly)
create or replace function private.current_organiser_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.organisers
  where auth_user_id = (select auth.uid())
    and (select auth.uid()) is not null
    and is_active = true
  limit 1;
$$;

create or replace function private.current_organiser_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.organisers
  where auth_user_id = (select auth.uid())
    and (select auth.uid()) is not null
    and is_active = true
  limit 1;
$$;

create or replace function private.is_active_organiser()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists(
    select 1 from public.organisers
    where auth_user_id = (select auth.uid())
      and (select auth.uid()) is not null
      and is_active = true
  );
$$;

revoke all on function private.current_organiser_id() from public, anon;
revoke all on function private.current_organiser_role() from public, anon;
revoke all on function private.is_active_organiser() from public, anon;
grant execute on function private.current_organiser_id() to authenticated;
grant execute on function private.current_organiser_role() to authenticated;
grant execute on function private.is_active_organiser() to authenticated;

-- Automatically link auth.users to pre-invited organisers row on sign-up,
-- promote the very first registered user to super_admin if organisers table is empty,
-- or record self-registered users as pending approval (is_active = false, approval_status = 'pending').
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_count integer;
begin
  update public.organisers
  set auth_user_id = new.id,
      approval_status = 'approved'
  where lower(email) = lower(new.email)
    and auth_user_id is null;

  if not found then
    select count(*) into existing_count from public.organisers;
    if existing_count = 0 then
      insert into public.organisers (auth_user_id, full_name, email, role, is_active, approval_status)
      values (
        new.id,
        coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
        lower(new.email),
        'super_admin',
        true,
        'approved'
      );
    else
      insert into public.organisers (auth_user_id, full_name, email, role, is_active, approval_status)
      values (
        new.id,
        coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
        lower(new.email),
        'organiser',
        false,
        'pending'
      )
      on conflict (email) do update
        set auth_user_id = excluded.auth_user_id
        where public.organisers.auth_user_id is null;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_link_organiser on auth.users;
create trigger on_auth_user_created_link_organiser
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Ensure closed monthly periods cannot receive new or modified payments
create or replace function public.enforce_open_monthly_period()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  period_status text;
begin
  select status into period_status
  from public.monthly_periods
  where id = new.monthly_period_id;

  if period_status = 'closed' then
    raise exception 'Cannot modify payments in a closed monthly period.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_payments_open_period on public.payments;
create trigger trg_payments_open_period
  before insert or update on public.payments
  for each row execute function public.enforce_open_monthly_period();

-- ----------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
alter table public.organisers enable row level security;
alter table public.members enable row level security;
alter table public.monthly_periods enable row level security;
alter table public.payments enable row level security;
alter table public.activity_logs enable row level security;
alter table public.reminder_logs enable row level security;
alter table public.organisation_settings enable row level security;

-- ORGANISERS
drop policy if exists "Organisers readable by active team" on public.organisers;
create policy "Organisers readable by active team"
  on public.organisers for select
  to authenticated
  using (private.is_active_organiser() or auth_user_id = (select auth.uid()));

drop policy if exists "Super admins manage organisers" on public.organisers;
create policy "Super admins manage organisers"
  on public.organisers for all
  to authenticated
  using (private.current_organiser_role() = 'super_admin')
  with check (private.current_organiser_role() = 'super_admin');

drop policy if exists "Organisers can review pending registrations" on public.organisers;
create policy "Organisers can review pending registrations"
  on public.organisers for update
  to authenticated
  using (
    private.current_organiser_role() = 'organiser'
    and approval_status = 'pending'
  )
  with check (
    private.current_organiser_role() = 'organiser'
    and role in ('organiser', 'viewer')
    and approval_status in ('approved', 'rejected')
  );

-- MEMBERS
drop policy if exists "Active team can view members" on public.members;
create policy "Active team can view members"
  on public.members for select
  to authenticated
  using (private.is_active_organiser());

drop policy if exists "Organisers and admins can insert members" on public.members;
create policy "Organisers and admins can insert members"
  on public.members for insert
  to authenticated
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Organisers and admins can update members" on public.members;
create policy "Organisers and admins can update members"
  on public.members for update
  to authenticated
  using (private.current_organiser_role() in ('super_admin', 'organiser'))
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Only super admins can delete members" on public.members;
drop policy if exists "Organisers and admins can delete members" on public.members;
create policy "Organisers and admins can delete members"
  on public.members for delete
  to authenticated
  using (private.current_organiser_role() in ('super_admin', 'organiser'));

-- MONTHLY PERIODS
drop policy if exists "Active team can view monthly periods" on public.monthly_periods;
create policy "Active team can view monthly periods"
  on public.monthly_periods for select
  to authenticated
  using (private.is_active_organiser());

drop policy if exists "Organisers and admins can create open periods" on public.monthly_periods;
create policy "Organisers and admins can create open periods"
  on public.monthly_periods for insert
  to authenticated
  with check (
    private.current_organiser_role() in ('super_admin', 'organiser')
    and status = 'open'
  );

drop policy if exists "Only super admins can update or close monthly periods" on public.monthly_periods;
drop policy if exists "Organisers and admins can update or close monthly periods" on public.monthly_periods;
create policy "Organisers and admins can update or close monthly periods"
  on public.monthly_periods for update
  to authenticated
  using (private.current_organiser_role() in ('super_admin', 'organiser'))
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

-- PAYMENTS (No DELETE policy: financial records cannot be deleted by organisers; use reversal instead)
drop policy if exists "Active team can view payments" on public.payments;
create policy "Active team can view payments"
  on public.payments for select
  to authenticated
  using (private.is_active_organiser());

drop policy if exists "Organisers and admins can record payments" on public.payments;
create policy "Organisers and admins can record payments"
  on public.payments for insert
  to authenticated
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Organisers and admins can update/verify/reverse payments" on public.payments;
create policy "Organisers and admins can update/verify/reverse payments"
  on public.payments for update
  to authenticated
  using (private.current_organiser_role() in ('super_admin', 'organiser'))
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Super admins can delete payments" on public.payments;
create policy "Super admins can delete payments"
  on public.payments for delete
  to authenticated
  using (private.current_organiser_role() = 'super_admin');

-- ACTIVITY LOGS (Append-only for active team; only super admins can purge during reset)
drop policy if exists "Active team can view activity logs" on public.activity_logs;
create policy "Active team can view activity logs"
  on public.activity_logs for select
  to authenticated
  using (private.is_active_organiser());

drop policy if exists "Organisers and admins can insert activity logs" on public.activity_logs;
create policy "Organisers and admins can insert activity logs"
  on public.activity_logs for insert
  to authenticated
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Super admins can delete activity logs" on public.activity_logs;
create policy "Super admins can delete activity logs"
  on public.activity_logs for delete
  to authenticated
  using (private.current_organiser_role() = 'super_admin');

-- REMINDER LOGS
drop policy if exists "Active team can view reminder logs" on public.reminder_logs;
create policy "Active team can view reminder logs"
  on public.reminder_logs for select
  to authenticated
  using (private.is_active_organiser());

drop policy if exists "Organisers and admins can insert reminder logs" on public.reminder_logs;
create policy "Organisers and admins can insert reminder logs"
  on public.reminder_logs for insert
  to authenticated
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Super admins can delete reminder logs" on public.reminder_logs;
create policy "Super admins can delete reminder logs"
  on public.reminder_logs for delete
  to authenticated
  using (private.current_organiser_role() = 'super_admin');

-- ORGANISATION SETTINGS
drop policy if exists "Active team can view settings" on public.organisation_settings;
create policy "Active team can view settings"
  on public.organisation_settings for select
  to authenticated
  using (private.is_active_organiser());

drop policy if exists "Only super admins can update settings" on public.organisation_settings;
create policy "Only super admins can update settings"
  on public.organisation_settings for update
  to authenticated
  using (private.current_organiser_role() = 'super_admin')
  with check (private.current_organiser_role() = 'super_admin');

-- ----------------------------------------------------------------------------
-- 8. MEMBER LOANS (Interest-Free Community Loans)
-- ----------------------------------------------------------------------------
create table if not exists public.member_loans (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete restrict,
  loan_amount numeric(10, 2) not null default 10000.00 check (loan_amount > 0),
  total_months integer not null default 10 check (total_months > 0),
  monthly_installment numeric(10, 2) not null default 1000.00 check (monthly_installment > 0),
  disbursed_year integer not null check (disbursed_year >= 2026),
  disbursed_month integer not null check (disbursed_month between 1 and 12),
  disbursed_date timestamptz not null default now(),
  prior_paid_months integer not null default 0 check (prior_paid_months >= 0),
  prior_paid_amount numeric(10, 2) not null default 0 check (prior_paid_amount >= 0),
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  notes text,
  recorded_by uuid references public.organisers(id) on delete set null,
  recorded_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_member_loans_member_id on public.member_loans(member_id);
create index if not exists idx_member_loans_status on public.member_loans(status);

drop trigger if exists trg_member_loans_updated_at on public.member_loans;
create trigger trg_member_loans_updated_at
  before update on public.member_loans
  for each row execute function public.set_updated_at();

create table if not exists public.loan_payments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.member_loans(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  monthly_period_id uuid not null references public.monthly_periods(id) on delete restrict,
  installment_number integer not null default 1 check (installment_number > 0),
  amount numeric(10, 2) not null check (amount > 0),
  payment_mode text not null check (payment_mode in ('UPI', 'Cash')),
  payment_date timestamptz not null default now(),
  recorded_by uuid references public.organisers(id) on delete set null,
  recorded_by_name text not null default '',
  notes text,
  client_request_id text unique,
  is_reversed boolean not null default false,
  reversed_by uuid references public.organisers(id) on delete set null,
  reversed_at timestamptz,
  reversal_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_loan_payments_loan_id on public.loan_payments(loan_id);
create index if not exists idx_loan_payments_period_member on public.loan_payments(monthly_period_id, member_id);
create index if not exists idx_loan_payments_payment_date on public.loan_payments(payment_date);

drop trigger if exists trg_loan_payments_updated_at on public.loan_payments;
create trigger trg_loan_payments_updated_at
  before update on public.loan_payments
  for each row execute function public.set_updated_at();

drop trigger if exists trg_loan_payments_open_period on public.loan_payments;
create trigger trg_loan_payments_open_period
  before insert or update on public.loan_payments
  for each row execute function public.enforce_open_monthly_period();

alter table public.member_loans enable row level security;
alter table public.loan_payments enable row level security;

drop policy if exists "Active team can view loans" on public.member_loans;
create policy "Active team can view loans"
  on public.member_loans for select
  to authenticated
  using (private.is_active_organiser());

drop policy if exists "Organisers and admins can insert loans" on public.member_loans;
create policy "Organisers and admins can insert loans"
  on public.member_loans for insert
  to authenticated
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Organisers and admins can update loans" on public.member_loans;
create policy "Organisers and admins can update loans"
  on public.member_loans for update
  to authenticated
  using (private.current_organiser_role() in ('super_admin', 'organiser'))
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Super admins can delete loans" on public.member_loans;
create policy "Super admins can delete loans"
  on public.member_loans for delete
  to authenticated
  using (private.current_organiser_role() = 'super_admin');

drop policy if exists "Active team can view loan payments" on public.loan_payments;
create policy "Active team can view loan payments"
  on public.loan_payments for select
  to authenticated
  using (private.is_active_organiser());

drop policy if exists "Organisers and admins can record loan payments" on public.loan_payments;
create policy "Organisers and admins can record loan payments"
  on public.loan_payments for insert
  to authenticated
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Organisers and admins can update/reverse loan payments" on public.loan_payments;
create policy "Organisers and admins can update/reverse loan payments"
  on public.loan_payments for update
  to authenticated
  using (private.current_organiser_role() in ('super_admin', 'organiser'))
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Super admins can delete loan payments" on public.loan_payments;
create policy "Super admins can delete loan payments"
  on public.loan_payments for delete
  to authenticated
  using (private.current_organiser_role() = 'super_admin');

-- Explicit role grants for Supabase Data API (RLS enforces row access)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Optional Storage bucket for Logo and Banner uploads
insert into storage.buckets (id, name, public)
values ('branding', 'branding', true)
on conflict (id) do nothing;

drop policy if exists "Public read branding" on storage.objects;
create policy "Public read branding"
  on storage.objects for select
  using (bucket_id = 'branding');

drop policy if exists "Super admin upload branding" on storage.objects;
create policy "Super admin upload branding"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'branding' and private.current_organiser_role() = 'super_admin');

drop policy if exists "Super admin update branding" on storage.objects;
create policy "Super admin update branding"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'branding' and private.current_organiser_role() = 'super_admin')
  with check (bucket_id = 'branding' and private.current_organiser_role() = 'super_admin');

drop policy if exists "Super admin delete branding" on storage.objects;
create policy "Super admin delete branding"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'branding' and private.current_organiser_role() = 'super_admin');
