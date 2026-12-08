# DAIRA Phase 1: Verification Checklist

Generated 2026-11-05 from the data files. Fees and HEC recognition are out of scope.

## How to verify one university (about 10 minutes)

1. Open the **start_here** link (official admissions/programme page). If it is blocked or missing, search the university's own domain for 'undergraduate programmes' and 'scholarships'.
2. **Programs:** compare the official list with that university's rows in `daira_programs.csv`. Mark each row `confirmed`, fix names, add missing programmes, delete ones that are not on the official list. Record the official URL and the date you checked.
3. **Scholarships:** open the financial-aid or scholarships page. Replace secondary records with official ones (scheme name, who can apply, when, how). Do not store amounts unless they are dated and official.
4. **Deadlines:** on the official admissions page, record opening date, closing date, test date, and the notice URL. If none is posted, keep 'not announced' and note the date checked.
5. **Campuses:** for multi-campus universities, record which programmes run at which campus.
6. Update `data_status` in `daira_university_profiles.json` to `research_completed` only when programs, scholarships and deadlines are all official.

## Counts by priority

- HIGH: 4
- MEDIUM: 33
- LOW: 25

Priority rule (score): +2 if no program row has an official source; +1 if no scholarship row is official; +2 if a deadline is open or upcoming; +1 if any program row is flagged partial or unverified. HIGH = 4 or more, MEDIUM = 2 or 3, LOW = under 2.

## Checklist (HIGH first)

### HIGH

- [ ] **Allama Iqbal Open University** (daira_uni_053): programs 16 rows (0 official), scholarships 1 (0 official), deadline: applications_closed
  - PROGRAMS: all 16 rows secondary; open the official programme/prospectus page and replace
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - start here: https://www.aiou.edu.pk (admission forms and prospectuses); also fmbp.aiou.edu.pk (named by an aggregator)
- [ ] **Government College University Lahore** (daira_uni_027): programs 47 rows (0 official), scholarships 3 (0 official), deadline: not_announced
  - PROGRAMS: all 47 rows secondary; open the official programme/prospectus page and replace
  - SCHOLARSHIPS: 3 record(s), none official; open financial-aid page
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://www.gcuonline.pk (online admission portal named in official ads)
- [ ] **Institute of Space Technology** (daira_uni_022): programs 18 rows (0 official), scholarships 2 (0 official), deadline: expected_window
  - PROGRAMS: all 18 rows secondary; open the official programme/prospectus page and replace
  - SCHOLARSHIPS: 2 record(s), none official; open financial-aid page
  - start here: https://ist.edu.pk/admission ; https://eportal.ist.edu.pk ; https://www.ist.edu.pk/admission-foreign-applicants (foreign applicants; other scholarships not captured)
- [ ] **PMAS-Arid Agriculture University Rawalpindi** (daira_uni_040): programs 43 rows (0 official), scholarships 1 (0 official), deadline: applications_closed
  - PROGRAMS: all 43 rows secondary; open the official programme/prospectus page and replace
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - start here: https://admissions.uaar.edu.pk (portal named in ads); entry-test registration portal umsportal.uaar.edu.pk (secondary)

### MEDIUM

- [ ] **Air University** (daira_uni_023): programs 15 rows (0 official), scholarships 2 (2 official), deadline: not_announced
  - PROGRAMS: all 15 rows secondary; open the official programme/prospectus page and replace
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://portals.au.edu.pk/admissions (portal named in an ad) ; https://webdata.au.edu.pk/Pages/Admission/Scholarship.aspx
- [ ] **Bahria University** (daira_uni_024): programs 31 rows (31 official), scholarships 2 (1 official), deadline: announced_upcoming
  - start here: https://www.bahria.edu.pk/admissions ; https://archive.bahria.edu.pk/buic-h11/ (campus site menu lists undergraduate, graduate, fee structure); main-site program page not captured ; https://bahria.edu.pk/scholarships (named in an official Lahore campus ad)
- [ ] **COMSATS University Islamabad** (daira_uni_017): programs 45 rows (3 official), scholarships 1 (0 official), deadline: open_now
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - start here: http://admissions.comsats.edu.pk (portal named in ads) ; http://ww2.comsats.edu.pk/scholarships/ (named in an ad)
- [ ] **Dow University of Health Sciences** (daira_uni_003): programs 12 rows (9 official), scholarships 1 (1 official), deadline: open_now
  - PROGRAMS: 0 rows clean; 12 rows flagged partial/unverified; complete from official list
  - start here: https://www.duhs.edu.pk/admissions-and-programs
- [ ] **Fatima Jinnah Medical University** (daira_uni_008): programs 4 rows (2 official), scholarships 1 (0 official), deadline: not_announced
  - PROGRAMS: 3 rows clean; 1 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://admissions.fjmu.edu.pk/
- [ ] **Forman Christian College (A Chartered University)** (daira_uni_038): programs 13 rows (4 official), scholarships 1 (0 official), deadline: not_announced
  - PROGRAMS: 5 rows clean; 8 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://admissions.fccollege.edu.pk (named in a secondary guide); site www.fccollege.edu.pk
- [ ] **Ghulam Ishaq Khan Institute** (daira_uni_016): programs 13 rows (0 official), scholarships 2 (2 official), deadline: expected_window
  - PROGRAMS: all 13 rows secondary; open the official programme/prospectus page and replace
  - start here: https://giki.edu.pk/admissions/admissions-undergraduates/ ; https://giki.edu.pk/admissions/admissions-undergraduates/eligibility-criteria/ (eligibility); faculty pages on giki.edu.pk ; https://giki.edu.pk/admissions/admissions-undergraduates/scholarships-fa/
- [ ] **International Islamic University Islamabad** (daira_uni_046): programs 40 rows (36 official), scholarships 0 (0 official), deadline: not_announced
  - PROGRAMS: 36 rows clean; 4 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: none
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://admissions.iiu.edu.pk
- [ ] **Iqra University** (daira_uni_056): programs 7 rows (1 official), scholarships 1 (1 official), deadline: open_now
  - PROGRAMS: 0 rows clean; 7 rows flagged partial/unverified; complete from official list
  - DEADLINE (open_now): confirm date on official admissions page
  - start here: https://admissions.iqra.edu.pk
- [ ] **Karakoram International University** (daira_uni_043): programs 54 rows (48 official), scholarships 2 (0 official), deadline: expected_window
  - PROGRAMS: 48 rows clean; 6 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: 2 record(s), none official; open financial-aid page
  - start here: https://admissions.kiu.edu.pk
- [ ] **King Edward Medical University** (daira_uni_001): programs 5 rows (1 official), scholarships 2 (0 official), deadline: not_announced
  - PROGRAMS: 1 rows clean; 4 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: 2 record(s), none official; open financial-aid page
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://kemu.edu.pk/category/admissions/admission-notices/
- [ ] **Kinnaird College for Women University** (daira_uni_060): programs 5 rows (1 official), scholarships 1 (0 official), deadline: expected_window
  - PROGRAMS: 1 rows clean; 4 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - start here: https://admissions.kinnaird.edu.pk
- [ ] **Lahore College for Women University** (daira_uni_062): programs 11 rows (1 official), scholarships 1 (1 official), deadline: open_now
  - PROGRAMS: 1 rows clean; 10 rows flagged partial/unverified; complete from official list
  - start here: https://www.lcwu.edu.pk (online admissions; fee page lcwu.edu.pk/fee-structure.html named by an aggregator)
- [ ] **Lahore University of Management Sciences** (daira_uni_014): programs 21 rows (21 official), scholarships 4 (4 official), deadline: announced_upcoming
  - start here: https://admission.lums.edu.pk/undergraduate-programmes ; https://admission.lums.edu.pk/ (Programme Finder in site menu; exact URL not captured) ; https://financial-aid.lums.edu.pk/
- [ ] **Mehran University of Engineering and Technology** (daira_uni_050): programs 5 rows (0 official), scholarships 1 (1 official), deadline: expected_window
  - PROGRAMS: all 5 rows secondary; open the official programme/prospectus page and replace
  - start here: https://ugadmissions.muet.edu.pk
- [ ] **National Textile University** (daira_uni_042): programs 27 rows (17 official), scholarships 1 (0 official), deadline: not_announced
  - PROGRAMS: 17 rows clean; 10 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://entrytest.ntu.edu.pk (entry-test portal named by a secondary site); main site www.ntu.edu.pk
- [ ] **National University of Sciences & Technology** (daira_uni_013): programs 33 rows (31 official), scholarships 3 (1 official), deadline: open_now
  - PROGRAMS: 31 rows clean; 2 rows flagged partial/unverified; complete from official list
  - start here: https://ugadmissions.nust.edu.pk (application portal) ; https://nust.edu.pk/admissions/undergraduates/eligibility-criteria-for-ug-programmes/ (eligibility by programme) ; https://nust.edu.pk/admissions/scholarships
- [ ] **Nishtar Medical University** (daira_uni_007): programs 14 rows (3 official), scholarships 1 (0 official), deadline: not_announced
  - PROGRAMS: 6 rows clean; 8 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - DEADLINE: no next-intake notice found; re-check admissions page
- [ ] **Quaid-i-Azam University** (daira_uni_025): programs 6 rows (0 official), scholarships 2 (1 official), deadline: not_announced
  - PROGRAMS: all 6 rows secondary; open the official programme/prospectus page and replace
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://ugadmissions.qau.edu.pk/oas/app/signin.aspx ; 'Scholarships' link exists in the qau.edu.pk menu; direct URL not captured
- [ ] **SZABIST University** (daira_uni_049): programs 13 rows (1 official), scholarships 1 (0 official), deadline: expected_window
  - PROGRAMS: 0 rows clean; 13 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - start here: Campus admissions portals, e.g. admissions.szabist-isb.edu.pk (Islamabad); hyd.szabist.edu.pk/admission.html (Hyderabad)
- [ ] **Shifa Tameer-e-Millat University** (daira_uni_059): programs 11 rows (11 official), scholarships 1 (0 official), deadline: expected_window
  - PROGRAMS: 0 rows clean; 11 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - start here: https://stmu.edu.pk/admission-process/
- [ ] **Sukkur IBA University** (daira_uni_034): programs 14 rows (7 official), scholarships 3 (2 official), deadline: open_now
  - start here: https://iba-suk.edu.pk/admissions/announcements ; apply at https://applyadmission.iba-suk.edu.pk
- [ ] **The University of Lahore** (daira_uni_057): programs 18 rows (0 official), scholarships 1 (1 official), deadline: expected_window
  - PROGRAMS: all 18 rows secondary; open the official programme/prospectus page and replace
  - start here: https://uol.edu.pk/admissions/
- [ ] **University of Balochistan** (daira_uni_047): programs 25 rows (0 official), scholarships 1 (0 official), deadline: expected_window
  - PROGRAMS: all 25 rows secondary; open the official programme/prospectus page and replace
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - start here: https://cms.uob.edu.pk/ugso/admission.html
- [ ] **University of Central Punjab** (daira_uni_036): programs 22 rows (18 official), scholarships 1 (0 official), deadline: not_announced
  - PROGRAMS: 9 rows clean; 13 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://admissions.ucp.edu.pk (named by most secondary sources; one gives online-admissions.ucp.edu.pk)
- [ ] **University of Engineering & Technology Lahore** (daira_uni_019): programs 3 rows (0 official), scholarships 1 (1 official), deadline: not_announced
  - PROGRAMS: all 3 rows secondary; open the official programme/prospectus page and replace
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://admission.uet.edu.pk
- [ ] **University of Health Sciences Lahore** (daira_uni_002): programs 17 rows (6 official), scholarships 2 (0 official), deadline: applications_closed
  - PROGRAMS: 0 rows clean; 17 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: 2 record(s), none official; open financial-aid page
  - start here: https://www.uhs.edu.pk/downloads/AdmissionsMBBS&BDSPublicSector.pdf
- [ ] **University of Karachi** (daira_uni_028): programs 6 rows (0 official), scholarships 1 (1 official), deadline: applications_closed
  - PROGRAMS: all 6 rows secondary; open the official programme/prospectus page and replace
  - start here: https://www.uokadmission.edu.pk (portal named in the official ad text)
- [ ] **University of Peshawar** (daira_uni_029): programs 7 rows (0 official), scholarships 2 (1 official), deadline: not_announced
  - PROGRAMS: all 7 rows secondary; open the official programme/prospectus page and replace
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://www.uop.edu.pk/undergraduate-admissions
- [ ] **University of Sindh** (daira_uni_051): programs 6 rows (6 official), scholarships 0 (0 official), deadline: expected_window
  - PROGRAMS: 0 rows clean; 6 rows flagged partial/unverified; complete from official list
  - SCHOLARSHIPS: none
  - start here: https://admission.usindh.edu.pk
- [ ] **University of the Punjab** (daira_uni_026): programs 28 rows (0 official), scholarships 1 (1 official), deadline: not_announced
  - PROGRAMS: all 28 rows secondary; open the official programme/prospectus page and replace
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: http://admissiontest.pu.edu.pk (test registration, named on official notice); http://admissions.pu.edu.pk (undergraduate portal, named by a news site) ; 'Scholarships' link exists in the pu.edu.pk menu; direct URL not captured
- [ ] **Virtual University of Pakistan** (daira_uni_054): programs 16 rows (0 official), scholarships 1 (1 official), deadline: expected_window
  - PROGRAMS: all 16 rows secondary; open the official programme/prospectus page and replace
  - start here: https://www.vu.edu.pk/apply
- [ ] **Ziauddin University** (daira_uni_058): programs 8 rows (0 official), scholarships 1 (0 official), deadline: expected_window
  - PROGRAMS: all 8 rows secondary; open the official programme/prospectus page and replace
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - start here: https://admission.zu.edu.pk

### LOW

- [ ] **Aga Khan University** (daira_uni_004): programs 4 rows (3 official), scholarships 1 (1 official), deadline: not_announced
  - PROGRAMS: 2 rows clean; 2 rows flagged partial/unverified; complete from official list
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://aku.edu/admissions/mbbs/Pages/home.aspx ; www.aku.edu/admissions/fees-and-funding (path named on a secondary page; not opened)
- [ ] **Bahauddin Zakariya University** (daira_uni_030): programs 20 rows (11 official), scholarships 1 (1 official), deadline: expected_window
  - PROGRAMS: 0 rows clean; 20 rows flagged partial/unverified; complete from official list
  - start here: www.bzu.edu.pk (online admission portal named in official ads) ; Scholarships named in a BZU ad: HEC Need Based, British Council Scottish Scholarship Scheme, Confiz, BISP Undergraduate; plus tuition waivers (details not captured)
- [ ] **Balochistan University of Information Technology, Engineering and Management Sciences (BUITEMS)** (daira_uni_052): programs 15 rows (2 official), scholarships 2 (2 official), deadline: expected_window
  - PROGRAMS: 0 rows clean; 15 rows flagged partial/unverified; complete from official list
  - start here: https://www.buitms.edu.pk/admission
- [ ] **Bolan University of Medical & Health Sciences** (daira_uni_010): programs 11 rows (1 official), scholarships 3 (2 official), deadline: not_announced
  - DEADLINE: no next-intake notice found; re-check admissions page
- [ ] **Hamdard University** (daira_uni_055): programs 6 rows (2 official), scholarships 2 (1 official), deadline: expected_window
  - PROGRAMS: 5 rows clean; 1 rows flagged partial/unverified; complete from official list
  - start here: https://admission.hamdard.edu.pk
- [ ] **Information Technology University** (daira_uni_018): programs 8 rows (8 official), scholarships 3 (3 official), deadline: not_announced
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://admissions.itu.edu.pk/login (portal per official FAQ); also application.itu.edu.pk ; 'Scholarships' page referenced on https://itu.edu.pk/admissions/faqs/ (exact URL not captured)
- [ ] **Institute of Business Administration Karachi** (daira_uni_033): programs 9 rows (9 official), scholarships 3 (3 official), deadline: not_announced
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://iba.edu.pk (menu: Admissions > Undergraduate Programs, Admissions Schedule, Admissions Policy, Apply Online); exact page URLs not captured ; https://iba.edu.pk/scholarships.php
- [ ] **Khyber Medical University** (daira_uni_006): programs 25 rows (24 official), scholarships 3 (3 official), deadline: applications_closed_placement_upcoming
  - start here: https://cas.kmu.edu.pk ; https://bsadmissions.kmu.edu.pk/ (undergraduate BS programs); https://pgadmissions.kmu.edu.pk/programs.php (postgraduate)
- [ ] **Lahore School of Economics** (daira_uni_037): programs 14 rows (6 official), scholarships 3 (3 official), deadline: not_announced
  - PROGRAMS: 6 rows clean; 8 rows flagged partial/unverified; complete from official list
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://lahoreschoolofeconomics.edu.pk/getProgramsAdmission/1 ; account portal https://admissions.lahoreschool.edu.pk ; https://economics.lahoreschool.edu.pk/scholarships.php (Department of Economics page: need-based, major and minor merit scholarships)
- [ ] **Liaquat University of Medical & Health Sciences** (daira_uni_009): programs 9 rows (9 official), scholarships 1 (1 official), deadline: applications_closed
  - start here: https://www.lumhs.edu.pk/admissions/undergraduate_admission.php ; https://admission.lumhs.edu.pk/ (BS/allied); https://admission.lumhs.edu.pk/pg/ (postgraduate)
- [ ] **NED University of Engineering and Technology** (daira_uni_045): programs 29 rows (29 official), scholarships 1 (0 official), deadline: expected_window
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - start here: Admissions pages on neduet.edu.pk (URL not captured)
- [ ] **National College of Arts** (daira_uni_061): programs 11 rows (11 official), scholarships 0 (0 official), deadline: expected_window
  - SCHOLARSHIPS: none
  - start here: https://admission2026.nca.edu.pk (2026 admissions portal; confirm the portal for the next session)
- [ ] **National University of Computer & Emerging Sciences (FAST-NUCES)** (daira_uni_015): programs 12 rows (10 official), scholarships 1 (1 official), deadline: expected_window
  - PROGRAMS: 0 rows clean; 12 rows flagged partial/unverified; complete from official list
  - start here: https://admissions.nu.edu.pk (portal; named by secondary sources) ; Section 'Financial Assistance/Scholarships' in the prospectus above; stand-alone page not captured
- [ ] **National University of Medical Sciences** (daira_uni_012): programs 10 rows (10 official), scholarships 3 (1 official), deadline: not_announced
  - PROGRAMS: 9 rows clean; 1 rows flagged partial/unverified; complete from official list
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://numspak.edu.pk/news
- [ ] **National University of Modern Languages** (daira_uni_032): programs 16 rows (10 official), scholarships 2 (2 official), deadline: expected_window
  - start here: https://www.numl.edu.pk/admission (portal: onlineadmission.numl.edu.pk) ; https://numl.edu.pk/announcement/1462
- [ ] **Pakistan Institute of Engineering & Applied Sciences** (daira_uni_021): programs 6 rows (6 official), scholarships 3 (3 official), deadline: expected_window
  - start here: https://admissions.pieas.edu.pk/ (BS page: https://admissions.pieas.edu.pk/Admissions/BS.html) ; Financial support section of the BS leaflet above; ad states need-based support for 25% of students
- [ ] **Rawalpindi Medical University** (daira_uni_005): programs 7 rows (1 official), scholarships 1 (1 official), deadline: not_announced
  - PROGRAMS: 1 rows clean; 6 rows flagged partial/unverified; complete from official list
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://rmur.edu.pk/admission/ ; https://rmur.edu.pk/programs-courses/
- [ ] **Riphah International University** (daira_uni_048): programs 10 rows (3 official), scholarships 1 (1 official), deadline: expected_window
  - PROGRAMS: 0 rows clean; 10 rows flagged partial/unverified; complete from official list
  - start here: https://admissions.riphah.edu.pk
- [ ] **Shaheed Mohtarma Benazir Bhutto Medical University** (daira_uni_011): programs 5 rows (5 official), scholarships 1 (0 official), deadline: not_announced
  - SCHOLARSHIPS: 1 record(s), none official; open financial-aid page
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: admissions.smbbmu.edu.pk (named on a secondary page; not opened)
- [ ] **The Islamia University of Bahawalpur** (daira_uni_031): programs 4 rows (4 official), scholarships 1 (1 official), deadline: not_announced
  - PROGRAMS: 0 rows clean; 4 rows flagged partial/unverified; complete from official list
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://eportal.iub.edu.pk (named in official IUB press releases) ; https://iub.edu.pk/scholarships
- [ ] **University of Agriculture Faisalabad** (daira_uni_039): programs 10 rows (8 official), scholarships 2 (1 official), deadline: not_announced
  - PROGRAMS: 1 rows clean; 9 rows flagged partial/unverified; complete from official list
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://admissions.uaf.edu.pk (portal named in the official ad); main site www.uaf.edu.pk
- [ ] **University of Azad Jammu and Kashmir** (daira_uni_044): programs 15 rows (4 official), scholarships 1 (1 official), deadline: expected_window
  - PROGRAMS: 5 rows clean; 10 rows flagged partial/unverified; complete from official list
  - start here: https://admissions.ajku.edu.pk
- [ ] **University of Engineering & Technology Taxila** (daira_uni_020): programs 8 rows (6 official), scholarships 1 (1 official), deadline: not_announced
  - PROGRAMS: 6 rows clean; 2 rows flagged partial/unverified; complete from official list
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://admissions.uettaxila.edu.pk/ ; https://admissions.uettaxila.edu.pk/ProgramsOffered.php
- [ ] **University of Management and Technology** (daira_uni_035): programs 7 rows (6 official), scholarships 3 (2 official), deadline: not_announced
  - DEADLINE: no next-intake notice found; re-check admissions page
  - start here: https://admissions.umt.edu.pk/Admissions-Schedule.aspx (portal: https://onlineadmissions.umt.edu.pk) ; 'Scholarships (merit & need-based)' link on the admissions schedule page; direct URL not captured
- [ ] **University of Veterinary & Animal Sciences** (daira_uni_041): programs 10 rows (2 official), scholarships 1 (1 official), deadline: expected_window
  - PROGRAMS: 3 rows clean; 7 rows flagged partial/unverified; complete from official list
  - start here: https://www.uvas.edu.pk/Admissions/undergraduate/ ; https://www.uvas.edu.pk/Admissions/undergraduate/ (Admissions Guidelines and Eligibility Criteria linked there); DVM FAQ: https://www.uvas.edu.pk/Admissions/undergraduate/DVM/faq.htm ; Need-based and merit scholarships stated on the official DVM FAQ page; stand-alone page not captured

## Known conflicts to resolve first

- **Sukkur IBA:** deadline conflict (Foundation Semester 26 Nov 2026 vs STHP 29 Oct 2026). Check iba-suk.edu.pk/admissions/announcements.
- **UVAS:** confirm 'no entry test' on the current DVM admission page.
- **IST:** nine programmes not confirmed (CS, Physics, Maths, AI, Data Science, SE, Computer Engineering, Chemistry, Biotechnology).
- **FJMU:** confirm MBBS women-only is current and whether BDS is offered.
- **Campuses not on HEC's campus page:** PU Pothohar, IUB Liaquatpur, Sukkur IBA Mirpurkhas and Dadu, UAF Okara.
- **NTU:** BS IT, Textile Design, Interior Design, Visual Arts, Animation and Multimedia, BBA are not on the official homepage list.
- **COMSATS:** confirm current official name and campus programme lists.
- **UHS Phase-II (Fall 2026) and NUST Fall 2027 NET:** last dates not confirmed on official pages.
