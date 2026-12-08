-- =====================================================================================
-- 0014  Donations and finance records
--
-- * Manual bank-transfer / wallet donations only. There is no payment gateway: a donor pays through their own bank, enters the
--   transaction number, and an administrator verifies that the money arrived. Only verified donations count.
-- * Donations are closed until an administrator writes the payment instructions and opens them.
-- * A verified donation can be added to a financial-assistance pool; the pool's budget grows by the amount actually received.
-- * Donors see only their own donations. The public sees nothing about donors.
-- =====================================================================================
create sequence public.donation_receipt_seq;
create table public.donation_settings (
  id boolean primary key default true check (id),
  is_open boolean not null default false,
  instructions text not null default '' check (char_length(instructions) <= 3000),
  thank_you text not null default 'Thank you for supporting young people through DAIRA.' check (char_length(thank_you) <= 500),
  currency text not null default 'PKR' check (currency ~ '^[A-Z]{3}$'),
  min_amount numeric(12,2) not null default 100 check (min_amount > 0),
  updated_at timestamptz not null default now()
);
insert into public.donation_settings(id) values (true);
create trigger donation_settings_updated before update on public.donation_settings for each row execute function public.set_updated_at();

create table public.donations (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid references public.profiles(id) on delete set null,
  donor_name text not null check (char_length(btrim(donor_name)) between 2 and 100),
  donor_email text not null check (donor_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(donor_email) <= 200),
  anonymous boolean not null default false,
  amount numeric(12,2) not null check (amount > 0 and amount <= 100000000),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  provider_ref text not null check (char_length(btrim(provider_ref)) between 3 and 100),
  message text check (char_length(message) <= 1000),
  status text not null default 'awaiting_verification' check (status in ('awaiting_verification','verified','rejected')),
  received_amount numeric(12,2) check (received_amount is null or received_amount > 0),
  pool_id uuid references public.dfap_pools(id) on delete set null,
  receipt_no text unique,
  reject_reason text check (char_length(reject_reason) <= 500),
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index donations_ref_uq on public.donations(lower(btrim(provider_ref))) where status in ('awaiting_verification','verified');
create index donations_status_idx on public.donations(status, created_at desc);

alter table public.donation_settings enable row level security;
alter table public.donations enable row level security;
create policy dset_read on public.donation_settings for select to anon, authenticated using (true);
create policy dset_write on public.donation_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy don_select on public.donations for select to authenticated using (user_id = auth.uid() or public.is_admin());
grant select on public.donation_settings to anon, authenticated;
grant update (is_open, instructions, thank_you, currency, min_amount) on public.donation_settings to authenticated;
grant select on public.donations to authenticated;

create or replace function public.submit_donation(p_name text, p_email text, p_amount numeric, p_anonymous boolean, p_ref text, p_message text default null, p_website text default null) returns text
language plpgsql security definer set search_path = public as $$
declare s public.donation_settings; ref text; h text; recent int; total int;
begin
  if coalesce(p_website, '') <> '' then return 'DN-RECEIVED'; end if;
  select * into s from public.donation_settings;
  if not s.is_open then raise exception 'Donations are not open yet. Please check back soon.'; end if;
  if p_amount is null or p_amount < s.min_amount then raise exception 'The smallest donation we can record is % %.', s.currency, s.min_amount; end if;
  h := 'd:' || md5(lower(btrim(coalesce(p_email, ''))));
  select count(*) into recent from public.contact_limits where key_hash = h and created_at > now() - interval '1 hour';
  select count(*) into total from public.contact_limits where key_hash like 'd:%' and created_at > now() - interval '1 hour';
  if recent >= 5 or total >= 200 then raise exception 'Too many submissions right now. Please try again later.'; end if;
  ref := 'DN-' || upper(substr(md5(gen_random_uuid()::text), 1, 8));
  begin
    insert into public.donations(reference, user_id, donor_name, donor_email, anonymous, amount, currency, provider_ref, message)
    values (ref, auth.uid(), p_name, btrim(p_email), coalesce(p_anonymous, false), p_amount, s.currency, btrim(p_ref), nullif(btrim(coalesce(p_message, '')), ''));
  exception
    when unique_violation then raise exception 'That transaction number has already been submitted.';
    when check_violation then raise exception 'Please check your name, email address, amount and transaction number.';
  end;
  insert into public.contact_limits(key_hash) values (h);
  perform public.notify_users(array(select id from public.profiles where role = 'admin' and status = 'active'), 'administration', 'Donation awaiting verification', ref, '/app/manage');
  return ref;
end $$;

create or replace function public.verify_donation(d uuid, approve boolean, received numeric default null, p_pool uuid default null, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare x public.donations;
begin
  if not public.is_admin() then raise exception 'Only an administrator can verify donations.'; end if;
  select * into x from public.donations where id = d for update;
  if not found or x.status <> 'awaiting_verification' then raise exception 'This donation is not waiting for verification.'; end if;
  if approve then
    if received is null or received <= 0 then raise exception 'Enter the amount that actually arrived.'; end if;
    if p_pool is not null then
      if not exists (select 1 from public.dfap_pools where id = p_pool and is_active and currency = x.currency) then raise exception 'Choose an active funding pool in the same currency.'; end if;
      update public.dfap_pools set total_amount = total_amount + received where id = p_pool;
    end if;
    update public.donations set status = 'verified', received_amount = received, pool_id = p_pool, verified_by = auth.uid(), verified_at = now(), receipt_no = 'DD-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.donation_receipt_seq')::text, 6, '0') where id = d;
    if x.user_id is not null then perform public.notify_users(array[x.user_id], 'administration', 'Thank you for your donation', x.reference, '/app/support'); end if;
  else
    if coalesce(char_length(btrim(p_reason)), 0) < 5 then raise exception 'Give a short reason.'; end if;
    update public.donations set status = 'rejected', reject_reason = p_reason, verified_by = auth.uid(), verified_at = now() where id = d;
  end if;
  perform public._dfap_audit('donation_' || case when approve then 'verified' else 'rejected' end, 'donations', d::text, jsonb_build_object('received', received, 'pool', p_pool));
end $$;

create or replace function public.finance_report() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not allowed.'; end if;
  return jsonb_build_object(
    'donations_by_month', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'currency', c, 'received', r, 'count', n) order by m, c) from (select to_char(date_trunc('month', verified_at), 'YYYY-MM') m, currency c, sum(received_amount) r, count(*) n from public.donations where status = 'verified' group by 1, 2) z), '[]'),
    'donations_by_pool', coalesce((select jsonb_agg(jsonb_build_object('pool', coalesce(p.name, 'Not assigned to a pool'), 'currency', d.currency, 'received', d.r, 'count', d.n)) from (select pool_id, currency, sum(received_amount) r, count(*) n from public.donations where status = 'verified' group by 1, 2) d left join public.dfap_pools p on p.id = d.pool_id), '[]'),
    'donations_by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.donations group by status) z), '{}'),
    'membership_revenue_by_month', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'currency', c, 'received', r, 'count', n) order by m, c) from (select to_char(date_trunc('month', verified_at), 'YYYY-MM') m, currency c, sum(received_amount) r, count(*) n from public.payments where status = 'verified' group by 1, 2) z), '[]'),
    'refunds_total', coalesce((select sum(amount) from public.refunds), 0),
    'pool_spend', coalesce((select sum(expenditure) from public.dfap_allocations), 0));
end $$;

-- ---------- Function lockdown (mandatory; repeats every earlier internal-function revoke) ----------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.notify_users(uuid[], public.notification_category, text, text, text) from authenticated;
revoke execute on function public.send_session_reminders() from authenticated;
revoke execute on function public.notify_event_published() from authenticated;
revoke execute on function public._book_set(uuid, public.booking_status, text) from authenticated;
revoke execute on function public._slot_ok(uuid, int, timestamptz, uuid) from authenticated;
revoke execute on function public.expire_unpaid_bookings() from authenticated;
revoke execute on function public.guard_mentor_profile() from authenticated;
revoke execute on function public.guard_credential() from authenticated;
revoke execute on function public.guard_goal() from authenticated;
revoke execute on function public._mark_lesson(uuid, uuid) from authenticated;
revoke execute on function public.guard_course() from authenticated;
revoke execute on function public.course_creator_is_instructor() from authenticated;
revoke execute on function public.log_lesson_revision() from authenticated;
revoke execute on function public.guard_discussion() from authenticated;
revoke execute on function public.guard_price_change() from authenticated;
revoke execute on function public._current_membership(uuid) from authenticated;
revoke execute on function public._plan_snapshot(uuid, uuid, numeric, numeric, numeric, text) from authenticated;
revoke execute on function public._quote(uuid, uuid) from authenticated;
revoke execute on function public._feature_state(uuid, text) from authenticated;
revoke execute on function public._activate(uuid, uuid, uuid, public.membership_source, uuid, uuid, text, jsonb) from authenticated;
revoke execute on function public._settle_payment(uuid, numeric, uuid) from authenticated;
revoke execute on function public.apply_verified_payment(text, text, text, numeric) from authenticated;
revoke execute on function public.expire_memberships() from authenticated;
revoke execute on function public.send_renewal_reminders() from authenticated;
revoke execute on function public._dfap_audit(text, text, text, jsonb) from authenticated;
revoke execute on function public._dfap_log(uuid, text, public.dfap_status, public.dfap_status, text, boolean) from authenticated;
revoke execute on function public.dfap_audit_change() from authenticated;
revoke execute on function public.dfap_decisions_immutable() from authenticated;
revoke execute on function public._jn(jsonb, text) from authenticated;
revoke execute on function public._clamp01(numeric) from authenticated;
revoke execute on function public._dfap_score(uuid) from authenticated;
revoke execute on function public._dfap_assess(uuid) from authenticated;
revoke execute on function public._dfap_apply(uuid, text, uuid, int, uuid, text, text, uuid) from authenticated;
revoke execute on function public.expire_dfap() from authenticated;
revoke execute on function public.guard_blog_post() from authenticated;
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;
grant execute on function public.submit_contact(text, text, text, text, text) to anon;
grant execute on function public.submit_donation(text, text, numeric, boolean, text, text, text) to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
    grant execute on function public.expire_dfap() to service_role;
  end if;
end $$;
