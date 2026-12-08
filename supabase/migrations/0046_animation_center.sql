-- =====================================================================================
-- 0046  Animation Center: site-wide animation defaults chosen by an administrator
-- One row. Anyone may READ the defaults through public_motion_settings() (the site needs them before sign-in);
-- only an administrator can change them, and every change is written to the audit log.
-- A visitor's own choice (stored in their browser) always wins over these defaults, and the device's
-- "reduce motion" setting always wins over everything.
-- =====================================================================================
create table public.site_motion (
  id boolean primary key default true check (id),
  animations boolean not null default true,
  intensity text not null default 'normal' check (intensity in ('subtle','normal','lively')),
  speed text not null default 'normal' check (speed in ('fast','normal','slow')),
  effects jsonb not null default '{"ecosystem":true,"reveals":true,"counters":true,"tilt":true,"ambient":true}'::jsonb check (pg_column_size(effects) < 1000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
insert into public.site_motion (id) values (true);
alter table public.site_motion enable row level security;
-- no policies on purpose: the table is reached only through the two functions below

create function public.public_motion_settings() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('animations', animations, 'intensity', intensity, 'speed', speed, 'effects', effects) from public.site_motion where id
$$;
revoke execute on function public.public_motion_settings() from public;
grant execute on function public.public_motion_settings() to anon, authenticated;

create function public.admin_set_motion_settings(p_animations boolean, p_intensity text, p_speed text, p_effects jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text; clean jsonb := '{}'::jsonb;
begin
  if not public.is_admin() then raise exception 'Only an administrator can change this.'; end if;
  if p_intensity not in ('subtle','normal','lively') then raise exception 'Intensity must be subtle, normal or lively.'; end if;
  if p_speed not in ('fast','normal','slow') then raise exception 'Speed must be fast, normal or slow.'; end if;
  foreach k in array array['ecosystem','reveals','counters','tilt','ambient'] loop
    clean := clean || jsonb_build_object(k, coalesce((p_effects ->> k)::boolean, true));
  end loop;
  update public.site_motion set animations = coalesce(p_animations, true), intensity = p_intensity, speed = p_speed, effects = clean, updated_at = now(), updated_by = auth.uid() where id;
  perform public._admin_log('motion.update', 'site', jsonb_build_object('animations', p_animations, 'intensity', p_intensity, 'speed', p_speed, 'effects', clean));
  return public.public_motion_settings();
end $$;
revoke execute on function public.admin_set_motion_settings(boolean, text, text, jsonb) from public, anon;
grant execute on function public.admin_set_motion_settings(boolean, text, text, jsonb) to authenticated;
select public._dbw_grant_all();
