# Student and mentor dashboards: audit and report

## 1. Features audited (what actually exists)
- **Student:** profile fields (education, interests, avatar), published opportunities with save (`saved_opportunities`), applications, university directory with save (`saved_universities`), application tracker, admission dates, scholarships, University Matcher (`run_university_match`, quota-limited, results are not stored), learning hub, courses, live classes, events, programmes, financial assistance (`my_dfap`), membership, messages, notifications and preferences, activity log, AI assistant.
- **Mentoring:** it is **booking-based**, not request-based. A student books a service slot; the mentor accepts or declines (`mentor_respond_booking`), can reschedule, cancel, add a meeting link and mark complete. Availability, services, credentials and reviews exist. History is in `booking_history`.
- **Does not exist (so not built):** session notes, student feedback to mentors beyond reviews, a separate mentor-guidelines document, saved scholarships, "recently viewed", stored matcher results, mentor-visible student profiles. No placeholder buttons were added for these.

## 2. Components created
`src/dashboards/ui.tsx`: GlassPanel (glass / elevated / solid), SectionHead, PageIntro, Avatar, StatusBadge, BookingStatus, ProgressRing, TextEmpty, ActivityTimeline, StatTile.
`src/dashboards/student/modules.tsx`: StudentWelcome, ProfileCard, OpportunityDiscovery, ScholarshipWidget, UniversityWidget, MatcherPanel, MentorDiscovery, MentorshipSpace, FinancialPanel, LearningCentre, NotificationPreview, ActivityPanel, MoreToExplore. Each loads independently, so one failure never blanks the page.
`src/shell/nav.ts`: separate `studentNav` and `mentorNav` (real routes only; tab links use existing `?tab=` pages) and `isCurrent`.
CSS tokens in `src/index.css`: `.gl`, `.gl-elev`, `.gl-solid`, `.gl-float`, `.gl-lift`, persona backgrounds, entrance animation (gated by the motion setting and reduced motion).

## 3. Modules redesigned
- **Student dashboard** (`src/pages/Dashboard.tsx`): welcome, profile completion (from real profile fields), opportunities with save and a visible reason for each suggestion, scholarships with status exactly as recorded, universities and saved universities, matcher panel, mentors, mentorship space, financial assistance status, learning centre (published articles), notifications, activity, closing panel. The previous membership card and customisable widgets are kept inside a collapsed section.
- **Mentor dashboard** (`src/dashboards/mentor/index.tsx`): welcome with real approval and visibility status; counts from real bookings; "Students reaching out" with Accept and Decline (confirmation dialog, existing RPC); upcoming sessions; mentorship circle; profile and setup completion from saved fields; activity from `booking_history`; notifications; guidance links.
- **Navigation:** the sidebar and mobile bottom bar are now persona-specific (student, mentor) and grouped. Staff and volunteer navigation is unchanged.
- `MentorHub` now honours `?tab=` so sidebar links open the right tab.

## 4. Preserved
All routes, RPCs, RLS and workflows. Public homepage and admin experience untouched. Workspace switcher for admin accounts still works (student workspace shows the student persona).

## 5. Database changes
None. No migration was needed.

## 6. Security
- No new queries beyond what RLS already allows; a mentor reads only bookings where they are the mentor and sees the booking's name, goal and questions, never contact details.
- Existing SQL suite (1270 checks, unchanged) covers: other students cannot see a booking, mentor sees only theirs, direct status updates denied, a participant cannot accept their own booking.
- Not re-run against your live Supabase.

## 7. Testing
- tsc clean; 119 unit tests (5 new for navigation).
- Browser + axe (WCAG A/AA and best practice), real Chromium, mocked API: student and mentor x light/dark x desktop/mobile = 8 combinations, no violations, no horizontal overflow, correct nav groups, exactly one current-page link, no student items in mentor nav and the reverse.
- Regression: admin and coordinator shells, 25 admin routes, workspace switching, public catalogue pages (axe clean).
- Fixes found by testing: duplicate realtime channel crash, unguarded spotlight data, contrast of small labels during entrance animation.

## 8. Known limitations
- Tested against a mocked API, not your live data; real accounts should be walked through using `docs/STAGING_CHECKLIST.md`.
- "Scholarships" and "universities" previews use the public spotlight (open scholarships first, universities with most listed programmes); there is no personalised ranking for them, and no scholarship saving.
- Opportunity suggestions match titles and types against interests the student entered; this is keyword matching, not an eligibility check, and the card says so.
- The matcher does not store results, so there is no "view results" state.
- Mentor guidelines are not published; the section links to existing pages and says so.
- Mentor messaging, session notes and calendar integration do not exist and were not faked.
- Urdu/RTL typography was not added.
