-- 0031  Payment receipts: attach a screenshot or PDF of the bank / wallet transfer.
--
-- * Private bucket `payment-receipts` (5 MB, PNG / JPG / WebP / PDF). Nothing here is ever public.
-- * Signed-in payers upload to  <their user id>/<file>      and can read only their own files.
-- * Public donors (not signed in) upload to  donations/<file>  (insert only; they cannot list or read anything back).
-- * Administrators can read every receipt, which is how a payment is checked before it is confirmed.
-- * The receipt is OPTIONAL everywhere. A transaction number is still what the payment is matched on.
-- * The three "I have paid" functions gain a last, optional parameter, so existing callers keep working.

-- ---------- columns ----------
alter table public.payments add column if not exists receipt_path text check (receipt_path is null or char_length(receipt_path) <= 200);
alter table public.donations add column if not exists receipt_path text check (receipt_path is null or char_length(receipt_path) <= 200);
alter table public.mentorship_bookings add column if not exists payment_receipt_path text check (payment_receipt_path is null or char_length(payment_receipt_path) <= 200);

-- ---------- private bucket ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-receipts', 'payment-receipts', false, 5242880, array['application/pdf','image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists receipts_read on storage.objects;
drop policy if exists receipts_write_own on storage.objects;
drop policy if exists receipts_write_donation on storage.objects;
create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'payment-receipts' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy receipts_write_own on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-receipts' and (storage.foldername(name))[1] = auth.uid()::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$');
create policy receipts_write_donation on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'payment-receipts' and name ~ '^donations/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$');

-- A receipt path is accepted only if the file really exists in the bucket and belongs to the caller's own folder
-- (or, for donations, the shared donations folder). This stops anyone attaching somebody else's file.
create or replace function public._receipt_ok(p_path text, p_folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_path is not null
     and p_path ~ ('^' || p_folder || '/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$')
     and exists (select 1 from storage.objects o where o.bucket_id = 'payment-receipts' and o.name = p_path)
$$;

-- ---------- membership payments ----------
drop function if exists public.submit_payment_proof(uuid, text, text);
create or replace function public.submit_payment_proof(pay uuid, p_ref text, p_note text default null, p_receipt text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p public.payments;
begin
  select * into p from public.payments where id = pay and user_id = auth.uid() for update;
  if not found then raise exception 'Order not found.'; end if;
  if p.status not in ('awaiting_payment','failed') then raise exception 'This order can no longer be changed.'; end if;
  if coalesce(char_length(btrim(p_ref)), 0) < 4 then raise exception 'Enter the transaction or reference number from your payment.'; end if;
  if nullif(btrim(coalesce(p_receipt, '')), '') is not null and not public._receipt_ok(p_receipt, auth.uid()::text) then raise exception 'That receipt file could not be found. Please upload it again.'; end if;
  begin
    update public.payments set provider_ref = btrim(p_ref), payer_note = left(p_note, 500), status = 'awaiting_verification', failure_reason = null,
      receipt_path = coalesce(nullif(btrim(coalesce(p_receipt, '')), ''), receipt_path) where id = pay;
  exception when unique_violation then raise exception 'That transaction number has already been submitted. Check it, or contact DAIRA.'; end;
  perform public.notify_users(array(select id from public.profiles where role = 'admin' and status = 'active'), 'administration', 'Payment to verify', p.reference, '/app/manage');
end $$;

-- ---------- mentoring session payments ----------
drop function if exists public.submit_payment_reference(uuid, text);
create or replace function public.submit_payment_reference(b uuid, ref text, p_receipt text default null) returns void
language plpgsql security definer set search_path = public as $$
declare bk public.mentorship_bookings;
begin
  select * into bk from public.mentorship_bookings where id = b for update;
  if not found or bk.participant_id <> auth.uid() then raise exception 'Not allowed.'; end if;
  if bk.status <> 'awaiting_payment' then raise exception 'This booking is not waiting for payment.'; end if;
  if char_length(btrim(coalesce(ref,''))) < 3 then raise exception 'Enter the transaction reference from your payment.'; end if;
  if nullif(btrim(coalesce(p_receipt, '')), '') is not null and not public._receipt_ok(p_receipt, auth.uid()::text) then raise exception 'That receipt file could not be found. Please upload it again.'; end if;
  update public.mentorship_bookings set payment_reference = left(btrim(ref), 120),
    payment_receipt_path = coalesce(nullif(btrim(coalesce(p_receipt, '')), ''), payment_receipt_path) where id = b;
  perform public._book_set(b, 'payment_verification', 'Payment reference submitted');
  perform public.notify_users(array(select id from public.profiles where role = 'admin' and status = 'active'), 'administration', 'Payment to verify', bk.service_title, '/app/manage');
end $$;

-- ---------- donations (open to visitors who are not signed in) ----------
drop function if exists public.submit_donation(text, text, numeric, boolean, text, text, text);
create or replace function public.submit_donation(p_name text, p_email text, p_amount numeric, p_anonymous boolean, p_ref text, p_message text default null, p_website text default null, p_receipt text default null) returns text
language plpgsql security definer set search_path = public as $$
declare s public.donation_settings; ref text; h text; recent int; total int; rc text;
begin
  if coalesce(p_website, '') <> '' then return 'DN-RECEIVED'; end if;
  select * into s from public.donation_settings;
  if not s.is_open then raise exception 'Donations are not open yet. Please check back soon.'; end if;
  if p_amount is null or p_amount < s.min_amount then raise exception 'The smallest donation we can record is % %.', s.currency, s.min_amount; end if;
  rc := nullif(btrim(coalesce(p_receipt, '')), '');
  if rc is not null and not (public._receipt_ok(rc, 'donations') or (auth.uid() is not null and public._receipt_ok(rc, auth.uid()::text))) then raise exception 'That receipt file could not be found. Please upload it again.'; end if;
  h := 'd:' || md5(lower(btrim(coalesce(p_email, ''))));
  select count(*) into recent from public.contact_limits where key_hash = h and created_at > now() - interval '1 hour';
  select count(*) into total from public.contact_limits where key_hash like 'd:%' and created_at > now() - interval '1 hour';
  if recent >= 5 or total >= 200 then raise exception 'Too many submissions right now. Please try again later.'; end if;
  ref := 'DN-' || upper(substr(md5(gen_random_uuid()::text), 1, 8));
  begin
    insert into public.donations(reference, user_id, donor_name, donor_email, anonymous, amount, currency, provider_ref, message, receipt_path)
    values (ref, auth.uid(), p_name, btrim(p_email), coalesce(p_anonymous, false), p_amount, s.currency, btrim(p_ref), nullif(btrim(coalesce(p_message, '')), ''), rc);
  exception
    when unique_violation then raise exception 'That transaction number has already been submitted.';
    when check_violation then raise exception 'Please check your name, email address, amount and transaction number.';
  end;
  insert into public.contact_limits(key_hash) values (h);
  perform public.notify_users(array(select id from public.profiles where role = 'admin' and status = 'active'), 'administration', 'Donation awaiting verification', ref, '/app/manage');
  return ref;
end $$;

-- ---------- privileges (the earlier migrations' lockdown does not cover functions created after it) ----------
revoke execute on function public._receipt_ok(text, text) from public, anon, authenticated;
revoke execute on function public.submit_payment_proof(uuid, text, text, text) from public, anon;
revoke execute on function public.submit_payment_reference(uuid, text, text) from public, anon;
revoke execute on function public.submit_donation(text, text, numeric, boolean, text, text, text, text) from public;
grant execute on function public.submit_payment_proof(uuid, text, text, text) to authenticated;
grant execute on function public.submit_payment_reference(uuid, text, text) to authenticated;
grant execute on function public.submit_donation(text, text, numeric, boolean, text, text, text, text) to anon, authenticated;
