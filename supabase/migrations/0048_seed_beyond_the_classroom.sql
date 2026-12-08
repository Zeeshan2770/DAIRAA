-- =====================================================================================
-- 0048  The first public event: BEYOND THE CLASSROOM (13 December 2026)
-- Idempotent: does nothing if an event with this address already exists. Edit it afterwards in Manage → Events → Event desk.
-- The date is fixed; the clock time is NOT invented: start_time_tbd = true shows "Session timing to be announced".
-- The date is stored as the start of 13 December in Pakistan time (Asia/Karachi, UTC+5, no daylight saving).
-- Joining details are added later in the Event desk (they are private until you release them).
-- Branding: an independent initiative; no institution, sponsor or partner is named.
-- =====================================================================================
insert into public.events (title, description, location, starts_at, timezone, start_time_tbd, is_published, is_public, slug, registration_mode,
                           registration_open, form_key, event_type, public_details)
select 'Beyond the Classroom',
       'An interactive guidance session dedicated to students exploring LUMS NOP SCS and undergraduate university admissions.',
       'Online live session', timestamptz '2026-12-13 00:00:00+05', 'Asia/Karachi', true, true, true, 'beyond-the-classroom', 'both', true, 'student_guidance', 'webinar',
       $json${
         "kicker": "LUMS NOP SCS & Undergraduate Application Guidance",
         "headline": "Your Future. Your Opportunities. Your Questions.",
         "tagline": "An interactive guidance session dedicated to students exploring LUMS NOP SCS and undergraduate university admissions.",
         "purpose": "A university guidance session to help students understand LUMS NOP SCS, undergraduate admissions, financial aid, scholarships, application preparation, extracurricular profiles, personal statements and university opportunities. The session prioritises an extended Q&A where you can ask your questions directly and receive practical guidance.",
         "format_label": "Online live session",
         "duration_label": "Approximately 120 minutes (provisional)",
         "platform_label": "Meeting platform to be announced",
         "timing_label": "Session timing to be announced",
         "people": [
           {"role": "Organiser", "name": "Muhammad Zeeshan Haider"},
           {"role": "Host", "name": "Muhammad Zeeshan Haider"},
           {"role": "Chief guest speaker", "name": "Muhammad Ashir"}
         ],
         "topics": [
           "LUMS NOP SCS",
           "Undergraduate admissions",
           "Financial aid and scholarships",
           "Application preparation",
           "Extracurricular profiles",
           "Personal statements",
           "University opportunities",
           "An extended live Q&A"
         ],
         "footer_note": "An independent initiative organised by Muhammad Zeeshan Haider. Registration is provided through the DAIRA platform."
       }$json$::jsonb
 where not exists (select 1 from public.events where slug = 'beyond-the-classroom');

select public._dbw_grant_all();
