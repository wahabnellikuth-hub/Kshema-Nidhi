-- ============================================================================
-- CHUNDAMANNA MAHALLU KSHEMANIDHI — MEMBER PORTAL SCHEMA & RPC FUNCTIONS
-- Run this script once in Supabase SQL Editor to enable the Member Portal
-- (/member) and the Admin Members Portal Manager (/members-portal).
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Portal payment settings on organisation_settings
alter table public.organisation_settings
  add column if not exists member_portal_qr_url text;
alter table public.organisation_settings
  add column if not exists member_portal_upi_id text;
alter table public.organisation_settings
  add column if not exists member_portal_whatsapp text;
alter table public.organisation_settings
  add column if not exists member_portal_loan_rules text;
alter table public.organisation_settings
  add column if not exists member_portal_screenshot_template text;
alter table public.organisation_settings
  add column if not exists member_portal_loan_apply_template text;
alter table public.organisation_settings
  add column if not exists member_portal_payee_name text;
alter table public.organisation_settings
  add column if not exists member_portal_payment_note text;
alter table public.organisation_settings
  add column if not exists previous_payment_adjustment_enabled boolean not null default false;

-- 1b. Member Notifications (posted by admins/organisers, shown in Member Portal)
create table if not exists public.member_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  created_by uuid references public.organisers(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_member_notifications_created_at
  on public.member_notifications(created_at desc);

alter table public.member_notifications enable row level security;

drop policy if exists "Active team can view member notifications" on public.member_notifications;
create policy "Active team can view member notifications"
  on public.member_notifications for select
  to authenticated
  using (private.is_active_organiser());

drop policy if exists "Organisers and admins can insert member notifications" on public.member_notifications;
create policy "Organisers and admins can insert member notifications"
  on public.member_notifications for insert
  to authenticated
  with check (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Organisers and admins can delete member notifications" on public.member_notifications;
create policy "Organisers and admins can delete member notifications"
  on public.member_notifications for delete
  to authenticated
  using (private.current_organiser_role() in ('super_admin', 'organiser'));

grant select, insert, delete on public.member_notifications to authenticated;

-- 2. Private member login credentials (keyed by normalized 10-digit phone number)
-- Shared across all memberships registered to the same phone number.
-- No direct SELECT/INSERT/UPDATE/DELETE policies are granted to anon/authenticated;
-- all access goes strictly through the SECURITY DEFINER RPC functions below.
create table if not exists public.member_portal_accounts (
  phone_normalized text primary key,
  password_hash text not null,
  is_default_password boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.member_portal_accounts enable row level security;

-- Helper: normalize Indian phone numbers to last 10 digits
create or replace function private.normalize_phone(raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when length(regexp_replace(coalesce(raw, ''), '\D', '', 'g')) >= 10
      then right(regexp_replace(coalesce(raw, ''), '\D', '', 'g'), 10)
    else regexp_replace(coalesce(raw, ''), '\D', '', 'g')
  end;
$$;

revoke all on function private.normalize_phone(text) from public, anon, authenticated;

-- 3. RPC: Member Portal Login
-- Returns only the memberships, periods, payments, and loans belonging to that phone number.
create or replace function public.member_portal_login(
  p_phone text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_phone text;
  v_default_pw text;
  v_member_ids uuid[];
  v_account public.member_portal_accounts%rowtype;
  v_settings record;
  v_members jsonb;
  v_periods jsonb;
  v_payments jsonb;
  v_loans jsonb;
  v_loan_payments jsonb;
  v_notifications jsonb;
begin
  v_phone := private.normalize_phone(p_phone);
  if length(v_phone) < 10 then
    return jsonb_build_object('ok', false, 'error', 'Please enter a valid 10-digit registered mobile number.');
  end if;

  if coalesce(p_password, '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Please enter your password.');
  end if;

  select array_agg(m.id)
    into v_member_ids
    from public.members m
   where private.normalize_phone(m.mobile_number) = v_phone;

  if v_member_ids is null or array_length(v_member_ids, 1) = 0 then
    return jsonb_build_object('ok', false, 'error', 'No membership found for this phone number.');
  end if;

  select *
    into v_account
    from public.member_portal_accounts
   where phone_normalized = v_phone;

  if not found then
    v_default_pw := right(v_phone, 4);
    insert into public.member_portal_accounts (phone_normalized, password_hash, is_default_password)
    values (v_phone, crypt(v_default_pw, gen_salt('bf')), true)
    on conflict (phone_normalized) do nothing;

    select *
      into v_account
      from public.member_portal_accounts
     where phone_normalized = v_phone;
  end if;

  if v_account.password_hash <> crypt(p_password, v_account.password_hash) then
    return jsonb_build_object('ok', false, 'error', 'Incorrect password. Default password is the last 4 digits of your registered phone number.');
  end if;

  select
    organisation_name,
    subtitle,
    logo_url,
    default_minimum_contribution,
    payment_deadline_text,
    loan_management_enabled,
    default_loan_amount,
    default_loan_months,
    loan_eligibility_months,
    loan_cooldown_months,
    member_portal_qr_url,
    member_portal_upi_id,
    member_portal_whatsapp,
    member_portal_loan_rules,
    member_portal_screenshot_template,
    member_portal_loan_apply_template,
    member_portal_payee_name,
    member_portal_payment_note,
    previous_payment_adjustment_enabled
    into v_settings
    from public.organisation_settings
   where id = 1;

  select coalesce(jsonb_agg(row_to_json(m_row) order by m_row.serial_number asc), '[]'::jsonb)
    into v_members
    from (
      select id, serial_number, full_name, mobile_number, registration_date, is_active, inactive_reason
      from public.members
      where id = any(v_member_ids)
    ) m_row;

  select coalesce(jsonb_agg(row_to_json(p_row) order by p_row.year asc, p_row.month asc), '[]'::jsonb)
    into v_periods
    from (
      select id, year, month, period_key, minimum_amount, status, closed_at, closed_by, notes, created_at
      from public.monthly_periods
    ) p_row;

  select coalesce(jsonb_agg(row_to_json(pay_row) order by pay_row.payment_date desc), '[]'::jsonb)
    into v_payments
    from (
      select *
      from public.payments
      where member_id = any(v_member_ids)
        and is_reversed = false
    ) pay_row;

  select coalesce(jsonb_agg(row_to_json(l_row) order by l_row.created_at desc), '[]'::jsonb)
    into v_loans
    from (
      select *
      from public.member_loans
      where member_id = any(v_member_ids)
        and status <> 'cancelled'
    ) l_row;

  select coalesce(jsonb_agg(row_to_json(lp_row) order by lp_row.payment_date desc), '[]'::jsonb)
    into v_loan_payments
    from (
      select *
      from public.loan_payments
      where member_id = any(v_member_ids)
        and is_reversed = false
    ) lp_row;

  select coalesce(jsonb_agg(row_to_json(n_row) order by n_row.created_at desc), '[]'::jsonb)
    into v_notifications
    from (
      select id, title, message, created_by_name, created_at
      from public.member_notifications
      order by created_at desc
      limit 50
    ) n_row;

  return jsonb_build_object(
    'ok', true,
    'phone', v_phone,
    'is_default_password', v_account.is_default_password,
    'portal', to_jsonb(v_settings),
    'members', v_members,
    'monthly_periods', v_periods,
    'payments', v_payments,
    'member_loans', v_loans,
    'loan_payments', v_loan_payments,
    'notifications', v_notifications
  );
end;
$$;

-- 4. RPC: Member Change Password
create or replace function public.member_portal_change_password(
  p_phone text,
  p_current_password text,
  p_new_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_phone text;
  v_account public.member_portal_accounts%rowtype;
begin
  v_phone := private.normalize_phone(p_phone);
  if length(v_phone) < 10 then
    return jsonb_build_object('ok', false, 'error', 'Invalid mobile number.');
  end if;

  if length(coalesce(p_new_password, '')) < 4 then
    return jsonb_build_object('ok', false, 'error', 'New password must be at least 4 characters.');
  end if;

  select *
    into v_account
    from public.member_portal_accounts
   where phone_normalized = v_phone;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Account not found. Please sign in first.');
  end if;

  if v_account.password_hash <> crypt(coalesce(p_current_password, ''), v_account.password_hash) then
    return jsonb_build_object('ok', false, 'error', 'Current password is incorrect.');
  end if;

  update public.member_portal_accounts
     set password_hash = crypt(p_new_password, gen_salt('bf')),
         is_default_password = false,
         updated_at = now()
   where phone_normalized = v_phone;

  return jsonb_build_object('ok', true);
end;
$$;

-- 5. RPC: Admin Reset Member Portal Password back to default (last 4 digits)
create or replace function public.admin_reset_member_password(
  p_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_phone text;
begin
  if private.current_organiser_role() not in ('super_admin', 'organiser') then
    return jsonb_build_object('ok', false, 'error', 'Only Super Admins or Organisers can reset member passwords.');
  end if;

  v_phone := private.normalize_phone(p_phone);
  if length(v_phone) < 10 then
    return jsonb_build_object('ok', false, 'error', 'Invalid mobile number.');
  end if;

  delete from public.member_portal_accounts
   where phone_normalized = v_phone;

  return jsonb_build_object('ok', true, 'default_password', right(v_phone, 4));
end;
$$;

-- Explicit execute grants
revoke all on function public.member_portal_login(text, text) from public;
grant execute on function public.member_portal_login(text, text) to anon, authenticated;

revoke all on function public.member_portal_change_password(text, text, text) from public;
grant execute on function public.member_portal_change_password(text, text, text) to anon, authenticated;

revoke all on function public.admin_reset_member_password(text) from public, anon;
grant execute on function public.admin_reset_member_password(text) to authenticated;

-- 6. RPC: Update Member Portal settings (Super Admin & Organiser)
create or replace function public.update_member_portal_settings(
  p_qr_url text default null,
  p_upi_id text default null,
  p_whatsapp text default null,
  p_loan_rules text default null,
  p_screenshot_template text default null,
  p_loan_apply_template text default null,
  p_payee_name text default null,
  p_payment_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if private.current_organiser_role() not in ('super_admin', 'organiser') then
    return jsonb_build_object('ok', false, 'error', 'Only Super Admins or Organisers can update Member Portal settings.');
  end if;

  update public.organisation_settings
     set member_portal_qr_url = nullif(trim(coalesce(p_qr_url, '')), ''),
         member_portal_upi_id = nullif(trim(coalesce(p_upi_id, '')), ''),
         member_portal_whatsapp = nullif(trim(coalesce(p_whatsapp, '')), ''),
         member_portal_loan_rules = nullif(trim(coalesce(p_loan_rules, '')), ''),
         member_portal_screenshot_template = nullif(trim(coalesce(p_screenshot_template, '')), ''),
         member_portal_loan_apply_template = nullif(trim(coalesce(p_loan_apply_template, '')), ''),
         member_portal_payee_name = nullif(trim(coalesce(p_payee_name, '')), ''),
         member_portal_payment_note = nullif(trim(coalesce(p_payment_note, '')), ''),
         updated_at = now(),
         updated_by = private.current_organiser_id()
   where id = 1;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.update_member_portal_settings(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.update_member_portal_settings(text, text, text, text, text, text, text, text) to authenticated;

-- 7. RPC: Toggle Loan Management (Super Admin & Organiser)
create or replace function public.set_loan_management_enabled(
  p_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if private.current_organiser_role() not in ('super_admin', 'organiser') then
    return jsonb_build_object('ok', false, 'error', 'Only Super Admins or Organisers can toggle Loan Management.');
  end if;

  update public.organisation_settings
     set loan_management_enabled = coalesce(p_enabled, false),
         updated_at = now(),
         updated_by = private.current_organiser_id()
   where id = 1;

  return jsonb_build_object('ok', true, 'loan_management_enabled', coalesce(p_enabled, false));
end;
$$;

revoke all on function public.set_loan_management_enabled(boolean) from public, anon;
grant execute on function public.set_loan_management_enabled(boolean) to authenticated;

-- 7b. RPC: Toggle Previous Payment Adjustment System (Super Admin & Organiser)
create or replace function public.set_previous_payment_adjustment_enabled(
  p_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if private.current_organiser_role() not in ('super_admin', 'organiser') then
    return jsonb_build_object('ok', false, 'error', 'Only Super Admins or Organisers can toggle Previous Payment System.');
  end if;

  update public.organisation_settings
     set previous_payment_adjustment_enabled = coalesce(p_enabled, false),
         updated_at = now(),
         updated_by = private.current_organiser_id()
   where id = 1;

  return jsonb_build_object('ok', true, 'previous_payment_adjustment_enabled', coalesce(p_enabled, false));
end;
$$;

revoke all on function public.set_previous_payment_adjustment_enabled(boolean) from public, anon;
grant execute on function public.set_previous_payment_adjustment_enabled(boolean) to authenticated;

-- 8. Allow Organisers & Super Admins to delete loans and loan payments
drop policy if exists "Super admins can delete loans" on public.member_loans;
drop policy if exists "Organisers and admins can delete loans" on public.member_loans;
create policy "Organisers and admins can delete loans"
  on public.member_loans for delete
  to authenticated
  using (private.current_organiser_role() in ('super_admin', 'organiser'));

drop policy if exists "Super admins can delete loan payments" on public.loan_payments;
drop policy if exists "Organisers and admins can delete loan payments" on public.loan_payments;
create policy "Organisers and admins can delete loan payments"
  on public.loan_payments for delete
  to authenticated
  using (private.current_organiser_role() in ('super_admin', 'organiser'));

-- 9. Allow Organisers & Super Admins to upload/update QR code images in branding bucket
drop policy if exists "Organisers upload qr branding" on storage.objects;
create policy "Organisers upload qr branding"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'branding'
    and name like 'qr-%'
    and private.current_organiser_role() in ('super_admin', 'organiser')
  );

drop policy if exists "Organisers update qr branding" on storage.objects;
create policy "Organisers update qr branding"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'branding'
    and name like 'qr-%'
    and private.current_organiser_role() in ('super_admin', 'organiser')
  )
  with check (
    bucket_id = 'branding'
    and name like 'qr-%'
    and private.current_organiser_role() in ('super_admin', 'organiser')
  );
