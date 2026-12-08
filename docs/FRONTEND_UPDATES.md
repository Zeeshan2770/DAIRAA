# Frontend improvements (latest round)

- **Photo cropper** (`src/ui/PhotoCropper.tsx`): drag or use the arrow keys to move, slider (or + / -) to zoom; the square you see is what is saved. Used for profile photos and team photos. Team photos still must be at least 1000 x 1000 real pixels, so the cropper blocks zooming in so far that the chosen area is smaller than that. Output is re-encoded (drops EXIF) and kept under 5 MB.
- **Needs attention** (Control centre, top): real counts of mentor/volunteer/programme applications, donations to verify, new messages, open moderation reports, university data reports, and unpublished team changes. Empty queues are hidden. Needs migration 0041; if it has not been run the panel simply does not appear.
- **Mentors directory:** expertise filter built only from what listed mentors actually entered, a live "X of Y mentors shown" count, and one "Clear all choices" button. Mentors now also get "A profile photo" in their setup checklist.
- Checked in a browser with accessibility scans at desktop and 375 px: profile, accounts & access, team admin and public team page, photo cropper, Needs attention, mentors directory, navigation and live classes.
