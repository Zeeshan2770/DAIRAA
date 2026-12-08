-- 0030  SEO: site address + social profiles (Facebook, Instagram, GitHub, WhatsApp; X keeps using twitter_handle).
-- Public by design (links in the footer and in the Organization structured data). Only administrators can change them (existing seo_settings policy).
-- WhatsApp: a wa.me number link shows that number publicly. Prefer a WhatsApp Channel or group invite link if you do not want that.
alter table public.seo_settings
  add column if not exists facebook_url text check (facebook_url is null or facebook_url ~ '^https://(www\.|m\.)?(facebook\.com|fb\.com)/[A-Za-z0-9._/?=&%-]{2,200}$'),
  add column if not exists instagram_url text check (instagram_url is null or instagram_url ~ '^https://(www\.)?instagram\.com/[A-Za-z0-9._]{1,30}/?$'),
  add column if not exists github_url text check (github_url is null or github_url ~ '^https://(www\.)?github\.com/[A-Za-z0-9-]{1,39}(/[A-Za-z0-9._-]{1,100})?/?$'),
  add column if not exists whatsapp_url text check (whatsapp_url is null or whatsapp_url ~ '^https://(wa\.me/[0-9]{7,15}|chat\.whatsapp\.com/[A-Za-z0-9]{10,40}|(www\.)?whatsapp\.com/channel/[A-Za-z0-9]{10,60})$');

-- The live site address supplied by the owner (fills only if still blank).
update public.seo_settings set site_url = 'https://dairaa.netlify.app' where id and (site_url is null or btrim(site_url) = '');

-- Google Search Console verification code supplied by the owner (only the content value of the meta tag; fills only if blank).
update public.seo_settings set google_verification = 'UmZz0wfUIE-mJdSG4WPPT52jHgiYopCbN_pItoKsWz8' where id and (google_verification is null or btrim(google_verification) = '');

select site_url, google_verification, facebook_url, instagram_url, github_url, whatsapp_url, twitter_handle from public.seo_settings;
