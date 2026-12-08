-- =====================================================================================
-- 0010  Subscriptions, entitlements and manual payments
--
-- * Everything (plans, durations, prices, promotions, features, limits) is data, edited by an administrator.
-- * A membership stores a SNAPSHOT of what was bought. Changing a plan later never changes an existing membership.
-- * Paid memberships are activated only by a verified payment (an admin confirming a bank transfer, or a
--   server-side call by service_role after a gateway has been verified) or by an explicit complimentary/sponsored grant.
-- * No gateway (JazzCash, Easypaisa, cards) is implemented here. Their rows exist, disabled, so they can be added later
--   without restructuring. No recurring billing exists.
-- * Expiry never deletes anything the member saved.
-- =====================================================================================
create type public.membership_status as enum ('active','expired','cancelled','refunded','superseded');
create type public.membership_source as enum ('purchase','complimentary','sponsored');
create type public.pay_status as enum ('awaiting_payment','awaiting_verification','verified','failed','cancelled','refunded');
create type public.limit_period as enum ('month','membership_year','membership','lifetime');
create type public.feature_kind as enum ('boolean','usage','capacity');

-- ---------- catalogue ----------
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  name text not null check (char_length(name) between 2 and 60),
  tagline text check (char_length(tagline) <= 200),
  description text check (char_length(description) <= 2000),
  rank int not null default 0 check (rank >= 0),      -- higher = better tier; used for upgrade / downgrade rules
  is_free boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create unique index plans_one_free on public.plans(is_free) where is_free;

create table public.plan_durations (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete restrict,
  label text not null check (char_length(label) between 2 and 60),
  kind text not null check (kind in ('permanent','days','months','years')),
  quantity int check (quantity is null or quantity > 0),
  is_enabled boolean not null default true,
  renewal_allowed boolean not null default true,
  is_introductory boolean not null default false,
  expiry_behavior text not null default 'revert_to_free' check (expiry_behavior in ('revert_to_free')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  check ((kind = 'permanent' and quantity is null) or (kind <> 'permanent' and quantity is not null))
);
create index plan_durations_plan_idx on public.plan_durations(plan_id);

create table public.plan_prices (
  duration_id uuid primary key references public.plan_durations(id) on delete restrict,
  amount numeric(12,2) not null check (amount >= 0),
  currency text not null default 'PKR' check (currency ~ '^[A-Z]{3}$'),
  renewal_amount numeric(12,2) check (renewal_amount is null or renewal_amount >= 0),
  one_time_fee numeric(12,2) not null default 0 check (one_time_fee >= 0),
  tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  promo_amount numeric(12,2) check (promo_amount is null or promo_amount >= 0),
  promo_label text check (char_length(promo_label) <= 80),
  promo_starts_at timestamptz,
  promo_ends_at timestamptz,
  purchasable boolean not null default true,
  updated_at timestamptz not null default now(),
  check (promo_ends_at is null or promo_starts_at is null or promo_ends_at > promo_starts_at)
);

create table public.features (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]{1,50}$'),
  name text not null check (char_length(name) between 2 and 100),
  description text check (char_length(description) <= 500),
  kind public.feature_kind not null default 'boolean',
  unit text check (char_length(unit) <= 40),
  sort_order int not null default 0,
  is_active boolean not null default true
);
create table public.plan_entitlements (
  plan_id uuid not null references public.plans(id) on delete cascade,
  feature_id uuid not null references public.features(id) on delete cascade,
  enabled boolean not null default true,
  limit_value int check (limit_value is null or limit_value >= 0),   -- null = unlimited (subject to fair_use_cap)
  period public.limit_period,                                        -- only meaningful for usage features
  fair_use_cap int check (fair_use_cap is null or fair_use_cap > 0), -- ceiling applied when limit_value is null
  note text check (char_length(note) <= 200),
  primary key (plan_id, feature_id)
);

create table public.payment_providers (
  code text primary key check (code ~ '^[a-z_]{2,30}$'),
  name text not null,
  kind text not null check (kind in ('manual','gateway')),
  is_implemented boolean not null default false,   -- true only when server-side code for it exists
  is_enabled boolean not null default false,
  instructions text not null default '' check (char_length(instructions) <= 3000),
  sort_order int not null default 0,
  check (not is_enabled or is_implemented)
);

create table public.subscription_settings (
  id boolean primary key default true check (id),
  reminder_days int[] not null default '{30,7,1,0}',
  tax_label text not null default 'Tax',
  fair_use_text text not null default 'Unlimited plans are subject to fair use to keep DAIRA reliable for everyone.',
  updated_at timestamptz not null default now()
);
insert into public.subscription_settings(id) values (true);

-- ---------- what people own ----------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid not null references public.profiles(id) on delete restrict,
  plan_id uuid not null references public.plans(id) on delete restrict,
  duration_id uuid not null references public.plan_durations(id) on delete restrict,
  provider text not null references public.payment_providers(code),
  status public.pay_status not null default 'awaiting_payment',
  currency text not null,
  subtotal numeric(12,2) not null check (subtotal >= 0),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  total numeric(12,2) not null check (total > 0),
  received_amount numeric(12,2),
  provider_ref text check (provider_ref is null or char_length(provider_ref) between 4 and 80),
  payer_note text check (char_length(payer_note) <= 500),
  failure_reason text,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  receipt_no text unique,
  intent jsonb not null,                        -- snapshot of the offer at checkout
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_user_idx on public.payments(user_id, created_at desc);
create index payments_status_idx on public.payments(status);
-- the same bank/wallet transaction number can back only one live payment (duplicate protection)
create unique index payments_provider_ref_uq on public.payments(provider, lower(provider_ref)) where provider_ref is not null and status in ('awaiting_verification','verified','refunded');
create trigger payments_updated before update on public.payments for each row execute function public.set_updated_at();
create sequence public.receipt_seq;

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.plans(id) on delete restrict,
  duration_id uuid references public.plan_durations(id) on delete restrict,
  status public.membership_status not null default 'active',
  source public.membership_source not null default 'purchase',
  is_renewal boolean not null default false,
  starts_at timestamptz not null default now(),
  expires_at timestamptz,                       -- null = permanent
  cancel_requested_at timestamptz,
  payment_id uuid references public.payments(id) on delete set null,
  granted_by uuid references public.profiles(id) on delete set null,
  note text check (char_length(note) <= 500),
  snapshot jsonb not null,                      -- plan, duration, price and every entitlement as bought
  created_at timestamptz not null default now(),
  check (expires_at is null or expires_at > starts_at)
);
create index memberships_user_idx on public.memberships(user_id, status);
create index memberships_expiry_idx on public.memberships(expires_at) where status = 'active';

create table public.membership_events (
  id bigint generated always as identity primary key,
  membership_id uuid references public.memberships(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  event text not null,
  detail jsonb,
  actor uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index membership_events_idx on public.membership_events(membership_id, created_at);
create table public.membership_reminders (
  membership_id uuid not null references public.memberships(id) on delete cascade,
  days_before int not null,
  sent_at timestamptz not null default now(),
  primary key (membership_id, days_before)
);
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  reason text not null check (char_length(reason) between 3 and 500),
  processed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  feature_key text not null,
  units int not null default 1 check (units > 0),
  ref text check (char_length(ref) <= 200),
  created_at timestamptz not null default now()
);
create index usage_events_idx on public.usage_events(user_id, feature_key, created_at);

-- ---------- row level security ----------
do $$ declare t text; begin
  foreach t in array array['plans','plan_durations','plan_prices','features','plan_entitlements','payment_providers','subscription_settings','payments','memberships','membership_events','membership_reminders','refunds','usage_events'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop; end $$;

create policy plans_select on public.plans for select to authenticated using (is_active or public.is_admin());
create policy plans_admin on public.plans for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy durations_select on public.plan_durations for select to authenticated using (public.is_admin() or (is_enabled and exists (select 1 from public.plans p where p.id = plan_id and p.is_active)));
create policy durations_admin on public.plan_durations for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy prices_select on public.plan_prices for select to authenticated using (public.is_admin() or exists (select 1 from public.plan_durations d where d.id = duration_id));
create policy prices_admin on public.plan_prices for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy features_select on public.features for select to authenticated using (is_active or public.is_admin());
create policy features_admin on public.features for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ent_select on public.plan_entitlements for select to authenticated using (public.is_admin() or exists (select 1 from public.plans p where p.id = plan_id and p.is_active));
create policy ent_admin on public.plan_entitlements for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy providers_select on public.payment_providers for select to authenticated using (is_enabled or public.is_admin());
create policy providers_admin on public.payment_providers for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy settings_select on public.subscription_settings for select to authenticated using (true);
create policy settings_admin on public.subscription_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy payments_select on public.payments for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy memberships_select on public.memberships for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy mevents_select on public.membership_events for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy reminders_select on public.membership_reminders for select to authenticated using (public.is_admin());
create policy refunds_select on public.refunds for select to authenticated using (public.is_admin() or exists (select 1 from public.payments p where p.id = payment_id and p.user_id = auth.uid()));
create policy usage_select on public.usage_events for select to authenticated using (user_id = auth.uid() or public.is_admin());

grant select on public.plans, public.plan_durations, public.plan_prices, public.features, public.plan_entitlements, public.payment_providers, public.subscription_settings,
  public.payments, public.memberships, public.membership_events, public.membership_reminders, public.refunds, public.usage_events to authenticated;
grant insert, update, delete on public.plans, public.plan_durations, public.plan_prices, public.features, public.plan_entitlements to authenticated;
grant update on public.payment_providers, public.subscription_settings to authenticated;

-- =====================================================================================
-- Helpers
-- =====================================================================================
create or replace function public.guard_price_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
create trigger plan_prices_touch before update on public.plan_prices for each row execute function public.guard_price_change();

create or replace function public._current_membership(u uuid) returns public.memberships
language sql stable security definer set search_path = public as $$
  select m.* from public.memberships m
  where m.user_id = u and m.status = 'active' and m.starts_at <= now() and (m.expires_at is null or m.expires_at > now())
  order by (m.snapshot #>> '{plan,rank}')::int desc, m.starts_at desc limit 1
$$;

create or replace function public._plan_snapshot(p uuid, d uuid, price_total numeric, price_subtotal numeric, tax numeric, cur text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare pl public.plans; du public.plan_durations; ents jsonb;
begin
  select * into pl from public.plans where id = p; select * into du from public.plan_durations where id = d;
  select coalesce(jsonb_object_agg(f.key, jsonb_build_object('name', f.name, 'kind', f.kind, 'enabled', e.enabled, 'limit', e.limit_value, 'period', e.period, 'fair_use_cap', e.fair_use_cap)), '{}')
    into ents from public.plan_entitlements e join public.features f on f.id = e.feature_id where e.plan_id = p;
  return jsonb_build_object('plan', jsonb_build_object('id', pl.id, 'code', pl.code, 'name', pl.name, 'rank', pl.rank),
    'duration', jsonb_build_object('id', du.id, 'label', du.label, 'kind', du.kind, 'quantity', du.quantity),
    'price', jsonb_build_object('currency', cur, 'subtotal', price_subtotal, 'tax', tax, 'total', price_total),
    'entitlements', ents);
end $$;

-- price a person would pay right now for a duration (promotion, renewal price and one-time fee applied)
create or replace function public._quote(u uuid, d uuid) returns table(currency text, subtotal numeric, tax numeric, total numeric, promo boolean, renewal boolean)
language plpgsql stable security definer set search_path = public as $$
declare pr public.plan_prices; du public.plan_durations; base numeric; is_promo boolean := false; is_renew boolean := false; fee numeric := 0; cur public.memberships;
begin
  select * into pr from public.plan_prices where duration_id = d; select * into du from public.plan_durations where id = d;
  if pr is null or du is null then return; end if;
  base := pr.amount;
  if pr.promo_amount is not null and (pr.promo_starts_at is null or pr.promo_starts_at <= now()) and (pr.promo_ends_at is null or pr.promo_ends_at > now()) then base := pr.promo_amount; is_promo := true; end if;
  cur := public._current_membership(u);
  if cur.id is not null and cur.plan_id = du.plan_id then
    is_renew := true;
    if pr.renewal_amount is not null and not is_promo then base := pr.renewal_amount; end if;
  end if;
  if not exists (select 1 from public.memberships m where m.user_id = u and m.plan_id = du.plan_id and m.source = 'purchase') then fee := pr.one_time_fee; end if;
  return query select pr.currency, base + fee, round((base + fee) * pr.tax_rate / 100, 2), base + fee + round((base + fee) * pr.tax_rate / 100, 2), is_promo, is_renew;
end $$;

-- current limits for one feature: from the membership snapshot, or the live Free plan when there is none
create or replace function public._feature_state(u uuid, k text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m public.memberships; e jsonb; fk public.feature_kind; en boolean; lim int; per public.limit_period; cap int; since timestamptz; used int := 0; eff int; plan_name text; mstart timestamptz;
begin
  m := public._current_membership(u);
  if m.id is not null then
    e := m.snapshot -> 'entitlements' -> k; plan_name := m.snapshot #>> '{plan,name}'; mstart := m.starts_at;
    if e is null then return jsonb_build_object('key', k, 'enabled', false, 'plan', plan_name); end if;
    fk := (e ->> 'kind')::public.feature_kind; en := coalesce((e ->> 'enabled')::boolean, false);
    lim := nullif(e ->> 'limit', '')::int; per := nullif(e ->> 'period', '')::public.limit_period; cap := nullif(e ->> 'fair_use_cap', '')::int;
  else
    select f.kind, pe.enabled, pe.limit_value, pe.period, pe.fair_use_cap, p.name into fk, en, lim, per, cap, plan_name
    from public.plans p join public.plan_entitlements pe on pe.plan_id = p.id join public.features f on f.id = pe.feature_id and f.is_active
    where p.is_free and f.key = k;
    if fk is null then return jsonb_build_object('key', k, 'enabled', false, 'plan', (select name from public.plans where is_free)); end if;
  end if;
  if not en then return jsonb_build_object('key', k, 'kind', fk, 'enabled', false, 'plan', plan_name); end if;
  if fk = 'usage' then
    since := case per when 'month' then date_trunc('month', now())
      when 'membership_year' then case when mstart is null then date_trunc('year', now()) else mstart + make_interval(years => greatest(0, floor(extract(epoch from (now() - mstart)) / 31557600)::int)) end
      when 'membership' then coalesce(mstart, '-infinity') else '-infinity' end;
    select coalesce(sum(units), 0)::int into used from public.usage_events where user_id = u and feature_key = k and created_at >= since;
  end if;
  eff := coalesce(lim, cap);
  return jsonb_build_object('key', k, 'kind', fk, 'enabled', true, 'limit', lim, 'fair_use_cap', cap, 'period', per, 'used', used, 'plan', plan_name,
    'unlimited', eff is null, 'fair_use', lim is null and cap is not null,
    'remaining', case when eff is null then null else greatest(0, eff - used) end);
end $$;

-- =====================================================================================
-- Entitlement API (used by every feature that is limited by membership)
-- =====================================================================================
create or replace function public.feature_status(k text) returns jsonb
language sql stable security definer set search_path = public as $$ select public._feature_state(auth.uid(), k) $$;

create or replace function public.my_entitlements()
returns table(key text, name text, description text, kind public.feature_kind, unit text, state jsonb)
language sql stable security definer set search_path = public as $$
  select f.key, f.name, f.description, f.kind, f.unit, public._feature_state(auth.uid(), f.key) from public.features f where f.is_active order by f.sort_order, f.name
$$;

-- Records use of a counted feature, atomically. Raises when the plan does not include it or the limit is reached.
create or replace function public.consume_feature(k text, n int default 1, p_ref text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); s jsonb; eff int;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if n is null or n < 1 or n > 100 then raise exception 'Invalid amount.'; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text || ':' || k));
  s := public._feature_state(uid, k);
  if not coalesce((s ->> 'enabled')::boolean, false) then raise exception 'Your plan does not include this feature. You can upgrade on the Membership page.'; end if;
  if s ->> 'kind' <> 'usage' then raise exception 'This feature is not a counted feature.'; end if;
  eff := coalesce(nullif(s ->> 'limit', '')::int, nullif(s ->> 'fair_use_cap', '')::int);
  if eff is not null and (s ->> 'used')::int + n > eff then
    raise exception '%', case when (s ->> 'fair_use')::boolean then 'You have reached the fair-use limit for this period.' else 'You have used all of your allowance for this period. Upgrade your plan for more.' end;
  end if;
  insert into public.usage_events(user_id, feature_key, units, ref) values (uid, k, n, left(p_ref, 200));
  return public._feature_state(uid, k);
end $$;

create or replace function public.my_membership() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); m public.memberships; nxt public.memberships; fp public.plans;
begin
  m := public._current_membership(uid);
  select * into nxt from public.memberships where user_id = uid and status = 'active' and starts_at > now() order by starts_at limit 1;
  select * into fp from public.plans where is_free;
  if m.id is null then
    return jsonb_build_object('free', true, 'plan_name', fp.name, 'plan_code', fp.code, 'rank', fp.rank, 'queued_until', nxt.expires_at);
  end if;
  return jsonb_build_object('free', false, 'id', m.id, 'plan_name', m.snapshot #>> '{plan,name}', 'plan_code', m.snapshot #>> '{plan,code}', 'rank', (m.snapshot #>> '{plan,rank}')::int,
    'duration_label', m.snapshot #>> '{duration,label}', 'source', m.source, 'starts_at', m.starts_at, 'expires_at', m.expires_at, 'cancel_requested_at', m.cancel_requested_at,
    'queued_until', nxt.expires_at, 'queued_plan', nxt.snapshot #>> '{plan,name}');
end $$;

-- what a member can buy right now, with the real price they would pay
create or replace function public.purchase_options()
returns table(plan_id uuid, plan_code text, plan_name text, tagline text, rank int, duration_id uuid, duration_label text, kind text, quantity int, currency text, subtotal numeric, tax numeric, total numeric, list_price numeric, promo boolean, promo_label text, renewal boolean, renewal_allowed boolean, blocked_reason text)
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); cur public.memberships; cur_rank int;
begin
  cur := public._current_membership(uid); cur_rank := coalesce((cur.snapshot #>> '{plan,rank}')::int, 0);
  return query
    select p.id, p.code, p.name, p.tagline, p.rank, d.id, d.label, d.kind, d.quantity, q.currency, q.subtotal, q.tax, q.total, pr.amount, q.promo,
      case when q.promo then pr.promo_label end, q.renewal, d.renewal_allowed,
      case when p.rank < cur_rank then 'You already have a higher plan. You can switch when it ends.'
           when q.renewal and not d.renewal_allowed then 'This option cannot be renewed.' end
    from public.plans p join public.plan_durations d on d.plan_id = p.id and d.is_enabled join public.plan_prices pr on pr.duration_id = d.id and pr.purchasable
    cross join lateral public._quote(uid, d.id) q
    where p.is_active and not p.is_free and q.total > 0 order by p.rank, d.sort_order, d.created_at;
end $$;

-- =====================================================================================
-- Activation (internal) and the lifecycle
-- =====================================================================================
create or replace function public._activate(u uuid, p uuid, d uuid, src public.membership_source, pay uuid, actor uuid, p_note text, snap jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare du public.plan_durations; pl public.plans; cur public.memberships; start_at timestamptz := now(); exp timestamptz; renew boolean := false; mid uuid;
begin
  select * into du from public.plan_durations where id = d; select * into pl from public.plans where id = p;
  if pl.is_free then raise exception 'The free plan is not a membership.'; end if;
  cur := public._current_membership(u);
  if cur.id is not null then
    if cur.plan_id = p then
      renew := true;
      if cur.expires_at is null then raise exception 'This membership is already permanent.'; end if;
      start_at := cur.expires_at;          -- the renewal begins when the current period ends: no days are lost
    elsif (cur.snapshot #>> '{plan,rank}')::int < pl.rank then
      update public.memberships set status = 'superseded', expires_at = now() where user_id = u and status = 'active' and starts_at <= now() and (expires_at is null or expires_at > now());
      insert into public.membership_events(membership_id, user_id, event, detail, actor) values (cur.id, u, 'superseded', jsonb_build_object('by_plan', pl.code), actor);
    else
      raise exception 'The member already has a higher plan.';
    end if;
  end if;
  exp := case du.kind when 'permanent' then null when 'days' then start_at + make_interval(days => du.quantity) when 'months' then start_at + make_interval(months => du.quantity) else start_at + make_interval(years => du.quantity) end;
  insert into public.memberships(user_id, plan_id, duration_id, source, is_renewal, starts_at, expires_at, payment_id, granted_by, note, snapshot)
  values (u, p, d, src, renew, start_at, exp, pay, actor, p_note, snap) returning id into mid;
  insert into public.membership_events(membership_id, user_id, event, detail, actor) values (mid, u, case when renew then 'renewed' else 'activated' end, jsonb_build_object('source', src, 'expires_at', exp), actor);
  perform public.notify_users(array[u], 'administration', pl.name || case when renew then ' membership renewed' else ' membership active' end,
    case when exp is null then 'Your membership does not expire.' else 'Valid until ' || to_char(exp, 'DD Mon YYYY') || '.' end, '/app/membership');
  return mid;
end $$;

create or replace function public.start_purchase(d uuid, prov text default 'bank_transfer') returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); du public.plan_durations; pl public.plans; pr public.payment_providers; q record; cur public.memberships; pid uuid; ex public.payments; ref text;
begin
  if not exists (select 1 from public.profiles where id = uid and status = 'active') then raise exception 'Sign in to buy a membership.'; end if;
  select * into du from public.plan_durations where id = d and is_enabled;
  if not found then raise exception 'This option is not available.'; end if;
  select * into pl from public.plans where id = du.plan_id and is_active and not is_free;
  if not found then raise exception 'This plan is not available.'; end if;
  if not exists (select 1 from public.plan_prices where duration_id = d and purchasable) then raise exception 'This option is not open for purchase.'; end if;
  select * into pr from public.payment_providers where code = prov and is_enabled and is_implemented;
  if not found then raise exception 'That payment method is not available.'; end if;
  if pr.kind = 'manual' and btrim(pr.instructions) = '' then raise exception 'Payment details have not been set up yet. Please try again later.'; end if;
  cur := public._current_membership(uid);
  if cur.id is not null and (cur.snapshot #>> '{plan,rank}')::int > pl.rank then raise exception 'You already have a higher plan. You can switch when it ends.'; end if;
  if cur.id is not null and cur.plan_id = pl.id and (cur.expires_at is null or not du.renewal_allowed) then raise exception 'This membership cannot be renewed now.'; end if;
  select * into q from public._quote(uid, d);
  if q.total is null or q.total <= 0 then raise exception 'This option has no price set.'; end if;
  select * into ex from public.payments where user_id = uid and duration_id = d and provider = prov and status in ('awaiting_payment','awaiting_verification') order by created_at desc limit 1;
  if found then return ex.id; end if;
  ref := 'DP-' || to_char(now(), 'YYMM') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
  insert into public.payments(reference, user_id, plan_id, duration_id, provider, currency, subtotal, tax_amount, total, intent)
  values (ref, uid, pl.id, d, prov, q.currency, q.subtotal, q.tax, q.total, public._plan_snapshot(pl.id, d, q.total, q.subtotal, q.tax, q.currency) || jsonb_build_object('promo', q.promo, 'renewal', q.renewal))
  returning id into pid;
  return pid;
end $$;

create or replace function public.cancel_payment(pay uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.payments set status = 'cancelled' where id = pay and user_id = auth.uid() and status = 'awaiting_payment';
  if not found then raise exception 'Only an unpaid order can be cancelled.'; end if;
end $$;

create or replace function public.submit_payment_proof(pay uuid, p_ref text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p public.payments;
begin
  select * into p from public.payments where id = pay and user_id = auth.uid() for update;
  if not found then raise exception 'Order not found.'; end if;
  if p.status not in ('awaiting_payment','failed') then raise exception 'This order can no longer be changed.'; end if;
  if coalesce(char_length(btrim(p_ref)), 0) < 4 then raise exception 'Enter the transaction or reference number from your payment.'; end if;
  begin
    update public.payments set provider_ref = btrim(p_ref), payer_note = left(p_note, 500), status = 'awaiting_verification', failure_reason = null where id = pay;
  exception when unique_violation then raise exception 'That transaction number has already been submitted. Check it, or contact DAIRA.'; end;
  perform public.notify_users(array(select id from public.profiles where role = 'admin' and status = 'active'), 'administration', 'Payment to verify', p.reference, '/app/manage');
end $$;

-- shared by the admin button and by the server-side gateway path
create or replace function public._settle_payment(pay uuid, received numeric, verifier uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare p public.payments; mid uuid; rc text;
begin
  select * into p from public.payments where id = pay for update;
  if not found then raise exception 'Payment not found.'; end if;
  if p.status = 'verified' then return (select id from public.memberships where payment_id = pay limit 1); end if;
  if p.status not in ('awaiting_verification','awaiting_payment') then raise exception 'This payment cannot be verified (status: %).', p.status; end if;
  if received is null or received < p.total then raise exception 'The amount received (%) is less than the price (%).', coalesce(received::text, 'none'), p.total; end if;
  rc := 'DR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.receipt_seq')::text, 6, '0');
  update public.payments set status = 'verified', received_amount = received, verified_by = verifier, verified_at = now(), receipt_no = rc where id = pay;
  mid := public._activate(p.user_id, p.plan_id, p.duration_id, 'purchase', pay, verifier, null, p.intent);
  return mid;
end $$;

create or replace function public.verify_payment(pay uuid, approve boolean, received numeric default null, reason text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare p public.payments;
begin
  if not public.is_admin() then raise exception 'Only administrators can verify payments.'; end if;
  select * into p from public.payments where id = pay;
  if not found then raise exception 'Payment not found.'; end if;
  if approve then return public._settle_payment(pay, received, auth.uid()); end if;
  if p.status <> 'awaiting_verification' then raise exception 'Only a submitted payment can be rejected.'; end if;
  if coalesce(char_length(btrim(reason)), 0) < 3 then raise exception 'Give the member a reason.'; end if;
  update public.payments set status = 'failed', failure_reason = left(reason, 500), verified_by = auth.uid(), verified_at = now() where id = pay;
  perform public.notify_users(array[p.user_id], 'administration', 'Payment not confirmed', left(reason, 140), '/app/membership');
  return null;
end $$;

-- Server-side entry for a verified gateway notification. Only service_role may call it, after the gateway's signature has been checked.
create or replace function public.apply_verified_payment(p_reference text, p_provider text, p_provider_ref text, p_received numeric) returns uuid
language plpgsql security definer set search_path = public as $$
declare p public.payments;
begin
  select * into p from public.payments where reference = p_reference and provider = p_provider for update;
  if not found then raise exception 'Unknown payment reference.'; end if;
  update public.payments set provider_ref = coalesce(provider_ref, p_provider_ref) where id = p.id;
  return public._settle_payment(p.id, p_received, null);
end $$;

create or replace function public.grant_membership(u uuid, p uuid, d uuid, src public.membership_source, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare du public.plan_durations; pr public.plan_prices;
begin
  if not public.is_admin() then raise exception 'Only administrators can grant memberships.'; end if;
  if coalesce(char_length(btrim(p_note)), 0) < 3 then raise exception 'Say why (and for sponsored, who is sponsoring).'; end if;
  select * into du from public.plan_durations where id = d and plan_id = p;
  if not found then raise exception 'That duration does not belong to the plan.'; end if;
  select * into pr from public.plan_prices where duration_id = d;
  return public._activate(u, p, d, src, null, auth.uid(), p_note,
    public._plan_snapshot(p, d, 0, 0, 0, coalesce(pr.currency, 'PKR')) || jsonb_build_object('list_price', pr.amount, 'granted', true));
end $$;

create or replace function public.extend_membership(m uuid, days int, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare x public.memberships;
begin
  if not public.is_admin() then raise exception 'Only administrators can extend memberships.'; end if;
  if days is null or days < 1 or days > 3650 then raise exception 'Days must be between 1 and 3650.'; end if;
  select * into x from public.memberships where id = m for update;
  if not found then raise exception 'Membership not found.'; end if;
  if x.expires_at is null then raise exception 'A permanent membership cannot be extended.'; end if;
  if x.status not in ('active','expired') then raise exception 'Only active or expired memberships can be extended.'; end if;
  update public.memberships set expires_at = expires_at + make_interval(days => days), status = case when expires_at + make_interval(days => days) > now() then 'active' else status end where id = m;
  insert into public.membership_events(membership_id, user_id, event, detail, actor) values (m, x.user_id, 'extended', jsonb_build_object('days', days, 'note', p_note), auth.uid());
  perform public.notify_users(array[x.user_id], 'administration', 'Membership extended', days || ' days added.', '/app/membership');
end $$;

create or replace function public.end_membership(m uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare x public.memberships;
begin
  if not public.is_admin() then raise exception 'Only administrators can end memberships.'; end if;
  select * into x from public.memberships where id = m for update;
  if not found or x.status <> 'active' then raise exception 'Only an active membership can be ended.'; end if;
  update public.memberships set status = 'cancelled', expires_at = least(coalesce(expires_at, now()), now() + interval '1 second') where id = m;
  insert into public.membership_events(membership_id, user_id, event, detail, actor) values (m, x.user_id, 'ended', jsonb_build_object('note', p_note), auth.uid());
end $$;

-- A member stops future renewal reminders; access continues until the paid period ends. Nothing bills automatically.
create or replace function public.cancel_membership(m uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x public.memberships;
begin
  select * into x from public.memberships where id = m and user_id = auth.uid() and status = 'active' for update;
  if not found then raise exception 'Membership not found.'; end if;
  update public.memberships set cancel_requested_at = coalesce(cancel_requested_at, now()) where id = m;
  insert into public.membership_events(membership_id, user_id, event, actor) values (m, x.user_id, 'cancel_requested', auth.uid());
end $$;

create or replace function public.refund_payment(pay uuid, amount numeric, reason text) returns void
language plpgsql security definer set search_path = public as $$
declare p public.payments; done numeric;
begin
  if not public.is_admin() then raise exception 'Only administrators can record refunds.'; end if;
  select * into p from public.payments where id = pay for update;
  if not found or p.status <> 'verified' then raise exception 'Only a verified payment can be refunded.'; end if;
  select coalesce(sum(r.amount), 0) into done from public.refunds r where r.payment_id = pay;
  if amount is null or amount <= 0 or amount + done > p.received_amount then raise exception 'Refund must be more than 0 and at most % in total.', p.received_amount; end if;
  insert into public.refunds(payment_id, amount, reason, processed_by) values (pay, amount, reason, auth.uid());
  if amount + done >= p.received_amount then
    update public.payments set status = 'refunded' where id = pay;
    update public.memberships set status = 'refunded', expires_at = least(coalesce(expires_at, now()), now() + interval '1 second') where payment_id = pay and status = 'active';
    insert into public.membership_events(membership_id, user_id, event, detail, actor) select id, user_id, 'refunded', jsonb_build_object('payment', pay), auth.uid() from public.memberships where payment_id = pay;
  end if;
  perform public.notify_users(array[p.user_id], 'administration', 'Refund recorded', p.reference, '/app/membership');
end $$;

create or replace function public.payment_receipt(pay uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.payments; nm text;
begin
  select * into p from public.payments where id = pay and (user_id = auth.uid() or public.is_admin());
  if not found or p.status not in ('verified','refunded') then raise exception 'No receipt is available for this payment.'; end if;
  select full_name into nm from public.profiles where id = p.user_id;
  return jsonb_build_object('receipt_no', p.receipt_no, 'reference', p.reference, 'name', nm, 'plan', p.intent #>> '{plan,name}', 'duration', p.intent #>> '{duration,label}',
    'currency', p.currency, 'subtotal', p.subtotal, 'tax', p.tax_amount, 'total', p.total, 'received', p.received_amount, 'paid_on', p.verified_at, 'method', p.provider, 'provider_ref', p.provider_ref,
    'refunded', (select coalesce(sum(amount), 0) from public.refunds where payment_id = p.id));
end $$;

-- =====================================================================================
-- Scheduled jobs and the dashboard
-- =====================================================================================
create or replace function public.expire_memberships() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record; rd int[];
begin
  select reminder_days into rd from public.subscription_settings;
  for r in select * from public.memberships where status = 'active' and expires_at is not null and expires_at <= now() loop
    update public.memberships set status = 'expired' where id = r.id;
    insert into public.membership_events(membership_id, user_id, event) values (r.id, r.user_id, 'expired');
    n := n + 1;
    if 0 = any (rd) and not exists (select 1 from public.memberships x where x.user_id = r.user_id and x.status = 'active' and (x.expires_at is null or x.expires_at > now())) then
      perform public.notify_users(array[r.user_id], 'administration', 'Your membership has ended', 'Everything you saved is still here. Renew any time to get your plan back.', '/app/membership');
    end if;
  end loop;
  return n;
end $$;

create or replace function public.send_renewal_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record; d int; left_days int; days int[];
begin
  select reminder_days into days from public.subscription_settings;
  for r in select * from public.memberships m where m.status = 'active' and m.expires_at is not null and m.expires_at > now() and m.cancel_requested_at is null
    and not exists (select 1 from public.memberships x where x.user_id = m.user_id and x.status = 'active' and x.starts_at >= m.expires_at) loop
    left_days := ceil(extract(epoch from (r.expires_at - now())) / 86400)::int;
    select min(x) into d from unnest(days) x where x > 0 and x >= left_days;
    if d is not null and not exists (select 1 from public.membership_reminders where membership_id = r.id and days_before = d) then
      insert into public.membership_reminders(membership_id, days_before) values (r.id, d);
      perform public.notify_users(array[r.user_id], 'administration', (r.snapshot #>> '{plan,name}') || ' expires in ' || left_days || case when left_days = 1 then ' day' else ' days' end, 'Renew before it ends to keep your benefits.', '/app/membership');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function public.subscription_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare students int; paying int; buyers int; again int; res jsonb;
begin
  if not public.is_admin() then raise exception 'Not allowed.'; end if;
  select count(*) into students from public.profiles where role = 'student';
  select count(distinct user_id) into paying from public.memberships where status = 'active' and starts_at <= now() and (expires_at is null or expires_at > now());
  select count(distinct user_id) into buyers from public.memberships where source = 'purchase';
  select count(*) into again from (select user_id from public.memberships where source = 'purchase' group by user_id having count(*) >= 2) x;
  res := jsonb_build_object('students', students, 'active', paying, 'free', greatest(0, students - paying),
    'by_plan', coalesce((select jsonb_object_agg(code, n) from (select p.code, count(distinct m.user_id) n from public.plans p left join public.memberships m on m.plan_id = p.id and m.status = 'active' and m.starts_at <= now() and (m.expires_at is null or m.expires_at > now()) where not p.is_free group by p.code) z), '{}'),
    'expired', (select count(*) from public.memberships where status = 'expired'),
    'pending_payments', (select count(*) from public.payments where status = 'awaiting_verification'),
    'unpaid_orders', (select count(*) from public.payments where status = 'awaiting_payment'),
    'successful', (select count(*) from public.payments where status in ('verified','refunded')),
    'failed', (select count(*) from public.payments where status = 'failed'),
    'revenue', coalesce((select sum(received_amount) from public.payments where status in ('verified','refunded')), 0) - coalesce((select sum(amount) from public.refunds), 0),
    'refunded', coalesce((select sum(amount) from public.refunds), 0),
    'revenue_by_plan', coalesce((select jsonb_object_agg(code, v) from (select p.code, coalesce(sum(pay.received_amount), 0) - coalesce(sum((select coalesce(sum(r.amount), 0) from public.refunds r where r.payment_id = pay.id)), 0) v
        from public.plans p left join public.payments pay on pay.plan_id = p.id and pay.status in ('verified','refunded') where not p.is_free group by p.code) z), '{}'),
    'conversion_pct', case when students = 0 then null else round(buyers * 100.0 / students, 1) end,
    'bought_again_pct', case when buyers = 0 then null else round(again * 100.0 / buyers, 1) end);
  return res;
end $$;

-- ---------- seed: the launch configuration (all of it editable by an administrator) ----------
do $$
declare free_id uuid; ex_id uuid; pl_id uuid; pr_id uuid; d uuid; f record; pid uuid; i int;
begin
  insert into public.plans(code, name, tagline, rank, is_free, sort_order) values
    ('free', 'DAIRA Free', 'Start exploring', 0, true, 0), ('explorer', 'DAIRA Explorer', 'Go deeper on universities and scholarships', 1, false, 1),
    ('plus', 'DAIRA Plus', 'Plan your applications with confidence', 2, false, 2), ('premium', 'DAIRA Premium', 'Guided help from mentors', 3, false, 3);
  insert into public.plan_durations(plan_id, label, kind, quantity, sort_order) select id, 'Permanent', 'permanent', null, 0 from public.plans where code = 'free';
  insert into public.plan_durations(plan_id, label, kind, quantity, sort_order) select id, '12 months', 'months', 12, 0 from public.plans where code <> 'free';
  insert into public.plan_prices(duration_id, amount, currency)
    select d2.id, case p.code when 'explorer' then 299 when 'plus' then 699 else 1499 end, 'PKR' from public.plan_durations d2 join public.plans p on p.id = d2.plan_id where p.code <> 'free';
  insert into public.payment_providers(code, name, kind, is_implemented, is_enabled, sort_order) values
    ('bank_transfer', 'Bank transfer', 'manual', true, true, 0), ('jazzcash', 'JazzCash', 'gateway', false, false, 1),
    ('easypaisa', 'Easypaisa', 'gateway', false, false, 2), ('card', 'Debit / credit card', 'gateway', false, false, 3);

  insert into public.features(key, name, description, kind, unit, sort_order) values
    ('basic_university_info', 'Basic university information', null, 'boolean', null, 1),
    ('scholarship_discovery', 'Basic scholarship discovery', null, 'boolean', null, 2),
    ('general_admission_resources', 'General admission resources', null, 'boolean', null, 3),
    ('application_tracking', 'Basic application tracking', null, 'boolean', null, 4),
    ('community_access', 'Community access', null, 'boolean', null, 5),
    ('university_matcher', 'University matching', 'Runs of the university matcher', 'usage', 'matches', 6),
    ('saved_universities', 'Saved universities', 'How many universities you can keep saved', 'capacity', 'universities', 7),
    ('university_compare', 'Compare universities', 'How many universities you can compare side by side', 'capacity', 'universities', 8),
    ('detailed_university_profiles', 'Detailed university profiles', null, 'boolean', null, 9),
    ('advanced_scholarship_info', 'Advanced scholarship information', null, 'boolean', null, 10),
    ('admission_recommendations', 'Personalised admission recommendations', null, 'boolean', null, 11),
    ('premium_admission_guides', 'Premium admission guides', null, 'boolean', null, 12),
    ('advanced_university_matching', 'Advanced university matching', null, 'boolean', null, 13),
    ('advanced_scholarship_matching', 'Advanced scholarship matching', null, 'boolean', null, 14),
    ('application_roadmaps', 'Personalised application roadmaps', null, 'boolean', null, 15),
    ('deadline_tracking', 'Admission deadline tracking', null, 'boolean', null, 16),
    ('group_mentoring', 'Group mentoring session', 'Included group sessions', 'usage', 'sessions', 17),
    ('individual_mentoring', 'Individual 30-minute mentoring', 'Included one-to-one sessions', 'usage', 'sessions', 18),
    ('university_strategy', 'Personalised university selection strategy', null, 'boolean', null, 19),
    ('scholarship_roadmap', 'Scholarship application roadmap', null, 'boolean', null, 20),
    ('profile_review', 'Application profile review', null, 'boolean', null, 21),
    ('priority_mentor_booking', 'Priority mentor booking', null, 'boolean', null, 22),
    ('progress_tracking', 'Personalised progress tracking', null, 'boolean', null, 23);

  -- tier at which each boolean feature starts: 0 free, 1 explorer, 2 plus, 3 premium
  for f in select * from (values ('basic_university_info',0),('scholarship_discovery',0),('general_admission_resources',0),('application_tracking',0),('community_access',0),
      ('detailed_university_profiles',1),('advanced_scholarship_info',1),('admission_recommendations',1),('premium_admission_guides',1),
      ('advanced_university_matching',2),('advanced_scholarship_matching',2),('application_roadmaps',2),('deadline_tracking',2),
      ('university_strategy',3),('scholarship_roadmap',3),('profile_review',3),('priority_mentor_booking',3),('progress_tracking',3)) v(k, tier) loop
    insert into public.plan_entitlements(plan_id, feature_id, enabled)
      select p.id, (select id from public.features where key = f.k), p.rank >= f.tier from public.plans p;
  end loop;
  -- counted and capacity features:  plan -> (enabled, limit, period, fair-use cap)
  insert into public.plan_entitlements(plan_id, feature_id, enabled, limit_value, period, fair_use_cap, note)
  select p.id, (select id from public.features where key = v.k), v.en, v.lim, v.per::public.limit_period, v.cap, v.note
  from (values
    ('free','university_matcher',true,3,'month',null::int,null),('explorer','university_matcher',true,20,'month',null,null),
    ('plus','university_matcher',true,null,'month',300,'Unlimited, subject to fair use'),('premium','university_matcher',true,null,'month',300,'Unlimited, subject to fair use'),
    ('free','saved_universities',true,3,null,null,null),('explorer','saved_universities',true,15,null,null,null),('plus','saved_universities',true,null,null,null,'Unlimited'),('premium','saved_universities',true,null,null,null,'Unlimited'),
    ('free','university_compare',false,null,null,null,null),('explorer','university_compare',true,3,null,null,null),('plus','university_compare',true,10,null,null,null),('premium','university_compare',true,10,null,null,null),
    ('free','group_mentoring',false,null,null,null,null),('explorer','group_mentoring',false,null,null,null,null),('plus','group_mentoring',true,1,'membership_year',null,null),('premium','group_mentoring',true,1,'membership_year',null,'Adjustable by an administrator'),
    ('free','individual_mentoring',false,null,null,null,'Paid separately'),('explorer','individual_mentoring',false,null,null,null,'Paid separately'),('plus','individual_mentoring',false,null,null,null,'Paid separately'),('premium','individual_mentoring',true,2,'membership_year',null,null)
  ) v(pc, k, en, lim, per, cap, note) join public.plans p on p.code = v.pc;
end $$;

-- ---------- scheduled jobs (pg_cron, if available) ----------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('daira-expire-memberships', '5 * * * *', 'select public.expire_memberships()');
    perform cron.schedule('daira-renewal-reminders', '20 6 * * *', 'select public.send_renewal_reminders()');
  else
    raise notice 'pg_cron is not available: schedule  select public.expire_memberships()  hourly and  select public.send_renewal_reminders()  daily yourself.';
  end if;
exception when others then
  raise notice 'Could not schedule membership jobs automatically (%). Schedule public.expire_memberships() hourly and public.send_renewal_reminders() daily.', sqlerrm;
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
grant execute on function public.is_admin() to anon;
grant execute on function public.verify_certificate(text) to anon;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_verified_payment(text, text, text, numeric) to service_role;
    grant execute on function public.expire_memberships() to service_role;
    grant execute on function public.send_renewal_reminders() to service_role;
  end if;
end $$;
