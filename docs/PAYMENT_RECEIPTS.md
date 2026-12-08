# Payment receipts (migration 0031)

Anyone who pays by bank or wallet transfer can attach a screenshot, photo or PDF of the transfer. It is optional; the transaction number is still what a payment is matched on.

**Where it appears:** membership payment ("Complete your payment"), mentoring session payment (Bookings), and the public donation form.

**Where administrators see it:** "View receipt" in the membership payment panel (Manage > Subscriptions), the donation panel (Manage > Site > Donations) and the mentoring payments list (Manage > Mentorship).

**Storage:** private bucket `payment-receipts`, 5 MB, PNG / JPG / WebP / PDF. Signed-in payers write to `<user id>/<uuid>.<ext>` and can read only their own files. Visitors who are not signed in write to `donations/<uuid>.<ext>` and cannot read anything back. Administrators read everything through five-minute signed links. The browser checks the file's first bytes (not its name) and shrinks large phone photos before upload.

**Database:** `receipt_path` on `payments` and `donations`, `payment_receipt_path` on `mentorship_bookings`. `submit_payment_proof`, `submit_payment_reference` and `submit_donation` each take a last optional `p_receipt` argument and refuse a path that is not an existing file in the caller's own folder (or the donations folder).

**Applying it to a live project:** run `supabase/migrations/0031_payment_receipts.sql` once in the SQL Editor. New projects get it through `supabase/all_in_one.sql`.

**Known limits:** a visitor can upload a receipt and never submit the form, which leaves an unreferenced file in `donations/`. Clear those out of Storage now and then if the folder grows.
