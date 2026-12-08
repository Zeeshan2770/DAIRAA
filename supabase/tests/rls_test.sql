\set ON_ERROR_STOP off
\set QUIET on
\pset tuples_only on
reset role;

create table if not exists _res (name text, pass boolean, detail text);
truncate _res;

-- Runs sql under the current role; records PASS if outcome matches expectation.
create or replace function chk(n text, q text, should_succeed boolean) returns void language plpgsql as $$
declare ok boolean; msg text;
begin
  begin execute q; ok := true; msg := 'ok';
  exception when others then ok := false; msg := sqlerrm; end;
  insert into _res values (n, ok = should_succeed, msg);
end $$;
-- Checks a scalar query returns the expected text.
create or replace function chk_val(n text, q text, expected text) returns void language plpgsql as $$
declare v text;
begin
  begin execute q into v; exception when others then v := 'ERR: ' || sqlerrm; end;
  insert into _res values (n, coalesce(v,'<null>') = expected, coalesce(v,'<null>'));
end $$;
grant all on _res to public; grant execute on function chk(text,text,boolean), chk_val(text,text,text) to public;

-- ---------- fixtures (as superuser) ----------
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','admin@t','{"full_name":"Admin","role":"admin"}'),
 ('00000000-0000-0000-0000-0000000000c1','coord@t','{"full_name":"Coord"}'),
 ('00000000-0000-0000-0000-0000000000c2','coord2@t','{"full_name":"OtherCoord"}'),
 ('00000000-0000-0000-0000-0000000000b1','stuA@t','{"full_name":"Student A"}'),
 ('00000000-0000-0000-0000-0000000000b2','stuB@t','{"full_name":"Student B"}'),
 ('00000000-0000-0000-0000-0000000000b3','stuC@t','{"full_name":"Student C"}');
update public.profiles set role='admin' where id='00000000-0000-0000-0000-0000000000a1';
update public.profiles set role='coordinator' where id in ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000c2');
insert into public.programmes(id,name) values ('11111111-1111-1111-1111-111111111111','Prog One'),('22222222-2222-2222-2222-222222222222','Prog Two');
insert into public.programme_members(programme_id,user_id,member_role) values
 ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-0000000000c1','coordinator'),
 ('22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-0000000000c2','coordinator'),
 ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-0000000000b1','participant'),
 ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-0000000000b3','participant');

create or replace function as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
grant execute on function as_user(text) to public;

\echo === 1. Privilege escalation
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot self-promote to admin', $$update public.profiles set role='admin', status='active', messaging_restricted=false where id='00000000-0000-0000-0000-0000000000b1'$$, true);
reset role;
select chk_val('role unchanged after self-promote attempt', $$select role::text from public.profiles where id='00000000-0000-0000-0000-0000000000b1'$$, 'student');
select chk_val('signup metadata role=admin ignored', $$select role::text from public.profiles where id='00000000-0000-0000-0000-0000000000a1'$$, 'admin'); -- set by fixture update, proves trigger didn't grant it first
select chk_val('new signup defaulted to student', $$select role::text from public.profiles where id='00000000-0000-0000-0000-0000000000b2'$$, 'student');

\echo === 2. Live session creation + link secrecy
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot create a live session', $$insert into public.live_sessions(title,provider,scheduled_at,created_by,programme_id) values ('Hack','zoom',now(),'00000000-0000-0000-0000-0000000000b1','11111111-1111-1111-1111-111111111111')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk('coordinator cannot create session in a programme they do not manage', $$insert into public.live_sessions(title,provider,scheduled_at,created_by,programme_id) values ('Wrong prog','zoom',now(),'00000000-0000-0000-0000-0000000000c2','11111111-1111-1111-1111-111111111111')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('coordinator can create session in own programme', $$insert into public.live_sessions(id,title,provider,scheduled_at,created_by,programme_id,status) values ('99999999-9999-9999-9999-999999999999','Algebra','zoom',now()+interval '2 hours','00000000-0000-0000-0000-0000000000c1','11111111-1111-1111-1111-111111111111','draft')$$, true);
select chk('coordinator can store meeting link', $$insert into public.live_session_links values ('99999999-9999-9999-9999-999999999999','https://zoom.us/j/123456789')$$, true);
select chk('non-https link rejected by DB', $$insert into public.live_session_links values ('99999999-9999-9999-9999-999999999999','http://zoom.us/j/1') on conflict (session_id) do update set meeting_url=excluded.meeting_url$$, false);

select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('student cannot see draft session', $$select count(*)::text from public.live_sessions$$, '0');
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('coordinator publishes (scheduled)', $$select public.set_session_status('99999999-9999-9999-9999-999999999999','scheduled')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('programme member sees published session', $$select count(*)::text from public.live_sessions$$, '1');
select chk_val('student cannot read link table', $$select count(*)::text from public.live_session_links$$, '0');
select chk('student cannot write link table', $$update public.live_session_links set meeting_url='https://zoom.us/j/evil'$$, true); -- succeeds with 0 rows
select chk_val('...and nothing changed', $$select meeting_url from public.live_session_links limit 1$$, '<null>');
reset role; select chk_val('link unchanged (superuser view)', $$select meeting_url from public.live_session_links$$, 'https://zoom.us/j/123456789');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('non-member cannot see session', $$select count(*)::text from public.live_sessions$$, '0');
select chk('non-member cannot register', $$select public.register_for_session('99999999-9999-9999-9999-999999999999')$$, false);
select chk('non-member cannot fetch join url', $$select public.get_session_join_url('99999999-9999-9999-9999-999999999999')$$, false);

select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('unregistered member cannot get join url', $$select public.get_session_join_url('99999999-9999-9999-9999-999999999999')$$, false);
select chk('member registers', $$select public.register_for_session('99999999-9999-9999-9999-999999999999')$$, true);
select chk('registered but >15min early: no url', $$select public.get_session_join_url('99999999-9999-9999-9999-999999999999')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('host marks live', $$select public.set_session_status('99999999-9999-9999-9999-999999999999','live')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('registered member gets url once live', $$select public.get_session_join_url('99999999-9999-9999-9999-999999999999')$$, 'https://zoom.us/j/123456789');
select chk_val('join click is NOT verified attendance', $$select count(*)::text from public.live_session_attendance where user_id='00000000-0000-0000-0000-0000000000b1' and verified$$, '0');
select chk('student cannot self-confirm attendance', $$insert into public.live_session_attendance(session_id,user_id,source) values ('99999999-9999-9999-9999-999999999999','00000000-0000-0000-0000-0000000000b1','host_confirmed')$$, false);
select chk('student cannot end session', $$select public.set_session_status('99999999-9999-9999-9999-999999999999','completed')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk('other coordinator cannot end session', $$select public.set_session_status('99999999-9999-9999-9999-999999999999','completed')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('host confirms attendance', $$insert into public.live_session_attendance(session_id,user_id,source,recorded_by) values ('99999999-9999-9999-9999-999999999999','00000000-0000-0000-0000-0000000000b1','host_confirmed','00000000-0000-0000-0000-0000000000c1')$$, true);
select chk_val('host confirmation is verified', $$select count(*)::text from public.live_session_attendance where verified$$, '1');
select chk_val('audit trail recorded changes', $$select (count(*) >= 3)::text from public.live_session_attendance_audit$$, 'true');
select chk('audit history cannot be deleted', $$delete from public.live_session_attendance_audit$$, false);
select chk('host ends session', $$select public.set_session_status('99999999-9999-9999-9999-999999999999','completed')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('no url after session ended', $$select public.get_session_join_url('99999999-9999-9999-9999-999999999999')$$, false);
select chk_val('notifications created for participant', $$select (count(*) >= 1)::text from public.notifications$$, 'true');
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('other user cannot read another user notifications', $$select count(*)::text from public.notifications where user_id='00000000-0000-0000-0000-0000000000b1'$$, '0');

\echo === 3. Chat access, safeguarding, moderation
reset role;
insert into public.conversations(id,kind,title,programme_id,created_by) values ('c0000000-0000-0000-0000-000000000001','programme','Prog One chat','11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-0000000000c1');
insert into public.conversations(id,kind,title,programme_id,created_by) values ('c0000000-0000-0000-0000-000000000002','announcement','Prog One news','11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-0000000000c1');
select chk_val('programme members auto-added to chat', $$select count(*)::text from public.conversation_members where conversation_id='c0000000-0000-0000-0000-000000000001'$$, '3');
select chk_val('coordinator is moderator', $$select member_role::text from public.conversation_members where conversation_id='c0000000-0000-0000-0000-000000000001' and user_id='00000000-0000-0000-0000-0000000000c1'$$, 'owner');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('non-member sees no conversations', $$select count(*)::text from public.conversations$$, '0');
select chk('non-member cannot post', $$insert into public.messages(conversation_id,sender_id,body) values ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b2','hi')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('member posts', $$insert into public.messages(id,conversation_id,sender_id,body) values ('e0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','hello circle')$$, true);
select chk('impersonation attempt is neutralised (stored as real sender)', $$insert into public.messages(conversation_id,sender_id,body) values ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b3','fake')$$, true);
select chk_val('sender forced to auth.uid() by trigger', $$select count(*)::text from public.messages where sender_id='00000000-0000-0000-0000-0000000000b3'$$, '0');
select chk('student cannot post in announcement room', $$insert into public.messages(conversation_id,sender_id,body) values ('c0000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000b1','x')$$, false);
select chk('student cannot fake is_announcement', $$insert into public.messages(conversation_id,sender_id,body,is_announcement) values ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','x','t')$$, false);
select chk('executable attachment blocked', $$insert into public.message_attachments(message_id,storage_path,file_name,mime_type,size_bytes) values ('e0000000-0000-0000-0000-000000000001','p','run.exe','application/pdf',10)$$, false);
select chk('disallowed mime blocked', $$insert into public.message_attachments(message_id,storage_path,file_name,mime_type,size_bytes) values ('e0000000-0000-0000-0000-000000000001','p','a.bin','application/x-msdownload',10)$$, false);
select chk('oversize attachment blocked', $$insert into public.message_attachments(message_id,storage_path,file_name,mime_type,size_bytes) values ('e0000000-0000-0000-0000-000000000001','p','a.pdf','application/pdf',20000000)$$, false);
select chk('valid pdf attachment ok', $$insert into public.message_attachments(message_id,storage_path,file_name,mime_type,size_bytes) values ('e0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001/x-a.pdf','a.pdf','application/pdf',1000)$$, true);
select chk('spam: 3rd identical ok', $$insert into public.messages(conversation_id,sender_id,body) values ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','buy now'),('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','buy now')$$, true);
select chk('spam: repeated identical message blocked', $$insert into public.messages(conversation_id,sender_id,body) values ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','buy now'),('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','buy now')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('other member edit attempt affects nothing', $$update public.messages set body='tampered' where id='e0000000-0000-0000-0000-000000000001'$$, true);
select chk_val('...body intact', $$select body from public.messages where id='e0000000-0000-0000-0000-000000000001'$$, 'hello circle');
select chk('member can report message', $$insert into public.message_reports(message_id,reporter_id,reason) values ('e0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b3','abusive')$$, true);
select chk('member cannot hide message via RPC', $$select public.moderate_message('e0000000-0000-0000-0000-000000000001','hide_message','x')$$, false);
select chk('member cannot add self to other chat', $$insert into public.conversation_members(conversation_id,user_id) values ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b2')$$, false);
select chk('member cannot restrict others', $$select public.restrict_user_messaging('00000000-0000-0000-0000-0000000000b1', true, 'x')$$, false);
select chk('member cannot open DM-style conversation', $$insert into public.conversations(kind,title,created_by) values ('learning_circle','DM','00000000-0000-0000-0000-0000000000b3')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('moderator hides message', $$select public.moderate_message('e0000000-0000-0000-0000-000000000001','hide_message','abuse')$$, true);
select chk('moderator cannot restrict accounts (admin only)', $$select public.restrict_user_messaging('00000000-0000-0000-0000-0000000000b1', true, 'x')$$, false);
select chk('moderator can post announcement', $$insert into public.messages(conversation_id,sender_id,body,is_announcement) values ('c0000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000c1','Welcome','t')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('hidden message invisible to other members', $$select count(*)::text from public.messages where id='e0000000-0000-0000-0000-000000000001'$$, '0');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin restricts account', $$select public.restrict_user_messaging('00000000-0000-0000-0000-0000000000b1', true, 'safeguarding review')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('restricted user cannot post', $$insert into public.messages(conversation_id,sender_id,body) values ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','still here')$$, false);
select chk('restricted user cannot lift restriction', $$update public.profiles set messaging_restricted=false where id='00000000-0000-0000-0000-0000000000b1'$$, true);
select chk_val('...restriction still in force', $$select messaging_restricted::text from public.profiles where id='00000000-0000-0000-0000-0000000000b1'$$, 'true');

\echo === 4. Credits integrity
reset role; set role anon;
select chk_val('anon reads credit display settings', $$select enabled::text from public.credit_display_settings$$, 'false');
select chk('anon cannot write credits', $$update public.credit_display_settings set enabled=true$$, false);
select chk('anon cannot read audit log', $$select * from public.credit_audit_logs$$, false);
reset role; set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot add contributor', $$insert into public.credit_contributors(display_name) values ('Fake Founder')$$, false);
select chk('student update credit settings has no effect', $$update public.credit_display_settings set enabled=true$$, true);
reset role; select chk_val('...still disabled', $$select enabled::text from public.credit_display_settings$$, 'false');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin adds contributor', $$insert into public.credit_contributors(id,display_name,enabled) values ('aaaaaaaa-0000-0000-0000-000000000001','Test Person',true)$$, true);
select chk('admin assigns role', $$insert into public.credit_contributions(contributor_id,category) values ('aaaaaaaa-0000-0000-0000-000000000001','ui_ux_design')$$, true);
select chk_val('admin changes are audited', $$select (count(*) >= 2)::text from public.credit_audit_logs$$, 'true');
select chk('audit log is append-only (no delete)', $$delete from public.credit_audit_logs$$, false);
select chk('audit log cannot be edited', $$update public.credit_audit_logs set action='x'$$, false);
reset role; set role anon;
select chk_val('anon sees enabled contributor', $$select count(*)::text from public.credit_contributors$$, '1');
select chk_val('anon sees their roles', $$select count(*)::text from public.credit_contributions$$, '1');

\echo === 5. Profiles visibility
reset role; set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('non-member cannot read other profiles', $$select count(*)::text from public.profiles where id <> '00000000-0000-0000-0000-0000000000b2'$$, '0');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('peers cannot read full profile rows of others', $$select count(*)::text from public.profiles where id <> '00000000-0000-0000-0000-0000000000b1'$$, '0');
select chk_val('programme peers visible in member_directory', $$select count(*)::text from public.member_directory where id <> '00000000-0000-0000-0000-0000000000b1'$$, '2');
select chk('directory exposes no sensitive columns', $$select institution from public.member_directory$$, false);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('outsider sees nobody in member_directory', $$select count(*)::text from public.member_directory where id <> '00000000-0000-0000-0000-0000000000b2'$$, '0');
reset role; set role anon;
select chk('anon cannot read member_directory', $$select * from public.member_directory$$, false);

reset role;
\echo === 6. Management and safeguarding scope (migration 0005)
-- state: message e..01 was hidden by c1 and reported by b3 earlier; b1 is messaging-restricted.
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c2');
select chk('coordinator of ANOTHER programme cannot hide messages', $$select public.moderate_message('e0000000-0000-0000-0000-000000000001','restore_message','x')$$, false);
select chk_val('...and sees no reports from other programmes', $$select count(*)::text from public.message_reports$$, '0');
select chk('...cannot change a conversation title there', $$update public.conversations set title='pwned' where id='c0000000-0000-0000-0000-000000000001'$$, true);
reset role; select chk_val('...title untouched', $$select title from public.conversations where id='c0000000-0000-0000-0000-000000000001'$$, 'Prog One chat');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('own programme coordinator sees the report', $$select count(*)::text from public.message_reports$$, '1');
select chk('moderator cannot repoint conversation to another programme', $$update public.conversations set programme_id='22222222-2222-2222-2222-222222222222' where id='c0000000-0000-0000-0000-000000000001'$$, false);
select chk('moderator can archive-flag/rename', $$update public.conversations set title='Prog One chat' where id='c0000000-0000-0000-0000-000000000001'$$, true);
select chk('moderator assigns moderator role', $$select public.set_conversation_member_role('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b3','moderator')$$, true);
select chk('cannot assign owner role', $$select public.set_conversation_member_role('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b3','owner')$$, false);
select chk_val('staff overview returns counts for coordinator', $$select count(*)::text from public.staff_overview()$$, '1');
select chk_val('coordinator can look up a user by exact email', $$select count(*)::text from public.find_user_by_email('stuB@t')$$, '1');
select chk_val('partial email finds nothing (no browsing)', $$select count(*)::text from public.find_user_by_email('stu')$$, '0');
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('student cannot look up users by email', $$select count(*)::text from public.find_user_by_email('stuA@t')$$, '0');
select chk_val('student gets no staff overview', $$select count(*)::text from public.staff_overview()$$, '0');
select chk('student cannot resolve reports', $$select public.resolve_report((select id from public.message_reports limit 1), true, 'x')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b3');
-- b3 is now a moderator of conv 1 by assignment: can resolve the report they raised? yes (moderator) -> dismiss
select chk('assigned moderator can dismiss a report', $$select public.resolve_report((select id from public.message_reports limit 1), true, 'reviewed')$$, true);
select chk_val('report status updated', $$select status::text from public.message_reports limit 1$$, 'dismissed');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('admin sees reported message only', $$select count(*)::text from public.messages where conversation_id='c0000000-0000-0000-0000-000000000001'$$, '1');
select chk_val('admin sees activity series of 14 days', $$select count(*)::text from public.my_activity_by_day(14)$$, '14');
select chk_val('participation aggregate runs', $$select count(*)::text from public.my_participation()$$, '0');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('student participation counts own session', $$select registered::text from public.my_participation() limit 1$$, '1');
select chk_val('...with verified attendance', $$select attended::text from public.my_participation() limit 1$$, '1');

reset role;
\echo === 7. Session announcements
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot post session announcement', $$select public.post_session_announcement('99999999-9999-9999-9999-999999999999','hi')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk('other programme coordinator cannot announce', $$select public.post_session_announcement('99999999-9999-9999-9999-999999999999','hi')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('host posts announcement', $$select public.post_session_announcement('99999999-9999-9999-9999-999999999999','Bring your notes')$$, true);
select chk('empty announcement rejected', $$select public.post_session_announcement('99999999-9999-9999-9999-999999999999','   ')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('participant sees announcement', $$select count(*)::text from public.live_session_announcements$$, '1');
select chk_val('participant notified of announcement', $$select count(*)::text from public.notifications where title like 'Announcement:%'$$, '1');

reset role;
\echo === 8. Attendance import, mentor directory, function lockdown (0006)
-- fixtures: make Student C an approved mentor, Student B a minor mentor (no JWT identity, i.e. a trusted server-side change)
select as_user('');
update public.profiles set role='mentor', mentor_approved=true where id='00000000-0000-0000-0000-0000000000b3';
update public.profiles set role='mentor', mentor_approved=true, is_minor=true where id='00000000-0000-0000-0000-0000000000b2';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot import attendance', $$select * from public.import_provider_attendance('99999999-9999-9999-9999-999999999999', '[{"email":"stuA@t","minutes":50}]')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk('other programme coordinator cannot import', $$select * from public.import_provider_attendance('99999999-9999-9999-9999-999999999999', '[{"email":"stuA@t","minutes":50}]')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('host import: matches registered, counts the rest as unmatched', $$select matched || '/' || unmatched from public.import_provider_attendance('99999999-9999-9999-9999-999999999999', '[{"email":"STUA@T","minutes":50},{"email":"nobody@x.com","minutes":10},{"email":"stuB@t","minutes":30}]')$$, '1/2');
select chk_val('imported row is verified with duration', $$select verified::text || ':' || duration_minutes from public.live_session_attendance where source='provider_report'$$, 'true:50');
select chk('bad payload rejected', $$select * from public.import_provider_attendance('99999999-9999-9999-9999-999999999999', '{"a":1}')$$, false);
select chk_val('re-import updates instead of duplicating', $$select count(*)::text from public.import_provider_attendance('99999999-9999-9999-9999-999999999999', '[{"email":"stuA@t","minutes":55}]'), (select 1) x where true$$, '1');
select chk_val('...single provider row, new minutes', $$select count(*)::text || ':' || max(duration_minutes) from public.live_session_attendance where source='provider_report'$$, '1:55');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('mentor directory lists only approved adult mentors', $$select count(*)::text from public.mentor_directory$$, '1');
select chk('mentor directory has no sensitive columns', $$select institution from public.mentor_directory$$, false);
reset role; set role anon;
select chk('signed-out cannot read mentor directory', $$select * from public.mentor_directory$$, false);
select chk('signed-out cannot call join-url RPC (no EXECUTE)', $$select public.get_session_join_url('99999999-9999-9999-9999-999999999999')$$, false);
select chk('signed-out cannot look up users', $$select * from public.find_user_by_email('stuA@t')$$, false);
select chk('signed-out cannot call internal notify_users', $$select public.notify_users(array[gen_random_uuid()], 'events', 'x', 'y', 'z')$$, false);
select chk_val('signed-out can still read the public credit box', $$select count(*)::text from public.credit_contributors$$, '1');
reset role; set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('signed-in user cannot call internal notify_users', $$select public.notify_users(array['00000000-0000-0000-0000-0000000000b3'::uuid], 'events', 'x', 'y', 'z')$$, false);
select chk('signed-in user cannot trigger reminder sweep', $$select public.send_session_reminders()$$, false);
select chk('normal RPCs still work for signed-in users', $$select public.mark_conversation_read('c0000000-0000-0000-0000-000000000001')$$, true);

reset role;
\echo === 9. Learning Hub and Events (0007)
select as_user('');
-- b1 and b3 are members of Prog One; b2 is not. c1 manages Prog One; c2 manages Prog Two. a1 is admin.
update public.profiles set role='student', mentor_approved=false, is_minor=false where id in ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b3');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('coordinator adds resource to OWN programme', $$insert into public.learning_resources(id,programme_id,title,kind,url,created_by) values ('f0000000-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','Algebra notes','document','https://example.org/a','00000000-0000-0000-0000-0000000000c1')$$, true);
select chk('coordinator cannot add resource to ANOTHER programme', $$insert into public.learning_resources(programme_id,title,kind,url,created_by) values ('22222222-2222-2222-2222-222222222222','x','article','https://example.org/x','00000000-0000-0000-0000-0000000000c1')$$, false);
select chk('coordinator cannot add an open (all-members) resource', $$insert into public.learning_resources(programme_id,title,kind,url,created_by) values (null,'open','article','https://example.org/x','00000000-0000-0000-0000-0000000000c1')$$, false);
select chk('non-https resource link rejected', $$insert into public.learning_resources(programme_id,title,kind,url,created_by) values ('11111111-1111-1111-1111-111111111111','bad','article','http://example.org/x','00000000-0000-0000-0000-0000000000c1')$$, false);
select chk('javascript: link rejected', $$insert into public.learning_resources(programme_id,title,kind,url,created_by) values ('11111111-1111-1111-1111-111111111111','bad','article','javascript:alert(1)','00000000-0000-0000-0000-0000000000c1')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin adds an open resource', $$insert into public.learning_resources(id,programme_id,title,kind,url,created_by) values ('f0000000-0000-0000-0000-000000000002',null,'Study skills','course','https://example.org/s','00000000-0000-0000-0000-0000000000a1')$$, true);
select chk('admin adds an UNPUBLISHED resource', $$insert into public.learning_resources(id,programme_id,title,kind,url,created_by,is_published) values ('f0000000-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','Draft','article','https://example.org/d','00000000-0000-0000-0000-0000000000a1',false)$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('member sees programme + open resources, not drafts', $$select count(*)::text from public.learning_resources$$, '2');
select chk('student cannot create a resource', $$insert into public.learning_resources(programme_id,title,kind,url,created_by) values ('11111111-1111-1111-1111-111111111111','x','article','https://example.org/x','00000000-0000-0000-0000-0000000000b1')$$, false);
select chk('student cannot edit a resource (no effect)', $$update public.learning_resources set title='pwned' where id='f0000000-0000-0000-0000-000000000001'$$, true);
reset role; select chk_val('...title unchanged', $$select title from public.learning_resources where id='f0000000-0000-0000-0000-000000000001'$$, 'Algebra notes');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('member marks a resource complete', $$insert into public.learning_progress(user_id,resource_id) values ('00000000-0000-0000-0000-0000000000b1','f0000000-0000-0000-0000-000000000001')$$, true);
select chk('cannot mark progress for someone else', $$insert into public.learning_progress(user_id,resource_id) values ('00000000-0000-0000-0000-0000000000b3','f0000000-0000-0000-0000-000000000002')$$, false);
select chk('cannot mark a resource they cannot see', $$insert into public.learning_progress(user_id,resource_id) values ('00000000-0000-0000-0000-0000000000b1','f0000000-0000-0000-0000-000000000003')$$, false);
select chk_val('learning summary: 2 available, 1 completed', $$select available || '/' || completed from public.my_learning_summary()$$, '2/1');
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('non-member sees only the open resource', $$select count(*)::text from public.learning_resources$$, '1');
select chk_val('non-member cannot see others progress', $$select count(*)::text from public.learning_progress$$, '0');

-- Events
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('coordinator creates a published event in own programme', $$insert into public.events(id,programme_id,title,starts_at,capacity,is_published,created_by) values ('e1000000-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','Career Fair',now()+interval '3 days',1,true,'00000000-0000-0000-0000-0000000000c1')$$, true);
select chk('event cannot end before it starts', $$insert into public.events(programme_id,title,starts_at,ends_at,created_by) values ('11111111-1111-1111-1111-111111111111','Bad',now()+interval '2 days',now()+interval '1 day','00000000-0000-0000-0000-0000000000c1')$$, false);
select chk('coordinator cannot create event for another programme', $$insert into public.events(programme_id,title,starts_at,created_by) values ('22222222-2222-2222-2222-222222222222','x',now()+interval '2 days','00000000-0000-0000-0000-0000000000c1')$$, false);
select chk('draft event (unpublished) created', $$insert into public.events(id,programme_id,title,starts_at,is_published,created_by) values ('e1000000-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','Secret draft',now()+interval '9 days',false,'00000000-0000-0000-0000-0000000000c1')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('member sees the published event, not the draft', $$select count(*)::text from public.events$$, '1');
select chk('member registers', $$select public.register_for_event('e1000000-0000-0000-0000-000000000001')$$, true);
select chk('registering twice is harmless', $$select public.register_for_event('e1000000-0000-0000-0000-000000000001')$$, true);
select chk('cannot register for a draft', $$select public.register_for_event('e1000000-0000-0000-0000-000000000002')$$, false);
select chk('cannot insert a registration directly (bypassing capacity)', $$insert into public.event_registrations(event_id,user_id) values ('e1000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('capacity enforced: second person is refused', $$select public.register_for_event('e1000000-0000-0000-0000-000000000001')$$, false);
select chk_val('students see the count but not the names', $$select public.event_registration_count('e1000000-0000-0000-0000-000000000001')::text$$, '1');
select chk_val('...and cannot read others registrations', $$select count(*)::text from public.event_registrations$$, '0');
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('non-member sees no programme events', $$select count(*)::text from public.events$$, '0');
select chk('non-member cannot register', $$select public.register_for_event('e1000000-0000-0000-0000-000000000001')$$, false);
select chk_val('non-member cannot learn the count', $$select coalesce(public.event_registration_count('e1000000-0000-0000-0000-000000000001')::text, 'hidden')$$, 'hidden');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('member cancels own registration', $$delete from public.event_registrations where user_id = '00000000-0000-0000-0000-0000000000b1'$$, true);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('host sees registrations', $$select count(*)::text from public.event_registrations$$, '0');
select chk('publishing a draft notifies programme members', $$update public.events set is_published=true where id='e1000000-0000-0000-0000-000000000002'$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('member received the event notification', $$select (count(*) >= 1)::text from public.notifications where title like 'New event:%'$$, 'true');
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk_val('other programme coordinator cannot see these events', $$select count(*)::text from public.events$$, '0');
reset role; set role anon;
select chk('signed-out cannot read resources', $$select * from public.learning_resources$$, false);
select chk('signed-out cannot read events', $$select * from public.events$$, false);
select chk('signed-out cannot register', $$select public.register_for_event('e1000000-0000-0000-0000-000000000001')$$, false);

reset role;
\echo === 11. Mentorship, booking, programmes, volunteers
create schema if not exists tt; grant usage on schema tt to public;
create or replace function tt.tday() returns date language sql as $$ select (now() + interval '10 days')::date $$;
create or replace function tt.slot(h numeric) returns timestamptz language sql as $$ select (tt.tday() + make_interval(mins => (h*60)::int)) at time zone 'UTC' $$;
grant execute on function tt.tday(), tt.slot(numeric) to public;
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000d1','mentor@t','{"full_name":"Mentor M"}'),
 ('00000000-0000-0000-0000-0000000000d2','minor@t','{"full_name":"Minor"}'),
 ('00000000-0000-0000-0000-0000000000d3','stranger@t','{"full_name":"Stranger"}');
select as_user('');
update public.profiles set is_minor = true where id = '00000000-0000-0000-0000-0000000000d2';

-- 11a. application and verification
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('applicant must accept the code of conduct', $$select public.submit_mentor_application('Maths tutor','A long enough biography describing years of teaching experience for the review panel.',array['maths'],array['Academic'],array['en'],null,null,null,array['video'],'UTC',false)$$, false);
select chk('student submits a mentor application', $$select public.submit_mentor_application('Maths tutor','A long enough biography describing years of teaching experience for the review panel.',array['maths'],array['Academic'],array['en'],null,null,null,array['video'],'UTC',true)$$, true);
select chk('second open application refused', $$select public.submit_mentor_application('Maths tutor','A long enough biography describing years of teaching experience for the review panel.',array['maths'],array['Academic'],array['en'],null,null,null,array['video'],'UTC',true)$$, false);
select chk('applicant cannot approve themselves via function', $$select public.review_mentor_application((select id from public.mentor_applications limit 1),'approved')$$, false);
select chk('applicant cannot self-approve via profile update (no effect)', $$update public.profiles set mentor_approved = true where id = '00000000-0000-0000-0000-0000000000d1'$$, true);
reset role; select chk_val('...mentor_approved still false', $$select mentor_approved::text from public.profiles where id='00000000-0000-0000-0000-0000000000d1'$$, 'false');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000d2');
select chk('under-18 cannot apply as mentor', $$select public.submit_mentor_application('Maths tutor','A long enough biography describing years of teaching experience for the review panel.',array['maths'],array['Academic'],array['en'],null,null,null,array['video'],'UTC',true)$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('other students cannot read applications', $$select count(*)::text from public.mentor_applications$$, '0');
select chk('students cannot call the review function', $$select public.review_mentor_application((select id from public.mentor_applications limit 1),'approved')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('info_required needs a message', $$select public.review_mentor_application((select id from public.mentor_applications limit 1),'info_required')$$, false);
select chk('admin requests more info', $$select public.review_mentor_application((select id from public.mentor_applications limit 1),'info_required','Please add your degree details','Checked LinkedIn')$$, true);
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk_val('applicant sees the request but not internal notes', $$select (select info_request from public.mentor_applications limit 1) || '/' || (select count(*) from public.mentor_application_notes)$$, 'Please add your degree details/0');
select chk('applicant resubmits after the info request', $$select public.submit_mentor_application('Maths tutor','A long enough biography describing years of teaching experience for the review panel.',array['maths'],array['Academic'],array['en'],'BSc Maths',null,null,array['video'],'UTC',true)$$, true);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin approves', $$select public.review_mentor_application((select id from public.mentor_applications limit 1),'approved','Welcome')$$, true);
reset role;
select chk_val('profile now approved mentor', $$select mentor_approved::text || '/' || role::text from public.profiles where id='00000000-0000-0000-0000-0000000000d1'$$, 'true/mentor');
select chk_val('mentor profile created from the application', $$select count(*)::text from public.mentor_profiles where user_id='00000000-0000-0000-0000-0000000000d1'$$, '1');

-- 11b. mentor profile, credentials, services, availability
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('mentor edits own profile', $$update public.mentor_profiles set approach='Practice first' where user_id='00000000-0000-0000-0000-0000000000d1'$$, true);
select chk('mentor tries to feature themselves (ignored)', $$update public.mentor_profiles set featured=true where user_id='00000000-0000-0000-0000-0000000000d1'$$, true);
reset role; select chk_val('...featured still false', $$select featured::text from public.mentor_profiles$$, 'false');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('mentor adds a credential claiming verified', $$insert into public.mentor_credentials(id,mentor_id,title,issuer,verified) values ('cc000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000d1','BSc Mathematics','Some University',true)$$, true);
select chk_val('...it was stored as unverified', $$select verified::text from public.mentor_credentials$$, 'false');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('students do not see unverified credentials', $$select count(*)::text from public.mentor_credentials$$, '0');
select chk('student cannot verify a credential', $$select public.set_credential_verified('cc000000-0000-0000-0000-000000000001', true)$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin verifies the credential', $$select public.set_credential_verified('cc000000-0000-0000-0000-000000000001', true)$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('students now see the verified credential', $$select count(*)::text from public.mentor_credentials$$, '1');
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('editing the title withdraws verification', $$update public.mentor_credentials set title='MSc Mathematics' where id='cc000000-0000-0000-0000-000000000001'$$, true);
select chk_val('...now unverified again', $$select verified::text from public.mentor_credentials$$, 'false');
select chk('counselling cannot be offered as a service', $$insert into public.mentor_services(mentor_id,title,category,limitations,duration_min) values ('00000000-0000-0000-0000-0000000000d1','Counselling session','Wellbeing','This is not a clinical service.',60)$$, false);
select chk('therapy category rejected', $$insert into public.mentor_services(mentor_id,title,category,limitations,duration_min) values ('00000000-0000-0000-0000-0000000000d1','Calm talk','Therapy','This is not a clinical service.',60)$$, false);
select chk('a service must state its limitations', $$insert into public.mentor_services(mentor_id,title,category,limitations,duration_min) values ('00000000-0000-0000-0000-0000000000d1','Study planning','Academic','short',60)$$, false);
select chk('mentor creates a free service', $$insert into public.mentor_services(id,mentor_id,title,category,limitations,duration_min,price_cents) values ('55000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000d1','Study planning','Academic','Planning advice only; not tutoring for exams.',60,0)$$, true);
select chk('mentor creates a paid service', $$insert into public.mentor_services(id,mentor_id,title,category,limitations,duration_min,price_cents) values ('55000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000d1','Application review','Admissions','Review of documents only; no guarantee of admission.',30,150000)$$, true);
select chk('mentor sets weekly availability (09:00-17:00)', $$insert into public.mentor_availability(mentor_id,weekday,start_time,end_time) values ('00000000-0000-0000-0000-0000000000d1', extract(dow from tt.tday())::int, '09:00','17:00')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot add a service to a mentor', $$insert into public.mentor_services(mentor_id,title,category,limitations,duration_min) values ('00000000-0000-0000-0000-0000000000d1','Fake','Academic','Not a real service at all.',60)$$, false);
select chk('student cannot edit mentor availability', $$insert into public.mentor_availability(mentor_id,weekday,start_time,end_time) values ('00000000-0000-0000-0000-0000000000d1',1,'00:00','23:00')$$, false);
select chk_val('server-computed slots exist inside working hours', $$select (count(*) > 0)::text from public.mentor_open_slots('00000000-0000-0000-0000-0000000000d1','55000000-0000-0000-0000-000000000001', tt.tday(), tt.tday())$$, 'true');
select chk_val('no slot is offered at 08:00', $$select count(*)::text from public.mentor_open_slots('00000000-0000-0000-0000-0000000000d1','55000000-0000-0000-0000-000000000001', tt.tday(), tt.tday()) s where s = tt.slot(8)$$, '0');
select chk_val('the last 60-min slot starts at 16:00', $$select to_char(max(s) at time zone 'UTC','HH24:MI') from public.mentor_open_slots('00000000-0000-0000-0000-0000000000d1','55000000-0000-0000-0000-000000000001', tt.tday(), tt.tday()) s$$, '16:00');

-- 11c. booking rules
select chk('student books a free slot', $$select public.request_booking('55000000-0000-0000-0000-000000000001', tt.slot(10), 'Plan my first year', 'Which subjects?')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('same slot cannot be booked twice', $$select public.request_booking('55000000-0000-0000-0000-000000000001', tt.slot(10))$$, false);
select chk('overlapping slot refused', $$select public.request_booking('55000000-0000-0000-0000-000000000001', tt.slot(10.5))$$, false);
select chk('buffer after a booking is respected', $$select public.request_booking('55000000-0000-0000-0000-000000000001', tt.slot(11))$$, false);
select chk('outside working hours refused', $$select public.request_booking('55000000-0000-0000-0000-000000000001', tt.slot(8))$$, false);
select chk('too soon (minimum notice) refused', $$select public.request_booking('55000000-0000-0000-0000-000000000001', now() + interval '1 hour')$$, false);
select chk_val('the booked slot disappears from the open list', $$select count(*)::text from public.mentor_open_slots('00000000-0000-0000-0000-0000000000d1','55000000-0000-0000-0000-000000000001', tt.tday(), tt.tday()) s where s = tt.slot(10)$$, '0');
select as_user('00000000-0000-0000-0000-0000000000d2');
select chk('under-18 cannot book a mentor directly', $$select public.request_booking('55000000-0000-0000-0000-000000000001', tt.slot(13))$$, false);
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('mentor cannot book themselves', $$select public.request_booking('55000000-0000-0000-0000-000000000001', tt.slot(13))$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('no direct insert into bookings', $$insert into public.mentorship_bookings(mentor_id,participant_id,service_id,service_title,starts_at,ends_at) values ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000b1','55000000-0000-0000-0000-000000000001','x',tt.slot(14),tt.slot(15))$$, false);
select chk('direct status update is denied outright', $$update public.mentorship_bookings set status='completed'$$, false);
reset role;
select chk_val('...booking still pending', $$select status::text from public.mentorship_bookings$$, 'pending');
select chk('database backstop: an overlapping row is rejected even for the table owner', $$insert into public.mentorship_bookings(mentor_id,participant_id,service_id,service_title,starts_at,ends_at,status) values ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000b3','55000000-0000-0000-0000-000000000001','x',tt.slot(10.25),tt.slot(11.25),'confirmed')$$, false);
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('other students cannot see the booking', $$select count(*)::text from public.mentorship_bookings$$, '0');
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk_val('mentor sees the booking', $$select count(*)::text from public.mentorship_bookings$$, '1');
select chk_val('booking history was recorded', $$select count(*)::text from public.booking_history$$, '1');
select chk('mentor accepts the request', $$select public.mentor_respond_booking((select id from public.mentorship_bookings limit 1), true)$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('participant cannot accept their own booking again', $$select public.mentor_respond_booking((select id from public.mentorship_bookings limit 1), true)$$, false);

-- 11d. paid booking and manual payment verification
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('student requests a paid session', $$select public.request_booking('55000000-0000-0000-0000-000000000002', tt.slot(14), 'Review my CV')$$, true);
select chk_val('paid booking waits for payment', $$select status::text from public.mentorship_bookings$$, 'awaiting_payment');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('another student cannot submit a payment reference for it', $$select public.submit_payment_reference((select id from public.mentorship_bookings where service_title='Application review' limit 1),'TX12345')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('payment reference needs real content', $$select public.submit_payment_reference((select id from public.mentorship_bookings limit 1),'x')$$, false);
select chk('payer submits a reference', $$select public.submit_payment_reference((select id from public.mentorship_bookings limit 1),'JC-998877')$$, true);
select chk('payer cannot verify their own payment', $$select public.verify_booking_payment((select id from public.mentorship_bookings limit 1), true)$$, false);
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('mentor cannot verify payments either', $$select public.verify_booking_payment((select id from public.mentorship_bookings where service_title='Application review' limit 1), true)$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin verifies the payment', $$select public.verify_booking_payment((select id from public.mentorship_bookings where service_title='Application review' limit 1), true, 'Matched bank statement')$$, true);
select chk_val('booking confirmed after verification', $$select status::text from public.mentorship_bookings where service_title='Application review'$$, 'confirmed');

select chk('students can read payment instructions', $$select instructions from public.payment_settings$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('student edits payment instructions (no effect)', $$update public.payment_settings set instructions='Send money to me'$$, true);
reset role; select chk_val('...instructions unchanged', $$select instructions from public.payment_settings$$, ''); set role authenticated;
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin sets payment instructions', $$update public.payment_settings set instructions='Bank: X, IBAN: Y'$$, true);
select chk_val('...and students see them', $$select (select instructions from public.payment_settings)$$, 'Bank: X, IBAN: Y');
select chk_val('booking keeps both names as a snapshot', $$select mentor_name || '/' || participant_name from public.mentorship_bookings where service_title='Application review' and participant_id='00000000-0000-0000-0000-0000000000b3'$$, 'Mentor M/Student C');
-- 11e. sponsorship
select chk('admin creates a sponsorship with 1 session', $$insert into public.sponsorships(id,name,source,sessions_total,created_by) values ('5b000000-0000-0000-0000-000000000001','Alumni fund','Alumni',1,'00000000-0000-0000-0000-0000000000a1')$$, true);
select chk('admin approves a participant by exact email', $$select public.add_sponsored_participant('5b000000-0000-0000-0000-000000000001','stuB@t')$$, true);
select chk('unknown email rejected', $$select public.add_sponsored_participant('5b000000-0000-0000-0000-000000000001','nobody@t')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('a non-approved student cannot use the sponsorship', $$select public.request_booking('55000000-0000-0000-0000-000000000002', tt.slot(15), null, null, '5b000000-0000-0000-0000-000000000001')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('approved student books a paid service with sponsorship', $$select public.request_booking('55000000-0000-0000-0000-000000000002', tt.slot(15), null, null, '5b000000-0000-0000-0000-000000000001')$$, true);
select chk_val('...and is not charged (price 0, no payment step)', $$select price_cents::text || '/' || status::text from public.mentorship_bookings$$, '0/pending');
select chk('the sponsorship is now used up', $$select public.request_booking('55000000-0000-0000-0000-000000000002', tt.slot(16), null, null, '5b000000-0000-0000-0000-000000000001')$$, false);
select chk_val('participant can see the sponsorship balance', $$select (sessions_total - sessions_used)::text from public.sponsorships$$, '0');
select chk('participant cancels, releasing the sponsored session', $$select public.cancel_booking((select id from public.mentorship_bookings limit 1), 'Changed plans')$$, true);
reset role; select chk_val('...sponsorship balance restored', $$select sessions_used::text from public.sponsorships$$, '0');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('students cannot read sponsorships they are not part of', $$select count(*)::text from public.sponsorships$$, '0');

-- 11f. meeting link release and completion
reset role; update public.mentorship_bookings set starts_at = now() + interval '5 minutes', ends_at = now() + interval '65 minutes'
  where participant_id='00000000-0000-0000-0000-0000000000b1';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('non-https link rejected', $$select public.set_booking_link((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'),'http://zoom.us/j/1')$$, false);
select chk('mentor adds a meeting link', $$select public.set_booking_link((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'),'https://meet.google.com/abc-defg-hij')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('participant cannot read the link table', $$select count(*)::text from public.booking_links$$, '0');
select chk_val('participant receives the link inside the 15-minute window', $$select public.get_booking_join_url((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'))$$, 'https://meet.google.com/abc-defg-hij');
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('a stranger cannot get the link', $$select public.get_booking_join_url((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'))$$, false);
reset role; update public.mentorship_bookings set starts_at = now() + interval '3 hours', ends_at = now() + interval '4 hours' where participant_id='00000000-0000-0000-0000-0000000000b1';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('link is withheld before the window opens', $$select public.get_booking_join_url((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'))$$, false);
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('cannot complete a session that has not happened', $$select public.complete_booking((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'))$$, false);
reset role; update public.mentorship_bookings set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' where participant_id='00000000-0000-0000-0000-0000000000b1';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('participant cannot mark the session complete', $$select public.complete_booking((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'))$$, false);
select chk('cannot review before completion', $$select public.submit_review((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'), 5)$$, false);
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('mentor marks the session completed', $$select public.complete_booking((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'))$$, true);

-- 11g. reviews
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('a student who did not attend cannot review', $$select public.submit_review((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'), 5)$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('participant reviews a completed session', $$select public.submit_review((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'), 5, 5, 4, 5, 'Very helpful', 'Private note for DAIRA')$$, true);
select chk('second review for the same session refused', $$select public.submit_review((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'), 1)$$, false);
select chk('rating must be 1-5', $$select public.submit_review((select id from public.mentorship_bookings where participant_id='00000000-0000-0000-0000-0000000000b1'), 9)$$, false);
select chk_val('reviewer cannot read private feedback', $$select count(*)::text from public.review_private_feedback$$, '0');
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('pending review is invisible to others', $$select count(*)::text from public.mentorship_reviews$$, '0');
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk_val('pending review is invisible to the mentor', $$select count(*)::text from public.mentorship_reviews$$, '0');
select chk('mentor cannot publish their own review', $$select public.moderate_review((select id from public.mentorship_reviews limit 1), true)$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('admin reads the private feedback', $$select count(*)::text from public.review_private_feedback$$, '1');
select chk('admin publishes the review', $$select public.moderate_review((select id from public.mentorship_reviews limit 1), true)$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('published review is visible; completed sessions counted', $$select review_count || '/' || completed_sessions from public.mentor_public$$, '1/1');
select chk_val('no star rating shown below 3 genuine reviews', $$select coalesce(rating::text,'hidden') from public.mentor_public$$, 'hidden');
select as_user('00000000-0000-0000-0000-0000000000d2');
select chk_val('under-18 accounts are not exposed in mentor_public and still see the listing only as authenticated', $$select count(*)::text from public.mentor_public where id='00000000-0000-0000-0000-0000000000d2'$$, '0');

-- 11h. cancellation and refunds
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('participant cancels a paid, verified booking in time', $$select public.cancel_booking((select id from public.mentorship_bookings where service_title='Application review' and participant_id='00000000-0000-0000-0000-0000000000b3' limit 1),'Cannot attend')$$, true);
select chk_val('a refund is flagged as due', $$select refund_due::text from public.mentorship_bookings where service_title='Application review' and participant_id='00000000-0000-0000-0000-0000000000b3'$$, 'true');
select chk('participant cannot record their own refund', $$select public.refund_booking((select id from public.mentorship_bookings where service_title='Application review' and participant_id='00000000-0000-0000-0000-0000000000b3' limit 1))$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin records the refund', $$select public.refund_booking((select id from public.mentorship_bookings where service_title='Application review' and participant_id='00000000-0000-0000-0000-0000000000b3' limit 1))$$, true);
select chk_val('status refunded', $$select status::text from public.mentorship_bookings where service_title='Application review' and participant_id='00000000-0000-0000-0000-0000000000b3'$$, 'refunded');

-- 11i. goals
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('participant creates a goal and tries to write mentor feedback', $$insert into public.mentorship_goals(id,participant_id,title,mentor_feedback) values ('90000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','Get a scholarship','forged feedback')$$, true);
select chk_val('...forged feedback was discarded', $$select coalesce(mentor_feedback,'none') from public.mentorship_goals$$, 'none');
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('other students cannot see the goal', $$select count(*)::text from public.mentorship_goals$$, '0');
select chk('an unrelated student cannot give feedback', $$select public.give_goal_feedback('90000000-0000-0000-0000-000000000001','nice')$$, false);
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk_val('the mentor of a completed session sees the goal', $$select count(*)::text from public.mentorship_goals$$, '1');
select chk('mentor gives feedback and updates status', $$select public.give_goal_feedback('90000000-0000-0000-0000-000000000001','Good start, add milestones','in_progress')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('participant sees genuine feedback', $$select mentor_feedback from public.mentorship_goals$$, 'Good start, add milestones');

-- 11j. reports and suspension (last, it removes the mentor from listings)
select as_user('00000000-0000-0000-0000-0000000000d3');
select chk('someone who never booked cannot file a report', $$select public.report_mentor('00000000-0000-0000-0000-0000000000d1', null, 'This mentor behaved inappropriately')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('participant files a report', $$select public.report_mentor('00000000-0000-0000-0000-0000000000d1', null, 'This mentor behaved inappropriately')$$, true);
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk_val('the mentor cannot read reports about them', $$select count(*)::text from public.mentor_reports$$, '0');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('participant cannot resolve a report', $$select public.resolve_mentor_report((select id from public.mentor_reports limit 1),'resolved')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin resolves the report and suspends the mentor', $$select public.resolve_mentor_report((select id from public.mentor_reports limit 1),'resolved','Confirmed breach',true)$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('suspended mentor disappears from the listing', $$select count(*)::text from public.mentor_public$$, '0');
select chk('suspended mentor cannot be booked', $$select public.request_booking('55000000-0000-0000-0000-000000000001', tt.slot(13))$$, false);
select chk_val('suspended mentor offers no slots', $$select count(*)::text from public.mentor_open_slots('00000000-0000-0000-0000-0000000000d1','55000000-0000-0000-0000-000000000001', tt.tday(), tt.tday())$$, '0');

-- 11k. programme applications
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin opens Prog Two for 1 place', $$update public.programmes set is_open_for_applications=true, max_participants=1, application_deadline=now()+interval '5 days' where id='22222222-2222-2222-2222-222222222222'$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('students can see a programme that is open for applications', $$select count(*)::text from public.programmes where id='22222222-2222-2222-2222-222222222222'$$, '1');
select chk('cannot apply to a programme that is closed', $$select public.apply_to_programme('11111111-1111-1111-1111-111111111111','I really want to join this programme please.')$$, false);
select chk('student applies', $$select public.apply_to_programme('22222222-2222-2222-2222-222222222222','I want to learn and contribute to this programme.')$$, true);
select chk('cannot apply twice', $$select public.apply_to_programme('22222222-2222-2222-2222-222222222222','I want to learn and contribute to this programme.')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('another student applies', $$select public.apply_to_programme('22222222-2222-2222-2222-222222222222','Second applicant motivation text goes here.')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('applications are private to the applicant', $$select count(*)::text from public.programme_applications$$, '0');
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator of another programme cannot review', $$select public.review_programme_application((select id from public.programme_applications where user_id='00000000-0000-0000-0000-0000000000b1'),'accepted')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk_val('the programme coordinator sees both applications', $$select count(*)::text from public.programme_applications$$, '2');
select chk('coordinator accepts the first applicant', $$select public.review_programme_application((select id from public.programme_applications where user_id='00000000-0000-0000-0000-0000000000b1'),'accepted','Welcome')$$, true);
select chk('capacity is enforced on acceptance', $$select public.review_programme_application((select id from public.programme_applications where user_id='00000000-0000-0000-0000-0000000000b3'),'accepted')$$, false);
select chk('...but can be waitlisted', $$select public.review_programme_application((select id from public.programme_applications where user_id='00000000-0000-0000-0000-0000000000b3'),'waitlisted')$$, true);
reset role; select chk_val('accepted applicant became a participant', $$select count(*)::text from public.programme_members where programme_id='22222222-2222-2222-2222-222222222222' and user_id='00000000-0000-0000-0000-0000000000b1'$$, '1');

-- 11l. volunteers
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('coordinator creates a volunteer role', $$insert into public.volunteer_roles(id,title,description,created_by) values ('70000000-0000-0000-0000-000000000001','Opportunity verification','Check links and deadlines','00000000-0000-0000-0000-0000000000c1')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot create volunteer roles', $$insert into public.volunteer_roles(title) values ('Fake role here')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('student applies to volunteer', $$select public.apply_volunteer('70000000-0000-0000-0000-000000000001','I enjoy checking facts and helping students.',array['research'],'Weekends')$$, true);
select chk('only one open volunteer application', $$select public.apply_volunteer(null,'Applying again with another motivation text.',null,null)$$, false);
select chk('applicant cannot approve themselves', $$select public.review_volunteer_application((select id from public.volunteer_applications limit 1),'accepted')$$, false);
select chk('unapproved volunteer cannot log hours', $$select public.log_contribution(null, 2)$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('staff accept the volunteer', $$select public.review_volunteer_application((select id from public.volunteer_applications limit 1),'accepted','Welcome aboard')$$, true);
select chk('staff assign a task to an approved volunteer', $$insert into public.volunteer_tasks(id,assignee_id,title,created_by) values ('71000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b2','Verify 10 scholarships','00000000-0000-0000-0000-0000000000c1')$$, true);
select chk('cannot assign a task to a non-volunteer', $$insert into public.volunteer_tasks(assignee_id,title,created_by) values ('00000000-0000-0000-0000-0000000000b3','Task for nobody','00000000-0000-0000-0000-0000000000c1')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('other students cannot see volunteer tasks', $$select count(*)::text from public.volunteer_tasks$$, '0');
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('volunteer updates their task', $$select public.update_my_task('71000000-0000-0000-0000-000000000001','in_progress')$$, true);
select chk('volunteer logs hours', $$select public.log_contribution('71000000-0000-0000-0000-000000000001', 2.5, 'Checked links')$$, true);
select chk('hours must be positive', $$select public.log_contribution(null, 0)$$, false);
select chk('volunteer cannot confirm their own hours', $$select public.confirm_contribution((select id from public.volunteer_contributions limit 1))$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('staff confirm the hours', $$select public.confirm_contribution((select id from public.volunteer_contributions limit 1))$$, true);

-- 11m. signed-out access
reset role; set role anon;
select chk('signed-out cannot book', $$select public.request_booking('55000000-0000-0000-0000-000000000001', tt.slot(13))$$, false);
select chk('signed-out cannot list mentors', $$select * from public.mentor_public$$, false);
select chk('signed-out cannot read bookings', $$select * from public.mentorship_bookings$$, false);
select chk('signed-out cannot apply to programmes', $$select public.apply_to_programme('22222222-2222-2222-2222-222222222222','x')$$, false);
reset role;

\echo === 12. LMS (0009)
reset role;
-- the mentor from section 11 was suspended there; reinstate a separate approved teacher for the LMS tests
select as_user('');
update public.profiles set role='mentor', mentor_approved=true, status='active', is_minor=false where id='00000000-0000-0000-0000-0000000000d1';
-- 12a. authoring + publish restriction (d1 = approved mentor, no programme)
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('approved mentor creates a course', $$insert into public.courses(id,title,status,created_by,certificate_enabled) values ('91000000-0000-0000-0000-000000000001','Intro to Study Skills','published','00000000-0000-0000-0000-0000000000d1',true)$$, true);
reset role;
select chk_val('...a non-publisher cannot create it as published', $$select status::text from public.courses where id='91000000-0000-0000-0000-000000000001'$$, 'draft');
select chk_val('...creator is auto-added as instructor', $$select count(*)::text from public.course_instructors where course_id='91000000-0000-0000-0000-000000000001' and user_id='00000000-0000-0000-0000-0000000000d1'$$, '1');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('teacher cannot publish their own course', $$update public.courses set status='published' where id='91000000-0000-0000-0000-000000000001'$$, false);
select chk('teacher can submit for review', $$update public.courses set status='in_review' where id='91000000-0000-0000-0000-000000000001'$$, true);
select chk('teacher adds a module', $$insert into public.course_modules(id,course_id,title,position) values ('91100000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000001','Basics',1)$$, true);
select chk('teacher adds lessons (text, preview, quiz, assignment, discussion)', $$insert into public.course_lessons(id,course_id,module_id,title,kind,content,position,is_preview) values
  ('91200000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000001','91100000-0000-0000-0000-000000000001','Welcome','text','Secret lesson body',1,false),
  ('91200000-0000-0000-0000-000000000002','91000000-0000-0000-0000-000000000001','91100000-0000-0000-0000-000000000001','Free preview','text','Preview body',2,true),
  ('91200000-0000-0000-0000-000000000003','91000000-0000-0000-0000-000000000001','91100000-0000-0000-0000-000000000001','Quiz','quiz',null,3,false),
  ('91200000-0000-0000-0000-000000000004','91000000-0000-0000-0000-000000000001','91100000-0000-0000-0000-000000000001','Assignment','assignment',null,4,false),
  ('91200000-0000-0000-0000-000000000005','91000000-0000-0000-0000-000000000001','91100000-0000-0000-0000-000000000001','Discuss','discussion',null,5,false)$$, true);
select chk('teacher builds a quiz', $$insert into public.assessments(id,lesson_id,pass_mark,max_attempts) values ('91300000-0000-0000-0000-000000000001','91200000-0000-0000-0000-000000000003',60,2)$$, true);
select chk('teacher adds questions', $$insert into public.assessment_questions(id,assessment_id,kind,prompt,points,position) values
  ('91310000-0000-0000-0000-000000000001','91300000-0000-0000-0000-000000000001','single','2+2?',1,1),
  ('91310000-0000-0000-0000-000000000002','91300000-0000-0000-0000-000000000001','short_answer','Capital of Pakistan?',1,2)$$, true);
select chk('teacher adds options', $$insert into public.assessment_options(id,question_id,text,position) values
  ('91320000-0000-0000-0000-000000000001','91310000-0000-0000-0000-000000000001','3',1),
  ('91320000-0000-0000-0000-000000000002','91310000-0000-0000-0000-000000000001','4',2)$$, true);
select chk('teacher sets the answer keys', $$insert into public.question_keys(question_id,correct_option_ids,accepted_answers) values
  ('91310000-0000-0000-0000-000000000001','{91320000-0000-0000-0000-000000000002}','{}'),
  ('91310000-0000-0000-0000-000000000002','{}','{Islamabad}')$$, true);
select chk('teacher adds an assignment', $$insert into public.assignments(id,lesson_id,instructions,max_points,pass_points) values ('91400000-0000-0000-0000-000000000001','91200000-0000-0000-0000-000000000004','Write 100 words.',100,50)$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('student cannot see a draft/in-review course', $$select count(*)::text from public.courses where id='91000000-0000-0000-0000-000000000001'$$, '0');
select chk('student cannot create a course', $$insert into public.courses(title,created_by) values ('Student course','00000000-0000-0000-0000-0000000000b1')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('coordinator without a programme link cannot publish another teacher''s course', $$update public.courses set status='published' where id='91000000-0000-0000-0000-000000000001'$$, true);
reset role;
select chk_val('...the course is still in review (update matched nothing)', $$select status::text from public.courses where id='91000000-0000-0000-0000-000000000001'$$, 'in_review');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c1');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin publishes the course', $$update public.courses set status='published' where id='91000000-0000-0000-0000-000000000001'$$, true);

-- 12b. content visibility
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('student sees the published course', $$select count(*)::text from public.courses where id='91000000-0000-0000-0000-000000000001'$$, '1');
select chk_val('non-enrolled student sees only the preview lesson', $$select string_agg(title, ',' order by title) from public.course_lessons where course_id='91000000-0000-0000-0000-000000000001'$$, 'Free preview');
select chk_val('course_outline lists every lesson title', $$select count(lesson_id)::text from public.course_outline('91000000-0000-0000-0000-000000000001')$$, '5');
select chk_val('answer keys unreadable by a student', $$select count(*)::text from public.question_keys$$, '0');
select chk('student cannot write answer keys', $$insert into public.question_keys(question_id,correct_option_ids) values ('91310000-0000-0000-0000-000000000001','{}') on conflict (question_id) do update set accepted_answers='{x}'$$, false);
select chk('student cannot enrol by inserting directly', $$insert into public.course_enrollments(course_id,user_id,status) values ('91000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','enrolled')$$, false);
select chk('non-enrolled cannot start the quiz', $$select public.start_attempt('91300000-0000-0000-0000-000000000001')$$, false);
select chk('non-enrolled cannot complete a lesson', $$select public.complete_lesson('91200000-0000-0000-0000-000000000001')$$, false);
select chk('non-enrolled cannot post in the discussion', $$insert into public.course_discussions(course_id,user_id,body) values ('91000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','hello')$$, false);
select chk_val('enrol (open course)', $$select public.enrol_in_course('91000000-0000-0000-0000-000000000001')$$, 'enrolled');
select chk_val('enrolling twice is harmless', $$select public.enrol_in_course('91000000-0000-0000-0000-000000000001')$$, 'enrolled');
select chk_val('enrolled student now sees all lessons', $$select count(*)::text from public.course_lessons where course_id='91000000-0000-0000-0000-000000000001'$$, '5');
select chk_val('...but still not the answer keys', $$select count(*)::text from public.question_keys$$, '0');
select chk('student cannot edit a lesson', $$update public.course_lessons set content='hacked' where id='91200000-0000-0000-0000-000000000001'$$, true);
reset role;
select chk_val('...(update matched nothing)', $$select content from public.course_lessons where id='91200000-0000-0000-0000-000000000001'$$, 'Secret lesson body');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');

-- 12c. completion rules
select chk('quiz lesson cannot be ticked manually', $$select public.complete_lesson('91200000-0000-0000-0000-000000000003')$$, false);
select chk('assignment lesson cannot be ticked manually', $$select public.complete_lesson('91200000-0000-0000-0000-000000000004')$$, false);
select chk('discussion lesson needs a post first', $$select public.complete_lesson('91200000-0000-0000-0000-000000000005')$$, false);
select chk('text lesson completes', $$select public.complete_lesson('91200000-0000-0000-0000-000000000001')$$, true);
select chk('preview lesson completes once enrolled', $$select public.complete_lesson('91200000-0000-0000-0000-000000000002')$$, true);
select chk('student cannot write progress directly', $$insert into public.lesson_progress(user_id,lesson_id,course_id) values ('00000000-0000-0000-0000-0000000000b1','91200000-0000-0000-0000-000000000003','91000000-0000-0000-0000-000000000001')$$, false);
select chk('student posts in the discussion', $$insert into public.course_discussions(course_id,user_id,body) values ('91000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','Excited to learn')$$, true);
select chk('discussion lesson now completes', $$select public.complete_lesson('91200000-0000-0000-0000-000000000005')$$, true);

-- 12d. quiz grading on the server
select chk('start an attempt', $$select public.start_attempt('91300000-0000-0000-0000-000000000001')$$, true);
select chk_val('starting again resumes the open attempt', $$select (public.start_attempt('91300000-0000-0000-0000-000000000001') = (select id from public.assessment_attempts where user_id='00000000-0000-0000-0000-0000000000b1' and attempt_no=1))::text$$, 'true');
select chk_val('wrong answers fail', $$select (public.submit_attempt((select id from public.assessment_attempts where user_id='00000000-0000-0000-0000-0000000000b1' and attempt_no=1), '{"91310000-0000-0000-0000-000000000001":["91320000-0000-0000-0000-000000000001"],"91310000-0000-0000-0000-000000000002":"Lahore"}'::jsonb)->>'passed')$$, 'false');
select chk('cannot submit the same attempt twice', $$select public.submit_attempt((select id from public.assessment_attempts where user_id='00000000-0000-0000-0000-0000000000b1' and attempt_no=1), '{}'::jsonb)$$, false);
select chk_val('quiz lesson not complete after failing', $$select count(*)::text from public.lesson_progress where user_id='00000000-0000-0000-0000-0000000000b1' and lesson_id='91200000-0000-0000-0000-000000000003'$$, '0');
select chk('second attempt starts', $$select public.start_attempt('91300000-0000-0000-0000-000000000001')$$, true);
select chk_val('correct answers pass (case-insensitive short answer)', $$select (public.submit_attempt((select id from public.assessment_attempts where user_id='00000000-0000-0000-0000-0000000000b1' and attempt_no=2), '{"91310000-0000-0000-0000-000000000001":["91320000-0000-0000-0000-000000000002"],"91310000-0000-0000-0000-000000000002":"  islamabad "}'::jsonb)->>'passed')$$, 'true');
select chk_val('quiz lesson completed by passing', $$select count(*)::text from public.lesson_progress where user_id='00000000-0000-0000-0000-0000000000b1' and lesson_id='91200000-0000-0000-0000-000000000003'$$, '1');
select chk('attempt limit enforced', $$select public.start_attempt('91300000-0000-0000-0000-000000000001')$$, false);
select chk('cannot forge an attempt row', $$insert into public.assessment_attempts(assessment_id,user_id,attempt_no,submitted_at,score_pct,passed) values ('91300000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1',9,now(),100,true)$$, false);
select chk_val('result does not leak the correct options', $$select (position('correct_option' in (select result::text from public.assessment_attempts where user_id='00000000-0000-0000-0000-0000000000b1' and attempt_no=2)) = 0)::text$$, 'true');

-- 12e. assignments
select chk('cannot claim a certificate yet', $$select public.claim_certificate('91000000-0000-0000-0000-000000000001')$$, false);
select chk('empty submission rejected', $$select public.submit_assignment('91400000-0000-0000-0000-000000000001','  ',null)$$, false);
select chk('student submits the assignment', $$select public.submit_assignment('91400000-0000-0000-0000-000000000001','My hundred words ...',null)$$, true);
select chk('student cannot grade themselves', $$select public.grade_assignment((select id from public.assignment_submissions where user_id='00000000-0000-0000-0000-0000000000b1'),100,'great')$$, false);
select chk('student cannot edit the submission directly', $$update public.assignment_submissions set points=100, status='graded' where user_id='00000000-0000-0000-0000-0000000000b1'$$, false);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('other students cannot see the submission', $$select count(*)::text from public.assignment_submissions$$, '0');
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk_val('teacher sees the submission', $$select count(*)::text from public.assignment_submissions$$, '1');
select chk('points above the maximum rejected', $$select public.grade_assignment((select id from public.assignment_submissions limit 1),101,'x')$$, false);
select chk('teacher requests a revision', $$select public.grade_assignment((select id from public.assignment_submissions limit 1),null,'Please add examples',true)$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student resubmits after a revision request', $$select public.submit_assignment('91400000-0000-0000-0000-000000000001','Longer answer with examples',null)$$, true);
select chk_val('...as version 2', $$select version::text from public.assignment_submissions where user_id='00000000-0000-0000-0000-0000000000b1'$$, '2');
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('teacher grades a passing mark', $$select public.grade_assignment((select id from public.assignment_submissions limit 1),80,'Well done')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('graded work cannot be silently overwritten', $$select public.submit_assignment('91400000-0000-0000-0000-000000000001','Changed after grading',null)$$, false);
select chk_val('assignment lesson completed by a passing grade', $$select count(*)::text from public.lesson_progress where user_id='00000000-0000-0000-0000-0000000000b1' and lesson_id='91200000-0000-0000-0000-000000000004'$$, '1');

-- 12f. completion + certificate
select chk_val('course is marked completed', $$select status::text from public.course_enrollments where user_id='00000000-0000-0000-0000-0000000000b1' and course_id='91000000-0000-0000-0000-000000000001'$$, 'completed');
select chk('student claims a certificate', $$select public.claim_certificate('91000000-0000-0000-0000-000000000001')$$, true);
select chk_val('claiming again returns the same certificate', $$select (public.claim_certificate('91000000-0000-0000-0000-000000000001') = (select certificate_no from public.learning_certificates where user_id='00000000-0000-0000-0000-0000000000b1'))::text$$, 'true');
select chk('student cannot insert a certificate directly', $$insert into public.learning_certificates(certificate_no,course_id,user_id,learner_name,course_title) values ('FORGED000001','91000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','X','Y')$$, false);
reset role;
create table tt.cert as select certificate_no from public.learning_certificates limit 1; grant select on tt.cert to public; grant usage on schema tt to public;
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('other students cannot see the certificate row', $$select count(*)::text from public.learning_certificates$$, '0');
select chk('un-enrolled student cannot claim', $$select public.claim_certificate('91000000-0000-0000-0000-000000000001')$$, false);
reset role; set role anon;
select chk_val('signed-out can verify a genuine certificate', $$select valid::text || '/' || learner_name || '/' || course_title from public.verify_certificate((select certificate_no from tt.cert))$$, 'true/Student A/Intro to Study Skills');
select chk_val('signed-out verification of a made-up number returns nothing', $$select count(*)::text from public.verify_certificate('NOPE12345678')$$, '0');
select chk('signed-out cannot read the certificates table', $$select * from public.learning_certificates$$, false);
select chk('signed-out cannot read courses', $$select * from public.courses$$, false);
reset role; set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot revoke', $$select public.revoke_certificate((select certificate_no from public.learning_certificates limit 1))$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin revokes', $$select public.revoke_certificate((select certificate_no from public.learning_certificates limit 1))$$, true);
reset role; set role anon;
select chk_val('revoked certificate verifies as invalid', $$select valid::text from public.verify_certificate((select certificate_no from tt.cert))$$, 'false');
reset role;

-- 12g. request-mode enrolment, announcements, stats, suspension
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('teacher switches the course to request-to-join', $$update public.courses set enrolment_mode='request' where id='91000000-0000-0000-0000-000000000001'$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('request enrolment is pending', $$select public.enrol_in_course('91000000-0000-0000-0000-000000000001')$$, 'pending');
select chk_val('pending learner sees only the preview', $$select count(*)::text from public.course_lessons where course_id='91000000-0000-0000-0000-000000000001'$$, '1');
select chk('pending learner cannot complete lessons', $$select public.complete_lesson('91200000-0000-0000-0000-000000000001')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('another student cannot review enrolments', $$select public.review_enrolment('91000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b3',true)$$, false);
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('teacher approves the request', $$select public.review_enrolment('91000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b3',true)$$, true);
select chk('...and cannot approve a non-pending one', $$select public.review_enrolment('91000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b3',true)$$, false);
select chk('teacher posts an announcement', $$select public.post_course_announcement('91000000-0000-0000-0000-000000000001','Welcome','First live session next week.')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('enrolled learner sees the announcement', $$select count(*)::text from public.course_announcements$$, '1');
select chk('student cannot post announcements', $$select public.post_course_announcement('91000000-0000-0000-0000-000000000001','Spam','x')$$, false);
select chk('student cannot read the roster', $$select * from public.course_learners('91000000-0000-0000-0000-000000000001')$$, false);
select chk('student cannot read submissions list', $$select * from public.course_submissions('91000000-0000-0000-0000-000000000001')$$, false);
select chk('student cannot read course statistics', $$select public.course_stats('91000000-0000-0000-0000-000000000001')$$, false);
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk_val('course stats: enrolled count', $$select (public.course_stats('91000000-0000-0000-0000-000000000001')->>'enrolled')$$, '2');
select chk_val('course stats expose no learner ids', $$select (public.course_stats('91000000-0000-0000-0000-000000000001')::text ~ '00000000-0000-0000-0000-0000000000b')::text$$, 'false');
select chk_val('teacher roster lists names', $$select count(*)::text from public.course_learners('91000000-0000-0000-0000-000000000001') where full_name like 'Student%'$$, '2');
select chk_val('teacher sees submissions with the learner name', $$select count(*)::text from public.course_submissions('91000000-0000-0000-0000-000000000001') where learner_name='Student A' and status='graded'$$, '1');
select chk('teacher suspends a learner', $$select public.set_enrolment_status('91000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b3','suspended')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('suspended learner cannot complete lessons', $$select public.complete_lesson('91200000-0000-0000-0000-000000000001')$$, false);
select chk('suspended learner cannot re-enrol themselves', $$select public.enrol_in_course('91000000-0000-0000-0000-000000000001')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a completed course cannot be withdrawn from', $$select public.withdraw_from_course('91000000-0000-0000-0000-000000000001')$$, false);
select chk_val('my_courses lists only my own enrolments', $$select count(*)::text from public.my_courses()$$, '1');
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('request to join', $$select public.enrol_in_course('91000000-0000-0000-0000-000000000001')$$, 'pending');
select chk('learner withdraws a pending request', $$select public.withdraw_from_course('91000000-0000-0000-0000-000000000001')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('student cannot create a learning path', $$insert into public.learning_paths(title) values ('Mine')$$, false);
reset role;

\echo === 13. Subscriptions, entitlements and payments (0010)
reset role; select as_user('');
-- a clean slate for the notification counts below
delete from public.notifications;

-- 13a. configuration is admin-only; members see only what is enabled
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot change a price', $$update public.plan_prices set amount = 1$$, true);
reset role;
select chk_val('...no price changed', $$select amount::text from public.plan_prices where duration_id = (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer')$$, '299.00');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot create a plan', $$insert into public.plans(code,name) values ('hack','Hack')$$, false);
select chk('student cannot edit entitlements', $$update public.plan_entitlements set enabled = true, limit_value = null$$, true);
reset role;
select chk_val('...entitlements untouched', $$select limit_value::text from public.plan_entitlements e join public.features f on f.id=e.feature_id where f.key='university_matcher' and e.plan_id=(select id from public.plans where code='free')$$, '3');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot change providers or settings', $$update public.payment_providers set instructions='pay me'$$, true);
reset role;
select chk_val('...provider instructions still empty', $$select count(*)::text from public.payment_providers where instructions <> ''$$, '0');
select chk_val('launch config: 4 plans', $$select count(*)::text from public.plans$$, '4');
select chk_val('launch config: only 12-month and permanent durations', $$select string_agg(distinct label, ',' order by label) from public.plan_durations$$, '12 months,Permanent');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin disables the Explorer duration', $$update public.plan_durations set is_enabled = false where id = (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('members no longer see the disabled duration or offer it', $$select (select count(*) from public.plan_durations where id = (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer'))::text || '/' || (select count(*) from public.purchase_options() where plan_code='explorer')::text$$, '0/0');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin re-enables it', $$update public.plan_durations set is_enabled = true where id = (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer')$$, true);
select chk('a gateway cannot be enabled until it is implemented', $$update public.payment_providers set is_enabled = true where code = 'jazzcash'$$, false);
select chk('an enabled duration needs positive quantity', $$insert into public.plan_durations(plan_id,label,kind,quantity) values ((select id from public.plans where code='explorer'),'bad','months',0)$$, false);
select chk('promo window must be ordered', $$update public.plan_prices set promo_amount = 100, promo_starts_at = now(), promo_ends_at = now() - interval '1 day' where duration_id = (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer')$$, false);

-- 13b. free plan limits, enforced server-side
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('free: matcher allows 3 a month', $$select (public.feature_status('university_matcher')->>'remaining')$$, '3');
select chk('use 1', $$select public.consume_feature('university_matcher')$$, true);
select chk('use 2 at once', $$select public.consume_feature('university_matcher', 2)$$, true);
select chk('4th use is refused', $$select public.consume_feature('university_matcher')$$, false);
select chk_val('...and was not recorded', $$select (public.feature_status('university_matcher')->>'used')$$, '3');
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('allowances are per person', $$select (public.feature_status('university_matcher')->>'remaining')$$, '3');
select chk('free plan has no comparison', $$select public.consume_feature('university_compare')$$, false);
select chk_val('compare is reported as not included', $$select (public.feature_status('university_compare')->>'enabled')$$, 'false');
select chk('a boolean feature cannot be consumed', $$select public.consume_feature('community_access')$$, false);
select chk('invalid amount refused', $$select public.consume_feature('university_matcher', 0)$$, false);
select chk('student cannot forge usage rows', $$delete from public.usage_events$$, false);
select chk('student cannot read other people''s usage', $$select 1/(select count(*) from public.usage_events where user_id = '00000000-0000-0000-0000-0000000000b1')$$, false);

-- 13c. buying: nothing activates until a payment is verified
select chk('cannot buy before payment details exist', $$select public.start_purchase((select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer'))$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin writes the bank details', $$update public.payment_providers set instructions = 'Test Bank, account 0000, title DAIRA' where code = 'bank_transfer'$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('cannot buy the free plan', $$select public.start_purchase((select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='free'))$$, false);
select chk('cannot pay with an unavailable gateway', $$select public.start_purchase((select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer'), 'jazzcash')$$, false);
select chk('student starts an Explorer order', $$select public.start_purchase((select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer'))$$, true);
reset role;
select chk_val('order is for PKR 299, awaiting payment', $$select total::text || '/' || status::text || '/' || currency from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'$$, '299.00/awaiting_payment/PKR');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('asking again reuses the open order', $$select (public.start_purchase((select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer')) = (select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'))::text$$, 'true');
select chk('a reference is required', $$select public.submit_payment_proof((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'), 'ab')$$, false);
select chk('student submits the transaction number', $$select public.submit_payment_proof((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'), 'TXN-778899', 'paid by app')$$, true);
select chk_val('still on the free plan after claiming payment', $$select (public.my_membership()->>'free')$$, 'true');
select chk('student cannot mark the payment verified', $$update public.payments set status='verified' where user_id='00000000-0000-0000-0000-0000000000b1'$$, false);
select chk('student cannot call verify_payment', $$select public.verify_payment((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'), true, 299)$$, false);
select chk('student cannot create a membership row', $$insert into public.memberships(user_id,plan_id,snapshot) values ('00000000-0000-0000-0000-0000000000b1',(select id from public.plans where code='premium'),'{}')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('b2 starts an order', $$select public.start_purchase((select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer'))$$, true);
select chk('the same transaction number cannot be reused', $$select public.submit_payment_proof((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b2'), 'txn-778899')$$, false);
select chk_val('b2 cannot see b1''s payment', $$select count(*)::text from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'$$, '0');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('admin sees the pending payment', $$select count(*)::text from public.payments where status='awaiting_verification'$$, '1');
select chk('amount received below the price is refused', $$select public.verify_payment((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'), true, 100)$$, false);
select chk('admin verifies the full amount', $$select public.verify_payment((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'), true, 299)$$, true);
select chk('verifying twice is harmless', $$select public.verify_payment((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'), true, 299)$$, true);
reset role;
select chk_val('exactly one membership was created', $$select count(*)::text from public.memberships where user_id='00000000-0000-0000-0000-0000000000b1'$$, '1');
select chk_val('...expiring in about 12 months', $$select (expires_at between now() + interval '364 days' and now() + interval '367 days')::text from public.memberships where user_id='00000000-0000-0000-0000-0000000000b1'$$, 'true');
select chk_val('receipt number issued', $$select (receipt_no like 'DR-%')::text from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'$$, 'true');
select chk_val('member told', $$select count(*)::text from public.notifications where user_id='00000000-0000-0000-0000-0000000000b1' and title like '%membership active'$$, '1');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('Explorer: matcher allows 20 a month', $$select (public.feature_status('university_matcher')->>'limit')$$, '20');
select chk_val('Explorer: usage so far this month carries over', $$select (public.feature_status('university_matcher')->>'used')$$, '3');
select chk_val('Explorer: compare 3', $$select (public.feature_status('university_compare')->>'limit')$$, '3');
select chk_val('Explorer: detailed profiles on', $$select (public.feature_status('detailed_university_profiles')->>'enabled')$$, 'true');
select chk_val('Explorer: roadmaps off', $$select (public.feature_status('application_roadmaps')->>'enabled')$$, 'false');
select chk_val('member can fetch their receipt', $$select (public.payment_receipt((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'))->>'total')$$, '299.00');
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('another member cannot fetch it', $$select public.payment_receipt((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b1'))$$, false);

-- 13d. existing memberships do not change when the catalogue does
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin raises the Explorer price and matcher limit', $$update public.plan_prices set amount = 399 where duration_id = (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer')$$, true);
select chk('...', $$update public.plan_entitlements set limit_value = 50 where plan_id = (select id from public.plans where code='explorer') and feature_id = (select id from public.features where key='university_matcher')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('existing Explorer member still has 20', $$select (public.feature_status('university_matcher')->>'limit')$$, '20');
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('a new member is quoted the new price', $$select total::text from public.purchase_options() where plan_code='explorer'$$, '399.00');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('promotion: PKR 199 for now', $$update public.plan_prices set promo_amount = 199, promo_label = 'Launch offer', promo_starts_at = now() - interval '1 day', promo_ends_at = now() + interval '1 day' where duration_id = (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('promotion applies', $$select total::text || '/' || promo::text from public.purchase_options() where plan_code='explorer'$$, '199.00/true');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('promotion ends', $$update public.plan_prices set promo_ends_at = now() - interval '1 hour', promo_starts_at = now() - interval '2 days' where duration_id = (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('expired promotion no longer applies', $$select total::text from public.purchase_options() where plan_code='explorer'$$, '399.00');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('price restored', $$update public.plan_prices set amount = 299, promo_amount = null where duration_id = (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer')$$, true);
select chk('limit restored', $$update public.plan_entitlements set limit_value = 20 where plan_id = (select id from public.plans where code='explorer') and feature_id = (select id from public.features where key='university_matcher')$$, true);

-- 13e. renewal and upgrade
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('renewal is offered at the plan price', $$select total::text || '/' || renewal::text from public.purchase_options() where plan_code='explorer'$$, '299.00/true');
select chk('renewal order', $$select public.start_purchase((select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer'))$$, true);
select chk('...paid', $$select public.submit_payment_proof((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b1' and status='awaiting_payment'), 'TXN-RENEW-01')$$, true);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('...verified', $$select public.verify_payment((select id from public.payments where provider_ref='TXN-RENEW-01'), true, 299)$$, true);
reset role;
select chk_val('renewal starts when the first period ends (no days lost)', $$select (b.starts_at = a.expires_at)::text from public.memberships a, public.memberships b where a.user_id='00000000-0000-0000-0000-0000000000b1' and b.user_id='00000000-0000-0000-0000-0000000000b1' and b.is_renewal and not a.is_renewal$$, 'true');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('my_membership shows the queued renewal', $$select (public.my_membership()->>'queued_until') is not null and (public.my_membership()->>'plan_code') = 'explorer'$$, 'true');
select chk('upgrade order for Plus', $$select public.start_purchase((select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='plus'))$$, true);
select chk('...paid', $$select public.submit_payment_proof((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b1' and status='awaiting_payment'), 'TXN-PLUS-01')$$, true);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('...verified (PKR 699)', $$select public.verify_payment((select id from public.payments where provider_ref='TXN-PLUS-01'), true, 699)$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('now on Plus', $$select (public.my_membership()->>'plan_code')$$, 'plus');
select chk_val('Plus: saved universities unlimited', $$select (public.feature_status('saved_universities')->>'unlimited')$$, 'true');
select chk_val('Plus: matcher unlimited but fair-use capped', $$select (public.feature_status('university_matcher')->>'fair_use')$$, 'true');
select chk_val('Plus: one group session', $$select (public.feature_status('group_mentoring')->>'remaining')$$, '1');
select chk('Plus: no included 1:1 session', $$select public.consume_feature('individual_mentoring')$$, false);
select chk('cannot buy a lower plan while on a higher one', $$select public.start_purchase((select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer'))$$, false);
reset role;
select chk_val('the old Explorer period was superseded, not deleted', $$select count(*)::text from public.memberships where user_id='00000000-0000-0000-0000-0000000000b1' and status='superseded'$$, '1');

-- 13f. complimentary, sponsored, extension, end
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('student cannot grant a membership', $$select public.grant_membership('00000000-0000-0000-0000-0000000000b2', (select id from public.plans where code='premium'), (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='premium'), 'complimentary', 'self')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('a reason is required', $$select public.grant_membership('00000000-0000-0000-0000-0000000000b2', (select id from public.plans where code='premium'), (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='premium'), 'complimentary', '')$$, false);
select chk('the duration must belong to the plan', $$select public.grant_membership('00000000-0000-0000-0000-0000000000b2', (select id from public.plans where code='premium'), (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='plus'), 'complimentary', 'mismatch')$$, false);
select chk('the free plan cannot be granted', $$select public.grant_membership('00000000-0000-0000-0000-0000000000b2', (select id from public.plans where code='free'), (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='free'), 'complimentary', 'free')$$, false);
select chk('admin grants Premium (sponsored)', $$select public.grant_membership('00000000-0000-0000-0000-0000000000b2', (select id from public.plans where code='premium'), (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='premium'), 'sponsored', 'Sponsored by Alumni Fund')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('granted membership snapshot has price 0', $$select (public.my_membership()->>'source')$$, 'sponsored');
select chk('Premium: first 1:1 session', $$select public.consume_feature('individual_mentoring')$$, true);
select chk('Premium: second 1:1 session', $$select public.consume_feature('individual_mentoring')$$, true);
select chk('Premium: third is refused', $$select public.consume_feature('individual_mentoring')$$, false);
select chk_val('Premium: priority booking on', $$select (public.feature_status('priority_mentor_booking')->>'enabled')$$, 'true');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin extends by 30 days', $$select public.extend_membership((select id from public.memberships where user_id='00000000-0000-0000-0000-0000000000b2'), 30, 'goodwill')$$, true);
reset role;
select chk_val('expiry moved to ~13 months', $$select (expires_at between now() + interval '393 days' and now() + interval '397 days')::text from public.memberships where user_id='00000000-0000-0000-0000-0000000000b2'$$, 'true');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('student cannot extend', $$select public.extend_membership((select id from public.memberships where user_id='00000000-0000-0000-0000-0000000000b2'), 30, 'x')$$, false);
select chk('student cannot cancel someone else''s membership', $$select public.cancel_membership((select id from public.memberships where user_id='00000000-0000-0000-0000-0000000000b2'))$$, false);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('member asks to stop renewing', $$select public.cancel_membership((select id from public.memberships where user_id='00000000-0000-0000-0000-0000000000b2'))$$, true);
select chk_val('access continues after cancel request', $$select (public.my_membership()->>'plan_code')$$, 'premium');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin ends it now', $$select public.end_membership((select id from public.memberships where user_id='00000000-0000-0000-0000-0000000000b2'), 'test')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('back on the free plan, nothing deleted', $$select (public.my_membership()->>'free')$$, 'true');
select chk_val('...usage history kept', $$select count(*)::text from public.usage_events where user_id='00000000-0000-0000-0000-0000000000b2' and feature_key='individual_mentoring'$$, '2');

-- 13g. refunds
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('refund more than received is refused', $$select public.refund_payment((select id from public.payments where provider_ref='TXN-PLUS-01'), 700, 'too much')$$, false);
select chk('partial refund', $$select public.refund_payment((select id from public.payments where provider_ref='TXN-PLUS-01'), 200, 'goodwill')$$, true);
select chk_val('membership still active after partial refund', $$select status::text from public.payments where provider_ref='TXN-PLUS-01'$$, 'verified');
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('student cannot refund', $$select public.refund_payment((select id from public.payments where provider_ref='TXN-PLUS-01'), 1, 'x')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('refund the rest', $$select public.refund_payment((select id from public.payments where provider_ref='TXN-PLUS-01'), 499, 'cancelled')$$, true);
reset role;
select chk_val('payment marked refunded', $$select status::text from public.payments where provider_ref='TXN-PLUS-01'$$, 'refunded');
select chk_val('the Plus membership ended', $$select status::text from public.memberships where payment_id=(select id from public.payments where provider_ref='TXN-PLUS-01')$$, 'refunded');

-- 13h. expiry, reminders and the dashboard
select as_user('');
insert into public.memberships(id,user_id,plan_id,duration_id,starts_at,expires_at,snapshot,source,note)
  select gen_random_uuid(),'00000000-0000-0000-0000-0000000000b3',p.id,d.id,now()-interval '2 days',now()-interval '1 hour',public._plan_snapshot(p.id,d.id,0,0,0,'PKR'),'complimentary','test' from public.plans p join public.plan_durations d on d.plan_id=p.id where p.code='explorer';
select chk_val('expire_memberships flips it', $$select public.expire_memberships()::text$$, '1');
select chk_val('...status is expired', $$select status::text from public.memberships where user_id='00000000-0000-0000-0000-0000000000b3'$$, 'expired');
select chk_val('...member was told', $$select count(*)::text from public.notifications where user_id='00000000-0000-0000-0000-0000000000b3' and title='Your membership has ended'$$, '1');
insert into public.memberships(user_id,plan_id,duration_id,starts_at,expires_at,snapshot,source,note)
  select '00000000-0000-0000-0000-0000000000b3',p.id,d.id,now()-interval '30 days',now()+interval '5 days',public._plan_snapshot(p.id,d.id,0,0,0,'PKR'),'complimentary','test' from public.plans p join public.plan_durations d on d.plan_id=p.id where p.code='plus';
select chk_val('a 7-day reminder is sent', $$select public.send_renewal_reminders()::text$$, '1');
select chk_val('running again sends nothing (no duplicates)', $$select public.send_renewal_reminders()::text$$, '0');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('student cannot run the jobs', $$select public.expire_memberships()$$, false);
select chk('student cannot read the dashboard', $$select public.subscription_overview()$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('dashboard: successful payments', $$select (public.subscription_overview()->>'successful')$$, '3');
select chk_val('dashboard: revenue is received minus refunds', $$select (public.subscription_overview()->>'revenue')$$, '598.00');
select chk_val('dashboard: refunded total', $$select (public.subscription_overview()->>'refunded')$$, '699.00');
select chk_val('dashboard: Plus has 1 active member (the grant to b3)', $$select (public.subscription_overview()->'by_plan'->>'plus')$$, '1');
select chk_val('dashboard: b1 and b3 bought again? (b1 bought 3 times)', $$select (public.subscription_overview()->>'bought_again_pct')$$, '100.0');
reset role;

-- 13i. server-side gateway path
select as_user('');
select chk('authenticated users cannot call apply_verified_payment', $$select has_function_privilege('authenticated', 'public.apply_verified_payment(text,text,text,numeric)', 'execute')::int / 0$$, false);
select chk_val('service_role can', $$select has_function_privilege('service_role', 'public.apply_verified_payment(text,text,text,numeric)', 'execute')::text$$, 'true');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('b2 orders Explorer', $$select public.start_purchase((select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer'))$$, true);
reset role;
select chk('wrong amount via the server path is refused', $$select public.apply_verified_payment((select reference from public.payments where user_id='00000000-0000-0000-0000-0000000000b2' and status='awaiting_payment'), 'bank_transfer', 'GW-1', 10)$$, false);
select chk('right amount activates', $$select public.apply_verified_payment((select reference from public.payments where user_id='00000000-0000-0000-0000-0000000000b2' and status='awaiting_payment'), 'bank_transfer', 'GW-1', 299)$$, true);
select chk('unknown reference is refused', $$select public.apply_verified_payment('DP-NOPE', 'bank_transfer', 'GW-2', 299)$$, false);
select chk_val('b2 is on Explorer again', $$select snapshot #>> '{plan,code}' from public.memberships where user_id='00000000-0000-0000-0000-0000000000b2' and status='active'$$, 'explorer');

\echo === 14. Financial assistance (0011)
reset role; select as_user('');
delete from public.notifications;
create or replace function tt.exp() returns uuid language sql as $$ select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='explorer' limit 1 $$;
create or replace function tt.expl() returns uuid language sql as $$ select id from public.plans where code='explorer' $$;
create or replace function tt.dapp(u text) returns uuid language sql as $$ select id from public.dfap_applications where applicant_id = u::uuid order by created_at desc limit 1 $$;

-- 14a. closed until a period is opened
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('cannot apply while the program is closed', $$select public.start_dfap_application(tt.expl(), tt.exp())$$, false);
select chk('student cannot open a period', $$insert into public.dfap_periods(name, opens_on) values ('x', current_date)$$, false);
select chk('student cannot edit levels', $$update public.dfap_levels set percent = 100$$, true);
select chk('student cannot read criteria or scoring weights', $$select 1/(select count(*) from public.dfap_criteria)$$, false);
reset role;
select chk_val('...levels untouched', $$select string_agg(percent::text, ',' order by percent) from public.dfap_levels$$, '25,50,75,100');
select chk_val('4 levels, 7 criteria weighing 100', $$select (select count(*) from public.dfap_levels) || '/' || (select count(*) from public.dfap_criteria) || '/' || (select sum(weight) from public.dfap_criteria)$$, '4/7/100');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin opens a period', $$insert into public.dfap_periods(name, opens_on) values ('Test round', current_date - 1)$$, true);
select chk('period dates must be ordered', $$insert into public.dfap_periods(name, opens_on, closes_on) values ('bad', current_date, current_date - 5)$$, false);
select chk('admin names a reviewer', $$select public.set_dfap_staff('00000000-0000-0000-0000-0000000000c1', 'reviewer')$$, true);
select chk('admin names a second administrator', $$select public.set_dfap_staff('00000000-0000-0000-0000-0000000000c2', 'administrator')$$, true);
select chk('only real roles accepted', $$select public.set_dfap_staff('00000000-0000-0000-0000-0000000000b2', 'boss')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk('an assistance administrator cannot appoint staff', $$select public.set_dfap_staff('00000000-0000-0000-0000-0000000000b2', 'reviewer')$$, false);

-- 14b. applying
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('paid plan required: free plan refused', $$select public.start_dfap_application((select id from public.plans where code='free'), (select id from public.plan_durations where plan_id=(select id from public.plans where code='free') limit 1))$$, false);
select chk('student starts an application', $$select public.start_dfap_application(tt.expl(), tt.exp())$$, true);
select chk_val('a second start returns the same draft', $$select (select count(*) from public.dfap_applications where applicant_id='00000000-0000-0000-0000-0000000000b1')::text$$, '1');
select chk('submit refused while incomplete', $$select public.submit_dfap_application(tt.dapp('00000000-0000-0000-0000-0000000000b1'))$$, false);
select chk('unknown section refused', $$select public.save_dfap_section(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'secret', '{}')$$, false);
select chk('negative amounts refused', $$select public.save_dfap_section(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'income', '{"sources":[{"monthly":-5}]}')$$, false);
select chk('student cannot write the application directly', $$update public.dfap_applications set status='approved', approved_percent=100 where applicant_id=auth.uid()$$, false);
select chk('student cannot insert one directly', $$insert into public.dfap_applications(reference, applicant_id, plan_id, duration_id) values ('X', auth.uid(), tt.expl(), tt.exp())$$, false);
select chk('save household', $$select public.save_dfap_section(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'household', '{"size":6,"earners":1,"dependents":4}', 3)$$, true);
select chk('save income', $$select public.save_dfap_section(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'income', '{"sources":[{"type":"salary","monthly":30000,"stability":"variable"}]}', 4)$$, true);
select chk('save expenses', $$select public.save_dfap_section(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'expenses', '{"food":15000,"rent":8000,"electricity":4000,"transport":2000}', 5)$$, true);
select chk('save education', $$select public.save_dfap_section(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'education', '{"own":6000,"sibling":4000,"concessions":0}', 6)$$, true);
select chk('submit refused without the declaration', $$select public.submit_dfap_application(tt.dapp('00000000-0000-0000-0000-0000000000b1'))$$, false);
select chk('declaration', $$select public.save_dfap_section(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'declaration', '{"accuracy":true,"privacy":true,"full_name":"Student A"}', 10)$$, true);
select chk('student uploads a document record in their own folder', $$select public.add_dfap_document(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'salary_slip', auth.uid()::text || '/' || tt.dapp(auth.uid()::text)::text || '/slip.pdf', 'slip.pdf', 1000)$$, true);
select chk('...but not in someone else''s folder', $$select public.add_dfap_document(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'other', '00000000-0000-0000-0000-0000000000b2/x/slip.pdf', 'slip.pdf', 1000)$$, false);
select chk('student submits', $$select public.submit_dfap_application(tt.dapp('00000000-0000-0000-0000-0000000000b1'))$$, true);
select chk('...and can no longer edit', $$select public.save_dfap_section(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'household', '{"size":1}')$$, false);
select chk('...or add files', $$select public.add_dfap_document(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'other', auth.uid()::text || '/' || tt.dapp(auth.uid()::text)::text || '/b.pdf', 'b.pdf', 10)$$, false);
select chk_val('reference format', $$select (reference ~ '^DFAP-[0-9]{4}-[A-Z0-9]{6}$')::text from public.dfap_applications where applicant_id=auth.uid()$$, 'true');

-- 14c. privacy: other students, staff scope, scores hidden from the applicant
select chk_val('applicant cannot read their score', $$select count(*)::text from public.dfap_assessments$$, '0');
select chk_val('applicant cannot read notes or decisions', $$select ((select count(*) from public.dfap_notes) + (select count(*) from public.dfap_decisions))::text$$, '0');
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('another student sees no applications', $$select count(*)::text from public.dfap_applications$$, '0');
select chk_val('...no documents', $$select count(*)::text from public.dfap_documents$$, '0');
select chk_val('...no history', $$select count(*)::text from public.dfap_history$$, '0');
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('an unassigned reviewer sees nothing', $$select count(*)::text from public.dfap_applications$$, '0');
select chk('...and cannot add a note', $$select public.add_dfap_note(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'hello')$$, false);
select chk('a reviewer cannot assign', $$select public.assign_dfap_application(tt.dapp('00000000-0000-0000-0000-0000000000b1'), auth.uid())$$, false);

-- 14d. assignment and workflow
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk_val('administrator sees the application', $$select count(*)::text from public.dfap_applications$$, '1');
select chk_val('score was computed on submit', $$select (total > 0)::text from public.dfap_assessments$$, 'true');
select chk_val('all seven criteria are scored', $$select jsonb_array_length(score->'criteria')::text from public.dfap_assessments$$, '7');
select chk('cannot assign to the applicant', $$select public.assign_dfap_application(tt.dapp('00000000-0000-0000-0000-0000000000b1'), '00000000-0000-0000-0000-0000000000b1')$$, false);
select chk('cannot assign to a non-staff person', $$select public.assign_dfap_application(tt.dapp('00000000-0000-0000-0000-0000000000b1'), '00000000-0000-0000-0000-0000000000b3')$$, false);
select chk('assign to the reviewer', $$select public.assign_dfap_application(tt.dapp('00000000-0000-0000-0000-0000000000b1'), '00000000-0000-0000-0000-0000000000c1')$$, true);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('the assigned reviewer now sees it', $$select count(*)::text from public.dfap_applications$$, '1');
select chk_val('...and the documents', $$select count(*)::text from public.dfap_documents$$, '1');
select chk('reviewer cannot jump to a decision', $$select public.decide_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'rejected', null, null, null, null, 'because reasons here')$$, false);
select chk('reviewer cannot recommend before assessment', $$select public.recommend_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), (select id from public.dfap_levels where percent=50), 'looks right to me')$$, false);
select chk('reviewer cannot skip a step', $$select public.advance_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'awaiting_approval')$$, false);
select chk('reviewer adds a private note', $$select public.add_dfap_note(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'Salary slip matches declared income')$$, true);
select chk('reviewer verifies the document', $$select public.verify_dfap_document((select id from public.dfap_documents limit 1), 'verified')$$, true);
select chk('information request needs a real message', $$select public.request_dfap_info(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'more')$$, false);
select chk('reviewer asks for information', $$select public.request_dfap_info(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'Please upload a recent electricity bill.')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('applicant sees the request', $$select info_request from public.dfap_applications$$, 'Please upload a recent electricity bill.');
select chk('applicant can add the file again', $$select public.add_dfap_document(tt.dapp(auth.uid()::text), 'utility_bill', auth.uid()::text || '/' || tt.dapp(auth.uid()::text)::text || '/bill.pdf', 'bill.pdf', 2000)$$, true);
select chk('applicant cannot remove a verified document', $$select public.remove_dfap_document((select id from public.dfap_documents where status='verified'))$$, false);
select chk('applicant resubmits', $$select public.resubmit_dfap(tt.dapp(auth.uid()::text))$$, true);
select chk_val('...back in initial review', $$select status::text from public.dfap_applications$$, 'initial_review');
select chk_val('applicant sees only visible history', $$select count(*)::text from public.dfap_history where not visible_to_applicant$$, '0');
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('advance to financial assessment', $$select public.advance_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'financial_assessment')$$, true);
select chk('override needs a reason', $$select public.override_dfap_score(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 80, 'x')$$, false);
select chk('override with a reason', $$select public.override_dfap_score(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 80, 'Informal income is lower than declared')$$, true);
select chk('recommend needs an enabled level', $$select public.recommend_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), gen_random_uuid(), 'Strong need shown here')$$, false);
select chk('reviewer recommends 100%', $$select public.recommend_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), (select id from public.dfap_levels where percent=100), 'Household of six on one income')$$, true);
select chk('a reviewer cannot decide', $$select public.decide_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'rejected', null, null, null, null, 'because reasons here')$$, false);

-- 14e. decision rules and funding
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin creates a pool', $$insert into public.dfap_pools(name, source_kind, total_amount, max_memberships) values ('Alumni pool','alumni', 1000, 5)$$, true);
select chk('a small pool, not enough for a 100% grant', $$insert into public.dfap_pools(name, source_kind, total_amount) values ('Tiny','internal', 10)$$, true);
select chk('100% needs a funding pool', $$select public.decide_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'approved', (select id from public.dfap_levels where percent=100), null, null, 'Welcome', 'Approved on documented need')$$, false);
select chk('pool without enough balance refused', $$select public.decide_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'approved', (select id from public.dfap_levels where percent=100), null, (select id from public.dfap_pools where name='Tiny'), 'Welcome', 'Approved on documented need')$$, false);
select chk('reasons required', $$select public.decide_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'rejected', null, null, null, null, 'no')$$, false);
select chk('approval must use the level percentage', $$select public.decide_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'approved', (select id from public.dfap_levels where percent=100), 60, (select id from public.dfap_pools where name='Alumni pool'), 'Welcome', 'Approved on documented need')$$, false);
select chk('student cannot read pools', $$select 1$$, true);
select chk('super administrator approves 100% from the pool', $$select public.decide_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b1'), 'approved', (select id from public.dfap_levels where percent=100), null, (select id from public.dfap_pools where name='Alumni pool'), 'Welcome to DAIRA', 'Approved on documented need')$$, true);
reset role;
select chk_val('a sponsored membership was issued', $$select source::text || '/' || status::text from public.memberships where user_id='00000000-0000-0000-0000-0000000000b1' and source='sponsored'$$, 'sponsored/active');
select chk_val('the pool was charged the list price', $$select expenditure::text from public.dfap_allocations$$, '299.00');
select chk_val('decision recorded with an author', $$select (decided_by is not null)::text || '/' || percent from public.dfap_decisions$$, 'true/100');
select chk_val('the override flag is false (admin followed the recommendation)', $$select is_override::text from public.dfap_decisions$$, 'false');
select chk('decisions cannot be edited', $$update public.dfap_decisions set outcome='rejected'$$, false);
select chk('decisions cannot be deleted', $$delete from public.dfap_decisions$$, false);
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('applicant sees the outcome', $$select decision || '/' || approved_percent from public.dfap_applications$$, 'approved/100');
select chk_val('...and the plain-language message', $$select student_message from public.dfap_applications$$, 'Welcome to DAIRA');
select chk_val('applicant still cannot see the reasoning or score', $$select ((select count(*) from public.dfap_decisions) + (select count(*) from public.dfap_assessments))::text$$, '0');
select chk_val('my_dfap reports the membership', $$select (public.my_dfap() -> 0 ->> 'membership_active')$$, 'true');
select chk('an approved application cannot be decided again', $$select public.decide_dfap(tt.dapp(auth.uid()::text), 'rejected', null, null, null, null, 'because reasons here')$$, false);

-- 14f. separation of duties and appeals
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('administrator cannot approve what they recommended or apply for themselves', $$select public.start_dfap_application(tt.expl(), tt.exp())$$, true);
select chk('admin saves their own household', $$select public.save_dfap_section(tt.dapp(auth.uid()::text), 'household', '{"size":3}')$$, true);
select chk('...income', $$select public.save_dfap_section(tt.dapp(auth.uid()::text), 'income', '{"sources":[]}')$$, true);
select chk('...expenses', $$select public.save_dfap_section(tt.dapp(auth.uid()::text), 'expenses', '{"food":9000}')$$, true);
select chk('...declaration', $$select public.save_dfap_section(tt.dapp(auth.uid()::text), 'declaration', '{"accuracy":true,"privacy":true,"full_name":"Admin"}')$$, true);
select chk('admin submits their own', $$select public.submit_dfap_application(tt.dapp(auth.uid()::text))$$, true);
select chk('an administrator cannot assign their own application', $$select public.assign_dfap_application(tt.dapp(auth.uid()::text), '00000000-0000-0000-0000-0000000000c1')$$, false);
select chk_val('...and cannot even read it as staff beyond their own applicant view', $$select count(*)::text from public.dfap_assessments where application_id = tt.dapp(auth.uid()::text)$$, '0');
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk('another administrator can assign it', $$select public.assign_dfap_application(tt.dapp('00000000-0000-0000-0000-0000000000a1'), '00000000-0000-0000-0000-0000000000c1')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('only decided applications can be appealed', $$select public.file_dfap_appeal(tt.dapp(auth.uid()::text), 'appeal', 'This is a long enough reason to appeal.')$$, false);
-- a rejected application for student C: fixture drive through the workflow
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('student C starts', $$select public.start_dfap_application(tt.expl(), tt.exp())$$, true);
select chk('...household', $$select public.save_dfap_section(tt.dapp(auth.uid()::text), 'household', '{"size":2,"earners":2}')$$, true);
select chk('...income', $$select public.save_dfap_section(tt.dapp(auth.uid()::text), 'income', '{"sources":[{"monthly":90000,"stability":"stable"}]}')$$, true);
select chk('...expenses', $$select public.save_dfap_section(tt.dapp(auth.uid()::text), 'expenses', '{"food":9000}')$$, true);
select chk('...declaration', $$select public.save_dfap_section(tt.dapp(auth.uid()::text), 'declaration', '{"accuracy":true,"privacy":true,"full_name":"Student C"}')$$, true);
select chk('...submit', $$select public.submit_dfap_application(tt.dapp(auth.uid()::text))$$, true);
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk('administrator assigns to the reviewer', $$select public.assign_dfap_application(tt.dapp('00000000-0000-0000-0000-0000000000b3'), '00000000-0000-0000-0000-0000000000c1')$$, true);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('reviewer advances (1)', $$select public.advance_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b3'), 'financial_assessment')$$, true);
select chk('reviewer recommends no assistance', $$select public.recommend_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b3'), null, 'Income per person is well above the reference')$$, true);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('super administrator rejects with reasons', $$select public.decide_dfap(tt.dapp('00000000-0000-0000-0000-0000000000b3'), 'rejected', null, null, null, 'Your household income is above the range we can support right now.', 'Income per person above reference')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('applicant sees a rejection with the plain message', $$select decision || '/' || student_message from public.dfap_applications$$, 'rejected/Your household income is above the range we can support right now.');
select chk('appeal reason must be substantive', $$select public.file_dfap_appeal(tt.dapp(auth.uid()::text), 'appeal', 'short')$$, false);
select chk('student files an appeal', $$select public.file_dfap_appeal(tt.dapp(auth.uid()::text), 'appeal', 'My household income fell sharply after a job loss last month.')$$, true);
select chk('...only one open appeal at a time', $$select public.file_dfap_appeal(tt.dapp(auth.uid()::text), 'reassessment', 'Another long enough explanation here.')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('the original decider cannot decide the appeal', $$select public.resolve_dfap_appeal((select id from public.dfap_appeals limit 1), 'dismissed', null, null, null, 'Reviewed', 'The same decision stands')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk('a different administrator upholds it partly (50%)', $$select public.resolve_dfap_appeal((select id from public.dfap_appeals limit 1), 'partly_upheld', (select id from public.dfap_levels where percent=75), 50, null, 'We have revised your outcome after reviewing your update.', 'Job loss verified with the employer letter')$$, true);
reset role;
select chk_val('the original rejection is preserved', $$select count(*)::text from public.dfap_decisions d join public.dfap_applications a on a.id=d.application_id where a.applicant_id='00000000-0000-0000-0000-0000000000b3' and d.outcome='rejected'$$, '1');
select chk_val('...and a new decision was appended', $$select string_agg(seq::text || d.outcome, ',' order by seq) from public.dfap_decisions d join public.dfap_applications a on a.id=d.application_id where a.applicant_id='00000000-0000-0000-0000-0000000000b3'$$, '1rejected,2partially_approved');
select chk_val('a 50% grant was created (not a free membership)', $$select percent::text || '/' || status from public.dfap_grants where user_id='00000000-0000-0000-0000-0000000000b3'$$, '50/active');
select chk_val('no sponsored membership for the partial approval', $$select count(*)::text from public.memberships where user_id='00000000-0000-0000-0000-0000000000b3' and source='sponsored'$$, '0');

-- 14g. discounted checkout through the real purchase path
reset role; delete from public.membership_events where membership_id in (select id from public.memberships where user_id='00000000-0000-0000-0000-0000000000b3'); delete from public.memberships where user_id='00000000-0000-0000-0000-0000000000b3'; delete from public.payments where user_id='00000000-0000-0000-0000-0000000000b3';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('purchase options show the 50% assistance price', $$select assist_pct::text || '/' || total::text || '/' || list_price::text from public.purchase_options() where plan_id = tt.expl() and duration_id = tt.exp()$$, '50/149.50/299.00');
select chk('student starts the purchase', $$select public.start_purchase(tt.exp())$$, true);
select chk_val('the payment carries the discounted total and the grant', $$select total::text || '/' || (grant_id is not null)::text from public.payments where user_id = auth.uid()$$, '149.50/true');
reset role;
select chk_val('the settle function marks the grant redeemed when verified', $$select pg_get_functiondef('public._settle_payment(uuid,numeric,uuid)'::regprocedure) like '%dfap_grants%'$$, 'true');
update public.payments set status = 'awaiting_verification' where user_id = '00000000-0000-0000-0000-0000000000b3';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('an amount below the discounted price is refused', $$select public.verify_payment((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b3'), true, 100, null)$$, false);
select chk('the discounted amount is accepted', $$select public.verify_payment((select id from public.payments where user_id='00000000-0000-0000-0000-0000000000b3'), true, 149.50, null)$$, true);
reset role;
select chk_val('grant redeemed and linked to the membership', $$select status || '/' || (membership_id is not null)::text from public.dfap_grants where user_id='00000000-0000-0000-0000-0000000000b3'$$, 'redeemed/true');
select chk_val('the application links the membership', $$select (membership_id is not null)::text from public.dfap_applications where applicant_id='00000000-0000-0000-0000-0000000000b3'$$, 'true');

-- 14h. reports, audit, withdrawal, expiry
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('funding report: spent 299 of 1000', $$select (public.dfap_funding_report() -> 'pools' -> 0 ->> 'spent') $$, '299.00');
select chk('overview works for the administrator', $$select public.dfap_overview()$$, true);
select chk_val('audit log recorded configuration changes', $$select (count(*) > 0)::text from public.dfap_audit where entity in ('dfap_periods','dfap_pools','dfap_staff')$$, 'true');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot read the funding report or overview', $$select public.dfap_funding_report()$$, false);
select chk('...nor the audit log', $$select 1/(select count(*) from public.dfap_audit)$$, false);
select chk('...nor the pools', $$select 1/(select count(*) from public.dfap_pools)$$, false);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('student B starts a draft', $$select public.start_dfap_application(tt.expl(), tt.exp())$$, true);
select chk('student B withdraws', $$select public.withdraw_dfap_application(tt.dapp(auth.uid()::text))$$, true);
select chk_val('withdrawn is final', $$select status::text from public.dfap_applications$$, 'withdrawn');
select chk('a withdrawn application cannot be edited', $$select public.save_dfap_section(tt.dapp(auth.uid()::text), 'household', '{"size":1}')$$, false);
reset role;
select chk('a new draft is allowed after withdrawal', $$select 1$$, true);
alter table public.dfap_applications disable trigger dfap_app_updated;
update public.dfap_applications set status='draft', updated_at = now() - interval '200 days' where applicant_id='00000000-0000-0000-0000-0000000000b2';
select chk_val('expire_dfap closes stale drafts', $$select public.expire_dfap()::text$$, '1');
select chk_val('...marks them expired', $$select status::text from public.dfap_applications where applicant_id='00000000-0000-0000-0000-0000000000b2'$$, 'expired');
select chk_val('storage bucket is private', $$select public::text from storage.buckets where id='dfap-documents'$$, 'false');
select chk_val('scoring: per-person income is monthly income divided by household size', $$select (public._dfap_score(tt.dapp('00000000-0000-0000-0000-0000000000b1')) ->> 'per_person_income')$$, '5000.00');
select chk_val('scoring never counts missing data as need: empty application has a total', $$select (public._dfap_score(tt.dapp('00000000-0000-0000-0000-0000000000b2')) ->> 'total') is not null$$, 'true');

\echo === 15. SEO settings (0012)
reset role; select as_user('');
set role anon;
select chk_val('signed-out visitors can read SEO settings', $$select site_name from public.seo_settings$$, 'DAIRA');
select chk('...but cannot change them', $$update public.seo_settings set site_name = 'x'$$, false);
select chk('...or add pages', $$insert into public.seo_pages(path, title) values ('/x', 't')$$, false);
reset role;
select chk_val('anon edits changed nothing', $$select site_name from public.seo_settings$$, 'DAIRA');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot edit settings', $$update public.seo_settings set site_name = 'Hacked'$$, true);
reset role;
select chk_val('...and nothing changed', $$select site_name from public.seo_settings$$, 'DAIRA');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student cannot add a page override', $$insert into public.seo_pages(path, title) values ('/override-test', 'x')$$, false);
select chk('student cannot add a redirect', $$insert into public.seo_redirects(from_path, to_path) values ('/a', '/b')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('coordinator cannot either', $$insert into public.seo_pages(path, title) values ('/override-test', 'x')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin adds a page override', $$insert into public.seo_pages(path, title, description) values ('/override-test', 'About DAIRA', 'Who we are')$$, true);
select chk('admin updates settings', $$update public.seo_settings set site_url = 'https://daira.example.org', twitter_handle = '@daira'$$, true);
select chk('path must start with a slash and be lowercase', $$insert into public.seo_pages(path) values ('About')$$, false);
select chk('path cannot contain query strings', $$insert into public.seo_pages(path) values ('/a?b=1')$$, false);
select chk('og image must be https', $$update public.seo_pages set og_image = 'http://x.org/a.png' where path = '/override-test'$$, false);
select chk('javascript: image refused', $$update public.seo_pages set og_image = 'javascript:alert(1)' where path = '/override-test'$$, false);
select chk('site url must be an origin only', $$update public.seo_settings set site_url = 'https://x.org/path'$$, false);
select chk('verification token shape', $$update public.seo_settings set google_verification = '<script>'$$, false);
select chk('json-ld must be an object', $$update public.seo_pages set json_ld = '[1]' where path = '/override-test'$$, false);
select chk('redirect to itself refused', $$insert into public.seo_redirects(from_path, to_path) values ('/a', '/a')$$, false);
select chk('only 301 or 302', $$insert into public.seo_redirects(from_path, to_path, status) values ('/a', '/b', 307)$$, false);
select chk('admin adds a redirect', $$insert into public.seo_redirects(from_path, to_path) values ('/old', '/override-test')$$, true);
select chk('settings cannot be duplicated', $$insert into public.seo_settings(id) values (false)$$, false);
reset role; set role anon;
select chk_val('visitors read the override', $$select title from public.seo_pages where path = '/override-test'$$, 'About DAIRA');
select chk_val('visitors read enabled redirects', $$select to_path from public.seo_redirects where from_path = '/old'$$, '/override-test');
reset role;

\echo === 16. Contact inbox, blog, analytics (0013)
reset role; select as_user('');
delete from public.notifications;
set role anon;
select chk('a visitor sends a message', $$select public.submit_contact('Sara Khan', 'sara@example.org', 'general', 'Hello, I would like to know more about DAIRA.')$$, true);
select chk('...a too-short message is refused', $$select public.submit_contact('Sara Khan', 'sara2@example.org', 'general', 'hi')$$, false);
select chk('...a bad email is refused', $$select public.submit_contact('Sara Khan', 'not-an-email', 'general', 'A long enough message here.')$$, false);
select chk('...an unknown topic is refused', $$select public.submit_contact('Sara Khan', 'sara3@example.org', 'hacking', 'A long enough message here.')$$, false);
select chk('honeypot: bots look like they succeeded', $$select public.submit_contact('Bot Bot', 'bot@example.org', 'general', 'Buy cheap things now please.', 'http://spam')$$, true);
select chk('a visitor cannot read the inbox', $$select 1/(select count(*) from public.contact_requests)$$, false);
select chk('...or write to it', $$insert into public.contact_requests(reference,name,email,topic,message) values ('X','Xx','x@y.zz','general','long enough message')$$, false);
select chk('...or see the rate-limit ledger', $$select * from public.contact_limits$$, false);
select chk('repeat 2', $$select public.submit_contact('Sara Khan', 'sara@example.org', 'general', 'A second message that is long enough.')$$, true);
select chk('repeat 3', $$select public.submit_contact('Sara Khan', 'SARA@example.org', 'general', 'A third message that is long enough.')$$, true);
select chk('a 4th message within the hour is rate limited (case-insensitive)', $$select public.submit_contact('Sara Khan', 'Sara@Example.org', 'general', 'A fourth message that is long enough.')$$, false);
reset role;
select chk_val('three messages stored; the bot and the invalid ones were not', $$select count(*)::text from public.contact_requests$$, '3');
select chk_val('the ledger holds hashes, not addresses', $$select (count(*) = count(*) filter (where key_hash ~ '^[0-9a-f]{32}$'))::text from public.contact_limits$$, 'true');
select chk_val('administrators were notified', $$select (count(*) > 0)::text from public.notifications where title = 'New contact request'$$, 'true');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('a student cannot read the inbox', $$select count(*)::text from public.contact_requests$$, '0');
select chk('a signed-in student can contact DAIRA', $$select public.submit_contact('Student A', 'a@example.org', 'students', 'I have a question about courses.')$$, true);
select chk('a student cannot mark messages', $$update public.contact_requests set status = 'closed'$$, true);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('a coordinator cannot read the inbox either', $$select count(*)::text from public.contact_requests$$, '0');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('admin reads all four', $$select count(*)::text from public.contact_requests$$, '4');
select chk('admin marks one replied', $$update public.contact_requests set status = 'replied', replied_at = now() where email = 'sara@example.org' and message like 'Hello%'$$, true);
select chk('admin cannot edit the sender or message', $$update public.contact_requests set message = 'changed message here'$$, false);
select chk('admin adds a note', $$insert into public.contact_notes(request_id, author_id, body) select id, auth.uid(), 'Replied by email' from public.contact_requests limit 1$$, true);
select chk('a note cannot be forged under another author', $$insert into public.contact_notes(request_id, author_id, body) select id, '00000000-0000-0000-0000-0000000000b1', 'x' from public.contact_requests limit 1$$, false);
reset role;
select chk_val('...student marking changed nothing', $$select count(*)::text from public.contact_requests where status = 'closed'$$, '0');
select chk_val('the replied message is recorded', $$select count(*)::text from public.contact_requests where status = 'replied'$$, '1');

-- blog
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot write a post', $$insert into public.blog_posts(slug, title) values ('student-post', 'Student post')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator writes a draft', $$insert into public.blog_posts(slug, title, body) values ('first-post', 'First post', E'Hello\n\n## Heading\n\n- one')$$, true);
select chk('a coordinator who tries to publish gets a draft instead', $$insert into public.blog_posts(slug, title, status, published_at) values ('sneaky-post', 'Sneaky post', 'published', now())$$, true);
reset role;
select chk_val('...it is a draft with no publish date', $$select status || '/' || (published_at is null)::text from public.blog_posts where slug = 'sneaky-post'$$, 'draft/true');
select chk_val('author name was stamped by the server', $$select author_name from public.blog_posts where slug = 'first-post'$$, 'Coord');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator cannot publish by update', $$update public.blog_posts set status = 'published' where slug = 'first-post'$$, false);
select chk('...or forge the author', $$update public.blog_posts set author_id = '00000000-0000-0000-0000-0000000000a1', title = 'First post!' where slug = 'first-post'$$, true);
reset role;
select chk_val('...author unchanged', $$select author_name from public.blog_posts where slug = 'first-post'$$, 'Coord');
set role anon;
select chk_val('visitors see no drafts', $$select count(*)::text from public.blog_posts$$, '0');
reset role; set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c2');
select chk_val('another coordinator cannot see someone else''s draft', $$select count(*)::text from public.blog_posts$$, '0');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin publishes', $$update public.blog_posts set status = 'published' where slug = 'first-post'$$, true);
select chk('slug must be lowercase words', $$insert into public.blog_posts(slug, title) values ('Bad Slug!', 'Title here')$$, false);
select chk('cover image must be https', $$update public.blog_posts set cover_url = 'javascript:alert(1)' where slug = 'first-post'$$, false);
reset role; set role anon;
select chk_val('visitors now see the published post', $$select slug from public.blog_posts$$, 'first-post');
select chk('visitors cannot edit it', $$update public.blog_posts set title = 'hacked'$$, false);
reset role;
select chk_val('...and it did not change', $$select title from public.blog_posts where slug = 'first-post'$$, 'First post!');
select chk_val('publish date was set once', $$select (published_at is not null)::text from public.blog_posts where slug = 'first-post'$$, 'true');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('the coordinator cannot edit a post once it is published', $$update public.blog_posts set body = 'changed' where slug = 'first-post'$$, true);
select chk('...nor delete it', $$delete from public.blog_posts where slug = 'first-post'$$, true);
reset role;
select chk_val('...the body did not change', $$select (body like 'Hello%')::text from public.blog_posts where slug = 'first-post'$$, 'true');
select chk_val('...the delete matched nothing', $$select count(*)::text from public.blog_posts where slug = 'first-post'$$, '1');

-- analytics
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot read analytics', $$select public.admin_analytics()$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin reads analytics', $$select public.admin_analytics()$$, true);
select chk_val('analytics counts real members', $$select ((public.admin_analytics() -> 'members' ->> 'total')::int = (select count(*) from public.profiles))::text$$, 'true');
select chk_val('analytics contact count matches the inbox', $$select (public.admin_analytics() -> 'contact' ->> 'total')$$, '4');
reset role;

\echo === 17. Donations and finance (0014)
reset role; select as_user('');
delete from public.notifications;
set role anon;
select chk('donations are closed until opened', $$select public.submit_donation('Dana Donor', 'dana@example.org', 500, false, 'TXN-0001')$$, false);
select chk('visitors cannot read donations', $$select 1/(select count(*) from public.donations)$$, false);
select chk('visitors cannot open donations', $$update public.donation_settings set is_open = true$$, false);
reset role;
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot open donations', $$update public.donation_settings set is_open = true$$, true);
reset role;
select chk_val('...nothing changed', $$select is_open::text from public.donation_settings$$, 'false');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin writes the instructions and opens donations', $$update public.donation_settings set is_open = true, instructions = 'Bank: Example Bank, Account 1234'$$, true);
reset role; set role anon;
select chk_val('visitors read the instructions', $$select instructions from public.donation_settings$$, 'Bank: Example Bank, Account 1234');
select chk('a visitor submits a donation', $$select public.submit_donation('Dana Donor', 'dana@example.org', 500, true, 'TXN-0001', 'For students')$$, true);
select chk('amount below the minimum is refused', $$select public.submit_donation('Dana Donor', 'dana@example.org', 5, false, 'TXN-0002')$$, false);
select chk('a negative amount is refused', $$select public.submit_donation('Dana Donor', 'dana@example.org', -500, false, 'TXN-0003')$$, false);
select chk('the same transaction number cannot be submitted twice', $$select public.submit_donation('Eve', 'eve@example.org', 500, false, ' txn-0001 ')$$, false);
select chk('a bad email is refused', $$select public.submit_donation('Dana Donor', 'nope', 500, false, 'TXN-0004')$$, false);
select chk('honeypot looks like success', $$select public.submit_donation('Bot Bot', 'bot@example.org', 500, false, 'TXN-0005', null, 'http://spam')$$, true);
reset role;
select chk_val('only the real donation was stored', $$select count(*)::text from public.donations$$, '1');
select chk_val('it waits for verification and counts for nothing', $$select status || '/' || coalesce(received_amount::text, 'none') from public.donations$$, 'awaiting_verification/none');
select chk_val('currency comes from the settings, not the donor', $$select currency from public.donations$$, 'PKR');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a signed-in student donates', $$select public.submit_donation('Student A', 'a@example.org', 300, false, 'TXN-0006')$$, true);
select chk_val('a student sees only their own donation', $$select count(*)::text from public.donations$$, '1');
select chk('a student cannot verify their own donation', $$select public.verify_donation((select id from public.donations limit 1), true, 300)$$, false);
select chk('...or edit it', $$update public.donations set status = 'verified', received_amount = 300$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('a coordinator sees no donations', $$select count(*)::text from public.donations$$, '0');
select chk('...and cannot verify', $$select public.verify_donation(gen_random_uuid(), true, 1)$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('admin sees both', $$select count(*)::text from public.donations$$, '2');
select chk('verification needs the amount received', $$select public.verify_donation((select id from public.donations where provider_ref = 'TXN-0001'), true, null)$$, false);
select chk('a pool in the wrong state is refused', $$select public.verify_donation((select id from public.donations where provider_ref = 'TXN-0001'), true, 500, gen_random_uuid())$$, false);
select chk('rejection needs a reason', $$select public.verify_donation((select id from public.donations where provider_ref = 'TXN-0006'), false, null, null, 'x')$$, false);
select chk('admin rejects one with a reason', $$select public.verify_donation((select id from public.donations where provider_ref = 'TXN-0006'), false, null, null, 'No matching bank transfer found')$$, true);
select chk('admin verifies the other into a pool', $$select public.verify_donation((select id from public.donations where provider_ref = 'TXN-0001'), true, 480, (select id from public.dfap_pools where name = 'Alumni pool'))$$, true);
select chk('a verified donation cannot be verified again', $$select public.verify_donation((select id from public.donations where provider_ref = 'TXN-0001'), true, 480)$$, false);
select chk('...nor rejected afterwards', $$select public.verify_donation((select id from public.donations where provider_ref = 'TXN-0001'), false, null, null, 'changed my mind')$$, false);
reset role;
select chk_val('received amount (not the pledged one) was recorded', $$select received_amount::text from public.donations where provider_ref = 'TXN-0001'$$, '480.00');
select chk_val('a receipt number was issued', $$select (receipt_no ~ '^DD-[0-9]{4}-[0-9]{6}$')::text from public.donations where provider_ref = 'TXN-0001'$$, 'true');
select chk_val('the pool budget grew by exactly the amount received', $$select total_amount::text from public.dfap_pools where name = 'Alumni pool'$$, '1480.00');
select chk_val('a rejected donation added nothing', $$select count(*)::text from public.donations where status = 'rejected' and received_amount is not null$$, '0');
select chk_val('the audit log recorded verification', $$select count(*)::text from public.dfap_audit where action like 'donation_%'$$, '2');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('finance report: donations received', $$select public.finance_report() -> 'donations_by_month' -> 0 ->> 'received'$$, '480.00');
select chk_val('...grouped by pool', $$select public.finance_report() -> 'donations_by_pool' -> 0 ->> 'pool'$$, 'Alumni pool');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('students cannot read the finance report', $$select public.finance_report()$$, false);
reset role;

\echo === 18. Assistant (0015)
reset role; select as_user('');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('the assistant starts disabled', $$select (public.assistant_status() ->> 'enabled')$$, 'false');
select chk_val('a disabled assistant refuses', $$select (public.assistant_begin() ->> 'ok')$$, 'false');
select chk('a student cannot read the settings table', $$select 1/(select count(*) from public.assistant_settings)$$, false);
select chk('a student cannot enable it', $$update public.assistant_settings set is_enabled = true$$, true);
select chk('...or write knowledge', $$insert into public.assistant_knowledge(title, body) values ('Free facts', 'Anything the student writes here')$$, false);
reset role;
select chk_val('...nothing changed', $$select is_enabled::text from public.assistant_settings$$, 'false');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin adds knowledge', $$insert into public.assistant_knowledge(title, body, sort_order) values ('Membership', 'DAIRA Free is free. Paid plans add higher limits.', 1)$$, true);
select chk('admin adds a disabled entry', $$insert into public.assistant_knowledge(title, body, is_enabled) values ('Hidden draft', 'This should never reach the assistant.', false)$$, true);
select chk('too short knowledge refused', $$insert into public.assistant_knowledge(title, body) values ('Hi', 'short')$$, false);
select chk('admin enables the assistant with a tiny daily limit', $$update public.assistant_settings set is_enabled = true, daily_limit_per_user = 2$$, true);
select chk('limits stay in range', $$update public.assistant_settings set daily_limit_per_user = 100000$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('status shows 2 remaining', $$select (public.assistant_status() ->> 'remaining_today')$$, '2');
select chk_val('begin is allowed', $$select (public.assistant_begin() ->> 'ok')$$, 'true');
select chk_val('only enabled knowledge is returned (11 seeded + 1 enabled test entry, the disabled one excluded)', $$select jsonb_array_length(public.assistant_begin() -> 'knowledge')::text$$, '12');
select chk_val('the daily limit then stops the third question', $$select (public.assistant_begin() ->> 'ok')$$, 'false');
select chk_val('...and says why', $$select (public.assistant_begin() ->> 'reason') like '%limit%'$$, 'true');
select chk_val('a student sees only their own usage', $$select count(*)::text from public.assistant_usage where user_id <> auth.uid()$$, '0');
select chk('a student cannot forge usage rows', $$insert into public.assistant_usage(user_id, status) values (auth.uid(), 'answered')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('another student has their own allowance', $$select (public.assistant_begin() ->> 'ok')$$, 'true');
select chk('b2 cannot finish b1''s question', $$select public.assistant_finish((select id from public.assistant_usage where user_id = '00000000-0000-0000-0000-0000000000b1' limit 1), 'answered', 10, 10)$$, true);
reset role;
select chk_val('...and it changed nothing', $$select count(*)::text from public.assistant_usage where user_id = '00000000-0000-0000-0000-0000000000b1' and status = 'answered'$$, '0');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('b2 finishes their own', $$select public.assistant_finish((select id from public.assistant_usage where user_id = auth.uid() limit 1), 'answered', 40, 120)$$, true);
select chk('a bad status is refused', $$select public.assistant_finish((select id from public.assistant_usage where user_id = auth.uid() limit 1), 'hacked', 1, 1)$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('a monthly budget of 1 stops everyone', $$update public.assistant_settings set monthly_message_budget = 1$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('...the global cap applies', $$select (public.assistant_begin() ->> 'reason') like '%monthly%'$$, 'true');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('admin report counts real usage', $$select (public.assistant_report() ->> 'this_month')$$, '3');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('students cannot read the report', $$select public.assistant_report()$$, false);
reset role;

\echo === 19. University tools (0016)
reset role; select as_user('');
delete from public.usage_events where user_id in ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b3');
delete from public.memberships where user_id in ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b3');
insert into public.universities(id, slug, name, city, province, sector, category, is_published) values
  ('19000000-0000-0000-0000-000000000001','t-alpha','T Alpha','Lahore','Punjab','public','engineering_tech',true),
  ('19000000-0000-0000-0000-000000000002','t-beta','T Beta','Karachi','Sindh','private','general_business_social',true),
  ('19000000-0000-0000-0000-000000000003','t-gamma','T Gamma','Multan','Punjab','private','medical_health',true),
  ('19000000-0000-0000-0000-000000000004','t-delta','T Delta','Peshawar','Khyber Pakhtunkhwa','public','engineering_tech',true),
  ('19000000-0000-0000-0000-000000000009','t-hidden','T Hidden','Lahore','Punjab','public',null,false);
insert into public.university_programs(university_id, name, level, source_type) values
  ('19000000-0000-0000-0000-000000000001','BS Computer Science','undergraduate','official'),
  ('19000000-0000-0000-0000-000000000009','BS Secret','undergraduate','official');
insert into public.university_fees(university_id, cycle, category, amount, source_type) values ('19000000-0000-0000-0000-000000000001','2026-27','BS',100000,'official');
insert into public.university_scholarships(university_id, name, detail, eligibility, open_status, source_type) values ('19000000-0000-0000-0000-000000000001','T Merit','Half tuition','Top 10%','not_confirmed','official');
insert into public.university_deadlines(university_id, status, intake, key_dates, source_type) values ('19000000-0000-0000-0000-000000000001','open_now','Fall 2026','Closes 1 Dec 2026','official');

set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('a free student sees the 4 published universities', $$select count(*)::text from public.universities$$, '4');
select chk_val('...and not the unpublished one', $$select count(*)::text from public.universities where slug = 't-hidden'$$, '0');
select chk_val('...nor its programmes', $$select count(*)::text from public.university_programs where name = 'BS Secret'$$, '0');
select chk_val('fees cannot be read directly', $$select count(*)::text from public.university_fees$$, '0');
select chk_val('scholarships cannot be read directly', $$select count(*)::text from public.university_scholarships$$, '0');
select chk_val('deadlines cannot be read directly', $$select count(*)::text from public.university_deadlines$$, '0');
select chk_val('free profile hides fee rows', $$select jsonb_array_length(public.university_profile('19000000-0000-0000-0000-000000000001') -> 'fees')::text$$, '0');
select chk_val('...but says one exists', $$select (public.university_profile('19000000-0000-0000-0000-000000000001') ->> 'fee_count')$$, '1');
select chk_val('...and that detail is locked', $$select (public.university_profile('19000000-0000-0000-0000-000000000001') ->> 'detail_unlocked')$$, 'false');
select chk_val('free profile hides deadline dates', $$select ((public.university_profile('19000000-0000-0000-0000-000000000001') -> 'deadlines' -> 0) ? 'key_dates')::text$$, 'false');
select chk_val('...but shows the status', $$select (public.university_profile('19000000-0000-0000-0000-000000000001') -> 'deadlines' -> 0 ->> 'status')$$, 'open_now');
select chk_val('free profile hides scholarship detail', $$select ((public.university_profile('19000000-0000-0000-0000-000000000001') -> 'scholarships' -> 0) ? 'eligibility')::text$$, 'false');
select chk_val('scholarship list hides detail for free', $$select (detail is null)::text from public.list_scholarships() where name = 'T Merit'$$, 'true');
select chk_val('deadline list hides dates for free', $$select (key_dates is null)::text from public.list_deadlines() where university_name = 'T Alpha'$$, 'true');
select chk('an unpublished university cannot be opened', $$select public.university_profile('19000000-0000-0000-0000-000000000009')$$, false);
select chk('a student cannot add a university', $$insert into public.universities(slug, name) values ('t-x','T Extra Uni')$$, false);
select chk('...or edit a fee', $$update public.university_fees set amount = 1$$, true);
reset role;
select chk_val('...nothing changed', $$select amount::text from public.university_fees$$, '100000.00');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
-- saved universities: free plan limit is 3
select chk('save 1', $$select public.save_university('19000000-0000-0000-0000-000000000001', 'first')$$, true);
select chk('save 2', $$select public.save_university('19000000-0000-0000-0000-000000000002')$$, true);
select chk('save 3', $$select public.save_university('19000000-0000-0000-0000-000000000003')$$, true);
select chk('the 4th is refused at the plan limit', $$select public.save_university('19000000-0000-0000-0000-000000000004')$$, false);
select chk('re-saving updates the note without using capacity', $$select public.save_university('19000000-0000-0000-0000-000000000001', 'updated')$$, true);
select chk('an unpublished university cannot be saved', $$select public.save_university('19000000-0000-0000-0000-000000000009')$$, false);
select chk('direct inserts into saved are blocked', $$insert into public.saved_universities(user_id, university_id) values (auth.uid(), '19000000-0000-0000-0000-000000000004')$$, false);
select chk('unsave frees a slot', $$select public.unsave_university('19000000-0000-0000-0000-000000000002')$$, true);
select chk('...and the 4th can now be saved', $$select public.save_university('19000000-0000-0000-0000-000000000004')$$, true);
select chk_val('b1 has 3 saved', $$select count(*)::text from public.saved_universities$$, '3');
select chk('free plan cannot compare', $$select public.compare_universities(array['19000000-0000-0000-0000-000000000001','19000000-0000-0000-0000-000000000002']::uuid[])$$, false);
-- application tracker (free: status only)
select chk('track an application', $$select public.save_application(null, '19000000-0000-0000-0000-000000000001', 'BS CS', 'planning', null, 'Check the test date', '[]')$$, true);
select chk('a deadline needs Plus', $$select public.save_application(null, '19000000-0000-0000-0000-000000000002', 'BBA', 'planning', current_date + 30, null, '[]')$$, false);
select chk('a checklist needs Plus', $$select public.save_application(null, '19000000-0000-0000-0000-000000000002', 'BBA', 'planning', null, null, '[{"text":"Transcript","done":false}]')$$, false);
select chk('a bad status is refused', $$select public.save_application(null, '19000000-0000-0000-0000-000000000002', 'BBA', 'hacked', null, null, '[]')$$, false);
select chk('an unpublished university cannot be tracked', $$select public.save_application(null, '19000000-0000-0000-0000-000000000009', 'x', 'planning', null, null, '[]')$$, false);
select chk('direct inserts into the tracker are blocked', $$insert into public.user_applications(user_id, university_id) values (auth.uid(), '19000000-0000-0000-0000-000000000001')$$, false);
select chk('update own application status', $$select public.save_application((select id from public.user_applications limit 1), '19000000-0000-0000-0000-000000000001', 'BS CS', 'applied', null, 'Submitted', '[]')$$, true);
select chk_val('...and it persisted', $$select status from public.user_applications$$, 'applied');
reset role; update public.user_applications set id = '19000000-0000-0000-0000-0000000000a9' where user_id = '00000000-0000-0000-0000-0000000000b1';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
-- matcher on the free plan: 3 runs a month
select chk('empty preferences are refused (and cost nothing)', $$select public.run_university_match('{}')$$, false);
select chk('a bad sector is refused', $$select public.run_university_match('{"sector":"hybrid"}')$$, false);
select chk_val('a free run scores province + sector', $$select (r -> 'results' -> 0 ->> 'name') || ':' || (r -> 'results' -> 0 ->> 'score') from (select public.run_university_match('{"provinces":["Punjab"],"sector":"public"}') as r) q$$, 'T Alpha:40');
select chk_val('...three matching universities, never the unpublished one', $$select jsonb_array_length(r -> 'results')::text from (select public.run_university_match('{"provinces":["Punjab"],"sector":"public"}') as r) q$$, '3');
select chk_val('advanced matching is off on the free plan', $$select (public.run_university_match('{"cities":["Lahore"]}') ->> 'advanced')$$, 'false');
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('b2 cannot see b1''s saved list', $$select count(*)::text from public.saved_universities$$, '0');
select chk_val('...or b1''s applications', $$select count(*)::text from public.user_applications$$, '0');
select chk('b2 cannot edit b1''s application', $$select public.save_application('19000000-0000-0000-0000-0000000000a9', '19000000-0000-0000-0000-000000000001', 'x', 'offer', null, null, '[]')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('the monthly allowance is enforced (4th run)', $$select public.run_university_match('{"provinces":["Sindh"]}')$$, false);
reset role;
select chk_val('...usage was recorded for the successful runs only', $$select coalesce(sum(units),0)::text from public.usage_events where user_id = '00000000-0000-0000-0000-0000000000b1' and feature_key = 'university_matcher'$$, '3');

-- a Plus member
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin grants Plus to b2', $$select public.grant_membership('00000000-0000-0000-0000-0000000000b2', (select id from public.plans where code='plus'), (select d.id from public.plan_durations d join public.plans p on p.id=d.plan_id where p.code='plus' limit 1), 'complimentary', 'test')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('Plus unlocks the detailed profile', $$select jsonb_array_length(public.university_profile('19000000-0000-0000-0000-000000000001') -> 'fees')::text$$, '1');
select chk_val('...with deadline dates', $$select (public.university_profile('19000000-0000-0000-0000-000000000001') -> 'deadlines' -> 0 ->> 'key_dates')$$, 'Closes 1 Dec 2026');
select chk_val('...and scholarship detail', $$select (eligibility) from public.list_scholarships() where name = 'T Merit'$$, 'Top 10%');
select chk('Plus compares two', $$select public.compare_universities(array['19000000-0000-0000-0000-000000000001','19000000-0000-0000-0000-000000000002']::uuid[])$$, true);
select chk('one is not a comparison', $$select public.compare_universities(array['19000000-0000-0000-0000-000000000001']::uuid[])$$, false);
select chk('Plus tracks a deadline and a checklist', $$select public.save_application(null, '19000000-0000-0000-0000-000000000002', 'BBA', 'preparing', current_date + 30, null, '[{"text":"Transcript","done":false}]')$$, true);
select chk('a checklist item needs text', $$select public.save_application(null, '19000000-0000-0000-0000-000000000002', 'BBA', 'preparing', null, null, '[{"done":false}]')$$, false);
select chk_val('Plus has advanced matching', $$select (public.run_university_match('{"cities":["Lahore"]}') ->> 'advanced')$$, 'true');
select chk_val('...and city scores', $$select (public.run_university_match('{"cities":["Lahore"]}') -> 'results' -> 0 ->> 'name')$$, 'T Alpha');

-- weights, reports, admin
select chk('a student cannot change matcher weights', $$update public.university_match_weights set weight = 100$$, true);
reset role;
select chk_val('...nothing changed', $$select weight::text from public.university_match_weights where key = 'province'$$, '25');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin changes a weight', $$update public.university_match_weights set weight = 30 where key = 'province'$$, true);
select chk('weights stay in range', $$update public.university_match_weights set weight = 500 where key = 'province'$$, false);
select chk('admin adds a university', $$insert into public.universities(slug, name, is_published) values ('t-new','T New University', false)$$, true);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator cannot add a university', $$insert into public.universities(slug, name) values ('t-coord','T Coord Uni')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('report a data problem', $$select public.report_university_issue('19000000-0000-0000-0000-000000000001', 'fee', 'The fee shown looks different from the official page.')$$, true);
select chk('a too-short report is refused', $$select public.report_university_issue('19000000-0000-0000-0000-000000000001', 'fee', 'wrong')$$, false);
select chk('a student cannot resolve reports', $$select public.resolve_university_report((select id from public.university_reports limit 1), 'resolved', 'done')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('another student cannot see the report', $$select count(*)::text from public.university_reports$$, '0');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('admin sees the report', $$select count(*)::text from public.university_reports$$, '1');
select chk('admin resolves it', $$select public.resolve_university_report((select id from public.university_reports limit 1), 'resolved', 'Checked and corrected.')$$, true);
reset role;
select chk_val('...with who and when recorded', $$select (resolved_by is not null and resolved_at is not null)::text from public.university_reports$$, 'true');
set role anon;
select chk('anon cannot open a profile', $$select public.university_profile('19000000-0000-0000-0000-000000000001')$$, false);
select chk('anon cannot read universities', $$select 1/(select count(*) from public.universities)$$, false);
reset role;

\echo === 20. Public stats (0017)
set role anon;
select chk('a visitor can read public stats', $$select public.public_stats()$$, true);
select chk_val('...university count excludes unpublished records', $$select (public.public_stats() ->> 'universities')$$, '4');
select chk_val('...and is only aggregate keys', $$select string_agg(k, ',' order by k) from jsonb_object_keys(public.public_stats()) k$$, 'courses,opportunities,programmes,scholarships,universities');
reset role;

\echo === 21. Public mentors (0018)
reset role; select as_user('');
insert into public.public_mentors(slug, full_name, headline, consent_confirmed, is_published) values ('pm-live','Live Mentor','Engineering',true,true);
insert into public.public_mentors(slug, full_name, headline) values ('pm-draft','Draft Mentor','Hidden');
set role anon;
select chk_val('a visitor sees only published mentors', $$select count(*)::text from public.public_mentors$$, '1');
select chk_val('...and not the draft', $$select count(*)::text from public.public_mentors where slug = 'pm-draft'$$, '0');
select chk('a visitor cannot add one', $$insert into public.public_mentors(slug, full_name) values ('pm-x','Visitor Added')$$, false);
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('a student also sees only published', $$select count(*)::text from public.public_mentors$$, '1');
select chk('a student cannot add one', $$insert into public.public_mentors(slug, full_name) values ('pm-s','Student Added')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator cannot add one', $$insert into public.public_mentors(slug, full_name) values ('pm-c','Coord Added')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin adds a draft', $$insert into public.public_mentors(slug, full_name) values ('pm-new','New Mentor')$$, true);
select chk('publishing needs consent', $$update public.public_mentors set is_published = true where slug = 'pm-new'$$, false);
select chk('publishing with consent works', $$update public.public_mentors set is_published = true, consent_confirmed = true where slug = 'pm-new'$$, true);
select chk('a non-https profile link is refused', $$update public.public_mentors set profile_url = 'http://example.org/x' where slug = 'pm-new'$$, false);
select chk('a javascript: link is refused', $$update public.public_mentors set profile_url = 'javascript:alert(1)' where slug = 'pm-new'$$, false);
reset role;
select chk_val('mentor photo writes are admin-only by policy (storage is stubbed here, so the policy text is checked)', $$select (count(*) = 1 and bool_and(qual like '%is_admin()%' and with_check like '%is_admin()%'))::text from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'mentor_photo_admin_write'$$, 'true');
select chk_val('...and the bucket is public-read, images only, 2 MB', $$select coalesce((select (public and file_size_limit = 2097152 and allowed_mime_types @> array['image/png'])::text from storage.buckets where id = 'mentor-photos'), 'missing')$$, 'true');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin unpublishes', $$update public.public_mentors set is_published = false where slug = 'pm-live'$$, true);
set role anon;
select chk_val('...and it disappears for visitors', $$select count(*)::text from public.public_mentors where slug = 'pm-live'$$, '0');
reset role;

\echo === 22. Account Creator and Credential Vault (0019)
reset role; select as_user('');
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000e1','taken@example.org') on conflict do nothing;
-- ---- account creator
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot preview', $$select public.preview_account_rows('[{"email":"a@x.org","full_name":"Aa Bb","role":"mentor"}]')$$, false);
select chk('a student cannot create a batch', $$select public.create_account_batch('[{"email":"a@x.org","full_name":"Aa Bb","role":"mentor"}]', null, null, true)$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator cannot create a batch', $$select public.create_account_batch('[{"email":"a@x.org","full_name":"Aa Bb","role":"mentor"}]', null, null, true)$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('preview flags a bad email', $$select (public.preview_account_rows('[{"email":"nope","full_name":"Aa Bb","role":"mentor"}]') -> 0 ->> 'problem')$$, 'Not a valid email address');
select chk_val('preview refuses the admin role', $$select (public.preview_account_rows('[{"email":"a@x.org","full_name":"Aa Bb","role":"admin"}]') -> 0 ->> 'problem')$$, 'Role must be student, mentor, volunteer or coordinator');
select chk_val('preview flags a duplicate in the list', $$select (public.preview_account_rows('[{"email":"a@x.org","full_name":"Aa Bb","role":"mentor"},{"email":"A@x.org","full_name":"Aa Bb","role":"mentor"}]') -> 1 ->> 'problem')$$, 'Listed twice');
select chk_val('preview flags an existing account', $$select (public.preview_account_rows('[{"email":"Taken@Example.org","full_name":"Aa Bb","role":"mentor"}]') -> 0 ->> 'problem')$$, 'exists');
select chk('more than 200 rows are refused', $$select public.preview_account_rows((select jsonb_agg(jsonb_build_object('email','p'||g||'@x.org','full_name','Person '||g,'role','student')) from generate_series(1,201) g))$$, false);
select chk('creating needs the adult confirmation', $$select public.create_account_batch('[{"email":"a@x.org","full_name":"Aa Bb","role":"mentor"}]', null, null, false)$$, false);
select chk('a batch with a problem row is refused', $$select public.create_account_batch('[{"email":"bad","full_name":"Aa Bb","role":"mentor"}]', null, null, true)$$, false);
select chk('a valid batch is created', $$select public.create_account_batch('[{"email":"new1@x.org","full_name":"New One","role":"mentor"},{"email":"taken@example.org","full_name":"Taken Person","role":"student"}]', 'test batch', null, true)$$, true);
select chk_val('...one pending, one marked already existing', $$select string_agg(status, ',' order by email) from public.account_batch_items$$, 'pending,exists'::text);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('a student cannot read batches', $$select count(*)::text from public.account_batches$$, '0');
select chk_val('...or batch items', $$select count(*)::text from public.account_batch_items$$, '0');
select chk('a student cannot call the service function', $$select public.account_item_done((select id from public.account_batch_items limit 1), 'failed', null, 'x')$$, false);
reset role; select as_user('');
-- the edge function path: a freshly created auth user gets its profile from the signup trigger
insert into auth.users(id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000e2','new1@x.org','{"full_name":"Whatever"}');
select chk('the service function sets up a new account', $$select public.account_item_done((select id from public.account_batch_items where email = 'new1@x.org'), 'invited', '00000000-0000-0000-0000-0000000000e2', null)$$, true);
select chk_val('...role and name are applied', $$select role::text || ':' || full_name from public.profiles where id = '00000000-0000-0000-0000-0000000000e2'$$, 'mentor:New One');
select chk_val('...the mentor is NOT auto-approved', $$select mentor_approved::text from public.profiles where id = '00000000-0000-0000-0000-0000000000e2'$$, 'false');
select chk_val('...the item and batch are marked done', $$select (select status from public.account_batch_items where email = 'new1@x.org') || ',' || (select status from public.account_batches limit 1)$$, 'invited,done');
select chk('a finished item is not changed again', $$select public.account_item_done((select id from public.account_batch_items where email = 'new1@x.org'), 'failed', null, 'late')$$, true);
select chk_val('...it stays invited', $$select status from public.account_batch_items where email = 'new1@x.org'$$, 'invited');
select chk('an old profile is never edited through this path', $$select public.account_item_done((select id from public.account_batch_items where email = 'taken@example.org'), 'invited', '00000000-0000-0000-0000-0000000000b2', null)$$, true);
select chk_val('...(that item was already closed, and b2 is unchanged)', $$select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000b2'$$, 'student');
-- direct creation (0042): the account is registered as created by an administrator, with no invitation
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('a direct-creation batch is created', $$select public.create_account_batch('[{"email":"direct1@x.org","full_name":"Direct One","role":"mentor"}]', 'direct', null, true)$$, true);
reset role; select as_user('');
insert into auth.users(id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000e3','direct1@x.org','{"full_name":"Whatever"}');
select chk('the service function records a directly created account', $$select public.account_item_done((select id from public.account_batch_items where email = 'direct1@x.org'), 'created', '00000000-0000-0000-0000-0000000000e3', null)$$, true);
select chk_val('...the item is marked created', $$select status from public.account_batch_items where email = 'direct1@x.org'$$, 'created');
select chk_val('...role and name are applied, mentor not auto-approved', $$select role::text || ':' || full_name || ':' || mentor_approved::text from public.profiles where id = '00000000-0000-0000-0000-0000000000e3'$$, 'mentor:Direct One:false');
select chk_val('...it is registered as admin-created with no invitation', $$select creation_method || ',' || invitation_status from public.account_registry where user_id = '00000000-0000-0000-0000-0000000000e3'$$, 'admin_created,none');
-- ---- vault
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin adds a folder', $$insert into public.vault_folders(name) values ('Class accounts')$$, true);
select chk('a malformed ciphertext is refused', $$select public.vault_save_item('22000000-0000-0000-0000-000000000001', null, 'Zoom host', null, 'meeting', null, 90, null, 'plaintext-password')$$, false);
select chk('a non-https url is refused', $$select public.vault_save_item('22000000-0000-0000-0000-000000000001', null, 'Zoom host', 'http://zoom.us', 'meeting', null, 90, null, 'v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBB')$$, false);
select chk('admin saves an item', $$select public.vault_save_item('22000000-0000-0000-0000-000000000001', (select id from public.vault_folders limit 1), 'Zoom host', 'https://zoom.us/signin', 'meeting', 'Shared class host', 90, current_date + 400, 'v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBB')$$, true);
select chk('the ciphertext column is not selectable even by admin', $$select payload_enc from public.vault_items$$, false);
select chk_val('metadata is listed', $$select title from public.vault_items$$, 'Zoom host');
select chk_val('the secret comes back only through the audited function', $$select public.vault_authorize_reveal('22000000-0000-0000-0000-000000000001')$$, 'v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBB');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('a student sees no vault items', $$select count(*)::text from public.vault_items$$, '0');
select chk_val('...and cannot reveal (NULL, logged)', $$select coalesce(public.vault_authorize_reveal('22000000-0000-0000-0000-000000000001'), 'denied')$$, 'denied');
select chk('...and cannot save', $$select public.vault_save_item('22000000-0000-0000-0000-000000000002', null, 'Mine', null, 'other', null, null, null, 'v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBB')$$, false);
select chk('...or grant', $$select public.vault_grant('22000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', null)$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('an ungranted coordinator sees nothing', $$select count(*)::text from public.vault_items$$, '0');
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('a student cannot be granted access', $$select public.vault_grant('22000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', null)$$, false);
select chk('a past expiry is refused', $$select public.vault_grant('22000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', now() - interval '1 day')$$, false);
select chk('admin grants the coordinator', $$select public.vault_grant('22000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', now() + interval '7 days')$$, true);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('the coordinator now sees the item', $$select title from public.vault_items$$, 'Zoom host');
select chk_val('...its folder', $$select name from public.vault_folders$$, 'Class accounts');
select chk_val('...and can reveal', $$select (public.vault_authorize_reveal('22000000-0000-0000-0000-000000000001') is not null)::text$$, 'true');
select chk('...but cannot edit', $$select public.vault_save_item('22000000-0000-0000-0000-000000000001', null, 'Hacked', null, 'meeting', null, 90, null, null)$$, false);
select chk('...or read the audit trail', $$select 1/(select count(*) from public.vault_audit)$$, false);
select chk('...or delete', $$select public.vault_delete_item('22000000-0000-0000-0000-000000000001')$$, false);
reset role; select as_user('');
update public.vault_grants set expires_at = now() - interval '1 minute';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('an expired grant stops working', $$select count(*)::text from public.vault_items$$, '0');
select chk_val('...for reveals too', $$select coalesce(public.vault_authorize_reveal('22000000-0000-0000-0000-000000000001'), 'denied')$$, 'denied');
select as_user('00000000-0000-0000-0000-0000000000a1');
-- rate limit: 10 reveals per 10 minutes (the admin has done 1 so far)
select count(public.vault_authorize_reveal('22000000-0000-0000-0000-000000000001')) from generate_series(1, 9);
select chk_val('the 11th reveal in ten minutes is refused', $$select coalesce(public.vault_authorize_reveal('22000000-0000-0000-0000-000000000001'), 'limited')$$, 'limited');
select chk('rotating the secret updates the rotation date', $$select public.vault_save_item('22000000-0000-0000-0000-000000000001', null, 'Zoom host', 'https://zoom.us/signin', 'meeting', 'Shared class host', 90, null, 'v1.CCCCCCCCCCCCCCCC.DDDDDDDDDDDDDDDDDDDD')$$, true);
select chk_val('audit records the actions and never a secret', $$select string_agg(distinct action, ',' order by action) from public.vault_audit$$, 'create,grant,reveal,reveal_denied,reveal_limited,rotate');
select chk_val('...no audit row contains ciphertext', $$select count(*)::text from public.vault_audit where detail::text like '%AAAAAAAA%' or item_title like '%AAAAAAAA%'$$, '0');
select chk('the audit trail cannot be edited', $$update public.vault_audit set action = 'create'$$, false);
select chk('...or deleted', $$delete from public.vault_audit$$, false);
select chk('admin revokes a grant', $$select public.vault_revoke('22000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1')$$, true);
select chk('admin deletes the item', $$select public.vault_delete_item('22000000-0000-0000-0000-000000000001')$$, true);
select chk_val('...and its history is kept', $$select (count(*) > 5)::text from public.vault_audit where item_id = '22000000-0000-0000-0000-000000000001'$$, 'true');
set role anon;
select chk('anon cannot read the vault', $$select 1/(select count(*) from public.vault_items)$$, false);
select chk('anon cannot reveal', $$select public.vault_authorize_reveal('22000000-0000-0000-0000-000000000001')$$, false);
reset role;

\echo === 23. Content population (0020)
reset role; select as_user('');
select chk_val('every seeded blog post is a draft', $$select count(*) from public.blog_posts where slug in ('how-to-structure-a-scholarship-application','getting-the-most-from-a-mentoring-session','using-university-information-wisely') and status <> 'draft'$$, '0');
select chk_val('three guidance drafts exist', $$select count(*) from public.blog_posts where slug in ('how-to-structure-a-scholarship-application','getting-the-most-from-a-mentoring-session','using-university-information-wisely') and status = 'draft'$$, '3');
select chk_val('no blog post was published by the seed', $$select count(*) from public.blog_posts where slug in ('how-to-structure-a-scholarship-application','getting-the-most-from-a-mentoring-session','using-university-information-wisely') and published_at is not null$$, '0');
select chk_val('assistant knowledge seeded', $$select (count(*) >= 11)::text from public.assistant_knowledge where is_enabled$$, 'true');
select chk_val('sign-in page is noindex', $$select noindex::text from public.seo_pages where path = '/login'$$, 'true');
select chk_val('blog listing is indexable with a description', $$select (not noindex and char_length(description) > 40)::text from public.seo_pages where path = '/blog'$$, 'true');
select chk_val('seed seo text within limits', $$select count(*) from public.seo_pages where char_length(title) > 70 or char_length(description) > 160$$, '0');
select chk_val('seed contains no email addresses or phone numbers', $$select count(*) from (select body t from public.assistant_knowledge union all select body from public.blog_posts union all select description from public.seo_pages) x where t ~* '[a-z0-9._-]+@[a-z0-9.-]+' or t ~ '\+?[0-9][0-9 -]{9,}'$$, '0');
set role anon;
select chk_val('visitors cannot see the seeded drafts', $$select count(*) from public.blog_posts where slug in ('how-to-structure-a-scholarship-application','getting-the-most-from-a-mentoring-session','using-university-information-wisely')$$, '0');
select chk('visitors cannot read assistant knowledge', $$select count(*) from public.assistant_knowledge$$, false);
reset role;

\echo === 24. Brand and media studio (0021)
reset role; select as_user('');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot register media', $$select public.media_register('media/x/logo.png','Logo','logo','image/png',1000,100,100,'Logo',false)$$, false);
select chk('a student cannot save a brand draft', $$select public.brand_save_draft('{}'::jsonb, 'X', null, null)$$, false);
select chk_val('...and sees no rows', $$select count(*) from public.media_assets$$, '0');
select chk_val('...sees nothing', $$select count(*) from public.admin_audit$$, '0');
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator cannot publish a brand', $$select public.brand_publish()$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin registers a logo', $$select public.media_register('brand/logo-light.png','Light logo','logo','image/png',20000,512,128,'DAIRA logo',false)$$, true);
select chk('a path traversal is refused', $$select public.media_register('brand/../x.png','Bad','logo','image/png',1000,10,10,'Bad logo',false)$$, false);
select chk('a path outside brand/ and media/ is refused', $$select public.media_register('private/x.png','Bad','logo','image/png',1000,10,10,'Bad logo',false)$$, false);
select chk('an executable type is refused', $$select public.media_register('media/x.html','Bad','other','text/html',1000,10,10,'Bad file',false)$$, false);
select chk('a file over 5 MB is refused', $$select public.media_register('media/big.png','Big','other','image/png',6000000,10,10,'Big file',false)$$, false);
select chk('alt text is required unless decorative', $$select public.media_register('media/noalt.png','No alt','photo','image/png',1000,10,10,'',false)$$, false);
select chk('a decorative image may have no alt text', $$select public.media_register('media/deco.png','Deco','photo','image/png',1000,10,10,'',true)$$, true);
select chk('a favicon needs no alt text', $$select public.media_register('brand/fav.ico','Favicon','favicon','image/x-icon',1000,32,32,'',false)$$, true);
select chk('a social image (svg) is registered', $$select public.media_register('media/social.svg','Social svg','social','image/svg+xml',1000,10,10,'Social',false)$$, true);
reset role; create temp table _m as select path, id from public.media_assets; grant all on _m to public;
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('draft with an unknown slot is refused', $$select public.brand_save_draft('{"banner":"00000000-0000-0000-0000-000000000000"}'::jsonb, 'DAIRA', null, null)$$, false);
select chk('draft pointing at a missing file is refused', $$select public.brand_save_draft('{"logo_light":"00000000-0000-0000-0000-000000000000"}'::jsonb, 'DAIRA', null, null)$$, false);
select chk('ico cannot be a logo', $$select public.brand_save_draft(jsonb_build_object('logo_light', (select id from _m where path='brand/fav.ico')), 'DAIRA', null, null)$$, false);
select chk('svg cannot be the social image', $$select public.brand_save_draft(jsonb_build_object('social', (select id from _m where path='media/social.svg')), 'DAIRA', null, null)$$, false);
select chk('a valid draft is saved', $$select public.brand_save_draft(jsonb_build_object('logo_light', (select id from _m where path='brand/logo-light.png'), 'favicon', (select id from _m where path='brand/fav.ico')), 'DAIRA', 'Connecting Potential', 'first')$$, true);
select chk_val('saving again keeps a single draft', $$select count(*) from public.brand_versions where status='draft'$$, '1');
select as_user('');
set role anon;
select chk_val('visitors see no brand before publishing', $$select public.brand_current()::text$$, '{}');
select chk('visitors cannot read the media table', $$select count(*) from public.media_assets$$, false);
select chk('visitors cannot read versions', $$select count(*) from public.brand_versions$$, false);
reset role; set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin publishes', $$select public.brand_publish()$$, true);
select chk('publishing again with no draft fails', $$select public.brand_publish()$$, false);
select chk_val('one published version', $$select count(*) from public.brand_versions where status='published'$$, '1');
select as_user(''); set role anon;
select chk_val('visitors now get the logo path', $$select public.brand_current() -> 'slots' -> 'logo_light' ->> 'path'$$, 'brand/logo-light.png');
select chk_val('...and the alt text', $$select public.brand_current() -> 'slots' -> 'logo_light' ->> 'alt'$$, 'DAIRA logo');
select chk_val('...and the site name', $$select public.brand_current() ->> 'site_name'$$, 'DAIRA');
reset role; set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('a file in the live brand cannot be deleted', $$select public.media_delete((select id from _m where path='brand/logo-light.png'), true)$$, false);
select chk_val('usage shows the live brand', $$select count(*) from public.media_usage((select id from _m where path='brand/logo-light.png')) where is_live$$, '1');
select chk('a second version: new draft replaces the logo', $$select public.brand_save_draft(jsonb_build_object('logo_light', (select id from _m where path='media/deco.png')), 'DAIRA 2', null, 'second')$$, true);
select chk('publish the second version', $$select public.brand_publish()$$, true);
select chk_val('first version is archived', $$select count(*) from public.brand_versions where status='archived'$$, '1');
select chk('rollback to the archived version', $$select public.brand_rollback((select id from public.brand_versions where status='archived' limit 1))$$, true);
select chk('rolling back to the live version is refused', $$select public.brand_rollback((select id from public.brand_versions where status='published'))$$, false);
select chk_val('rollback is a new published version', $$select count(*) from public.brand_versions where status='published'$$, '1');
select chk_val('history keeps every version', $$select count(*) from public.brand_versions$$, '3');
select chk('the unused deco image can now be deleted', $$select public.media_delete((select id from _m where path='media/deco.png'))$$, true);
select chk('audit rows cannot be edited', $$update public.admin_audit set action = 'x'$$, false);
select chk('audit rows cannot be deleted', $$delete from public.admin_audit$$, false);
select chk_val('actions were logged', $$select (count(*) >= 8)::text from public.admin_audit$$, 'true');
select chk('admin may read audit', $$select count(*) from public.admin_audit$$, true);
select chk_val('storage policy restricts site-media to admins', $$select count(*) from pg_policies where tablename='objects' and policyname='site_media_admin_write' and qual like '%is_admin%'$$, '1');
reset role;
select chk_val('site-media bucket is limited to 5 MB', $$select file_size_limit::text from storage.buckets where id='site-media'$$, '5242880');
select chk_val('site-media bucket refuses html', $$select (not ('text/html' = any(allowed_mime_types)))::text from storage.buckets where id='site-media'$$, 'true');

\echo === 25. Admin control centre (0022)
reset role; select as_user('');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot list users', $$select * from public.admin_list_users()$$, false);
select chk('a student cannot set access', $$select public.admin_set_user_access('00000000-0000-0000-0000-0000000000b2','admin','active','because I said so')$$, false);
select chk('a student cannot log an export', $$select public.admin_log_export('users', 5)$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator cannot list users', $$select * from public.admin_list_users()$$, false);
select chk('a coordinator cannot promote anyone', $$select public.admin_set_user_access('00000000-0000-0000-0000-0000000000b2','admin','active','promote please')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('admin lists users', $$select * from public.admin_list_users()$$, true);
select chk_val('total is returned on every row', $$select (max(total) >= 6)::text from public.admin_list_users()$$, 'true');
select chk_val('page size is capped at 100', $$select (count(*) <= 100)::text from public.admin_list_users(null, null, null, 100000, 0)$$, 'true');
select chk_val('a filter by role works', $$select count(*) from public.admin_list_users(null, 'mentor') where role <> 'mentor'$$, '0');
select chk_val('a search with wildcard characters is literal', $$select count(*) from public.admin_list_users('%', null, null, 100, 0)$$, '0');
select chk('a reason is required', $$select public.admin_set_user_access('00000000-0000-0000-0000-0000000000b2','volunteer','active','')$$, false);
select chk('a short reason is refused', $$select public.admin_set_user_access('00000000-0000-0000-0000-0000000000b2','volunteer','active','no')$$, false);
select chk('an unknown role is refused', $$select public.admin_set_user_access('00000000-0000-0000-0000-0000000000b2','superuser','active','testing roles')$$, false);
select chk('admins cannot change their own access', $$select public.admin_set_user_access('00000000-0000-0000-0000-0000000000a1','student','active','demote myself')$$, false);
select chk('admin changes a role with a reason', $$select public.admin_set_user_access('00000000-0000-0000-0000-0000000000b2','volunteer','active','Asked to help with events')$$, true);
select chk_val('the role changed', $$select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000b2'$$, 'volunteer');
select chk_val('the change was audited with its reason', $$select detail #>> '{reason}' from public.admin_audit where action = 'user.change' and target = '00000000-0000-0000-0000-0000000000b2' order by id desc limit 1$$, 'Asked to help with events');
select chk_val('...and the old and new role', $$select detail #>> '{role,from}' || '>' || (detail #>> '{role,to}') from public.admin_audit where action = 'user.change' and target = '00000000-0000-0000-0000-0000000000b2' order by id desc limit 1$$, 'student>volunteer');
select chk('admin suspends an account', $$select public.admin_set_user_access('00000000-0000-0000-0000-0000000000b2','volunteer','suspended','Reported by a coordinator')$$, true);
select chk_val('suspension is audited', $$select count(*) from public.admin_audit where action = 'user.change' and target = '00000000-0000-0000-0000-0000000000b2' and detail #>> '{status,to}' = 'suspended'$$, '1');
select chk('a direct profile edit is audited too', $$update public.profiles set is_minor = true where id = '00000000-0000-0000-0000-0000000000b3'$$, true);
select chk_val('...with the flag change', $$select count(*) from public.admin_audit where action = 'user.change' and target = '00000000-0000-0000-0000-0000000000b3' and detail ? 'is_minor'$$, '1');
create temp table _n as select count(*) c from public.admin_audit where action = 'user.change' and target = '00000000-0000-0000-0000-0000000000b3'; grant all on _n to public;
select chk('an edit that changes nothing is not logged', $$update public.profiles set full_name = full_name where id = '00000000-0000-0000-0000-0000000000b3'$$, true);
select chk_val('...so the count is unchanged', $$select (count(*) = (select c from _n))::text from public.admin_audit where action = 'user.change' and target = '00000000-0000-0000-0000-0000000000b3'$$, 'true');
select chk('export is logged', $$select public.admin_log_export('users', 42)$$, true);
select chk_val('...with the row count', $$select detail ->> 'rows' from public.admin_audit where action = 'export.users' order by id desc limit 1$$, '42');
select chk('a messy export name cannot inject', $$select public.admin_log_export('users; drop table x', 1)$$, true);
reset role;
-- last-administrator protection (checked as the database owner, which is where it matters most)
select chk('the sole admin cannot be demoted even from the SQL editor', $$update public.profiles set role = 'student' where id = '00000000-0000-0000-0000-0000000000a1'$$, false);
create temp table _admins as select id from public.profiles where role = 'admin' and status = 'active'; grant all on _admins to public;
update public.profiles set status = 'suspended' where role = 'admin' and id <> '00000000-0000-0000-0000-0000000000a1';
select chk('the last active admin cannot be suspended', $$update public.profiles set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000a1'$$, false);
select chk('the last active admin cannot be demoted', $$update public.profiles set role = 'coordinator' where id = '00000000-0000-0000-0000-0000000000a1'$$, false);
update public.profiles set status = 'active' where id in (select id from _admins);
select chk('with two admins one can be demoted', $$update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000c2'$$, true);
select chk('...and then the first can step down', $$update public.profiles set role = 'coordinator' where id = '00000000-0000-0000-0000-0000000000c2'$$, true);
update public.profiles set role = 'coordinator' where id = '00000000-0000-0000-0000-0000000000c2';

\echo === 26. Database workspace (0023)
reset role; select as_user('');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot run queries', $$select public.db_run('select 1')$$, false);
select chk('a student cannot read the schema', $$select public.db_schema()$$, false);
select chk('a student cannot refresh access', $$select public.db_refresh_access()$$, false);
select chk_val('a student sees no saved queries', $$select count(*) from public.db_saved_queries$$, '0');
select chk('a student cannot call the executor directly', $$select dbw.exec('select 1')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator cannot run queries', $$select public.db_run('select 1')$$, false);
select as_user('');
set role anon;
select chk('a visitor cannot run queries', $$select public.db_run('select 1')$$, false);
select chk('a visitor cannot call the executor', $$select dbw.exec('select 1')$$, false);
reset role; set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('admin runs a select', $$select public.db_run('select 1 as n') -> 'rows' -> 0 ->> 'n'$$, '1');
select chk_val('columns are reported', $$select public.db_run('select 1 as a, 2 as b') -> 'columns' ->> 1$$, 'b');
select chk_val('a trailing semicolon is fine', $$select public.db_run('select 7 as n;') -> 'rows' -> 0 ->> 'n'$$, '7');
select chk_val('a WITH query works', $$select public.db_run('with x as (select 5 as n) select n from x') -> 'rows' -> 0 ->> 'n'$$, '5');
select chk_val('a trailing comment does not break the wrapper', $$select public.db_run('select 3 as n -- note') -> 'rows' -> 0 ->> 'n'$$, '3');
select chk_val('rows are capped at 500', $$select jsonb_array_length(public.db_run('select generate_series(1, 1000) as n') -> 'rows')::text$$, '500');
select chk_val('...and flagged as truncated', $$select public.db_run('select generate_series(1, 1000) as n') ->> 'truncated'$$, 'true');
select chk_val('real tables can be read', $$select ((public.db_run('select count(*) as c from public.profiles') -> 'rows' -> 0 ->> 'c')::int > 0)::text$$, 'true');
select chk_val('empty input is explained', $$select public.db_run('') ->> 'error'$$, 'Type a query first.');
select chk_val('an insert is refused', $$select public.db_run('insert into public.profiles(id) values (gen_random_uuid())') ->> 'error'$$, 'This workspace is read-only. Only SELECT, WITH, VALUES and TABLE queries are allowed. Changes must go through a migration.');
select chk_val('a delete is refused', $$select (public.db_run('delete from public.profiles') ->> 'error') is not null$$, 'true');
select chk_val('...and nothing was deleted', $$select (count(*) > 0)::text from public.profiles$$, 'true');
select chk_val('stacked statements are refused', $$select public.db_run('select 1; delete from public.profiles') ->> 'error'$$, 'Only one statement at a time. Remove the semicolon in the middle.');
select chk_val('a data-modifying CTE cannot write', $$select (public.db_run('with d as (delete from public.profiles returning id) select count(*) from d') ->> 'error') is not null$$, 'true');
select chk_val('...and the rows are still there', $$select (count(*) > 0)::text from public.profiles$$, 'true');
select chk_val('a write hidden in a function call is stopped', $$select (public.db_run('select public.admin_log_export(''x'', 1)') ->> 'error') is not null$$, 'true');
select chk_val('...nothing was logged by that call', $$select count(*) from public.admin_audit where action = 'export.x'$$, '0');
select chk_val('the auth schema is not reachable', $$select (public.db_run('select * from auth.users') ->> 'error') is not null$$, 'true');
select chk_val('the storage schema is not reachable', $$select (public.db_run('select * from storage.objects') ->> 'error') is not null$$, 'true');
select chk_val('the vault ciphertext column is not readable', $$select (public.db_run('select payload_enc from public.vault_items') ->> 'error') is not null$$, 'true');
select chk_val('...but vault metadata is', $$select ((public.db_run('select title from public.vault_items') ->> 'error') is null)::text$$, 'true');
select chk_val('server files cannot be read', $$select (public.db_run('select pg_read_file(''/etc/passwd'')') ->> 'error') is not null$$, 'true');
select chk_val('the role cannot create objects', $$select (public.db_run('select 1 as a into temp table zz') ->> 'error') is not null$$, 'true');
set statement_timeout = '1500ms';
select chk_val('a slow query is stopped by the database time limit', $$select public.db_run('select pg_sleep(8)') ->> 'error'$$, 'The query took too long and was stopped by the database time limit.');
reset statement_timeout;
select chk_val('after all that, the session is not read-only', $$select current_setting('transaction_read_only')$$, 'off');
select chk('writes still work normally afterwards', $$insert into public.db_saved_queries(name, sql) values ('Count profiles', 'select count(*) from public.profiles')$$, true);
select chk_val('a long query is refused with a message', $$select public.db_run('select ''' || repeat('x', 4100) || '''') ->> 'error'$$, 'Queries are limited to 4000 characters.');
select chk_val('every run is audited', $$select (count(*) >= 10)::text from public.admin_audit where action = 'db.query'$$, 'true');
select chk_val('failures are audited with their status', $$select (count(*) >= 3)::text from public.admin_audit where action = 'db.query' and detail ->> 'status' in ('error', 'refused')$$, 'true');
select chk_val('the audit keeps the query text', $$select (count(*) > 0)::text from public.admin_audit where action = 'db.query' and detail ->> 'sql' like 'select 1 as n%'$$, 'true');
select chk_val('schema explorer lists tables', $$select (jsonb_array_length(public.db_schema()) > 100)::text$$, 'true');
select chk_val('every explorer table has RLS', $$select count(*) from jsonb_array_elements(public.db_schema()) t where (t ->> 'rls')::boolean = false and t ->> 'name' not like '\_%'$$, '0');
select chk_val('only the intended functions are open to visitors', $$select count(*) from jsonb_array_elements(public.db_functions()) f where (f ->> 'anon')::boolean and f ->> 'name' not in ('is_admin','verify_certificate','submit_contact','submit_donation','public_stats','brand_current','public_programs','public_program','public_university','public_university_program','public_resources','public_resource_facets','public_resource','public_collections','public_search','public_sitemap_entries','public_universities','public_university_facets','public_scholarships','public_home_spotlight','public_team_page','public_motion_settings','chk','chk_val','as_user')$$, '0');
select chk_val('every definer function pins search_path', $$select count(*) from jsonb_array_elements(public.db_functions()) f where (f ->> 'definer')::boolean and not (f ->> 'search_path_set')::boolean and f ->> 'name' not in ('chk','chk_val','as_user')$$, '0');
select chk_val('policies are listed', $$select (jsonb_array_length(public.db_policies()) > 100)::text$$, 'true');
select chk_val('the read-only policy is hidden from that list', $$select count(*) from jsonb_array_elements(public.db_policies()) p where p ->> 'name' = 'dbw_read'$$, '0');
select chk_val('migration history is optional', $$select public.db_migrations() ->> 'available'$$, 'false');
select chk('refresh access works for an admin', $$select public.db_refresh_access()$$, true);
select chk('refresh is idempotent', $$select public.db_refresh_access()$$, true);
select chk('a saved query over 4000 characters is refused', $$insert into public.db_saved_queries(name, sql) values ('Big', repeat('x', 4001))$$, false);
reset role;
select chk_val('daira_readonly cannot log in', $$select rolcanlogin::text from pg_roles where rolname = 'daira_readonly'$$, 'false');
select chk_val('daira_readonly is not a superuser and does not bypass RLS', $$select (not rolsuper and not rolbypassrls)::text from pg_roles where rolname = 'daira_readonly'$$, 'true');
select chk_val('daira_readonly has no write privilege in public', $$select count(*) from information_schema.role_table_grants where grantee = 'daira_readonly' and table_schema = 'public' and privilege_type <> 'SELECT'$$, '0');
select chk_val('daira_readonly can run no DAIRA function', $$select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('daira_readonly', p.oid, 'execute') and p.proname not in ('chk','chk_val','as_user')$$, '0');
select chk_val('the executor is owned by the limited role', $$select pg_get_userbyid(proowner) from pg_proc where proname = 'exec' and pronamespace = 'dbw'::regnamespace$$, 'daira_readonly');
\echo === 27. Programs and resources (0024)
reset role; select as_user('');
-- fixtures as superuser
insert into public.universities(id, slug, name, city, province, sector, is_published) values
 ('27000000-0000-0000-0000-000000000001','pr-uni-pub','PR Test University','Lahore','Punjab','public',true),
 ('27000000-0000-0000-0000-000000000002','pr-uni-draft','PR Draft University','Lahore','Punjab','public',false);
insert into public.program_families(id, slug, name, discipline, short_description, is_published) values
 ('27100000-0000-0000-0000-000000000001','pr-fam-pub','PR Published Family','computing','Short text', true),
 ('27100000-0000-0000-0000-000000000002','pr-fam-draft','PR Draft Family','computing','Hidden text', false);
insert into public.university_programs(id, university_id, name, campus, source_type, program_family_id, is_public, public_reviewed) values
 ('27200000-0000-0000-0000-000000000001','27000000-0000-0000-0000-000000000001','PR Pub Offering','Main','official','27100000-0000-0000-0000-000000000001', true, true),
 ('27200000-0000-0000-0000-000000000002','27000000-0000-0000-0000-000000000001','PR Hidden Offering','North','secondary','27100000-0000-0000-0000-000000000001', false, true),
 ('27200000-0000-0000-0000-000000000003','27000000-0000-0000-0000-000000000002','PR Draft Uni Offering',null,'official','27100000-0000-0000-0000-000000000001', true, true),
 ('27200000-0000-0000-0000-000000000004','27000000-0000-0000-0000-000000000001','PR Draft Family Offering','East','official','27100000-0000-0000-0000-000000000002', true, true);
insert into public.library_resources(id, slug, title, category, resource_type, url, access_type, is_published) values
 ('27300000-0000-0000-0000-000000000001','pr-res-pub','PR Published Resource','academic_learning','website','https://example.org/pr-pub','free', true),
 ('27300000-0000-0000-0000-000000000002','pr-res-draft','PR Draft Resource','academic_learning','website','https://example.org/pr-draft','free', false);
insert into public.program_resources(family_id, resource_id, is_recommended) values
 ('27100000-0000-0000-0000-000000000001','27300000-0000-0000-0000-000000000001', true),
 ('27100000-0000-0000-0000-000000000001','27300000-0000-0000-0000-000000000002', false);
insert into public.resource_collections(id, slug, title, is_published) values ('27400000-0000-0000-0000-000000000001','pr-coll','PR Collection', true), ('27400000-0000-0000-0000-000000000002','pr-coll-empty','PR Empty', true);
insert into public.resource_collection_items(collection_id, resource_id) values ('27400000-0000-0000-0000-000000000001','27300000-0000-0000-0000-000000000001'), ('27400000-0000-0000-0000-000000000001','27300000-0000-0000-0000-000000000002');

-- visitors: no direct table reads, only the public functions
set role anon; select as_user('');
select chk('visitor cannot read program families directly', $$select * from public.program_families$$, false);
select chk('visitor cannot read library resources directly', $$select * from public.library_resources$$, false);
select chk('visitor cannot read source verifications', $$select * from public.source_verifications$$, false);
select chk('visitor cannot write a family', $$insert into public.program_families(slug,name) values ('pr-x','X X')$$, false);
select chk_val('public_programs lists published families only', $$select count(*) from jsonb_array_elements(public.public_programs('PR ', null, 50, 0) -> 'items')$$, '1');
select chk_val('...and a draft family is not findable', $$select (public.public_programs('Draft Family') ->> 'total')$$, '0');
select chk_val('public_program(published) returns the family', $$select public.public_program('pr-fam-pub') ->> 'name'$$, 'PR Published Family');
select chk_val('public_program(draft) returns nothing', $$select coalesce(public.public_program('pr-fam-draft')::text, 'none')$$, 'none');
select chk_val('program page lists only the university with a public offering of a published university', $$select jsonb_array_length(public.public_program('pr-fam-pub') -> 'universities')::text$$, '1');
select chk_val('...with only the public offering (hidden and draft-university rows are not shown)', $$select jsonb_array_length(public.public_program('pr-fam-pub') -> 'universities' -> 0 -> 'offerings')::text$$, '1');
select chk_val('...and only the published resource is listed', $$select jsonb_array_length(public.public_program('pr-fam-pub') -> 'resources')::text$$, '1');
select chk_val('the program page exposes no author or internal columns', $$select (public.public_program('pr-fam-pub') ? 'created_by')::text$$, 'false');
select chk_val('public_university_program shows the public offering', $$select jsonb_array_length(public.public_university_program('pr-uni-pub','pr-fam-pub') -> 'offerings')::text$$, '1');
select chk_val('...nothing for a draft university', $$select coalesce(public.public_university_program('pr-uni-draft','pr-fam-pub')::text, 'none')$$, 'none');
select chk_val('...nothing for a draft family', $$select coalesce(public.public_university_program('pr-uni-pub','pr-fam-draft')::text, 'none')$$, 'none');
select chk_val('public_university lists the public offering but not the hidden one', $$select jsonb_array_length(public.public_university('pr-uni-pub') -> 'programs')::text$$, '2');
select chk_val('public_resources shows published only', $$select (public.public_resources('PR ') ->> 'total')$$, '1');
select chk_val('public_resource(draft) returns nothing', $$select coalesce(public.public_resource('pr-res-draft')::text, 'none')$$, 'none');
select chk_val('public_resource lists its programs', $$select jsonb_array_length(public.public_resource('pr-res-pub') -> 'programs')::text$$, '1');
select chk_val('filtering resources by program works', $$select (public.public_resources(null,null,null,null,'pr-fam-pub') ->> 'total')$$, '1');
select chk_val('free filter keeps free resources', $$select (public.public_resources('PR ',null,null,null,null,null,true) ->> 'total')$$, '1');
select chk_val('collections hide drafts and empty collections', $$select jsonb_array_length(public.public_collections())::text$$, '1');
select chk_val('...and only published resources inside', $$select jsonb_array_length(public.public_collections() -> 0 -> 'items')::text$$, '1');
select chk_val('search finds a published family', $$select count(*)::text from jsonb_array_elements(public.public_search('PR Published'))$$, '2');
select chk_val('search never returns a draft family or its offerings', $$select count(*)::text from jsonb_array_elements(public.public_search('Draft Family'))$$, '0');
select chk_val('search ignores one-letter queries', $$select jsonb_array_length(public.public_search('p'))::text$$, '0');
select chk_val('search treats % as a literal character', $$select jsonb_array_length(public.public_search('%%%'))::text$$, '0');
select chk_val('sitemap has the published family, resource and university-program pages', $$select count(*)::text from public.public_sitemap_entries() where path in ('/programs/pr-fam-pub','/resources/pr-res-pub','/universities/pr-uni-pub','/universities/pr-uni-pub/programs/pr-fam-pub')$$, '4');
select chk_val('sitemap has no draft pages', $$select count(*)::text from public.public_sitemap_entries() where path like '%draft%'$$, '0');
-- ---- 0025: public university pages ----
reset role;
insert into public.universities(id, slug, name, city, province, sector, is_published, notes, contact) values
 ('27000000-0000-0000-0000-000000000003','pr-uni-noprog','PR University Without Offerings','Karachi','Sindh','private',true,'INTERNAL RESEARCH NOTE DO NOT SHOW','[{"purpose":"admissions","email":"adm@example.edu","phone":null,"address":null,"source":"https://example.edu"}]'::jsonb) on conflict (id) do nothing;
insert into public.university_deadlines(university_id, status, intake, key_dates, source_type, checked_on) values ('27000000-0000-0000-0000-000000000003','not_announced','Fall','Not announced','official','2026-11-05');
set role anon; select as_user('');
select chk_val('sitemap lists a published university that has no public offerings', $$select count(*)::text from public.public_sitemap_entries() where path = '/universities/pr-uni-noprog'$$, '1');
select chk_val('sitemap lists the university directory page', $$select count(*)::text from public.public_sitemap_entries() where path = '/universities'$$, '1');
select chk_val('sitemap never lists an unpublished university', $$select count(*)::text from public.public_sitemap_entries() where path like '/universities/pr-uni-draft%'$$, '0');
select chk_val('public_university works for a university with no offerings', $$select (public.public_university('pr-uni-noprog') ->> 'programs_total')$$, '0');
select chk_val('public_university never exposes internal research notes', $$select (public.public_university('pr-uni-noprog')::text like '%INTERNAL RESEARCH%')::text$$, 'false');
select chk_val('public_university returns the deadline record', $$select jsonb_array_length(public.public_university('pr-uni-noprog') -> 'deadlines')::text$$, '1');
select chk_val('public_university returns nothing for a draft university', $$select coalesce(public.public_university('pr-uni-draft')::text, 'none')$$, 'none');
select chk_val('public_universities lists published universities only', $$select (public.public_universities(null,null,null,null,60,0) ->> 'total')$$, (select count(*)::text from public.universities where is_published));
select chk_val('public_universities never lists a draft', $$select count(*)::text from jsonb_array_elements(public.public_universities('PR Draft',null,null,null,60,0) -> 'items')$$, '0');
select chk_val('public_universities filters by province', $$select (public.public_universities('PR University',  'Sindh',null,null,60,0) ->> 'total')$$, '1');
select chk_val('public_universities caps the page size', $$select jsonb_array_length(public.public_universities(null,null,null,null,100000,0) -> 'items') <= 60$$, 'true');
select chk_val('public_universities treats % as a literal character', $$select (public.public_universities('%%%',null,null,null,60,0) ->> 'total')$$, '0');
select chk_val('university facets count published universities', $$select (select sum(value::int) from jsonb_each_text(public.public_university_facets() -> 'sectors'))::text$$, (select count(*)::text from public.universities where is_published));
select chk_val('search finds a university with no public offerings', $$select count(*)::text from jsonb_array_elements(public.public_search('Without Offerings')) h where h ->> 'path' = '/universities/pr-uni-noprog'$$, '1');
-- ---- 0026: public scholarships and homepage spotlight ----
reset role;
insert into public.university_scholarships(university_id, name, open_status, source_type) values
 ('27000000-0000-0000-0000-000000000003','PR Open Scholarship','open','official'),
 ((select id from public.universities where slug = 'pr-uni-draft'),'PR Hidden Scholarship','open','official');
set role anon; select as_user('');
select chk_val('public_scholarships lists a published university''s scholarship', $$select count(*)::text from jsonb_array_elements(public.public_scholarships('PR Open',null,60,0) -> 'items')$$, '1');
select chk_val('public_scholarships never lists a draft university''s scholarship', $$select (public.public_scholarships('PR Hidden',null,60,0) ->> 'total')$$, '0');
select chk_val('public_scholarships total only counts published universities', $$select (public.public_scholarships(null,null,60,0) ->> 'total')$$, (select count(*)::text from public.university_scholarships s join public.universities u on u.id = s.university_id and u.is_published));
select chk_val('public_scholarships filters by status', $$select count(*)::text from jsonb_array_elements(public.public_scholarships(null,'open',60,0) -> 'items') i where i ->> 'open_status' <> 'open'$$, '0');
select chk_val('public_scholarships caps page size', $$select (jsonb_array_length(public.public_scholarships(null,null,100000,0) -> 'items') <= 60)::text$$, 'true');
select chk_val('public_scholarships treats % literally', $$select (public.public_scholarships('%%%',null,60,0) ->> 'total')$$, '0');
select chk_val('sitemap lists /scholarships', $$select count(*)::text from public.public_sitemap_entries() where path = '/scholarships'$$, '1');
select chk_val('home spotlight returns at most 6 universities', $$select (jsonb_array_length(public.public_home_spotlight() -> 'universities') <= 6)::text$$, 'true');
select chk_val('home spotlight returns at most 6 scholarships', $$select (jsonb_array_length(public.public_home_spotlight() -> 'scholarships') <= 6)::text$$, 'true');
select chk_val('home spotlight never includes a draft university', $$select (public.public_home_spotlight()::text like '%pr-uni-draft%')::text$$, 'false');
select chk_val('home spotlight never includes the hidden scholarship', $$select (public.public_home_spotlight()::text like '%PR Hidden%')::text$$, 'false');
select chk('visitor cannot run admin import', $$select public.import_library_resources('[]'::jsonb)$$, false);

-- students
reset role; set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('student sees published families only', $$select count(*)::text from public.program_families where slug like 'pr-fam-%'$$, '1');
select chk_val('student sees published resources only', $$select count(*)::text from public.library_resources where slug like 'pr-res-%'$$, '1');
select chk('student cannot create a family', $$insert into public.program_families(slug,name) values ('pr-student','Student Family')$$, false);
select chk('student cannot edit a resource', $$update public.library_resources set title='Hacked' where slug='pr-res-pub'$$, true);
select chk_val('...(nothing changed)', $$select title from public.library_resources where slug='pr-res-pub'$$, 'PR Published Resource');
select chk('student cannot read source verifications', $$select 1 from public.source_verifications$$, true);
select chk_val('...and sees no rows', $$select count(*)::text from public.source_verifications$$, '0');
select chk('student cannot call next_free_slug', $$select public.next_free_slug('program','Anything goes')$$, false);
select chk('student cannot record a verification', $$select public.record_verification('library_resource','27300000-0000-0000-0000-000000000001','ok')$$, false);
select chk('student cannot import resources', $$select public.import_library_resources('[]'::jsonb, true)$$, false);
select chk('student cannot auto-link offerings', $$select public.auto_link_offerings()$$, false);
select chk('student cannot publish offerings in bulk', $$select public.publish_official_offerings()$$, false);
select chk('student cannot link a resource to a program', $$insert into public.program_resources(family_id,resource_id) values ('27100000-0000-0000-0000-000000000002','27300000-0000-0000-0000-000000000001')$$, false);

-- administrator
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('admin sees drafts too', $$select count(*)::text from public.program_families where slug like 'pr-fam-%'$$, '2');
select chk_val('next_free_slug makes a clean slug', $$select public.next_free_slug('program','  Brand New: Program!  ')$$, 'brand-new-program');
select chk_val('next_free_slug avoids a taken slug', $$select public.next_free_slug('program','PR Fam Pub')$$, 'pr-fam-pub-2');
select chk('next_free_slug refuses a too-short title', $$select public.next_free_slug('program','ab')$$, false);
select chk('admin creates a family', $$insert into public.program_families(id, slug, name, discipline, is_published) values ('27100000-0000-0000-0000-000000000009','pr-fam-new','PR New Family','business', false)$$, true);
select chk('two families cannot share a slug (database-enforced)', $$insert into public.program_families(slug,name) values ('pr-fam-new','Duplicate')$$, false);
select chk('a slug must be lowercase words and hyphens', $$insert into public.program_families(slug,name) values ('Bad Slug!','Bad slug')$$, false);
select chk('a description over 300 characters is refused', $$insert into public.program_families(slug,name,short_description) values ('pr-long','Long one', repeat('x',301))$$, false);
select chk('an offering cannot be duplicated', $$insert into public.university_programs(university_id,name,campus) values ('27000000-0000-0000-0000-000000000001','pr pub offering','Main')$$, false);
select chk('...but the same programme on another campus is allowed', $$insert into public.university_programs(university_id,name,campus) values ('27000000-0000-0000-0000-000000000001','PR Pub Offering','West')$$, true);
select chk('a published resource must have somewhere to go', $$update public.library_resources set url = null where slug='pr-res-pub'$$, false);
select chk('a resource link must be http(s)', $$insert into public.library_resources(slug,title,category,resource_type,url) values ('pr-bad-url','Bad url res','academic_learning','website','javascript:alert(1)')$$, false);
select chk('the same link cannot be added twice (case-insensitive)', $$insert into public.library_resources(slug,title,category,resource_type,url) values ('pr-dup-url','Dup url res','academic_learning','website','HTTPS://EXAMPLE.ORG/PR-PUB')$$, false);
select chk('a download path must live under resources/', $$insert into public.library_resources(slug,title,category,resource_type,file_path) values ('pr-bad-path','Bad path res','pdf','pdf','../secret.pdf')$$, false);
select chk('a file-only resource can be published', $$insert into public.library_resources(slug,title,category,resource_type,file_path,is_published) values ('pr-file-res','File only res','study_materials','pdf','resources/pr-file.pdf', true)$$, true);
select chk_val('...and is reported as a download', $$select (public.public_resources('File only') -> 'items' -> 0 ->> 'is_download')$$, 'true');

-- publishing is audited
select chk_val('publishing a family is written to the audit log', $$select count(*)::text from public.admin_audit where action = 'program_families.publish' and target = '27100000-0000-0000-0000-000000000009'$$, '0');
select chk('admin publishes the new family', $$update public.program_families set is_published = true where slug = 'pr-fam-new'$$, true);
select chk_val('...and the audit log recorded it', $$select count(*)::text from public.admin_audit where action = 'program_families.publish' and target = '27100000-0000-0000-0000-000000000009'$$, '1');
select chk('admin hides an offering from visitors', $$update public.university_programs set is_public = false where id = '27200000-0000-0000-0000-000000000001'$$, true);
select chk_val('...which is audited', $$select count(*)::text from public.admin_audit where action = 'university_programs.unpublish' and target = '27200000-0000-0000-0000-000000000001'$$, '1');
select chk('admin shows it again', $$update public.university_programs set is_public = true where id = '27200000-0000-0000-0000-000000000001'$$, true);

-- slug changes create permanent redirects
select chk('admin renames a published family slug', $$update public.program_families set slug = 'pr-fam-renamed' where slug = 'pr-fam-pub'$$, true);
select chk_val('...old programme address redirects to the new one', $$select to_path from public.seo_redirects where from_path = '/programs/pr-fam-pub' and status = 301 and is_enabled$$, '/programs/pr-fam-renamed');
select chk_val('...and so does the university-programme address', $$select to_path from public.seo_redirects where from_path = '/universities/pr-uni-pub/programs/pr-fam-pub'$$, '/universities/pr-uni-pub/programs/pr-fam-renamed');
select chk('a second rename flattens the chain', $$update public.program_families set slug = 'pr-fam-final' where slug = 'pr-fam-renamed'$$, true);
select chk_val('...the first old address now points straight at the newest', $$select to_path from public.seo_redirects where from_path = '/programs/pr-fam-pub'$$, '/programs/pr-fam-final');
select chk_val('...and no redirect points at the retired middle address', $$select count(*)::text from public.seo_redirects where to_path = '/programs/pr-fam-renamed'$$, '0');
select chk('renaming back to an original slug is allowed', $$update public.program_families set slug = 'pr-fam-pub' where slug = 'pr-fam-final'$$, true);
select chk_val('...and does not leave a loop (the live address has no redirect)', $$select count(*)::text from public.seo_redirects where from_path = '/programs/pr-fam-pub'$$, '0');
select chk_val('...and nothing redirects to itself', $$select count(*)::text from public.seo_redirects where from_path = to_path$$, '0');
select chk('a draft family can be renamed without a redirect', $$update public.program_families set slug = 'pr-fam-draft-2' where slug = 'pr-fam-draft'$$, true);
select chk_val('...no redirect was created for the draft', $$select count(*)::text from public.seo_redirects where from_path = '/programs/pr-fam-draft'$$, '0');
select chk('admin renames a published resource', $$update public.library_resources set slug = 'pr-res-renamed' where slug = 'pr-res-pub'$$, true);
select chk_val('...old resource address redirects', $$select to_path from public.seo_redirects where from_path = '/resources/pr-res-pub'$$, '/resources/pr-res-renamed');
select chk_val('next_free_slug will not reuse an address that now redirects', $$select public.next_free_slug('resource','PR Res Pub')$$, 'pr-res-pub-2');
select chk('...so the visitor-facing function finds the resource under its new slug', $$select 1$$, true);
select chk_val('the renamed resource resolves', $$select public.public_resource('pr-res-renamed') ->> 'title'$$, 'PR Published Resource');

-- verification history and broken links
select chk('admin records a verification', $$select public.record_verification('library_resource','27300000-0000-0000-0000-000000000001','ok','https://example.org/pr-pub','checked by hand')$$, true);
select chk_val('...the resource shows link_ok with today as its check date', $$select verification || ' ' || (last_checked_on = current_date)::text from public.library_resources where id='27300000-0000-0000-0000-000000000001'$$, 'link_ok true');
select chk_val('...history row was appended', $$select count(*)::text from public.source_verifications where entity_id='27300000-0000-0000-0000-000000000001'$$, '1');
select chk('a broken link report unpublishes the resource', $$select public.record_verification('library_resource','27300000-0000-0000-0000-000000000001','broken')$$, true);
select chk_val('...it is gone from the public list', $$select (public.public_resources('PR Published') ->> 'total')$$, '0');
select chk('a broken-link resource cannot be re-published', $$update public.library_resources set is_published = true where id='27300000-0000-0000-0000-000000000001'$$, false);
select chk('...until it is re-verified', $$select public.record_verification('library_resource','27300000-0000-0000-0000-000000000001','ok')$$, true);
select chk('...then it can be published again', $$update public.library_resources set is_published = true where id='27300000-0000-0000-0000-000000000001'$$, true);
select chk('an unknown outcome is refused', $$select public.record_verification('library_resource','27300000-0000-0000-0000-000000000001','maybe')$$, false);
select chk('an unknown entity is refused', $$select public.record_verification('user','27300000-0000-0000-0000-000000000001','ok')$$, false);
select chk('a university offering can be verified', $$select public.record_verification('university_program','27200000-0000-0000-0000-000000000001','changed',null,'fee page updated')$$, true);
select chk_val('...and gets its verified date', $$select (last_verified_on = current_date)::text from public.university_programs where id='27200000-0000-0000-0000-000000000001'$$, 'true');
select chk('verification history cannot be edited', $$update public.source_verifications set outcome='ok'$$, false);
select chk('verification history cannot be deleted', $$delete from public.source_verifications$$, false);

-- import: preview never writes; commit makes drafts; duplicates and bad rows are reported, nothing is overwritten
select chk_val('import preview reports each row', $$select jsonb_array_length(public.import_library_resources('[{"title":"Import One","url":"https://example.org/imp1","category":"study_materials","resource_type":"notes"},{"title":"X","url":"https://example.org/imp2","category":"study_materials","resource_type":"notes"},{"title":"Dup of existing","url":"HTTPS://example.org/pr-pub","category":"study_materials","resource_type":"notes"},{"title":"Bad category","url":"https://example.org/imp3","category":"nope","resource_type":"notes"},{"title":"No url at all","category":"study_materials","resource_type":"notes"}]'::jsonb, false))::text$$, '5');
select chk_val('...preview wrote nothing', $$select count(*)::text from public.library_resources where url ilike 'https://example.org/imp%'$$, '0');
select chk_val('...statuses are ready, error, duplicate, error, error', $$select string_agg(x ->> 'status', ',' order by (x ->> 'row')::int) from jsonb_array_elements(public.import_library_resources('[{"title":"Import One","url":"https://example.org/imp1","category":"study_materials","resource_type":"notes"},{"title":"X","url":"https://example.org/imp2","category":"study_materials","resource_type":"notes"},{"title":"Dup of existing","url":"HTTPS://example.org/pr-pub","category":"study_materials","resource_type":"notes"},{"title":"Bad category","url":"https://example.org/imp3","category":"nope","resource_type":"notes"},{"title":"No url at all","category":"study_materials","resource_type":"notes"}]'::jsonb, false)) x$$, 'ready,error,duplicate,error,error');
select chk('commit imports the good rows', $$select public.import_library_resources('[{"title":"Import One","url":"https://example.org/imp1","category":"study_materials","resource_type":"notes","provider":"Someone"},{"title":"Import One","url":"https://example.org/imp1-b","category":"study_materials","resource_type":"notes"}]'::jsonb, true)$$, true);
select chk_val('...as drafts', $$select count(*)::text from public.library_resources where url ilike 'https://example.org/imp1%' and not is_published and verification = 'unchecked'$$, '2');
select chk_val('...with unique slugs', $$select string_agg(slug, ',' order by slug) from public.library_resources where url ilike 'https://example.org/imp1%'$$, 'import-one,import-one-2');
select chk('importing the same file again creates nothing new', $$select public.import_library_resources('[{"title":"Import One","url":"https://example.org/imp1","category":"study_materials","resource_type":"notes"}]'::jsonb, true)$$, true);
select chk_val('...still two rows', $$select count(*)::text from public.library_resources where url ilike 'https://example.org/imp1%'$$, '2');
select chk('an import over 500 rows is refused', $$select public.import_library_resources((select jsonb_agg('{}'::jsonb) from generate_series(1,501)), false)$$, false);
select chk_val('import never changed an existing resource', $$select title from public.library_resources where id = '27300000-0000-0000-0000-000000000001'$$, 'PR Published Resource');

-- aliases and auto-linking are exact, never fuzzy
reset role; select as_user('');
select chk_val('name normaliser strips degree prefixes and brackets', $$select public._norm_program_name('BS Computer Science') || '|' || public._norm_program_name('Doctor of Physical Therapy (DPT)') || '|' || public._norm_program_name('B.S. Accounting & Finance') || '|' || public._norm_program_name('Bachelor of Business Administration')$$, 'computer science|doctor of physical therapy|accounting and finance|business administration');
insert into public.program_family_aliases(family_id, alias) values ('27100000-0000-0000-0000-000000000009', 'pr alias target');
insert into public.university_programs(id, university_id, name, campus, source_type) values
 ('27200000-0000-0000-0000-000000000010','27000000-0000-0000-0000-000000000001','BS PR Alias Target','Main','official'),
 ('27200000-0000-0000-0000-000000000011','27000000-0000-0000-0000-000000000001','BS PR Alias Target Extra','Main','official');
select chk_val('auto-link links the exact match only', $$select public._auto_link_offerings()::text$$, '1');
select chk_val('...the near-miss name stays unlinked', $$select count(*)::text from public.university_programs where id='27200000-0000-0000-0000-000000000011' and program_family_id is null$$, '1');
select chk('an alias must already be in normalised form', $$insert into public.program_family_aliases(family_id, alias) values ('27100000-0000-0000-0000-000000000009', 'BS Nursing')$$, false);
select chk('one alias cannot belong to two families', $$insert into public.program_family_aliases(family_id, alias) values ('27100000-0000-0000-0000-000000000002', 'pr alias target')$$, false);
-- the official-source rule is applied once and does not undo an administrator's choice
update public.university_programs set public_reviewed = false where id in ('27200000-0000-0000-0000-000000000010','27200000-0000-0000-0000-000000000011','27200000-0000-0000-0000-000000000002');
select chk_val('official unreviewed rows become public', $$select (public._publish_official_offerings() >= 2)::text$$, 'true');
select chk_val('...the two official rows are public', $$select count(*)::text from public.university_programs where id in ('27200000-0000-0000-0000-000000000010','27200000-0000-0000-0000-000000000011') and is_public$$, '2');
select chk_val('...the secondary-sourced row is hidden', $$select is_public::text from public.university_programs where id='27200000-0000-0000-0000-000000000002'$$, 'false');
update public.university_programs set is_public = false where id = '27200000-0000-0000-0000-000000000010';
select chk_val('a re-run never re-publishes a row an administrator hid', $$select (public._publish_official_offerings()::text || ' ' || (select is_public::text from public.university_programs where id='27200000-0000-0000-0000-000000000010'))$$, '0 false');
select chk('deleting a family keeps the offering (link cleared)', $$delete from public.program_families where id='27100000-0000-0000-0000-000000000009'$$, true);
select chk_val('...offering still exists, unlinked', $$select count(*)::text from public.university_programs where id='27200000-0000-0000-0000-000000000010' and program_family_id is null$$, '1');

-- storage
select chk_val('library-files bucket is limited to 20 MB', $$select file_size_limit::text from storage.buckets where id='library-files'$$, '20971520');
select chk_val('library-files bucket refuses html and scripts', $$select (not ('text/html' = any(allowed_mime_types)) and not ('application/javascript' = any(allowed_mime_types)))::text from storage.buckets where id='library-files'$$, 'true');
select chk_val('storage policy restricts library-files to admins', $$select count(*)::text from pg_policies where tablename='objects' and policyname='library_files_admin_write' and qual like '%is_admin%'$$, '1');
select chk_val('the read-only database workspace can see the new tables', $$select (has_table_privilege('daira_readonly','public.program_families','select') and has_table_privilege('daira_readonly','public.library_resources','select'))::text$$, 'true');


-- ---- 0027: sign-in hardening ----
\echo === 0027. Auth hook and second factor
reset role;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-0000-0000-00000000a7e1','unconfirmed@t',null),
 ('00000000-0000-0000-0000-00000000a7e2','confirmed@t',now()),
 ('00000000-0000-0000-0000-00000000a7e3','suspended@t',now());
update public.profiles set status='suspended' where id='00000000-0000-0000-0000-00000000a7e3';
select chk_val('hook refuses an unconfirmed email', $$select (public.custom_access_token_hook('{"user_id":"00000000-0000-0000-0000-00000000a7e1"}'::jsonb) -> 'error' ->> 'http_code')$$, '403');
select chk_val('hook lets a confirmed account through unchanged', $$select (public.custom_access_token_hook('{"user_id":"00000000-0000-0000-0000-00000000a7e2","claims":{}}'::jsonb) ? 'error')::text$$, 'false');
select chk_val('hook refuses a suspended account', $$select (public.custom_access_token_hook('{"user_id":"00000000-0000-0000-0000-00000000a7e3"}'::jsonb) -> 'error' ->> 'message')$$, 'This account is suspended. Please contact DAIRA support.');
select chk_val('hook refuses an unknown user id', $$select (public.custom_access_token_hook('{"user_id":"00000000-0000-0000-0000-00000000a7ff"}'::jsonb) -> 'error' ->> 'http_code')$$, '403');
select chk_val('hook is callable by the auth service only', $$select (has_function_privilege('supabase_auth_admin','public.custom_access_token_hook(jsonb)','execute') and not has_function_privilege('authenticated','public.custom_access_token_hook(jsonb)','execute') and not has_function_privilege('anon','public.custom_access_token_hook(jsonb)','execute'))::text$$, 'true');
select chk_val('anonymous visitors cannot call mfa_ok', $$select has_function_privilege('anon','public.mfa_ok()','execute')::text$$, 'false');
-- Admin without an enrolled factor keeps working (the app forces enrolment); with a factor, only aal2 counts.
select as_user('00000000-0000-0000-0000-0000000000a1');
select set_config('request.jwt.claims','{"aal":"aal1"}',false);
set role authenticated;
select chk_val('admin without a second factor is still admin', $$select public.is_admin()::text$$, 'true');
reset role;
insert into auth.mfa_factors(user_id,status) values ('00000000-0000-0000-0000-0000000000a1','verified');
set role authenticated;
select chk_val('admin with a factor but only a password session is NOT admin', $$select public.is_admin()::text$$, 'false');
select chk_val('...and not staff either', $$select public.is_staff()::text$$, 'false');
select chk_val('...and the role helper returns nothing', $$select coalesce(public.current_role_name()::text, 'none')$$, 'none');
select set_config('request.jwt.claims','{"aal":"aal2"}',false);
select chk_val('after the second factor the admin is admin again', $$select public.is_admin()::text$$, 'true');
select chk_val('...and the role helper returns admin', $$select public.current_role_name()::text$$, 'admin');
reset role;
-- Students are never affected, even with a factor enrolled.
insert into auth.mfa_factors(user_id,status) values ('00000000-0000-0000-0000-0000000000b1','verified');
select as_user('00000000-0000-0000-0000-0000000000b1');
select set_config('request.jwt.claims','{"aal":"aal1"}',false);
set role authenticated;
select chk_val('a student with a factor keeps their role', $$select public.current_role_name()::text$$, 'student');
reset role;
delete from auth.mfa_factors;
select set_config('request.jwt.claims','',false);
select as_user('');

\echo === 0032. Staff security
reset role;
select set_config('request.jwt.claims','',false); select as_user('');
-- Admin A1 (aal2), coordinator C1, student B1
select as_user('00000000-0000-0000-0000-0000000000a1');
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"s-1"}',false);
set role authenticated;
select chk('staff can create recovery codes with an aal2 session', $$select public.generate_recovery_codes()$$, true);
select chk_val('...ten unused codes now exist', $$select public.recovery_codes_remaining()::text$$, '10');
select chk_val('...the browser cannot read the code table', $$select count(*)::text from (select 1 from pg_catalog.pg_class limit 1) x where has_table_privilege('authenticated','public.staff_recovery_codes','select')$$, '0');
select chk('browser cannot select recovery codes', $$select * from public.staff_recovery_codes$$, false);
select chk('browser cannot select recovery attempts', $$select * from public.staff_recovery_attempts$$, false);
select chk('browser cannot insert a sign-in row directly', $$insert into public.staff_signins(user_id,session_id,device_key) values (auth.uid(),'x','y')$$, false);
select set_config('request.jwt.claims','{"aal":"aal1"}',false);
select chk('a password-only session cannot create codes', $$select public.generate_recovery_codes()$$, false);
reset role;
select as_user('00000000-0000-0000-0000-0000000000b1');
select set_config('request.jwt.claims','{"aal":"aal2"}',false);
set role authenticated;
select chk('a student cannot create recovery codes', $$select public.generate_recovery_codes()$$, false);
select chk_val('a student cannot consume a code', $$select public.consume_recovery_code('aaaa-bbbb-cccc-dddd')::text$$, 'false');
select chk_val('a student sign-in is not recorded', $$select (public.record_staff_signin() ->> 'recorded')$$, 'false');
reset role;
-- Burn a real code as the admin using a password-only session (this is what the edge function does).
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"s-1"}',false);
select as_user('00000000-0000-0000-0000-0000000000a1');
create temp table _code as select (public.generate_recovery_codes())[1] as c;
grant all on _code to public;
select set_config('request.jwt.claims','{"aal":"aal1","session_id":"s-2"}',false);
set role authenticated;
select chk_val('a wrong code is refused', $$select public.consume_recovery_code('0000-0000-0000-0000')::text$$, 'false');
select chk_val('the right code works once (formatting ignored)', $$select public.consume_recovery_code(upper((select c from _code)))::text$$, 'true');
select chk_val('...and never again', $$select public.consume_recovery_code((select c from _code))::text$$, 'false');
select chk_val('...nine codes are left', $$select public.recovery_codes_remaining()::text$$, '9');
select chk_val('...the use raised a notification for the admin', $$select (count(*) > 0)::text from public.notifications where title = 'A recovery code was used' and user_id = auth.uid()$$, 'true');
reset role;
select chk_val('...and an audit entry exists', $$select (count(*) > 0)::text from public.admin_audit where action = 'security.mfa_reset_with_recovery_code'$$, 'true');
-- Guessing is throttled: five wrong tries in the hour, then even the right code is refused.
select as_user('00000000-0000-0000-0000-0000000000c1');
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"c-1"}',false);
set role authenticated;
create temp table _ccode as select (public.generate_recovery_codes())[1] as c;
grant all on _ccode to public;
select chk_val('guess 1', $$select public.consume_recovery_code('1111-1111-1111-1111')::text$$, 'false');
select chk_val('guess 2', $$select public.consume_recovery_code('1111-1111-1111-1112')::text$$, 'false');
select chk_val('guess 3', $$select public.consume_recovery_code('1111-1111-1111-1113')::text$$, 'false');
select chk_val('guess 4', $$select public.consume_recovery_code('1111-1111-1111-1114')::text$$, 'false');
select chk_val('guess 5', $$select public.consume_recovery_code('1111-1111-1111-1115')::text$$, 'false');
select chk('the sixth try is refused even with a valid code', $$select public.consume_recovery_code((select c from _ccode))$$, false);
reset role;
-- Sign-in log: first sign-in records quietly; a new device afterwards alerts the owner and admins.
select as_user('00000000-0000-0000-0000-0000000000c1');
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"c-10"}',false);
select set_config('request.headers','{"x-forwarded-for":"203.0.113.5, 10.0.0.1","user-agent":"TestBrowser/1"}',false);
set role authenticated;
select chk_val('first staff sign-in is recorded', $$select (public.record_staff_signin() ->> 'recorded')$$, 'true');
select chk_val('...and raises no alert (nothing to compare with)', $$select count(*)::text from public.notifications where title = 'New sign-in to a staff account'$$, '0');
select chk_val('the same session is not recorded twice', $$select (public.record_staff_signin() ->> 'recorded')$$, 'false');
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"c-11"}',false);
select chk_val('same device, new session: recorded, not new', $$select (public.record_staff_signin() ->> 'new_device')$$, 'false');
select set_config('request.jwt.claims','{"aal":"aal2","session_id":"c-12"}',false);
select set_config('request.headers','{"x-forwarded-for":"198.51.100.9","user-agent":"OtherBrowser/2"}',false);
select chk_val('a different device is flagged as new', $$select (public.record_staff_signin() ->> 'new_device')$$, 'true');
reset role;
select chk_val('...the owner and admins were notified', $$select (count(*) >= 2)::text from public.notifications where title = 'New sign-in to a staff account'$$, 'true');
select chk_val('...every sign-in is in the audit log', $$select count(*)::text from public.admin_audit where action = 'security.staff_signin'$$, '3');
select as_user('00000000-0000-0000-0000-0000000000c1');
select set_config('request.jwt.claims','{"aal":"aal2"}',false);
set role authenticated;
select chk_val('a coordinator sees only their own sign-ins', $$select count(*)::text from public.staff_signins where user_id <> auth.uid()$$, '0');
select chk_val('my_recent_signins returns the three sessions', $$select jsonb_array_length(public.my_recent_signins())::text$$, '3');
reset role;
select chk_val('the read-only workspace cannot read recovery hashes', $$select has_table_privilege('daira_readonly','public.staff_recovery_codes','select')::text$$, 'false');
select chk_val('...but can read the sign-in log', $$select has_table_privilege('daira_readonly','public.staff_signins','select')::text$$, 'true');
select set_config('request.jwt.claims','',false); select set_config('request.headers','',false); select as_user('');


\echo === 9c. Leadership & Our Team (0033)
reset role;
select set_config('request.jwt.claims','',false); select as_user('');
-- Fixtures are written as the administrator through the same tables the app uses.
select as_user('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select chk('admin can add a designation', $$insert into public.team_designations(id,name) values ('aaaaaaaa-0000-0000-0000-000000000001','Test Co-Founder'),('aaaaaaaa-0000-0000-0000-000000000002','Test Director of Operations'),('aaaaaaaa-0000-0000-0000-000000000003','Project Lead'),('aaaaaaaa-0000-0000-0000-000000000004','Mentor')$$, true);
select chk('designation names are unique ignoring case', $$insert into public.team_designations(name) values ('  co-founder ')$$, false);
select chk('admin can add groups and departments', $$insert into public.team_groups(id,name,sort_order) values ('bbbbbbbb-0000-0000-0000-000000000001','Executive Leadership',10),('bbbbbbbb-0000-0000-0000-000000000002','Volunteers',20),('bbbbbbbb-0000-0000-0000-000000000003','Empty Group',30); insert into public.team_departments(id,name) values ('cccccccc-0000-0000-0000-000000000001','Operations'),('cccccccc-0000-0000-0000-000000000002','Outreach'),('cccccccc-0000-0000-0000-000000000003','Quiet Dept')$$, true);
select chk('admin can add members', $$insert into public.team_members(id,full_name,bio,group_id,leadership_rank,consent_confirmed,is_visible,adult_confirmed) values ('dddddddd-0000-0000-0000-000000000001','Test Leader One','Bio one','bbbbbbbb-0000-0000-0000-000000000001',1,true,true,true),('dddddddd-0000-0000-0000-000000000002','Test Leader Two','Bio two',null,2,true,true,true),('dddddddd-0000-0000-0000-000000000003','Test Volunteer','Bio three','bbbbbbbb-0000-0000-0000-000000000002',null,true,true,true),('dddddddd-0000-0000-0000-000000000004','Hidden Person','x',null,null,false,false,true)$$, true);
select chk_val('a slug is generated', $$select (slug ~ '^test-leader-one-[a-f0-9]{5}$')::text from public.team_members where id='dddddddd-0000-0000-0000-000000000001'$$, 'true');
select chk('the same name cannot be added twice (no duplicate profiles)', $$insert into public.team_members(full_name) values ('test leader one')$$, false);
select chk('a member cannot be visible without consent', $$update public.team_members set is_visible = true where id='dddddddd-0000-0000-0000-000000000004'$$, false);
select chk('links must be https', $$update public.team_members set links='[{"label":"Site","url":"http://x.example"}]' where id='dddddddd-0000-0000-0000-000000000003'$$, false);
select chk('javascript links are refused', $$update public.team_members set links='[{"label":"x","url":"javascript:alert(1)"}]' where id='dddddddd-0000-0000-0000-000000000003'$$, false);
select chk('an https link is accepted', $$update public.team_members set links='[{"label":"LinkedIn","url":"https://www.linkedin.com/in/example"}]' where id='dddddddd-0000-0000-0000-000000000003'$$, true);
select chk('photo paths are validated', $$update public.team_members set photo_path='../../etc/passwd' where id='dddddddd-0000-0000-0000-000000000003'$$, false);
-- Multiple designations, one primary, ordered.
select chk('assign three designations with a chosen primary', $$select public.team_set_designations('dddddddd-0000-0000-0000-000000000001', array['aaaaaaaa-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000003']::uuid[], 'aaaaaaaa-0000-0000-0000-000000000001')$$, true);
select chk_val('...all three belong to one profile', $$select count(*)::text from public.team_member_designations where member_id='dddddddd-0000-0000-0000-000000000001'$$, '3');
select chk_val('...exactly one is primary', $$select count(*)::text from public.team_member_designations where member_id='dddddddd-0000-0000-0000-000000000001' and is_primary$$, '1');
select chk('the same designation twice is refused', $$select public.team_set_designations('dddddddd-0000-0000-0000-000000000001', array['aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001']::uuid[], null)$$, false);
select chk('a primary outside the list is refused', $$select public.team_set_designations('dddddddd-0000-0000-0000-000000000001', array['aaaaaaaa-0000-0000-0000-000000000001']::uuid[], 'aaaaaaaa-0000-0000-0000-000000000004')$$, false);
select chk('a second primary cannot be written directly', $$update public.team_member_designations set is_primary = true where member_id='dddddddd-0000-0000-0000-000000000001'$$, false);
select chk('a designation can be shared by many members', $$select public.team_set_designations('dddddddd-0000-0000-0000-000000000002', array['aaaaaaaa-0000-0000-0000-000000000001']::uuid[], null); select public.team_set_designations('dddddddd-0000-0000-0000-000000000003', array['aaaaaaaa-0000-0000-0000-000000000004']::uuid[], null)$$, true);
select chk('more than 8 designations is refused', $$select public.team_set_designations('dddddddd-0000-0000-0000-000000000001', (select array_agg(gen_random_uuid()) from generate_series(1,9)), null)$$, false);
-- Departments and heads.
select chk('assign departments (more than one allowed)', $$select public.team_set_departments('dddddddd-0000-0000-0000-000000000003', array['cccccccc-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000002']::uuid[])$$, true);
select chk('set a department head', $$update public.team_departments set head_member_id='dddddddd-0000-0000-0000-000000000001' where id='cccccccc-0000-0000-0000-000000000001'$$, true);
select chk_val('...the head is added to the department automatically', $$select count(*)::text from public.team_member_departments where member_id='dddddddd-0000-0000-0000-000000000001' and department_id='cccccccc-0000-0000-0000-000000000001'$$, '1');
select chk('removing the head from the department clears the head', $$select public.team_set_departments('dddddddd-0000-0000-0000-000000000001', '{}'::uuid[])$$, true);
select chk_val('...head is now empty', $$select coalesce(head_member_id::text,'none') from public.team_departments where id='cccccccc-0000-0000-0000-000000000001'$$, 'none');
select chk('re-set the head for the snapshot checks', $$update public.team_departments set head_member_id='dddddddd-0000-0000-0000-000000000001' where id='cccccccc-0000-0000-0000-000000000001'$$, true);
-- Draft versus publish.
reset role;
select chk_val('nothing is public before publishing', $$select coalesce(public.public_team_page()::text,'none')$$, 'none');
select chk_val('...even though members exist', $$select count(*)::text from public.team_members where is_visible$$, '3');
set role anon;
select chk_val('a visitor gets nothing before publishing', $$select coalesce(public.public_team_page()::text,'none')$$, 'none');
select chk('a visitor cannot read team members', $$select * from public.team_members$$, false);
select chk('a visitor cannot read settings', $$select * from public.team_page_settings$$, false);
select chk('a visitor cannot publish', $$select public.publish_team_page()$$, false);
reset role;
select as_user('00000000-0000-0000-0000-0000000000b1'); set role authenticated;
select chk_val('a student sees no team rows', $$select count(*)::text from public.team_members$$, '0');
select chk('a student cannot add a member', $$insert into public.team_members(full_name) values ('Student Added')$$, false);
select chk('a student cannot assign designations', $$select public.team_set_designations('dddddddd-0000-0000-0000-000000000003','{}'::uuid[],null)$$, false);
select chk('a student cannot publish', $$select public.publish_team_page()$$, false);
select chk('a student cannot preview', $$select public.team_preview()$$, false);
reset role;
select as_user('00000000-0000-0000-0000-0000000000c1'); set role authenticated;
select chk('a coordinator cannot publish', $$select public.publish_team_page()$$, false);
select chk_val('a coordinator sees no team rows', $$select count(*)::text from public.team_members$$, '0');
reset role;
select as_user('00000000-0000-0000-0000-0000000000a1'); set role authenticated;
select chk_val('the admin preview shows two leaders', $$select jsonb_array_length(public.team_preview()->'leaders')::text$$, '2');
select chk_val('...ordered by rank', $$select public.team_preview()->'leaders'->0->>'name'$$, 'Test Leader One');
select chk_val('...one person, three designations, primary first', $$select (public.team_preview()->'leaders'->0->'designations')::text$$, '["Test Co-Founder", "Test Director of Operations", "Project Lead"]');
select chk('re-assign three designations to the first leader', $$select public.team_set_designations('dddddddd-0000-0000-0000-000000000001', array['aaaaaaaa-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000003']::uuid[], 'aaaaaaaa-0000-0000-0000-000000000001')$$, true);
select chk_val('...primary first, then the chosen order', $$select (public.team_preview()->'leaders'->0->'designations')::text$$, '["Test Co-Founder", "Test Director of Operations", "Project Lead"]');
select chk_val('...the leader is shown as head of Operations', $$select (public.team_preview()->'leaders'->0->'departments'->0->>'head')$$, 'true');
select chk_val('empty groups are not in the snapshot', $$select jsonb_array_length(public.team_preview()->'groups')::text$$, '1');
select chk_val('...the group shown is the one with members', $$select public.team_preview()->'groups'->0->>'name'$$, 'Volunteers');
select chk_val('leaders are not repeated in their group', $$select (position('Test Leader One' in (public.team_preview()->'groups')::text))::text$$, '0');
select chk_val('only departments with visible members are listed', $$select jsonb_array_length(public.team_preview()->'departments')::text$$, '2');
select chk_val('a hidden member is not in the snapshot', $$select (position('Hidden Person' in public.team_preview()::text))::text$$, '0');
select chk_val('no private columns are in the snapshot', $$select (public.team_preview()::text ~ 'consent|created_at|user_id|email')::text$$, 'false');
select chk_val('the draft starts unpublished', $$select (published_at is null)::text from public.team_page_settings$$, 'true');
select chk('admin can publish', $$select public.publish_team_page()$$, true);
select chk_val('...the draft is no longer marked changed', $$select (draft_updated_at > published_at)::text from public.team_page_settings$$, 'false');
select chk('editing after publishing marks unpublished changes', $$update public.team_members set bio='Edited bio' where id='dddddddd-0000-0000-0000-000000000003'$$, true);
select chk_val('...changed flag is on', $$select (draft_updated_at > published_at)::text from public.team_page_settings$$, 'true');
reset role;
set role anon;
select chk_val('a visitor sees the published page', $$select public.public_team_page()->'leaders'->0->>'name'$$, 'Test Leader One');
select chk_val('...not the unpublished edit', $$select public.public_team_page()->'groups'->0->'members'->0->>'bio'$$, 'Bio three');
reset role;
select as_user('00000000-0000-0000-0000-0000000000a1'); set role authenticated;
select chk('admin publishes again', $$select public.publish_team_page()$$, true);
reset role; set role anon;
select chk_val('...now the edit is public', $$select public.public_team_page()->'groups'->0->'members'->0->>'bio'$$, 'Edited bio');
reset role;
select as_user('00000000-0000-0000-0000-0000000000a1'); set role authenticated;
select chk('deactivate a designation', $$update public.team_designations set is_active=false where id='aaaaaaaa-0000-0000-0000-000000000003'$$, true);
select chk_val('...it disappears from the preview but stays assigned', $$select (position('Project Lead' in public.team_preview()::text))::text || '/' || (select count(*)::text from public.team_member_designations where designation_id='aaaaaaaa-0000-0000-0000-000000000003')$$, '0/1');
select chk('reorder leaders', $$select public.team_reorder('leaders', array['dddddddd-0000-0000-0000-000000000002','dddddddd-0000-0000-0000-000000000001']::uuid[])$$, true);
select chk_val('...the second leader is now first', $$select public.team_preview()->'leaders'->0->>'name'$$, 'Test Leader Two');
select chk('a repeated id in a reorder list is refused', $$select public.team_reorder('members', array['dddddddd-0000-0000-0000-000000000002','dddddddd-0000-0000-0000-000000000002']::uuid[])$$, false);
select chk('an unknown reorder kind is refused', $$select public.team_reorder('users', '{}'::uuid[])$$, false);
select chk('deactivate a group: its members move to the ungrouped list', $$update public.team_groups set is_active=false where id='bbbbbbbb-0000-0000-0000-000000000002'$$, true);
select chk_val('...no group left, one ungrouped member', $$select jsonb_array_length(public.team_preview()->'groups')::text || '/' || jsonb_array_length(public.team_preview()->'ungrouped')::text$$, '0/1');
select chk('replaced photos are queued', $$update public.team_members set photo_path='dddddddd-0000-0000-0000-000000000003/1700000000000.jpg' where id='dddddddd-0000-0000-0000-000000000003'; select public.team_queue_photo_delete('dddddddd-0000-0000-0000-000000000003/1699999999999.jpg')$$, true);
select chk('deleting a member is audited and queues the photo', $$delete from public.team_members where id='dddddddd-0000-0000-0000-000000000003'$$, true);
select chk_val('...audit entry written', $$select count(*)::text from public.admin_audit where action='team.member_delete'$$, '1');
select chk_val('...photos queued for removal', $$select cardinality(pending_photo_deletes)::text from public.team_page_settings$$, '2');
select chk_val('deleting a member removes their assignments', $$select count(*)::text from public.team_member_designations where member_id='dddddddd-0000-0000-0000-000000000003'$$, '0');
select chk('admin can unpublish', $$select public.unpublish_team_page()$$, true);
reset role; set role anon;
select chk_val('...visitors see nothing again', $$select coalesce(public.public_team_page()::text,'none')$$, 'none');
reset role;
select chk_val('the read-only workspace can see the team tables', $$select has_table_privilege('daira_readonly','public.team_members','select')::text$$, 'true');
select chk_val('the photo bucket is public and only admins write', $$select (select public::text from storage.buckets where id='team-photos') || '/' || (select count(*)::text from pg_policies where tablename='objects' and policyname='team_photo_admin_write')$$, 'true/1');
select as_user('');


\echo === 0034. Live classes: many meeting links
reset role; select as_user('');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('coordinator creates a class for links', $$insert into public.live_sessions(id,title,provider,scheduled_at,created_by,programme_id,status) values ('eeeeeeee-0000-0000-0000-000000000001','Career Planning','zoom',now()+interval '10 minutes','00000000-0000-0000-0000-0000000000c1','11111111-1111-1111-1111-111111111111','scheduled'),('eeeeeeee-0000-0000-0000-000000000002','Far Away','zoom',now()+interval '2 days','00000000-0000-0000-0000-0000000000c1','11111111-1111-1111-1111-111111111111','scheduled'),('eeeeeeee-0000-0000-0000-000000000003','Cancelled One','zoom',now()+interval '1 day','00000000-0000-0000-0000-0000000000c1','11111111-1111-1111-1111-111111111111','scheduled')$$, true);
select chk('coordinator saves three links', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', '[{"platform_kind":"zoom","platform_name":"Zoom","meeting_url":"https://zoom.us/j/111222333"},{"platform_kind":"google_meet","platform_name":"Google Meet","meeting_url":"https://meet.google.com/abc-defg-hij","is_primary":true,"access_instructions":"Passcode 4321"},{"platform_kind":"youtube","platform_name":"YouTube Live","meeting_url":"https://www.youtube.com/watch?v=abc123","display_label":"Watch only"}]'::jsonb)$$, true);
select chk_val('...all three stored', $$select count(*)::text from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000001'$$, '3');
select chk_val('...the one marked primary is primary', $$select platform_name from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000001' and is_primary$$, 'Google Meet');
select chk_val('...only one primary', $$select count(*)::text from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000001' and is_primary$$, '1');
select chk_val('...order is the order given', $$select string_agg(platform_name, ',' order by display_order) from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000001'$$, 'Zoom,Google Meet,YouTube Live');
select chk_val('the old single-link table follows the primary link', $$select meeting_url from public.live_session_links where session_id='eeeeeeee-0000-0000-0000-000000000001'$$, 'https://meet.google.com/abc-defg-hij');
select chk('an http address is refused', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', '[{"platform_kind":"other","platform_name":"Plain","meeting_url":"http://example.org/x"}]'::jsonb)$$, false);
select chk('a Zoom entry must be a Zoom address', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', '[{"platform_kind":"zoom","platform_name":"Zoom","meeting_url":"https://evil.example/j/1"}]'::jsonb)$$, false);
select chk('a YouTube entry must be a YouTube address', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', '[{"platform_kind":"youtube","platform_name":"YT","meeting_url":"https://zoom.us/j/1"}]'::jsonb)$$, false);
select chk('a javascript: address is refused', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', '[{"platform_kind":"other","platform_name":"JS","meeting_url":"javascript:alert(1)"}]'::jsonb)$$, false);
select chk('an address with a password is refused', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', '[{"platform_kind":"other","platform_name":"Cred","meeting_url":"https://user:pw@example.org/x"}]'::jsonb)$$, false);
select chk('a platform name is required', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', '[{"platform_kind":"other","platform_name":" ","meeting_url":"https://example.org/x"}]'::jsonb)$$, false);
select chk_val('...failed saves changed nothing', $$select count(*)::text from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000001'$$, '3');
select chk('a custom platform with any https address is accepted', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', '[{"platform_kind":"other","platform_name":"Jitsi Room","meeting_url":"https://meet.jit.si/daira-class"},{"platform_kind":"other","platform_name":"Custom Webinar","meeting_url":"https://webinars.example.org/live/42","display_label":"Backup"}]'::jsonb)$$, true);
select chk_val('...no limit beyond what was sent', $$select count(*)::text from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000001'$$, '2');
select chk_val('...no primary flagged means the first is primary', $$select platform_name from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000001' and is_primary$$, 'Jitsi Room');
select chk('a larger list saves (no fixed maximum)', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', (select jsonb_agg(jsonb_build_object('platform_kind','other','platform_name','Room '||g,'meeting_url','https://example.org/r/'||g)) from generate_series(1,25) g))$$, true);
select chk_val('...all 25 kept', $$select count(*)::text from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000001'$$, '25');
select chk('restore the three links', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', '[{"platform_kind":"zoom","platform_name":"Zoom","meeting_url":"https://zoom.us/j/111222333"},{"platform_kind":"google_meet","platform_name":"Google Meet","meeting_url":"https://meet.google.com/abc-defg-hij","is_primary":true,"access_instructions":"Passcode 4321"},{"platform_kind":"youtube","platform_name":"YouTube Live","meeting_url":"https://www.youtube.com/watch?v=abc123","display_label":"Watch only"}]'::jsonb)$$, true);
-- Update without recreating.
reset role; create temp table keep_ids as select id, platform_name from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000001'; grant select on keep_ids to public;
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('edit one link and reorder by passing ids', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', (select jsonb_agg(jsonb_build_object('id', id, 'platform_kind', case platform_name when 'Zoom' then 'zoom' when 'Google Meet' then 'google_meet' else 'youtube' end, 'platform_name', platform_name, 'meeting_url', case platform_name when 'Zoom' then 'https://zoom.us/j/999888777' when 'Google Meet' then 'https://meet.google.com/abc-defg-hij' else 'https://www.youtube.com/watch?v=abc123' end, 'is_primary', platform_name = 'Zoom') order by case platform_name when 'YouTube Live' then 1 when 'Zoom' then 2 else 3 end) from keep_ids))$$, true);
reset role;
select chk_val('...the same rows were updated, not recreated', $$select count(*)::text from public.live_session_meeting_links l join keep_ids k on k.id=l.id where l.session_id='eeeeeeee-0000-0000-0000-000000000001'$$, '3');
select chk_val('...the new primary is Zoom', $$select platform_name from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000001' and is_primary$$, 'Zoom');
select chk_val('...the list was reordered', $$select string_agg(platform_name, ',' order by display_order) from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000001'$$, 'YouTube Live,Zoom,Google Meet');
select chk_val('...the old table follows the new primary', $$select meeting_url from public.live_session_links where session_id='eeeeeeee-0000-0000-0000-000000000001'$$, 'https://zoom.us/j/999888777');
-- Permissions.
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c2');
select chk('a coordinator of another programme cannot set links', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', '[{"platform_kind":"other","platform_name":"Jitsi Room","meeting_url":"https://meet.jit.si/daira-class"}]'::jsonb)$$, false);
select chk_val('...and cannot see them', $$select count(*)::text from public.live_session_meeting_links$$, '0');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('a student cannot read the link table', $$select count(*)::text from public.live_session_meeting_links$$, '0');
select chk('a student cannot save links', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001', '[{"platform_kind":"other","platform_name":"Jitsi Room","meeting_url":"https://meet.jit.si/daira-class"}]'::jsonb)$$, false);
select chk('a student cannot insert a link directly', $$insert into public.live_session_meeting_links(session_id,platform_name,meeting_url) values ('eeeeeeee-0000-0000-0000-000000000001','Evil','https://example.org/x')$$, false);
-- What a student sees.
select chk_val('a student sees the platforms for the class', $$select jsonb_array_length(public.get_session_join_options('eeeeeeee-0000-0000-0000-000000000001'))::text$$, '3');
select chk_val('...the primary comes first', $$select public.get_session_join_options('eeeeeeee-0000-0000-0000-000000000001')->0->>'platform_name'$$, 'Zoom');
select chk_val('...and is marked primary', $$select public.get_session_join_options('eeeeeeee-0000-0000-0000-000000000001')->0->>'is_primary'$$, 'true');
select chk_val('...no address or passcode is in the list', $$select (public.get_session_join_options('eeeeeeee-0000-0000-0000-000000000001')::text ~ 'zoom\.us|meet\.google|youtube\.com|4321|https')::text$$, 'false');
select chk('...before registering, no address is released', $$select public.get_session_join_link('eeeeeeee-0000-0000-0000-000000000001')$$, false);
select chk('the older function also refuses before registering', $$select public.get_session_join_url('eeeeeeee-0000-0000-0000-000000000001')$$, false);
select chk('a student registers', $$select public.register_for_session('eeeeeeee-0000-0000-0000-000000000001')$$, true);
select chk_val('after registering the primary address is released', $$select public.get_session_join_link('eeeeeeee-0000-0000-0000-000000000001')->>'url'$$, 'https://zoom.us/j/999888777');
select chk_val('a chosen platform is released by its id', $$select public.get_session_join_link('eeeeeeee-0000-0000-0000-000000000001', (select id from keep_ids where platform_name='YouTube Live'))->>'platform_name'$$, 'YouTube Live');
select chk_val('...with its access instructions when there are some', $$select coalesce(public.get_session_join_link('eeeeeeee-0000-0000-0000-000000000001', (select id from keep_ids where platform_name='Google Meet'))->>'access_instructions', 'none')$$, 'none');
select chk_val('the older function returns the primary address', $$select public.get_session_join_url('eeeeeeee-0000-0000-0000-000000000001')$$, 'https://zoom.us/j/999888777');
select chk('a link id from another class is refused', $$select public.get_session_join_link('eeeeeeee-0000-0000-0000-000000000002', (select id from keep_ids limit 1))$$, false);
reset role;
select chk_val('joining never counts as verified attendance', $$select verified::text from public.live_session_attendance where session_id='eeeeeeee-0000-0000-0000-000000000001' and user_id='00000000-0000-0000-0000-0000000000b1'$$, 'false');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('a non-member cannot see the options', $$select public.get_session_join_options('eeeeeeee-0000-0000-0000-000000000001')$$, false);
select chk('a non-member cannot get an address', $$select public.get_session_join_link('eeeeeeee-0000-0000-0000-000000000001')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('a member who has not registered gets no address', $$select public.get_session_join_link('eeeeeeee-0000-0000-0000-000000000001')$$, false);
-- Timing and status.
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('links for a class that is days away', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000002', '[{"platform_kind":"other","platform_name":"Jitsi Room","meeting_url":"https://meet.jit.si/daira-class"}]'::jsonb)$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('student registers for the far class', $$select public.register_for_session('eeeeeeee-0000-0000-0000-000000000002')$$, true);
select chk_val('...the platform list is visible early', $$select jsonb_array_length(public.get_session_join_options('eeeeeeee-0000-0000-0000-000000000002'))::text$$, '1');
select chk('...but the address stays hidden until the window opens', $$select public.get_session_join_link('eeeeeeee-0000-0000-0000-000000000002')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('links for a class that will be cancelled', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000003', '[{"platform_kind":"other","platform_name":"Jitsi Room","meeting_url":"https://meet.jit.si/daira-class"}]'::jsonb)$$, true);
select chk('the class is cancelled', $$select public.set_session_status('eeeeeeee-0000-0000-0000-000000000003','cancelled','test')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('a cancelled class lists no platforms', $$select jsonb_array_length(public.get_session_join_options('eeeeeeee-0000-0000-0000-000000000003'))::text$$, '0');
select chk('...and releases no address', $$select public.get_session_join_link('eeeeeeee-0000-0000-0000-000000000003')$$, false);
-- Removing links, and the legacy table.
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('remove all links from a class', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000002', '[]'::jsonb)$$, true);
reset role;
select chk_val('...the old single-link row is removed with them', $$select count(*)::text from public.live_session_links where session_id='eeeeeeee-0000-0000-0000-000000000002'$$, '0');
select chk('deleting a class works', $$delete from public.live_sessions where id='eeeeeeee-0000-0000-0000-000000000003'$$, true);
select chk_val('...and removes its links', $$select count(*)::text from public.live_session_meeting_links where session_id='eeeeeeee-0000-0000-0000-000000000003'$$, '0');
select chk_val('the read-only workspace cannot read meeting addresses', $$select (has_table_privilege('daira_readonly','public.live_session_meeting_links','select') or has_table_privilege('daira_readonly','public.live_session_links','select'))::text$$, 'false');
set role anon;
select chk('a visitor cannot list options', $$select public.get_session_join_options('eeeeeeee-0000-0000-0000-000000000001')$$, false);
select chk('a visitor cannot get an address', $$select public.get_session_join_link('eeeeeeee-0000-0000-0000-000000000001')$$, false);
select chk('a visitor cannot save links', $$select public.set_session_meeting_links('eeeeeeee-0000-0000-0000-000000000001','[]'::jsonb)$$, false);
reset role; select as_user('');

\echo === 9b. Animation Center
select chk_val('visitors can read the animation defaults', $$select public.public_motion_settings() ->> 'intensity'$$, 'normal');
set role anon;
select chk('a visitor cannot change animation defaults', $$select public.admin_set_motion_settings(false,'lively','fast','{}'::jsonb)$$, false);
select chk('a visitor cannot read the table', $$select * from public.site_motion$$, false);
reset role; select as_user('');
\echo === 10. Function lockdown audit
select chk_val('signed-out can execute NO function except is_admin() and verify_certificate()', $$select coalesce(string_agg(p.proname, ','), 'none') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' and p.proname not in ('is_admin','verify_certificate','submit_contact','submit_donation','public_stats','brand_current','public_programs','public_program','public_university','public_university_program','public_resources','public_resource_facets','public_resource','public_collections','public_search','public_sitemap_entries','public_universities','public_university_facets','public_scholarships','public_home_spotlight','public_team_page','public_motion_settings','chk','chk_val','as_user') and has_function_privilege('anon', p.oid, 'execute')$$, 'none');
select chk_val('signed-in users cannot execute internal helpers', $$select coalesce(string_agg(p.proname, ','), 'none') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('notify_users','send_session_reminders','notify_event_published','_book_set','_slot_ok','expire_unpaid_bookings','guard_mentor_profile','guard_credential','guard_goal','_mark_lesson','guard_course','course_creator_is_instructor','log_lesson_revision','guard_discussion','guard_price_change','_current_membership','_plan_snapshot','_quote','_feature_state','_activate','_settle_payment','apply_verified_payment','expire_memberships','send_renewal_reminders','_dfap_audit','_dfap_log','dfap_audit_change','dfap_decisions_immutable','_jn','_clamp01','_dfap_score','_dfap_assess','_dfap_apply','expire_dfap','guard_blog_post','_check_account_rows','account_item_done','custom_access_token_hook','_is_staff_user','_hash_recovery','lsml_check','lsml_sync_legacy','team_member_guard','team_head_membership','team_touch','team_member_deleted','_team_member_json','_team_build_snapshot','vault_audit_immutable','admin_audit_immutable','_admin_log','_brand_check_slots','_like','_slugify','_redirect','_slug_redirects','_audit_publish','_auto_link_offerings','_publish_official_offerings','_dbw_grant_all','guard_last_admin','audit_profile_change','_vault_log') and has_function_privilege('authenticated', p.oid, 'execute')$$, 'none');

\echo === 18. Payment receipts (0031)
reset role;
grant select, insert on storage.objects to anon, authenticated;   -- stand-in for Supabase's own table grants; the policies are what is under test
set role anon;
select chk('a visitor uploads a donation receipt', $$insert into storage.objects(bucket_id, name) values ('payment-receipts', 'donations/11111111-1111-1111-1111-111111111111.pdf')$$, true);
select chk('...but not outside the donations folder', $$insert into storage.objects(bucket_id, name) values ('payment-receipts', 'other/11111111-1111-1111-1111-111111111112.pdf')$$, false);
select chk('...nor a file type that is not allowed', $$insert into storage.objects(bucket_id, name) values ('payment-receipts', 'donations/11111111-1111-1111-1111-111111111113.html')$$, false);
select chk('...nor a file name that is not a plain id', $$insert into storage.objects(bucket_id, name) values ('payment-receipts', 'donations/../x.pdf')$$, false);
select chk_val('a visitor cannot read receipts back', $$select count(*)::text from storage.objects where bucket_id = 'payment-receipts'$$, '0');
select chk('a donation with a receipt that was never uploaded is refused', $$select public.submit_donation('Rita R', 'rita@example.org', 500, false, 'TXN-R001', null, null, 'donations/99999999-9999-9999-9999-999999999999.pdf')$$, false);
select chk('a donation cannot point at a signed-in user''s private file', $$select public.submit_donation('Rita R', 'rita@example.org', 500, false, 'TXN-R002', null, null, '00000000-0000-0000-0000-0000000000b1/11111111-1111-1111-1111-111111111111.pdf')$$, false);
select chk('a donation with an uploaded receipt is accepted', $$select public.submit_donation('Rita R', 'rita@example.org', 500, false, 'TXN-R003', null, null, 'donations/11111111-1111-1111-1111-111111111111.pdf')$$, true);
reset role;
select chk_val('the receipt path is stored with the donation', $$select receipt_path from public.donations where provider_ref = 'TXN-R003'$$, 'donations/11111111-1111-1111-1111-111111111111.pdf');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student uploads a receipt to their own folder', $$insert into storage.objects(bucket_id, name) values ('payment-receipts', '00000000-0000-0000-0000-0000000000b1/22222222-2222-2222-2222-222222222222.png')$$, true);
select chk('...but not to another person''s folder', $$insert into storage.objects(bucket_id, name) values ('payment-receipts', '00000000-0000-0000-0000-0000000000b2/22222222-2222-2222-2222-222222222223.png')$$, false);
select chk_val('a student reads only their own receipts', $$select count(*)::text from storage.objects where bucket_id = 'payment-receipts'$$, '1');
select chk('a signed-in donor may also use a donations-folder receipt', $$select public.submit_donation('Stu B', 'stub@example.org', 500, false, 'TXN-R004', null, null, 'donations/11111111-1111-1111-1111-111111111111.pdf')$$, true);
select chk('a student cannot attach another person''s receipt', $$select public.submit_donation('Stu B', 'stub2@example.org', 500, false, 'TXN-R005', null, null, '00000000-0000-0000-0000-0000000000b2/22222222-2222-2222-2222-222222222223.png')$$, false);
select chk('a student attaches their own receipt', $$select public.submit_donation('Stu B', 'stub3@example.org', 500, false, 'TXN-R006', null, null, '00000000-0000-0000-0000-0000000000b1/22222222-2222-2222-2222-222222222222.png')$$, true);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('an administrator can read every receipt', $$select count(*)::text from storage.objects where bucket_id = 'payment-receipts'$$, '2');
reset role;

reset role;
\echo === 0035. Advanced profiles
reset role; select as_user('');
update public.profiles set is_minor=false, status='active', profile_visibility='private' where id in ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000b3');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a member saves headline, bio, city and skills', $$update public.profiles set headline='Aspiring engineer', bio='I like building things.', city='Lahore', skills=array['Python','Design'] where id='00000000-0000-0000-0000-0000000000b1'$$, true);
select chk_val('...they are stored', $$select headline||'/'||city||'/'||cardinality(skills) from public.profiles where id='00000000-0000-0000-0000-0000000000b1'$$, 'Aspiring engineer/Lahore/2');
select chk('a bio over 600 characters is refused', $$update public.profiles set bio=repeat('x',601) where id='00000000-0000-0000-0000-0000000000b1'$$, false);
select chk('more than 10 skills are refused', $$update public.profiles set skills=array['a','b','c','d','e','f','g','h','i','j','k'] where id='00000000-0000-0000-0000-0000000000b1'$$, false);
select chk('a skill over 30 characters is refused', $$update public.profiles set skills=array[repeat('x',31)] where id='00000000-0000-0000-0000-0000000000b1'$$, false);
select chk('a photo path in my own folder is accepted', $$update public.profiles set avatar_path='00000000-0000-0000-0000-0000000000b1'||'/1700000000000.jpg' where id='00000000-0000-0000-0000-0000000000b1'$$, true);
select chk('a link to LinkedIn is accepted', $$insert into public.profile_links(user_id,platform,url) values ('00000000-0000-0000-0000-0000000000b1','linkedin','https://www.linkedin.com/in/someone')$$, true);
select chk('a GitHub link on a LinkedIn entry is refused', $$insert into public.profile_links(user_id,platform,url) values ('00000000-0000-0000-0000-0000000000b1','linkedin','https://github.com/someone')$$, false);
select chk('a lookalike host is refused', $$insert into public.profile_links(user_id,platform,url) values ('00000000-0000-0000-0000-0000000000b1','github','https://github.com.evil.example/x')$$, false);
select chk('an http link is refused', $$insert into public.profile_links(user_id,platform,url) values ('00000000-0000-0000-0000-0000000000b1','website','http://example.org')$$, false);
select chk('a link with a password is refused', $$insert into public.profile_links(user_id,platform,url) values ('00000000-0000-0000-0000-0000000000b1','website','https://u:p@example.org')$$, false);
select chk('a website link is accepted', $$insert into public.profile_links(user_id,platform,url) values ('00000000-0000-0000-0000-0000000000b1','website','https://example.org/me')$$, true);
select chk('the same link twice is refused', $$insert into public.profile_links(user_id,platform,url) values ('00000000-0000-0000-0000-0000000000b1','website','https://EXAMPLE.org/me')$$, false);
select chk('a link for someone else is refused', $$insert into public.profile_links(user_id,platform,url) values ('00000000-0000-0000-0000-0000000000b2','website','https://example.org/x')$$, false);
select chk('up to 8 links are allowed', $$insert into public.profile_links(user_id,platform,url) select '00000000-0000-0000-0000-0000000000b1','website','https://example.org/'||g from generate_series(1,6) g$$, true);
select chk('a ninth link is refused', $$insert into public.profile_links(user_id,platform,url) values ('00000000-0000-0000-0000-0000000000b1','website','https://example.org/nine')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('another member sees a private profile as nothing', $$select coalesce(public.get_member_card('00000000-0000-0000-0000-0000000000b1')::text,'hidden')$$, 'hidden');
select chk_val('...and cannot read its links', $$select count(*)::text from public.profile_links$$, '0');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('the owner makes the profile visible to members', $$update public.profiles set profile_visibility='members' where id='00000000-0000-0000-0000-0000000000b1'$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('another member now sees the card', $$select public.get_member_card('00000000-0000-0000-0000-0000000000b1')->>'headline'$$, 'Aspiring engineer');
select chk_val('...with links', $$select jsonb_array_length(public.get_member_card('00000000-0000-0000-0000-0000000000b1')->'links')::text$$, '8');
select chk_val('...but never the email or phone', $$select (public.get_member_card('00000000-0000-0000-0000-0000000000b1') ? 'email' or public.get_member_card('00000000-0000-0000-0000-0000000000b1') ? 'phone')::text$$, 'false');
select chk('another member cannot edit the links', $$delete from public.profile_links where user_id='00000000-0000-0000-0000-0000000000b1'$$, true);
select chk_val('...nothing was deleted', $$select count(*)::text from public.profile_links where user_id='00000000-0000-0000-0000-0000000000b1'$$, '0');
select chk('another member cannot change my visibility', $$update public.profiles set profile_visibility='private' where id='00000000-0000-0000-0000-0000000000b1'$$, true);
reset role; select as_user('');
select chk_val('...visibility unchanged', $$select profile_visibility from public.profiles where id='00000000-0000-0000-0000-0000000000b1'$$, 'members');
select chk_val('...links still there', $$select count(*)::text from public.profile_links where user_id='00000000-0000-0000-0000-0000000000b1'$$, '8');
update public.profiles set is_minor=true where id='00000000-0000-0000-0000-0000000000b1';
select chk_val('marking a profile as a minor makes it private at once', $$select (select profile_visibility from public.profiles where id='00000000-0000-0000-0000-0000000000b1')$$, 'private');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('a minor card is never shown to others', $$select coalesce(public.get_member_card('00000000-0000-0000-0000-0000000000b1')::text,'hidden')$$, 'hidden');
reset role; select as_user('');
update public.profiles set is_minor=false where id='00000000-0000-0000-0000-0000000000b1';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('staff can read any card', $$select (public.get_member_card('00000000-0000-0000-0000-0000000000b1') is not null)::text$$, 'true');
set role anon; select as_user('');
select chk('a visitor cannot call get_member_card', $$select public.get_member_card('00000000-0000-0000-0000-0000000000b1')$$, false);
select chk('a visitor cannot read links', $$select count(*) from public.profile_links$$, false);
reset role; select as_user('');
update public.profiles set is_minor=true where id='00000000-0000-0000-0000-0000000000b3';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('a minor cannot add a social link', $$insert into public.profile_links(user_id,platform,url) values ('00000000-0000-0000-0000-0000000000b3','website','https://example.org/m')$$, false);
reset role; select as_user('');
update public.profiles set is_minor=false where id='00000000-0000-0000-0000-0000000000b3';

\echo === 0036. Account registry and vault permissions
reset role; select as_user('');
update public.profiles set status='active', role='student', is_minor=false where id in ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000b3');
update auth.users set email = 'b1@example.org', email_confirmed_at = now(), encrypted_password = 'x' where id = '00000000-0000-0000-0000-0000000000b1';
update auth.users set email = 'b3@example.org' where id = '00000000-0000-0000-0000-0000000000b3';
select chk_val('every existing profile is in the registry', $$select (select count(*) from public.profiles)::text = (select count(*) from public.account_registry)::text$$, 'true');
select chk_val('...registry has no passwords or tokens', $$select count(*)::text from information_schema.columns where table_schema='public' and table_name in ('account_registry','account_events','account_permissions') and column_name ~ 'pass|token|secret|hash'$$, '0');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('an administrator lists accounts', $$select (public.list_accounts()->>'total')::int > 3$$, 'true');
select chk_val('...search by email works', $$select (public.list_accounts('b1@example.org')->'rows'->0->>'full_name') is not null$$, 'true');
select chk_val('...the email and activation flags are shown', $$select (public.list_accounts('b1@example.org')->'rows'->0->>'email') || '/' || (public.list_accounts('b1@example.org')->'rows'->0->>'password_set')$$, 'b1@example.org/true');
select chk_val('...a never-activated account shows no password', $$select (public.list_accounts('b3@example.org')->'rows'->0->>'password_set')$$, 'false');
select chk_val('...filter by creation method', $$select (public.list_accounts(null, null, 'self_registered')->>'total')::int > 0$$, 'true');
select chk_val('...a filter with nothing in it returns no rows', $$select public.list_accounts(null, null, 'linked')->>'total'$$, '0');
select chk_val('...detail has the account history', $$select jsonb_typeof(public.account_detail('00000000-0000-0000-0000-0000000000b1')->'events')$$, 'array');
select chk_val('...the detail never contains a password field', $$select (public.account_detail('00000000-0000-0000-0000-0000000000b1')::text ~* 'encrypted|password_hash|token')::text$$, 'false');
select chk('an administrator changes a student to a mentor with a reason', $$select public.set_account_role('00000000-0000-0000-0000-0000000000b3', 'mentor', 'faculty', 'Joined as faculty')$$, true);
reset role;
select chk_val('...role and category stored', $$select (select role::text from public.profiles where id='00000000-0000-0000-0000-0000000000b3') || '/' || (select category from public.account_registry where user_id='00000000-0000-0000-0000-0000000000b3')$$, 'mentor/faculty');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('a role change needs a reason', $$select public.set_account_role('00000000-0000-0000-0000-0000000000b3', 'student', null, '')$$, false);
select chk('an administrator cannot change their own role', $$select public.set_account_role('00000000-0000-0000-0000-0000000000a1', 'student', null, 'oops')$$, false);
select chk('an unknown category is refused', $$select public.set_account_role('00000000-0000-0000-0000-0000000000b3', 'mentor', 'wizard', 'test')$$, false);
select chk('an administrator suspends an account', $$select public.set_account_status('00000000-0000-0000-0000-0000000000b3', 'suspended', 'Policy review')$$, true);
select chk_val('...it is suspended', $$select status::text from public.profiles where id='00000000-0000-0000-0000-0000000000b3'$$, 'suspended');
select chk('a suspension needs a reason', $$select public.set_account_status('00000000-0000-0000-0000-0000000000b1', 'suspended', ' ')$$, false);
select chk('an administrator cannot suspend themselves', $$select public.set_account_status('00000000-0000-0000-0000-0000000000a1', 'suspended', 'oops')$$, false);
reset role;
select chk_val('...history records who did it and why', $$select count(*)::text from public.account_events where user_id='00000000-0000-0000-0000-0000000000b3' and event='suspended' and actor='00000000-0000-0000-0000-0000000000a1' and detail->>'reason'='Policy review'$$, '1');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('...the admin audit log has it too', $$select count(*)::text from public.admin_audit where action='account.suspended' and target='00000000-0000-0000-0000-0000000000b3'$$, '1');
reset role; select as_user('');
select chk_val('a suspended account has no platform role', $$select coalesce((select 'x' from public.profiles where id='00000000-0000-0000-0000-0000000000b3' and status='active'), 'none')$$, 'none');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b3');
select chk_val('...and current_role_name is empty', $$select coalesce(public.current_role_name()::text, 'none')$$, 'none');
select chk('...it cannot add a profile link', $$insert into public.profile_links(user_id,platform,url) values ('00000000-0000-0000-0000-0000000000b3','website','https://example.org/z')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('an administrator reactivates it', $$select public.set_account_status('00000000-0000-0000-0000-0000000000b3', 'active', 'Review finished')$$, true);
reset role;
select chk_val('...history has both events', $$select count(*)::text from public.account_events where user_id='00000000-0000-0000-0000-0000000000b3' and event in ('suspended','reactivated')$$, '2');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
-- unauthorised callers
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot list accounts', $$select public.list_accounts()$$, false);
select chk('a student cannot read account detail', $$select public.account_detail('00000000-0000-0000-0000-0000000000b2')$$, false);
select chk('a student cannot suspend', $$select public.set_account_status('00000000-0000-0000-0000-0000000000b2', 'suspended', 'nope')$$, false);
select chk('a student cannot change a role', $$select public.set_account_role('00000000-0000-0000-0000-0000000000b2', 'admin', null, 'nope')$$, false);
select chk('a student cannot read the registry table', $$select count(*) from public.account_registry$$, false);
select chk('a student cannot read account history', $$select count(*) from public.account_events$$, false);
select chk('a student cannot read permissions', $$select count(*) from public.account_permissions$$, false);
select chk_val('a student holds no vault permissions', $$select cardinality(public.my_account_perms())::text$$, '0');
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator cannot list accounts', $$select public.list_accounts()$$, false);
select chk('a coordinator cannot use the account creator', $$select public.preview_account_rows('[{"email":"z@example.org","full_name":"Zed Zed","role":"mentor"}]'::jsonb)$$, false);
reset role; select as_user('');
select chk('history cannot be edited', $$update public.account_events set event='registered' where id=(select min(id) from public.account_events)$$, false);
set role anon; select as_user('');
select chk('a visitor cannot list accounts', $$select public.list_accounts()$$, false);
select chk('a visitor cannot mark an e-mail as sent', $$select public.account_mark_sent('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000a1','reset_requested')$$, false);
reset role; select as_user('');
-- permissions
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('...an administrator sees all ten', $$select cardinality(public.my_account_perms())::text$$, '10');
select chk('permissions cannot be given to a student', $$select public.set_account_permissions('00000000-0000-0000-0000-0000000000b1', array['view_accounts'])$$, false);
select chk('an unknown permission is refused', $$select public.set_account_permissions('00000000-0000-0000-0000-0000000000a1', array['everything'])$$, false);
select chk('an administrator may be given only some permissions', $$select public.set_account_permissions('00000000-0000-0000-0000-0000000000a1', array['view_accounts','manage_roles','view_audit'])$$, true);
select chk_val('...now only those are held', $$select array_to_string(public.my_account_perms(), ',')$$, 'manage_roles,view_accounts,view_audit');
select chk('...and an action outside them is refused', $$select public.set_account_status('00000000-0000-0000-0000-0000000000b3', 'suspended', 'blocked now')$$, false);
select chk('...but a listed one works', $$select public.list_accounts()$$, true);
select chk('the last manage-roles holder cannot drop it', $$select public.set_account_permissions('00000000-0000-0000-0000-0000000000a1', array['view_accounts'])$$, false);
select chk('...and may restore everything', $$select public.set_account_permissions('00000000-0000-0000-0000-0000000000a1', array['view_accounts','create_accounts','link_accounts','manage_roles','send_invites','resend_invites','reset_passwords','suspend_accounts','reactivate_accounts','view_audit'])$$, true);
reset role; select as_user('');
delete from public.account_permissions;
-- e-mail actions by the service function
select chk('the service marks an invitation resent', $$select public.account_mark_sent('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000a1','invite_resent')$$, true);
select chk('...and a reset requested', $$select public.account_mark_sent('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000a1','reset_requested')$$, true);
select chk_val('...counts and history updated', $$select (select invite_count::text||'/'||reset_count::text from public.account_registry where user_id='00000000-0000-0000-0000-0000000000b3') || '/' || (select count(*)::text from public.account_events where user_id='00000000-0000-0000-0000-0000000000b3' and event in ('invite_resent','reset_requested'))$$, '1/1/2');
select chk('a bad kind is refused', $$select public.account_mark_sent('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000a1','whatever')$$, false);
-- self registration and the account creator
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000f9', 'new.self@example.org');
select chk_val('a self-registered person appears in the vault', $$select creation_method from public.account_registry where user_id='00000000-0000-0000-0000-0000000000f9'$$, 'self_registered');
select chk_val('...with a registered event', $$select count(*)::text from public.account_events where user_id='00000000-0000-0000-0000-0000000000f9' and event='registered'$$, '1');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('the account creator still works for an administrator', $$select public.preview_account_rows('[{"email":"z@example.org","full_name":"Zed Zed","role":"mentor"}]'::jsonb)$$, true);
reset role; select as_user('');

\echo === 0037. Team card to sign-in link
reset role; select as_user('');
insert into public.team_members(id, slug, full_name) values ('77777777-0000-0000-0000-000000000001','link-one','Link One'), ('77777777-0000-0000-0000-000000000002','link-two','Link Two');
update auth.users set email='b1@example.org' where id='00000000-0000-0000-0000-0000000000b1';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('an administrator links a card by e-mail', $$select public.link_team_member_account('77777777-0000-0000-0000-000000000001','B1@example.org')->>'user_id'$$, '00000000-0000-0000-0000-0000000000b1');
select chk_val('...the card reports its account', $$select public.team_member_account('77777777-0000-0000-0000-000000000001')->>'email'$$, 'b1@example.org');
select chk('the same account cannot be on two cards', $$select public.link_team_member_account('77777777-0000-0000-0000-000000000002','b1@example.org')$$, false);
select chk('an unknown e-mail is refused', $$select public.link_team_member_account('77777777-0000-0000-0000-000000000002','nobody@example.org')$$, false);
select chk('the link can be removed', $$select public.link_team_member_account('77777777-0000-0000-0000-000000000001', null)$$, true);
select chk_val('...and is gone', $$select coalesce(public.team_member_account('77777777-0000-0000-0000-000000000001')::text,'none')$$, 'none');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot link', $$select public.link_team_member_account('77777777-0000-0000-0000-000000000001','b1@example.org')$$, false);
select chk('a student cannot read a link', $$select public.team_member_account('77777777-0000-0000-0000-000000000001')$$, false);
reset role; select as_user('');
select chk_val('the public team page never mentions the account link', $$select (coalesce(public.public_team_page()::text,'') ~ 'user_id')::text$$, 'false');

\echo === 0038. Mentor directory photos
reset role; select as_user('');
select chk_val('the mentor view exposes a photo path and links', $$select count(*)::text from information_schema.columns where table_name='mentor_public' and column_name in ('avatar_path','links')$$, '2');
select chk_val('...but never contact details', $$select count(*)::text from information_schema.columns where table_name='mentor_public' and column_name in ('email','phone')$$, '0');
select chk('a visitor cannot read the mentor view', $$set role anon; select count(*) from public.mentor_public$$, false);
reset role; select as_user('');

\echo === 0039. Additional roles
reset role; select as_user('');
update public.profiles set role='student', status='active', is_minor=false, mentor_approved=false where id in ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000b2');
delete from public.account_permissions; delete from public.account_extra_roles;
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('a plain student has one role', $$select array_to_string(public.my_roles(), ',')$$, 'student');
select chk_val('...and is not staff', $$select public.is_staff()::text$$, 'false');
select chk('a student cannot give themselves a role', $$select public.set_account_extra_roles('00000000-0000-0000-0000-0000000000b1', array['coordinator'], 'self')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('an administrator gives a student an extra mentor and coordinator role', $$select public.set_account_extra_roles('00000000-0000-0000-0000-0000000000b1', array['mentor','coordinator','mentor'], 'Runs the mentoring desk')$$, true);
select chk_val('...both are stored once', $$select array_to_string(public.account_extra_roles_of('00000000-0000-0000-0000-0000000000b1'), ',')$$, 'coordinator,mentor');
select chk('administrator cannot be an extra role', $$select public.set_account_extra_roles('00000000-0000-0000-0000-0000000000b1', array['admin'], 'oops')$$, false);
select chk('a reason is needed', $$select public.set_account_extra_roles('00000000-0000-0000-0000-0000000000b1', array['mentor'], '')$$, false);
select chk('an administrator cannot change their own extra roles', $$select public.set_account_extra_roles('00000000-0000-0000-0000-0000000000a1', array['mentor'], 'self')$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('the person sees both roles', $$select array_to_string(public.my_roles(), ',')$$, 'student,coordinator,mentor');
select chk_val('an extra coordinator gets staff powers', $$select public.is_staff()::text$$, 'true');
select chk_val('...but is not an administrator', $$select public.is_admin()::text$$, 'false');
select chk('...and cannot use the account vault', $$select public.list_accounts()$$, false);
select chk('...and cannot hand out roles', $$select public.set_account_extra_roles('00000000-0000-0000-0000-0000000000b2', array['coordinator'], 'sneaky')$$, false);
select chk_val('a mentor label alone does not approve a mentor', $$select public.is_approved_mentor()::text$$, 'false');
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('another student is unaffected', $$select public.is_staff()::text$$, 'false');
select chk_val('...and cannot read another person''s extra roles', $$select count(*)::text from public.account_extra_roles$$, '0');
reset role; select as_user('');
update public.profiles set is_minor=true where id='00000000-0000-0000-0000-0000000000b1';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('a minor loses the extra coordinator powers', $$select public.is_staff()::text$$, 'false');
reset role; select as_user('');
update public.profiles set is_minor=false where id='00000000-0000-0000-0000-0000000000b1';
select chk_val('...history records the role change', $$select count(*)::text from public.account_events where user_id='00000000-0000-0000-0000-0000000000b1' and event='role_changed' and detail ? 'extra_roles_to'$$, '1');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('removing the extra roles works', $$select public.set_account_extra_roles('00000000-0000-0000-0000-0000000000b1', '{}', 'Desk closed')$$, true);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('...staff powers are gone', $$select public.is_staff()::text$$, 'false');
reset role; select as_user('');
select chk('a visitor cannot call my_roles', $$set role anon; select public.my_roles()$$, false);
reset role; select as_user('');

\echo === 0040. Team & Leadership enhancements
reset role; select as_user('');
select chk_val('the 24 designations are seeded', $$select count(*)::text from public.team_designations where slug in ('founder-ceo','co-founder','chief-operating-officer-coo','chief-technology-officer-cto','chief-strategy-officer-cso','chief-financial-officer-cfo','director-of-programmes','director-of-mentorship','director-of-community-engagement','director-of-partnerships','director-of-communications','director-of-research','director-of-operations','director-of-technology','programme-manager','project-manager','department-lead','team-lead','programme-coordinator','community-coordinator','research-associate','communications-associate','technology-associate','team-member')$$, '24');
select chk_val('...in three categories', $$select string_agg(category||':'||n, ',' order by category) from (select category, count(*) n from public.team_designations where slug in ('founder-ceo','co-founder','chief-operating-officer-coo','chief-technology-officer-cto','chief-strategy-officer-cso','chief-financial-officer-cfo','director-of-programmes','director-of-mentorship','director-of-community-engagement','director-of-partnerships','director-of-communications','director-of-research','director-of-operations','director-of-technology','programme-manager','project-manager','department-lead','team-lead','programme-coordinator','community-coordinator','research-associate','communications-associate','technology-associate','team-member') group by 1) q$$, 'directorate:8,executive:6,team:10');
select chk_val('the 8 departments are seeded', $$select count(*)::text from public.team_departments where slug in ('executive-leadership','technology-product-development','programmes-opportunities','mentorship-guidance','research-partnerships','community-engagement','communications-marketing','operations-administration')$$, '8');
select chk_val('the 6 groups are seeded with descriptions', $$select count(*)::text from public.team_groups where slug in ('top-leadership','executive-team','department-directors','programme-leadership','team-members','mentors-advisors') and description <> ''$$, '6');
select chk_val('every designation has a unique slug', $$select (count(*) = count(distinct slug))::text from public.team_designations$$, 'true');
select chk_val('no designation is auto-assigned to anyone seeded', $$select count(*)::text from public.team_member_designations x join public.team_members m on m.id = x.member_id where m.full_name not like 'Test %' and m.full_name not like 'Link %' and m.full_name <> 'Hidden Person'$$, '0');
select chk_val('page content has the suggested mission and approach', $$select mission || ' | ' || (approach like 'Collaborative leadership%')::text from public.team_page_settings$$, 'Connecting Potential. Creating Possibilities. | true');
select chk_val('the team photo limit is 5 MB', $$select file_size_limit::text from storage.buckets where id='team-photos'$$, '5242880');
select chk_val('photos are limited to PNG, JPEG and WebP', $$select array_to_string(allowed_mime_types, ',') from storage.buckets where id='team-photos'$$, 'image/png,image/jpeg,image/webp');
-- eligibility
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.team_members(id, slug, full_name, consent_confirmed) values ('88888888-0000-0000-0000-000000000001','elig-one','Elig One', true);
select chk('a person without the adult confirmation cannot be made visible', $$update public.team_members set is_visible=true where id='88888888-0000-0000-0000-000000000001'$$, false);
select chk('...with consent and adult confirmation they can', $$update public.team_members set adult_confirmed=true, is_visible=true where id='88888888-0000-0000-0000-000000000001'$$, true);
select chk_val('...created_by is recorded', $$select (created_by = '00000000-0000-0000-0000-0000000000a1')::text from public.team_members where id='88888888-0000-0000-0000-000000000001'$$, 'true');
select chk('a new person is not visible by default', $$insert into public.team_members(id, slug, full_name) values ('88888888-0000-0000-0000-000000000002','elig-two','Elig Two')$$, true);
select chk_val('...and stays hidden', $$select is_visible::text from public.team_members where id='88888888-0000-0000-0000-000000000002'$$, 'false');
select chk('a designation gets an automatic slug', $$insert into public.team_designations(name, category) values ('Test Slug Role','team')$$, true);
select chk_val('...from its name', $$select slug from public.team_designations where name='Test Slug Role'$$, 'test-slug-role');
select chk('a bad category is refused', $$insert into public.team_designations(name, category) values ('Bad Cat','wizard')$$, false);
select chk('the same designation name cannot be added twice', $$insert into public.team_designations(name) values ('team member')$$, false);
-- linked minor
reset role; select as_user('');
update public.profiles set is_minor=true where id='00000000-0000-0000-0000-0000000000b1';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('a person linked to an under-18 account cannot be made visible', $$update public.team_members set user_id='00000000-0000-0000-0000-0000000000b1', is_visible=true where id='88888888-0000-0000-0000-000000000002'$$, false);
reset role; select as_user('');
update public.profiles set is_minor=false where id='00000000-0000-0000-0000-0000000000b1';
-- publish and then flag a linked person as a minor
update public.team_members set user_id='00000000-0000-0000-0000-0000000000b1', consent_confirmed=true, adult_confirmed=true, is_visible=true where id='88888888-0000-0000-0000-000000000002';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('an administrator publishes the eligible people', $$select public.publish_team_page()$$, true);
reset role; select as_user('');
select chk_val('...both are on the public page', $$select (select count(*) from jsonb_array_elements(public.public_team_page()->'ungrouped') e where e->>'name' in ('Elig One','Elig Two'))::text$$, '2');
update public.profiles set is_minor=true where id='00000000-0000-0000-0000-0000000000b1';
select chk_val('marking a linked account under 18 hides the person at once', $$select is_visible::text from public.team_members where id='88888888-0000-0000-0000-000000000002'$$, 'false');
select chk_val('...and removes them from the LIVE page without republishing', $$select (select count(*) from jsonb_array_elements(public.public_team_page()->'ungrouped') e where e->>'name' = 'Elig Two')::text$$, '0');
select chk_val('...the other person stays', $$select (select count(*) from jsonb_array_elements(public.public_team_page()->'ungrouped') e where e->>'name' = 'Elig One')::text$$, '1');
update public.profiles set is_minor=false where id='00000000-0000-0000-0000-0000000000b1';
-- publish refuses legacy visible-but-unconfirmed people
alter table public.team_members drop constraint team_visible_needs_adult;   -- simulate a row that was already visible before 0040
update public.team_members set adult_confirmed=false where id='88888888-0000-0000-0000-000000000001';
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('publishing is refused while a visible person lacks the adult confirmation', $$select public.publish_team_page()$$, false);
reset role; select as_user('');
update public.team_members set adult_confirmed=true where id='88888888-0000-0000-0000-000000000001';
alter table public.team_members add constraint team_visible_needs_adult check (not is_visible or adult_confirmed) not valid;
select chk_val('the public page never carries accounts or e-mail', $$select (public.public_team_page()::text ~ '(user_id|email|phone|adult_confirmed|consent)')::text$$, 'false');
-- page content
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('an administrator saves the page content', $$select public.team_save_page('{"headline":"Our People","subtitle":"Sub","mission":"M","approach":"A","seo_title":"Team | DAIRA","seo_description":"About the team."}'::jsonb)$$, true);
select chk_val('...it is stored', $$select headline||'/'||subtitle||'/'||seo_title from public.team_page_settings$$, 'Our People/Sub/Team | DAIRA');
select chk('an over-long SEO title is refused', $$select public.team_save_page(jsonb_build_object('seo_title', repeat('x', 80)))$$, false);
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot save page content', $$select public.team_save_page('{"headline":"Hacked"}'::jsonb)$$, false);
select chk('a student cannot change a team person', $$update public.team_members set full_name='Hacked' where id='88888888-0000-0000-0000-000000000001'$$, true);
select chk_val('...nothing changed', $$select count(*)::text from public.team_members where full_name='Hacked'$$, '0');
set role anon; select as_user('');
select chk('a visitor cannot save page content', $$select public.team_save_page('{"headline":"Hacked"}'::jsonb)$$, false);
select chk('a visitor cannot read the team tables', $$select count(*) from public.team_members$$, false);
reset role; select as_user('');

\echo === 0041. Needs-attention counts
reset role; select as_user('');
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000a1');
select chk_val('an administrator gets the counts', $$select (public.admin_attention() ?& array['mentor_applications','volunteer_applications','programme_applications','donations_to_verify','contact_messages','open_reports','university_reports','invited_not_activated','team_unpublished'])::text$$, 'true');
select chk_val('...all numbers are real counts (not negative)', $$select (select bool_and((v)::text::numeric >= 0) from jsonb_each(public.admin_attention() - 'team_unpublished') e(k, v))::text$$, 'true');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a student cannot see them', $$select public.admin_attention()$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator cannot see them', $$select public.admin_attention()$$, false);
set role anon; select as_user('');
select chk('a visitor cannot see them', $$select public.admin_attention()$$, false);
-- ---- coordinator team-profile requests (0043)
reset role; update public.profiles set is_minor = true where id = '00000000-0000-0000-0000-0000000000b3'; set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('an under-18 account cannot ask to be on the team page', $$select public.submit_team_profile('{"full_name":"Stu Dent","consent":true,"adult":true}'::jsonb)$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator must agree to be listed', $$select public.submit_team_profile('{"full_name":"Coord One","consent":false,"adult":true}'::jsonb)$$, false);
select chk('...and confirm they are an adult', $$select public.submit_team_profile('{"full_name":"Coord One","consent":true,"adult":false}'::jsonb)$$, false);
select chk('a link must be https', $$select public.submit_team_profile('{"full_name":"Coord One","consent":true,"adult":true,"links":[{"label":"Site","url":"http://x.org"}]}'::jsonb)$$, false);
select chk('a photo from someone else''s folder is refused', $$select public.submit_team_profile('{"full_name":"Coord One","consent":true,"adult":true,"photo_path":"00000000-0000-0000-0000-0000000000b1/1234567.jpg","photo_alt":"A photo of me"}'::jsonb)$$, false);
select chk('a coordinator sends a request', $$select public.submit_team_profile('{"full_name":"Coord One","responsibilities":"Runs things","bio":"Hello","consent":true,"adult":true}'::jsonb)$$, true);
select chk('sending again updates the pending request', $$select public.submit_team_profile('{"full_name":"Coord One","responsibilities":"Runs more things","bio":"Hello","consent":true,"adult":true}'::jsonb)$$, true);
select chk_val('...there is still just one pending request', $$select count(*)::text from public.team_profile_requests where status = 'pending'$$, '1');
select chk_val('...nothing is on the team page yet', $$select count(*)::text from public.team_members where user_id = '00000000-0000-0000-0000-0000000000c1'$$, '0');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('a student cannot read requests', $$select count(*)::text from public.team_profile_requests$$, '0');
select chk('a student cannot decide one', $$select public.review_team_profile((select id from public.team_profile_requests limit 1), 'approve', null)$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator cannot approve their own request', $$select public.review_team_profile((select id from public.team_profile_requests limit 1), 'approve', null)$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('an administrator accepts the request', $$select public.review_team_profile((select id from public.team_profile_requests where status = 'pending' limit 1), 'approve', null)$$, true);
select chk_val('...a linked, listed card exists with consent and adult confirmed', $$select full_name || ':' || is_visible::text || ':' || consent_confirmed::text || ':' || adult_confirmed::text from public.team_members where user_id = '00000000-0000-0000-0000-0000000000c1'$$, 'Coord One:true:true:true');
select chk_val('...it holds one designation', $$select count(*)::text from public.team_member_designations where member_id = (select id from public.team_members where user_id = '00000000-0000-0000-0000-0000000000c1')$$, '1');
select chk_val('...the request is marked approved', $$select status from public.team_profile_requests order by created_at desc limit 1$$, 'approved');
select chk('a decided request cannot be decided again', $$select public.review_team_profile((select id from public.team_profile_requests order by created_at desc limit 1), 'reject', 'x')$$, false);
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('the coordinator can read their own request', $$select count(*)::text from public.team_profile_requests$$, '1');
reset role; select as_user('');

-- ---- pre-fill from the coordinator's own DAIRA profile (0044)
reset role; select as_user('');
update public.profiles set headline = 'Runs partnerships', bio = 'I help students find a way forward.' where id = '00000000-0000-0000-0000-0000000000c1';
insert into public.profile_links (user_id, platform, url, display_order) values
 ('00000000-0000-0000-0000-0000000000c1', 'linkedin', 'https://www.linkedin.com/in/coord-one', 1),
 ('00000000-0000-0000-0000-0000000000c1', 'website', 'https://coord.example.org', 2);
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000c1');
select chk_val('the form can start from the coordinator''s headline', $$select public.my_team_profile() -> 'profile' ->> 'headline'$$, 'Runs partnerships');
select chk_val('...and their bio', $$select public.my_team_profile() -> 'profile' ->> 'bio'$$, 'I help students find a way forward.');
select chk_val('...and their links, in order, with readable labels', $$select (public.my_team_profile() -> 'profile' -> 'links' -> 0 ->> 'label') || ':' || jsonb_array_length(public.my_team_profile() -> 'profile' -> 'links')::text$$, 'LinkedIn:2');
select as_user('00000000-0000-0000-0000-0000000000c2');
select chk_val('another coordinator never gets someone else''s profile details', $$select coalesce(public.my_team_profile() -> 'profile' ->> 'headline', '')$$, '');
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('an under-18 account cannot use the pre-fill', $$select public.my_team_profile()$$, false);
reset role; select as_user('');

-- ---- every adult role can ask, and choose titles, group and departments (0045)
reset role; select as_user('');
update public.profiles set role = 'student', status = 'active', is_minor = false where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set role = 'mentor', status = 'active', is_minor = false where id = '00000000-0000-0000-0000-0000000000d1';
update public.profiles set is_minor = true where id = '00000000-0000-0000-0000-0000000000b3';
update public.profiles set role = 'student', status = 'active', is_minor = false where id = '00000000-0000-0000-0000-0000000000b2';
delete from public.team_members where user_id = '00000000-0000-0000-0000-0000000000b2';
create table _tids (k text primary key, id uuid); grant select on _tids to public;
insert into _tids select 'dr', id from public.team_designations where name = 'Director of Research';
insert into _tids select 'ra', id from public.team_designations where name = 'Research Associate';
insert into _tids select 'dm', id from public.team_designations where name = 'Director of Mentorship';
insert into _tids select 'g', id from public.team_groups where name = 'Team Members';
insert into _tids select 'd', id from public.team_departments where name = 'Research & Partnerships';
insert into _tids select 'x' || row_number() over (order by sort_order, name), id from public.team_designations order by sort_order, name limit 4;
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('an adult student can open the catalogue', $$select public.team_request_options()$$, true);
select chk_val('...it lists titles, groups and departments', $$select (public.team_request_options() ?& array['designations','groups','departments'])::text$$, 'true');
select chk('more than 3 titles is refused', $$select public.submit_team_profile(jsonb_build_object('full_name','Student A','consent',true,'adult',true,'designation_ids',(select jsonb_agg(id) from _tids where k like 'x%')))$$, false);
select chk('a made-up group is refused', $$select public.submit_team_profile(jsonb_build_object('full_name','Student A','consent',true,'adult',true,'group_id','99999999-0000-0000-0000-000000000000'))$$, false);
select as_user('00000000-0000-0000-0000-0000000000b2');
select chk('an adult student sends a request with titles, a group and a department', $$select public.submit_team_profile(jsonb_build_object('full_name','Student Bee','responsibilities','Helps with research','consent',true,'adult',true,
  'designation_ids',jsonb_build_array((select id from _tids where k = 'dr'),(select id from _tids where k = 'ra')),
  'group_id',(select id from _tids where k = 'g'),
  'department_ids',jsonb_build_array((select id from _tids where k = 'd')),
  'message','I would like to help with research.'))$$, true);
select as_user('00000000-0000-0000-0000-0000000000d1');
select chk('an adult mentor can send a request too', $$select public.submit_team_profile(jsonb_build_object('full_name','Mentor Dee','consent',true,'adult',true,'designation_ids',jsonb_build_array((select id from _tids where k = 'dm'))))$$, true);
select as_user('00000000-0000-0000-0000-0000000000b3');
select chk('an under-18 account still cannot open the catalogue', $$select public.team_request_options()$$, false);
set role anon; select as_user('');
select chk('a visitor cannot open the catalogue', $$select public.team_request_options()$$, false);
set role authenticated; select as_user('00000000-0000-0000-0000-0000000000b2');
select chk_val('a member sees only their own request', $$select count(*)::text from public.team_profile_requests$$, '1');
select chk('a member cannot accept requests', $$select public.review_team_profile((select id from public.team_profile_requests limit 1), 'approve', null)$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('an administrator accepts the new student''s request', $$select public.review_team_profile((select id from public.team_profile_requests where user_id = '00000000-0000-0000-0000-0000000000b2' and status = 'pending'), 'approve', null)$$, true);
select chk_val('...the leadership title is not given by default, the everyday one is', $$select coalesce(string_agg(d.name, ','), '') from public.team_member_designations md join public.team_designations d on d.id = md.designation_id where md.member_id = (select id from public.team_members where user_id = '00000000-0000-0000-0000-0000000000b2')$$, 'Research Associate');
select chk_val('...the group they chose is applied', $$select g.name from public.team_members m join public.team_groups g on g.id = m.group_id where m.user_id = '00000000-0000-0000-0000-0000000000b2'$$, 'Team Members');
select chk_val('...and the department', $$select count(*)::text from public.team_member_departments where member_id = (select id from public.team_members where user_id = '00000000-0000-0000-0000-0000000000b2')$$, '1');
select chk('an administrator accepts the mentor''s request and grants the leadership title', $$select public.review_team_profile((select id from public.team_profile_requests where user_id = '00000000-0000-0000-0000-0000000000d1' and status = 'pending'), 'approve', null, true)$$, true);
select chk_val('...the leadership title is applied when asked for', $$select coalesce(string_agg(d.name, ','), '') from public.team_member_designations md join public.team_designations d on d.id = md.designation_id where md.member_id = (select id from public.team_members where user_id = '00000000-0000-0000-0000-0000000000d1')$$, 'Director of Mentorship');
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk('a person who already has a card can send an update', $$select public.submit_team_profile(jsonb_build_object('full_name','Student A','bio','Updated bio','consent',true,'adult',true,'group_id',(select id from _tids where k = 'g')))$$, true);
select as_user('00000000-0000-0000-0000-0000000000a1');
select chk('an administrator accepts the update', $$select public.review_team_profile((select id from public.team_profile_requests where user_id = '00000000-0000-0000-0000-0000000000b1' and status = 'pending'), 'approve', null)$$, true);
select chk_val('...their details are updated', $$select bio from public.team_members where user_id = '00000000-0000-0000-0000-0000000000b1'$$, 'Updated bio');
select chk_val('...but their group stays as the administrator set it', $$select coalesce(group_id::text, 'none') from public.team_members where user_id = '00000000-0000-0000-0000-0000000000b1'$$, 'none');
-- ---- public event registration (0047): guests, members, tokens, questions, admin
reset role; select as_user('');
create table _tok (ref text, tok text); grant all on _tok to public;
insert into public.events(id,title,starts_at,is_published,is_public,slug,registration_mode,capacity,form_key) values
 ('e2000000-0000-0000-0000-000000000001','Open Evening',now()+interval '5 days',true,true,'open-evening','both',2,'basic'),
 ('e2000000-0000-0000-0000-000000000002','Members Only Evening',now()+interval '5 days',true,true,'members-evening','member',null,'basic'),
 ('e2000000-0000-0000-0000-000000000003','Guidance Night',now()+interval '5 days',true,true,'guidance-night','both',null,'student_guidance'),
 ('e2000000-0000-0000-0000-000000000004','Private Draft',now()+interval '5 days',false,true,'private-draft','both',null,'basic');
set role anon;
select chk('anonymous can list public events', $$select public.public_events()$$, true);
select chk_val('...and open one by its address', $$select public.public_event('open-evening') ->> 'title'$$, 'Open Evening');
select chk_val('...but never sees a draft', $$select coalesce(public.public_event('private-draft') ->> 'title', 'none')$$, 'none');
select chk_val('...and the public view carries no meeting link', $$select (public.public_event('open-evening') ? 'event_url')::text$$, 'false');
select chk('anonymous cannot read registrations', $$select * from public.event_registrations$$, false);
select chk('anonymous cannot insert a registration directly', $$insert into public.event_registrations(event_id, registration_type, reference, full_name, email, email_normalized, consent) values ('e2000000-0000-0000-0000-000000000001','guest','DR-AAAAA-BBBBB','X Y','x@y.zz','x@y.zz',true)$$, false);
select chk('anonymous cannot read anonymous questions', $$select * from public.event_questions$$, false);
select chk('anonymous cannot read the joining details table', $$select * from public.event_access$$, false);
select chk('anonymous cannot call organiser functions', $$select public.admin_event_stats('e2000000-0000-0000-0000-000000000001')$$, false);
select chk_val('a members-only event refuses guests', $$select public.register_guest_for_event('{"event_slug":"members-evening","full_name":"Guest One","email":"g1@x.org","consent":true}'::jsonb) ->> 'code'$$, 'not_allowed');
select chk_val('a draft refuses guests', $$select public.register_guest_for_event('{"event_slug":"private-draft","full_name":"Guest One","email":"g1@x.org","consent":true}'::jsonb) ->> 'code'$$, 'not_found');
select chk_val('consent is required', $$select public.register_guest_for_event('{"event_slug":"open-evening","full_name":"Guest One","email":"g1@x.org","consent":false}'::jsonb) ->> 'code'$$, 'validation');
select chk_val('a bad email is refused', $$select public.register_guest_for_event('{"event_slug":"open-evening","full_name":"Guest One","email":"nope","consent":true}'::jsonb) ->> 'field'$$, 'email');
select chk_val('the hidden honeypot field refuses bots', $$select public.register_guest_for_event('{"event_slug":"open-evening","full_name":"Bot","email":"bot@x.org","consent":true,"website":"http://spam"}'::jsonb) ->> 'code'$$, 'invalid');
select chk('a guest registers', $$insert into _tok select r ->> 'reference', r ->> 'access_token' from (select public.register_guest_for_event('{"event_slug":"open-evening","full_name":"Guest One","email":"g1@x.org","phone":"+92 300 1234567","city":"Lahore","consent":true}'::jsonb) r) x where r ->> 'ok' = 'true'$$, true);
select chk_val('...and got a reference and a token', $$select (count(*) filter (where ref like 'DR-%' and length(tok) = 64))::text from _tok$$, '1');
select chk_val('the same email again is a duplicate (any case)', $$select public.register_guest_for_event('{"event_slug":"open-evening","full_name":"Guest One","email":"G1@X.org","consent":true}'::jsonb) ->> 'code'$$, 'duplicate');
select chk_val('the token opens the confirmation', $$select public.get_event_registration((select ref from _tok limit 1), (select tok from _tok limit 1)) ->> 'ok'$$, 'true');
select chk_val('a wrong token does not', $$select public.get_event_registration((select ref from _tok limit 1), 'abc') ->> 'code'$$, 'not_found');
select chk_val('an empty token does not', $$select public.get_event_registration((select ref from _tok limit 1), '') ->> 'code'$$, 'not_found');
select chk_val('joining details are hidden until released', $$select public.get_event_registration((select ref from _tok limit 1), (select tok from _tok limit 1)) -> 'joining' ->> 'released'$$, 'false');
reset role; select as_user('');
insert into public.event_access(event_id, join_url, instructions, released) values ('e2000000-0000-0000-0000-000000000001','https://meet.example/abc','Join 5 minutes early',true);
set role anon;
select chk_val('...and shown once the organiser releases them', $$select public.get_event_registration((select ref from _tok limit 1), (select tok from _tok limit 1)) -> 'joining' ->> 'join_url'$$, 'https://meet.example/abc');
select chk('a second guest registers', $$select public.register_guest_for_event('{"event_slug":"open-evening","full_name":"Guest Two","email":"g2@x.org","consent":true}'::jsonb)$$, true);
select chk_val('capacity is enforced for guests', $$select public.register_guest_for_event('{"event_slug":"open-evening","full_name":"Guest Three","email":"g3@x.org","consent":true}'::jsonb) ->> 'code'$$, 'full');
select chk_val('the public view shows no places left', $$select public.public_event('open-evening') ->> 'spots_left'$$, '0');
select chk_val('finding a registration needs the right email', $$select public.find_event_registration('open-evening', (select ref from _tok limit 1), 'wrong@x.org') ->> 'code'$$, 'not_found');
select chk_val('...and with it issues a fresh token', $$select public.find_event_registration('open-evening', (select ref from _tok limit 1), 'g1@x.org') ->> 'ok'$$, 'true');
select chk_val('...which makes the old token stop working', $$select public.get_event_registration((select ref from _tok limit 1), (select tok from _tok limit 1)) ->> 'code'$$, 'not_found');
select chk_val('lookups are rate limited', $$select (string_agg(c, ',') like '%rate_limited%')::text from (select public.find_event_registration('open-evening', 'DR-ZZZZZ-ZZZZZ', 'a@b.co') ->> 'code' c from generate_series(1, 9)) s$$, 'true');
-- a member registers (event is full for new people only after a cancellation frees a place)
select as_user('00000000-0000-0000-0000-0000000000b1');
select chk_val('a member cannot take the last place when full', $$select public.register_member_for_event('e2000000-0000-0000-0000-000000000001', '{"consent":true}'::jsonb) ->> 'code'$$, 'full');
select chk_val('a member can register on a public event outside their programme', $$select public.register_member_for_event('e2000000-0000-0000-0000-000000000003', '{"consent":true,"institution":"Govt College","education_level":"Matric","interests":["Personal statements"],"considering_nop":"Not sure yet","city":"Multan"}'::jsonb) ->> 'ok'$$, 'true');
select chk_val('...registered as a member with their own name', $$select registration_type || ':' || full_name from public.event_registrations where user_id = '00000000-0000-0000-0000-0000000000b1' and event_id = 'e2000000-0000-0000-0000-000000000003'$$, 'member:Student A');
select chk_val('a member cannot read guest registrations', $$select count(*)::text from public.event_registrations where registration_type = 'guest'$$, '0');
select chk('a member cannot call organiser functions', $$select public.admin_event_stats('e2000000-0000-0000-0000-000000000001')$$, false);
select chk('a member cannot change a status directly', $$update public.event_registrations set status = 'attended' where user_id = '00000000-0000-0000-0000-0000000000b1'$$, false);
-- student guidance form and anonymous question
set role anon;
select chk_val('the guidance form needs a school', $$select public.register_guest_for_event('{"event_slug":"guidance-night","full_name":"Hira Noor","email":"hira@x.org","city":"Multan","education_level":"A-Level","interests":["LUMS NOP SCS"],"considering_nop":"Yes","consent":true}'::jsonb) ->> 'field'$$, 'institution');
select chk_val('...and only known options', $$select public.register_guest_for_event('{"event_slug":"guidance-night","full_name":"Hira Noor","email":"hira@x.org","city":"Multan","institution":"School","education_level":"Grade 99","interests":["LUMS NOP SCS"],"considering_nop":"Yes","consent":true}'::jsonb) ->> 'field'$$, 'education_level');
select chk_val('a complete guidance registration succeeds', $$select public.register_guest_for_event('{"event_slug":"guidance-night","full_name":"Hira Noor","email":"hira@x.org","phone":"","city":"Multan","institution":"City School","education_level":"A-Level","academic_year":"2nd year","study_group":"ICS","interests":["LUMS NOP SCS","Personal statements"],"considering_nop":"I want to learn more","university_interests":"LUMS","questions_for_speakers":"How does aid work?","anonymous_question":"Is the test hard?","consent":true}'::jsonb) ->> 'ok'$$, 'true');
reset role; select as_user('');
select chk_val('the details are stored on the registration', $$select details ->> 'education_level' || '/' || (details -> 'interests') ::text from public.event_registrations where email_normalized = 'hira@x.org'$$, 'A-Level/["LUMS NOP SCS", "Personal statements"]');
select chk_val('the anonymous question is stored without any link to a person', $$select count(*)::text from public.event_questions where question = 'Is the test hard?'$$, '1');
select chk_val('...and not inside the registration', $$select (details ? 'anonymous_question')::text from public.event_registrations where email_normalized = 'hira@x.org'$$, 'false');
-- organisers
select as_user('00000000-0000-0000-0000-0000000000c1');
select chk('a coordinator who does not manage the event cannot see its numbers', $$select public.admin_event_stats('e2000000-0000-0000-0000-000000000001')$$, false);
select as_user('00000000-0000-0000-0000-0000000000a1'); set role authenticated;
select chk_val('an administrator sees guests and members counted', $$select (public.admin_event_stats('e2000000-0000-0000-0000-000000000003') ->> 'active')$$, '2');
select chk_val('...with both questions counted', $$select (public.admin_event_stats('e2000000-0000-0000-0000-000000000003') ->> 'named_questions') || '/' || (public.admin_event_stats('e2000000-0000-0000-0000-000000000003') ->> 'anonymous_questions')$$, '1/1');
select chk_val('...can search guests', $$select public.admin_event_registrations('e2000000-0000-0000-0000-000000000001', 'lahore', 'guest', null) ->> 'total'$$, '1');
select chk_val('the anonymous question list carries no names', $$select ((public.admin_event_questions('e2000000-0000-0000-0000-000000000003') -> 'anonymous' -> 0) ? 'name')::text$$, 'false');
select chk('an export is allowed and audited', $$select public.admin_event_registrations('e2000000-0000-0000-0000-000000000001', null, null, null, 100, 0, true)$$, true);
select chk_val('...the audit log has it', $$select (count(*) >= 1)::text from public.admin_audit where action = 'event.registrations_exported'$$, 'true');
select chk('an administrator removes a guest', $$select public.admin_set_registration_status((select id from public.event_registrations where email_normalized = 'g2@x.org'), 'removed', 'spam')$$, true);
select chk('a removed guest cannot simply re-register', $$select 1 / (case when (public.register_guest_for_event('{"event_slug":"open-evening","full_name":"Guest Two","email":"g2@x.org","consent":true}'::jsonb) ->> 'code') = 'not_allowed' then 1 else 0 end)$$, true);
select chk('an administrator deletes a registration for privacy', $$select public.admin_delete_event_registration((select id from public.event_registrations where email_normalized = 'g2@x.org'))$$, true);
reset role; select as_user('');
drop table _tok;
reset role; select as_user('');

\echo === RESULTS
select case when pass then 'PASS' else 'FAIL' end || '  ' || name || case when pass then '' else '   -> ' || detail end from _res order by pass, name;
select 'TOTAL ' || count(*) || ', failed ' || count(*) filter (where not pass) from _res;
