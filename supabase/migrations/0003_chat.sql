-- Real-time chat. Direct (1:1) conversations are deliberately NOT supported: safeguarding policy
-- forbids unrestricted private messaging between adults and minors. Only group-style rooms and
-- support conversations (user <-> staff) exist.

create type public.conversation_kind as enum ('programme','learning_circle','event','session','announcement','support');
create type public.member_role as enum ('member','moderator','owner');

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind public.conversation_kind not null,
  title text not null check (char_length(title) between 2 and 120),
  programme_id uuid references public.programmes(id) on delete cascade,
  session_id uuid references public.live_sessions(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,
  archived boolean not null default false,
  pinned_message_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger conv_updated before update on public.conversations for each row execute function public.set_updated_at();

create table public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_role public.member_role not null default 'member',
  last_read_at timestamptz not null default now(),
  muted boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index cm_user_idx on public.conversation_members(user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  is_announcement boolean not null default false,
  reply_to uuid references public.messages(id) on delete set null,
  edited_at timestamptz,
  deleted_at timestamptz,
  hidden_by_moderator boolean not null default false,
  created_at timestamptz not null default now()
);
create index messages_conv_idx on public.messages(conversation_id, created_at desc);
alter table public.conversations add constraint conv_pinned_fk foreign key (pinned_message_id) references public.messages(id) on delete set null;

create table public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now(),
  -- Allow-list of safe types; executables and scripts are rejected at the database level too.
  constraint attachment_mime_ok check (mime_type in ('image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')),
  constraint attachment_ext_ok check (file_name !~* '\.(exe|bat|cmd|com|msi|sh|js|jar|scr|ps1|vbs|apk|dll|html?|svg)$')
);
create table public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  primary key (message_id, user_id, emoji)
);
create type public.report_status as enum ('open','reviewing','actioned','dismissed');
create table public.message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 500),
  status public.report_status not null default 'open',
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (message_id, reporter_id)
);
create table public.message_moderation_actions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references public.messages(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete cascade,
  target_user_id uuid references public.profiles(id) on delete set null,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  action text not null check (action in ('hide_message','restore_message','remove_member','restrict_user','unrestrict_user','dismiss_report')),
  reason text,
  created_at timestamptz not null default now()
);

-- ---------- helpers ----------
create or replace function public.is_conversation_member(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conversation_members where conversation_id = c and user_id = auth.uid())
$$;
create or replace function public.is_conversation_moderator(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() or exists (select 1 from public.conversation_members where conversation_id = c and user_id = auth.uid() and member_role in ('moderator','owner'))
$$;

create or replace function public.shares_conversation_with(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conversation_members a join public.conversation_members b on a.conversation_id = b.conversation_id
                 where a.user_id = auth.uid() and b.user_id = other)
$$;

-- Narrow, privacy-safe view of other members. Runs with owner rights, but each row is filtered by the
-- caller's relationship (self, staff, shared programme, or shared conversation). No sensitive columns.
create or replace view public.member_directory as
  select p.id, p.full_name, p.avatar_url, p.role
  from public.profiles p
  where p.status = 'active'
    and (p.id = auth.uid() or public.is_staff() or public.shares_programme_with(p.id) or public.shares_conversation_with(p.id));
revoke all on public.member_directory from public, anon;
grant select on public.member_directory to authenticated;

-- ---------- message guards: membership, restrictions, rate limit, edit window, announcements ----------
create or replace function public.guard_message_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare restricted boolean; recent int; conv public.conversations;
begin
  new.sender_id := auth.uid();
  select messaging_restricted into restricted from public.profiles where id = auth.uid() and status = 'active';
  if restricted is null then raise exception 'Account not active' using errcode = '42501'; end if;
  if restricted then raise exception 'Your messaging has been restricted' using errcode = '42501'; end if;
  if not public.is_conversation_member(new.conversation_id) then raise exception 'Not a member' using errcode = '42501'; end if;
  select * into conv from public.conversations where id = new.conversation_id;
  if conv.archived then raise exception 'This conversation is archived'; end if;
  if (conv.kind = 'announcement' or new.is_announcement) and not public.is_conversation_moderator(new.conversation_id) then
    raise exception 'Only moderators can post announcements' using errcode = '42501';
  end if;
  select count(*) into recent from public.messages where sender_id = auth.uid() and created_at > now() - interval '1 minute';
  if recent >= 20 then raise exception 'You are sending messages too quickly. Please wait a moment.' using errcode = 'P0001'; end if;
  -- Spam heuristic: identical message repeated 3 times within 5 minutes.
  if (select count(*) from public.messages where sender_id = auth.uid() and body = new.body and created_at > now() - interval '5 minutes') >= 3 then
    raise exception 'Repeated messages are blocked as spam' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger messages_guard_insert before insert on public.messages for each row execute function public.guard_message_insert();

create or replace function public.guard_message_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_conversation_moderator(old.conversation_id) and old.sender_id <> auth.uid() then
    -- Moderators may only change moderation visibility, never rewrite someone else's words.
    new.body := old.body; new.sender_id := old.sender_id; new.conversation_id := old.conversation_id;
    new.is_announcement := old.is_announcement; new.reply_to := old.reply_to; new.deleted_at := old.deleted_at;
    return new;
  end if;
  if old.sender_id <> auth.uid() then raise exception 'Not permitted' using errcode = '42501'; end if;
  new.sender_id := old.sender_id; new.conversation_id := old.conversation_id; new.hidden_by_moderator := old.hidden_by_moderator;
  new.is_announcement := old.is_announcement; new.reply_to := old.reply_to;
  if new.body is distinct from old.body then
    if old.deleted_at is not null then raise exception 'Cannot edit a deleted message'; end if;
    if now() - old.created_at > interval '15 minutes' then raise exception 'Messages can only be edited within 15 minutes'; end if;
    new.edited_at := now();
  end if;
  if new.deleted_at is not null and old.deleted_at is null then new.body := 'Message retracted'; end if;
  return new;
end $$;
create trigger messages_guard_update before update on public.messages for each row execute function public.guard_message_update();

-- Group membership follows programme membership automatically.
create or replace function public.sync_programme_chat_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.conversation_members(conversation_id, user_id, member_role)
    select c.id, new.user_id, case when new.member_role in ('coordinator','moderator','instructor') then 'moderator'::public.member_role else 'member' end
    from public.conversations c where c.programme_id = new.programme_id and c.kind in ('programme','announcement') and not c.archived
    on conflict do nothing;
  elsif tg_op = 'DELETE' then
    delete from public.conversation_members cm using public.conversations c
    where cm.conversation_id = c.id and c.programme_id = old.programme_id and cm.user_id = old.user_id and c.kind in ('programme','announcement');
  end if;
  return coalesce(new, old);
end $$;
create trigger programme_member_chat after insert or delete on public.programme_members for each row execute function public.sync_programme_chat_member();

-- New programme/announcement conversation: creator becomes owner and existing members join.
create or replace function public.on_conversation_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.conversation_members(conversation_id, user_id, member_role) values (new.id, new.created_by, 'owner') on conflict do nothing;
  if new.kind in ('programme','announcement') and new.programme_id is not null then
    insert into public.conversation_members(conversation_id, user_id, member_role)
    select new.id, user_id, case when member_role in ('coordinator','moderator','instructor') then 'moderator'::public.member_role else 'member' end
    from public.programme_members where programme_id = new.programme_id on conflict do nothing;
  end if;
  return new;
end $$;
create trigger conversation_created after insert on public.conversations for each row execute function public.on_conversation_created();

-- Support conversations: a user may open one for themselves; any staff member is added.
create or replace function public.open_support_conversation(t text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  insert into public.conversations(kind, title, created_by) values ('support', left(t, 120), auth.uid()) returning id into cid;
  insert into public.conversation_members(conversation_id, user_id, member_role)
    select cid, id, 'moderator' from public.profiles where role in ('admin','coordinator') and status = 'active' and id <> auth.uid() on conflict do nothing;
  return cid;
end $$;
grant execute on function public.open_support_conversation(text) to authenticated;

create or replace function public.mark_conversation_read(c uuid) returns void
language sql security definer set search_path = public as $$
  update public.conversation_members set last_read_at = now() where conversation_id = c and user_id = auth.uid()
$$;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- Moderator action: hide/restore message, logged.
create or replace function public.moderate_message(m uuid, act text, why text default null) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid; snd uuid;
begin
  select conversation_id, sender_id into cid, snd from public.messages where id = m;
  if cid is null or not public.is_conversation_moderator(cid) then raise exception 'Not permitted' using errcode = '42501'; end if;
  if act not in ('hide_message','restore_message') then raise exception 'Unknown action'; end if;
  update public.messages set hidden_by_moderator = (act = 'hide_message') where id = m;
  insert into public.message_moderation_actions(message_id, conversation_id, target_user_id, actor_id, action, reason) values (m, cid, snd, auth.uid(), act, why);
  update public.message_reports set status = 'actioned', reviewed_by = auth.uid() where message_id = m and status in ('open','reviewing');
end $$;
grant execute on function public.moderate_message(uuid, text, text) to authenticated;

-- Restricting an account is limited to admins (safeguarding review workflow).
create or replace function public.restrict_user_messaging(u uuid, restrict boolean, why text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  update public.profiles set messaging_restricted = restrict where id = u;
  insert into public.message_moderation_actions(target_user_id, actor_id, action, reason)
    values (u, auth.uid(), case when restrict then 'restrict_user' else 'unrestrict_user' end, why);
end $$;
grant execute on function public.restrict_user_messaging(uuid, boolean, text) to authenticated;

-- ---------- RLS ----------
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_attachments enable row level security;
alter table public.message_reactions enable row level security;
alter table public.message_reports enable row level security;
alter table public.message_moderation_actions enable row level security;

create policy conv_select on public.conversations for select to authenticated using (public.is_conversation_member(id) or public.is_admin());
create policy conv_insert on public.conversations for insert to authenticated
  with check (created_by = auth.uid() and kind <> 'support' and (public.is_admin() or (public.is_staff() and programme_id is not null and public.is_programme_manager(programme_id))));
create policy conv_update on public.conversations for update to authenticated using (public.is_conversation_moderator(id)) with check (public.is_conversation_moderator(id));

create policy cm_select on public.conversation_members for select to authenticated using (public.is_conversation_member(conversation_id) or public.is_admin());
create policy cm_update_self on public.conversation_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and member_role = (select member_role from public.conversation_members x where x.conversation_id = conversation_members.conversation_id and x.user_id = auth.uid()));
create policy cm_manage_insert on public.conversation_members for insert to authenticated with check (
  public.is_conversation_moderator(conversation_id)
  and exists (select 1 from public.conversations c where c.id = conversation_id and c.kind <> 'support'
              and (c.programme_id is null or exists (select 1 from public.programme_members pm where pm.programme_id = c.programme_id and pm.user_id = conversation_members.user_id))));
create policy cm_manage_delete on public.conversation_members for delete to authenticated using (public.is_conversation_moderator(conversation_id) or user_id = auth.uid());

create policy msg_select on public.messages for select to authenticated using (
  public.is_conversation_member(conversation_id) and (not hidden_by_moderator or public.is_conversation_moderator(conversation_id) or sender_id = auth.uid()));
create policy msg_insert on public.messages for insert to authenticated with check (sender_id = auth.uid());
create policy msg_update on public.messages for update to authenticated using (public.is_conversation_member(conversation_id) and (sender_id = auth.uid() or public.is_conversation_moderator(conversation_id)));

create policy att_select on public.message_attachments for select to authenticated using (exists (select 1 from public.messages m where m.id = message_id and public.is_conversation_member(m.conversation_id)));
create policy att_insert on public.message_attachments for insert to authenticated with check (exists (select 1 from public.messages m where m.id = message_id and m.sender_id = auth.uid()));
create policy react_select on public.message_reactions for select to authenticated using (exists (select 1 from public.messages m where m.id = message_id and public.is_conversation_member(m.conversation_id)));
create policy react_write on public.message_reactions for insert to authenticated with check (user_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id and public.is_conversation_member(m.conversation_id)));
create policy react_delete on public.message_reactions for delete to authenticated using (user_id = auth.uid());

create policy rep_insert on public.message_reports for insert to authenticated with check (reporter_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id and public.is_conversation_member(m.conversation_id)));
create policy rep_select on public.message_reports for select to authenticated using (reporter_id = auth.uid() or public.is_admin() or exists (select 1 from public.messages m where m.id = message_id and public.is_conversation_moderator(m.conversation_id)));
create policy rep_update on public.message_reports for update to authenticated using (public.is_admin());
create policy mod_select on public.message_moderation_actions for select to authenticated using (public.is_admin());

-- ---------- Storage: private attachments bucket, path = <conversation_id>/<uuid>-<name> ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-attachments', 'chat-attachments', false, 10485760,
  array['image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

create policy chat_att_read on storage.objects for select to authenticated
  using (bucket_id = 'chat-attachments' and public.is_conversation_member(((storage.foldername(name))[1])::uuid));
create policy chat_att_write on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-attachments' and public.is_conversation_member(((storage.foldername(name))[1])::uuid));

-- Realtime: broadcast only tables clients subscribe to. RLS still filters each subscriber's rows.
alter publication supabase_realtime add table public.messages, public.notifications, public.live_sessions, public.conversation_members;

grant select, insert, update, delete on all tables in schema public to authenticated;
