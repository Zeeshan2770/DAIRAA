# DAIRA Phase 1: Research Notes (all four batches)

Updated 2026-11-05 (Batch 4, ICT directory and HEC checks added). Input: `daira_priority_universities_phase1.xlsx` (42 institutions) plus the Phase 1 brief.

## How to read the data

- Official-source URLs and contact details are recorded as found on the institution's own site (or HEC).
- Anything in a field ending `_unverified` came from news or aggregator sites. Confirm on the official site before publishing.
- "Not yet captured" means I did not find or open the exact page. It does not mean the page does not exist.
- Ownership (public/private) and city/province are still your sheet's values, not independently verified.

## Identity findings

1. PMAS-Arid Agriculture University and "Pir Mehr Ali Shah Arid Agriculture University" are the same institution (HEC lists it once). Keep one record.
2. Army Medical College is a constituent college of NUMS, not a separate university.
3. Dow Medical College is a constituent of Dow University of Health Sciences.
4. HEC's campus page still lists COMSATS under its older name (COMSATS Institute of Information Technology). Confirm current name.
5. "National University of Food and Agriculture" is in the original brief but not in your 42-row sheet. Not researched.
6. Several HEC-recognised campuses carry expiry dates (PMAS Attock to 30-06-2027, Sukkur IBA Khairpur to 30-06-2027, FAST Multan to 30-06-2028). Re-check before publishing.
7. Fatima Jinnah Medical University appears to be a women's institution (nursing/midwifery intake is female-only in notices). Confirm the MBBS/BDS gender policy on official sources before showing it to students.

## Structural finding for the DAIRA data model: admitting universities

Public medical and dental admissions in Pakistan are run by a provincial "admitting university", not by each college. This affects how you model admissions:

- Punjab: UHS Lahore (official UHS notice and prospectus; portals public-mbbs.uhs.edu.pk and public-bds.uhs.edu.pk). KEMU, RMU, NMU and FJMU appear to admit through UHS for MBBS/BDS (confirm per institution).
- Khyber Pakhtunkhwa: KMU (official portal cas.kmu.edu.pk).
- Sindh: a public MBBS prospectus is hosted at admissions.duhs.edu.pk (2023-24 edition seen). Confirm the current arrangement, including LUMHS and SMBBMU.
- Balochistan: BUMHS appears to run MDCAT and admission (secondary source; confirm).
- Armed forces colleges: NUMS entry test.
- Aga Khan University: its own test and interview (secondary sources; confirm on aku.edu).

Suggested field: `admitting_body` (already added to the JSON/CSV) plus a link to the admitting portal. Allied health (BS/DPT/Pharm-D/nursing) is usually handled by each university itself, which is why KMU, RMU, DUHS and LUMHS have separate BS portals.

## Current-cycle snapshot (as of 5 Nov 2026)

| Institution | What was found | Source type |
|---|---|---|
| KMU | Public MBBS/BDS form window 01-10-2026 to 21-10-2026 (closed); MBBS min 55% MDCAT, BDS 50%; KP/NMD domicile | Official (cas.kmu.edu.pk) |
| KMU | Placement rounds reported from 16 Nov 2026 | Secondary |
| UHS | 2026-27 public MBBS applications reported from 16 Oct 2026; BDS 15 Dec 2026 | Secondary |
| DUHS | 2026-27 notices reported; last-date reports conflict (16 vs 20 Nov 2026) | Secondary, conflicting |
| AKU | 2026 intake: applications 8 Mar to 13 May, test 5 Jul 2026; next cycle not found | Secondary |
| Others | No current-cycle undergraduate dates confirmed | n/a |

## Source directory (URLs seen in results; those marked "official" were found on the institution's or HEC's own domain)

| Institution | Purpose | URL |
|---|---|---|
| HEC | Recognised campuses (fetched) | https://www.hec.gov.pk/english/universities/Pages/DAIs/HEC-recognized-Campuses.aspx |
| HEC | Recognised universities (from your sheet; not opened) | https://www.hec.gov.pk/english/universities/Pages/recognised.aspx |
| HEC | BUMHS university-information page (official) | https://www.hec.gov.pk//english/universities/Pages/Balochistan/BUMHS.aspx |
| KEMU | Admission notices | https://kemu.edu.pk/category/admissions/admission-notices/ |
| UHS | Public MBBS/BDS prospectus 2025-26 | https://www.uhs.edu.pk/downloads/Prospectus25-26.pdf |
| UHS | Public MBBS/BDS admission notice | https://www.uhs.edu.pk/downloads/AdmissionsMBBS&BDSPublicSector.pdf |
| DUHS | Admissions and programs | https://www.duhs.edu.pk/admissions-and-programs |
| DUHS | Admissions portal (Sindh public MBBS prospectus 2023-24 hosted here) | https://admissions.duhs.edu.pk/doc/Final MBBS Prospectus 2023-24.pdf |
| AKU | MBBS admissions page | https://aku.edu/admissions/mbbs/Pages/home.aspx |
| RMU | Admission | https://rmur.edu.pk/admission/ |
| RMU | Programs and courses | https://rmur.edu.pk/programs-courses/ |
| RMU | Prospectus 2025-26 | https://rmur.edu.pk/wp-content/uploads/2025/12/RMU-Prospectus-2025-26.pdf |
| KMU | Public MBBS/BDS portal | https://cas.kmu.edu.pk |
| KMU | BS admissions | https://bsadmissions.kmu.edu.pk/ |
| KMU | Postgraduate programs | https://pgadmissions.kmu.edu.pk/programs.php |
| NMU | Contact page (address, phone) | https://nmu.edu.pk/bds |
| FJMU | Admissions portal | https://admissions.fjmu.edu.pk/ |
| LUMHS | Undergraduate admission | https://www.lumhs.edu.pk/admissions/undergraduate_admission.php |
| LUMHS | Admission portal / PG portal | https://admission.lumhs.edu.pk/ ; https://admission.lumhs.edu.pk/pg/ |
| LUMHS | Prospectus 2023-24 | https://lumhs.edu.pk/admissions/ug/Prospectus2023-24.pdf |
| SMBBMU | Announcements page | https://smbbmu.edu.pk/beta/announcements/all/13 |
| NUMS | News and admissions | https://numspak.edu.pk/news |

Fee and scholarship pages were NOT confirmed for most institutions. Only AKU's fee-structure PDF path and fees-and-funding path were seen (on a secondary page, not opened), and DUHS postgraduate fee PDFs were seen.

## Data collection status

All 12 medical/health institutions are **partially researched**. None is yet "research completed" because fee, scholarship, program-directory and HEC recognised-list checks are still open for each.

| Institution | Still open |
|---|---|
| KEMU | prospectus PDF, fee page, programs page, scholarships |
| UHS | current fee page, scholarships, HEC list check |
| DUHS | undergraduate fee page, scholarships, confirm admitting role |
| AKU | open and confirm fee PDF and funding page; next-cycle dates |
| RMU | fee page, scholarships |
| KMU | fee and scholarship pages, KMU-CAT official dates |
| NMU | admissions page URL, prospectus, fee, scholarships |
| FJMU | prospectus, fee, scholarships, gender policy |
| LUMHS | current prospectus, fee, scholarships |
| BUMHS | admissions page URL, prospectus, fee, scholarships |
| SMBBMU | admissions page (confirm), prospectus, fee, scholarships, constituent colleges |
| NUMS | fee/scholarship pages, entry-test dates, official HEC check |



## Not yet done

- HEC recognised-universities list not opened (only the campuses page).
- ICT Administration University Directory not opened.
- No program-level records yet (kept separate by design).

## Batch 2: Computing, Engineering & Technology (institutions 13-24)

All 12 are **partially researched**. Per-record detail is in the JSON/CSV. Source labelling in the data:
- `official_pages_seen`: pages found on the institution's own domain in search results.
- `url_confidence`: where a URL was only named inside an admission advertisement or a secondary page and I did not open it.
- `latest_cycle_unverified`: dates from news/aggregator sites.

### Findings that affect the data model

1. **Entry tests differ per institution** (new field `entry_test`): NUST NET; LUMS own test; FAST own NU test or SAT/NTS NAT; GIKI own test; COMSATS NTS NAT; ITU own test (or SAT/USAT/NTS/ECAT for some programmes); UET Lahore ECAT (UET Taxila also takes ECAT/TCAT); PIEAS own test; Air University own test or SAT; Bahria BUET. IST: unconfirmed. Keep test records separate from university records so students can filter by test.
2. **UET Lahore, UET Taxila and UET Peshawar are three separate universities**, not campuses. UET Lahore's HEC-recognised sub-campuses: Kala Shah Kaku, Faisalabad, Rachna College Gujranwala, Narowal.
3. **Multi-campus institutions** (FAST, COMSATS, Air, Bahria, NUST, IST) need a campus table. HEC campus data is already in `hec_recognised_campuses`. Air University Multan and IST's KICSIT Kahuta campus run their own sites.
4. **Fee figures conflict across sources** (FAST, ITU, GIKI, COMSATS). I recorded no fee amounts. Only official fee pages should feed DAIRA, and each fee needs a session year.
5. **Cycle timing:** nearly all Fall 2026 undergraduate windows are closed as of 5 Nov 2026. Open or upcoming items found: LUMS NOP (coaching application deadline 23 Feb 2027, official), GIKI graduate deadline 27 Nov 2026 (secondary), and a NUST Fall 2027 notice that appears to exist (dates not captured).
6. **ITU fee conflict:** the official FAQ states Rs 8,800 per credit hour for BS; a secondary page states Rs 5,000. The official page's date is unknown. Check ITU's current fee page.
7. **COMSATS and IST** have the thinnest official confirmation in this batch (URLs mostly from ads or secondary pages).

### Additional sources (official domain unless marked)

| Institution | Purpose | URL |
|---|---|---|
| LUMS | UG admissions | https://admission.lums.edu.pk/undergraduate-programmes |
| LUMS | Financial aid | https://financial-aid.lums.edu.pk/ |
| LUMS | National Outreach Programme | https://nop.lums.edu.pk/how-to-apply-nop |
| FAST-NUCES | Admissions FAQ | https://www.nu.edu.pk/Admissions/FAQ |
| FAST-NUCES | Prospectus front pages | https://www.nu.edu.pk/Admissions/ProspectusUpload/Front Pages.pdf |
| GIKI | UG admissions | https://giki.edu.pk/admissions/admissions-undergraduates/ |
| GIKI | Fees | https://giki.edu.pk/admissions/admissions-undergraduates/ugrad-fees-and-expenses/ |
| GIKI | Scholarships | https://giki.edu.pk/admissions/admissions-undergraduates/scholarships-fa/ |
| ITU | Admissions FAQ | https://itu.edu.pk/admissions/faqs/ |
| UET Lahore | FAQs | https://apply.uet.edu.pk/faqs |
| UET Lahore | Admission portal (named in official notice) | https://admission.uet.edu.pk |
| UET Taxila | Admissions FAQ | https://admissions.uettaxila.edu.pk/FAQS.php |
| UET Taxila | Programs offered | https://admissions.uettaxila.edu.pk/ProgramsOffered.php |
| PIEAS | BS information leaflet (2026) | https://admissions.pieas.edu.pk/Admissions/Contents/Information%20leaflet%20BS-Programs-Updated_02012026.pdf |
| PIEAS | BS fee structure 2024 | https://admissions.pieas.edu.pk/Admissions/Contents/BSFeeStructure2024.pdf |
| Air University | Admissions FAQ | https://au.edu.pk/Pages/Admission/FAQS.aspx |
| Air University | Scholarships | https://webdata.au.edu.pk/Pages/Admission/Scholarship.aspx |
| Bahria | Admissions | https://www.bahria.edu.pk/admissions |
| NUST | Portal and scholarship URLs named in ads (not opened) | https://ugadmissions.nust.edu.pk ; https://nust.edu.pk/admissions/scholarships |

### Still open for all 12

Official fee page with session year, scholarship page, program directory, HEC recognised-list check, and accreditation (PEC for engineering programmes) are not yet verified. IST and COMSATS also need their own-domain pages opened.

## Batch 3: General Sciences, Business & Social Sciences (institutions 25-38)

All 14 are **partially researched**. Evidence quality varies a lot, so check `url_confidence` and `official_pages_seen` per record.

**Strongest official evidence:** NUML (admission calendar, scholarships announcement and programme fee pages on its own domain), University of Peshawar (undergraduate admissions page and official Fall 2026 schedule), University of the Punjab (official admission-test notices), IBA Karachi (official FAQ and scholarships page), UMT (official admissions schedule page), Lahore School of Economics (admissions and scholarship pages), QAU (admissions portal link and contact details on its own site).

**Weakest (nearly all secondary or ad-reproduced):** UCP and FCC (no page on their own domains opened), plus BZU, GCU Lahore and University of Karachi (URLs only named inside official ads).

### Findings that affect the data model

1. **Open now:** Sukkur IBA's Foundation Semester 2027 notice (reported posted 1 Nov 2026, last date 26 Nov 2026) appears open. Confirm on iba-suk.edu.pk/admissions/announcements before showing students a deadline. Everything else in this batch has closed for Fall 2026.
2. **Test policy changes year to year.** QAU's own announcements list a waiver of the HEC USAT requirement for BS in the current cycle, while news pages still say USAT is mandatory. GCU Lahore's Fall 2026 ads say no test for most BS, but a Spring 2026 ad listed a 40% entrance test. Store test requirements per cycle, with a source and date.
3. **Admission modes differ inside one university:** University of Karachi runs open-merit morning BS (no test) alongside test-based admissions; PU requires its own test in seven stream categories (engineering also accepts ECAT/NUST); IBA accepts SAT/ACT/GRE/GMAT in place of its test.
4. **Education level varies:** FCC also runs Intermediate (F.Sc, F.A, ICS, I.Com). Tag education level per programme record.
5. **Session labels are unreliable:** University of Karachi's ad calls an Oct 2026 intake "Admissions 2027" while news calls it 2026. Store start term (e.g. Fall 2027) explicitly.
6. **Campus claims that HEC's campuses page does not back up (verify before showing):** PU "Pothohar Campus", IUB Liaquatpur, Sukkur IBA Mirpurkhas and Dadu. Also: BZU's Layyah campus is now an independent university per HEC.
7. **Similar names:** GCU Lahore is distinct from GC University Faisalabad; Kala Shah Kaku hosts both a GCU Lahore campus and a UET Lahore campus.
8. **Fees:** no fee amounts recorded. Several fee tables seen were undated or programme-specific (UMT, UoP, UoK). Only fees with a session year and programme should feed DAIRA.
9. **Sector (public/private)** is still your sheet's value for all 14. IBA Karachi should be confirmed as to sector and degree-awarding status.

### Additional sources (official domain unless marked)

| Institution | Purpose | URL |
|---|---|---|
| QAU | BS fee/dues notice and portal link | https://qau.edu.pk/bs/fee.php?list=1 |
| PU | Undergraduate admission test notice | https://pu.edu.pk/home/admission_notice/691 |
| PU | Test categories | https://pu.edu.pk/home/admission_notice/693 |
| UoP | Undergraduate admissions | https://www.uop.edu.pk/undergraduate-admissions |
| UoP | Fall 2026 BS schedule and fee schedule PDF (on demo.uop.edu.pk) | https://demo.uop.edu.pk/uploads/media/1786448828913-1ty9aa-bs-admission-Fee-ScheduleF26.pdf |
| IUB | Scholarships | https://iub.edu.pk/scholarships |
| NUML | Admission calendar | https://www.numl.edu.pk/admission |
| NUML | Fall 2026 scholarships announcement | https://numl.edu.pk/announcement/1462 |
| IBA Karachi | Admissions FAQ | https://iba.edu.pk/faqs.php |
| IBA Karachi | Financial assistance | https://iba.edu.pk/scholarships.php |
| Sukkur IBA | Admissions announcements | https://iba-suk.edu.pk/admissions/announcements?page=2 |
| UMT | Admissions schedule | https://admissions.umt.edu.pk/Admissions-Schedule.aspx |
| LSE | Admissions | https://lahoreschoolofeconomics.edu.pk/getProgramsAdmission/1 |
| LSE | UG scholarships | https://economics.lahoreschool.edu.pk/scholarships.php |
| GCU, BZU, UoK, UCP, FCC | Portals named in ads only (not opened) | gcuonline.pk; bzu.edu.pk; uokadmission.edu.pk; admissions.ucp.edu.pk; admissions.fccollege.edu.pk |

### Still open for all 14

Official fee page with session year, scholarship page (except IUB, IBA, LSE), programme directory, HEC recognised-list check, and relevant accreditation (e.g. NBEAC/NCEAC, AACSB for Sukkur IBA per a secondary source).

## Batch 4: Agriculture, Veterinary & Specialised (institutions 39-42)

All four are **partially researched**.

| Institution | Official-domain pages seen | Notes |
|---|---|---|
| UVAS | Yes (undergraduate admissions page, DVM FAQ, 2026 merit-list PDFs, fee-challan portal) | Best-evidenced of the four. Campuses (Lahore, Ravi Campus Pattoki, Jhang, Narowal) match the HEC campuses page. |
| UAF | Yes (three news items on web.uaf.edu.pk) | Entry test runs in rounds. A UAF document gives an Okara address that is not on the HEC campuses page: verify. |
| PMAS-AAUR | No (ads and news only) | Same institution as "Pir Mehr Ali Shah Arid Agriculture University". HEC lists the Attock campus; a news site also lists Khushab, which HEC does not. |
| NTU | No (ads and aggregators only) | HEC lists the Karachi campus. Entry test or NAT/HAT/ETC scores. |

Findings:
1. **UVAS entry policy conflict:** the official DVM FAQ says merit only, no test or interview, but a reader comment on a secondary page says MDCAT is needed for five-year programmes. The FAQ page is undated. Confirm before showing students.
2. **UAF fees reportedly rose by more than 50% for 2026-27** (news report). No fee amounts recorded; use only the official fee schedule with its session year.
3. **UAF also runs an Intermediate (Pre-Agriculture) community college**, so education level needs tagging, as with FCC.
4. UVAS's first merit-list notice gives Rs 87,360 as a non-boarder fee for DVM (Morning, Lahore Campus). It is stored as a scoped note, not a fee schedule.

## HEC recognition check (the "left things")

- **Official recognised-universities page** (https://www.hec.gov.pk/english/universities/Pages/DAIs/HEC-Recognized-Universities.aspx) could not be fetched in this session (client error). Search snippets of that official page showed **Air University, Bahria University, the Islamia University Bahawalpur and LUMHS**; those four are marked as seen in a snippet. The other 38 are marked "Not confirmed".
- **Soft evidence added** (`hec_other_listing_evidence`): 18 institutions are named as public-sector Pakistani universities on HEC scholarship-programme pages. This is not the recognition list and does not replace it.
- **HEC recognised campuses page** (fetched earlier) remains the source of campus lists.
- Practical step: whoever owns DAIRA's data should open the HEC recognised-universities page in a browser and tick off all 42 once. It lists provinces and sectors, and HEC says some programmes at recognised universities may be unapproved, so a programme-level check is also needed later.

## ICT Administration directory (checked)

Source: https://ictadministration.gov.pk/education-and-health/ (fetched). It lists nine of your institutions with address and phone, now in each record's `ict_directory`: Air University, Bahria University, COMSATS (under its older name "COMSATS Institute of Information Technology"), IST, NUML (Islamabad Campus), NUST, FAST-NUCES, PIEAS and QAU. NUMS is not on the directory. One difference: the directory gives IST's phone as (051) 9075100, while a secondary source gave +92-51-9075406; use the directory's number unless IST's own site says otherwise.

## Data collection status (all 42)

- **Partially researched: 42 of 42.**
- Research completed: none. Official information unavailable: none identified.
- **Weakest evidence (no own-domain page opened):** NUST, COMSATS, IST, BZU, GCU Lahore, University of Karachi, UCP, FCC, PMAS-AAUR, NTU, Aga Khan University's fee/funding pages.
- **Strongest evidence:** UHS, KMU, LUMS, GIKI, PIEAS, UET Taxila, Air University, NUML, University of Peshawar, UVAS, IBA Karachi, UMT, Lahore School of Economics.

## Still open for every institution

1. Official fee page with session year, per programme.
2. Official scholarship page.
3. Programme directory (kept as separate program-level records).
4. Open the HEC recognised-universities page and confirm all 42 (see above).
5. Professional accreditation (PMDC, PEC, PCP, NCEAC, NBEAC and similar) for each relevant degree.
6. Replace every `*_unverified` date and `secondary source` contact with the official-site version.
7. Verify the sector (public/private) column from your sheet.
8. Re-check campuses flagged in notes: PU Pothohar, IUB Liaquatpur, Sukkur IBA Mirpurkhas and Dadu, UAF Okara, PMAS Khushab.
9. Two items still time-sensitive as of 5 Nov 2026: Sukkur IBA Foundation Semester 2027 (reported last date 26 Nov 2026) and the LUMS National Outreach Programme (official coaching-application deadline 23 Feb 2027). KMU's public MBBS/BDS placement rounds from 16 Nov 2026 were reported by a secondary source.

## Deadlines track (priority; as of 5 Nov 2026)

New files: `daira_deadlines.csv` and `daira_deadlines.json` (one row per university, linked by `university_id`). Fees and HEC recognition are out of scope by instruction.

Status meanings: `open_now`, `announced_upcoming`, `applications_closed(_placement_upcoming)`, `expected_window` (no notice yet, but the usual window is known), `not_announced` (no notice found; this does NOT mean none exists).

| Status | Institutions |
|---|---|
| Open now | NUST (Fall 2027 NET Series-1, to 14 Nov 2026), COMSATS (international Spring 2027, to 15 Nov 2026), Sukkur IBA (Foundation Semester 2027, to 26 Nov 2026), DUHS (16 or 20 Nov, sources conflict), UHS (public MBBS from 16 Oct; BDS 15 Dec) |
| Announced, upcoming | LUMS (Fall 2027 criteria page live; NOP coaching deadline 23 Feb 2027), Bahria Health Sciences Campus Karachi (Spring 2027: apply by 10 Dec, test 14 Dec 2026) |
| Applications closed | KMU (form closed 21 Oct; placement from 16 Nov, secondary), University of Karachi (12-21 Oct) |
| Expected window | FAST (Fall 2027: applications about mid-May to early July), BZU (Spring: late Dec to mid Jan), NUML (Spring: Dec to Feb) |
| Not announced / not yet searched | the remaining 30; each row shows the last cycle's dates for reference |

Limits of this pass: only NUST, LUMS, FAST, COMSATS, Bahria (via a general sweep) and a general Spring/Fall 2027 sweep were searched individually for next-intake notices. Most dates come from news or aggregator sites. Confirm each on the official site before showing it to students.

## Programs and scholarships track (started 5 Nov 2026)

New files: `daira_programs.csv/json` (program-level records, linked by `university_id`) and `daira_scholarships.csv/json`. Fees and HEC recognition remain out of scope.

Done so far:
- **GIKI** and **PIEAS**: full undergraduate programme list and scholarship details. GIKI programmes come from GIKI's own ad plus secondary lists, so they are marked secondary; PIEAS comes from its official leaflets.
- **NUML**: scholarships only (official Fall 2026 announcement); programme list pending.

Findings students will care about:
1. **GIKI and PIEAS give no need-based aid at admission.** GIKI: no financial assistance in the first two semesters (apply from the second year). PIEAS: everyone pays the full fee first and applies for assistance during the first semester.
2. **PIEAS admits once a year, in Fall only** (no Spring intake for BS/MS; PhD year-round).
3. **PIEAS accepts pre-medical students** for BS Physics and BS Computer & Information Sciences (official leaflet, 2025 edition).

Pending: the other 40 institutions (about one search per university for programmes plus scholarships).

### Update: programs and scholarships, second group

Added: **UVAS, IBA Karachi, LUMS, Air University** (programs and scholarships). Done so far: GIKI, PIEAS, UVAS, IBA Karachi, LUMS, Air University; NUML scholarships only. Pending: the other 35.

Findings:
1. **When aid starts differs a lot.** Air University invites need-based grant applications at admission (fresh entrants, each Fall); GIKI and PIEAS give none until the second year or first semester. LUMS says admission is independent of ability to pay and covers need through waiver plus interest-free loan.
2. **UVAS entry test conflict mostly resolved:** official DVM FAQ and two secondary sources say no entry test (merit = SSC 30% + Intermediate Part-I 70%); only a reader comment claimed MDCAT. The profile now says "no entry test", with the comment flagged.
3. **IBA's NTHP** (fully funded talent hunt) goes through an orientation programme and the IBA Aptitude Test; amounts come from older or secondary sources.
4. **Program lists vary by page** (LUMS majors differ between its transfer and programme pages; Air University's list is from 2025 ads). Rows carry a status flag; verify on each official programme finder before display.

### Update: programs and scholarships, third group

Added: **UMT, Lahore School of Economics, UET Taxila, University of Peshawar**. Programs and scholarships are now done for GIKI, PIEAS, UVAS, IBA Karachi, LUMS, Air University, UMT, LSE, UET Taxila and UoP (NUML: scholarships only). Pending: the other 32.

Notes:
1. **Partial program lists:** UMT (only the School of Systems and Technology plus BBA), UET Taxila (official page list longer than captured), UoP (70+ programmes; 7 sample rows). Rows carry a status flag; none of these lists is complete.
2. **UMT** has detailed official scholarship policy pages (merit slabs, CGPA needed to keep awards, ILM need-based fund). Some slabs come from older policy years, so confirm the current slab before display.
3. **LSE** states a limited number of 50% need-based scholarships and TA-ships for students with CGPA 3.75 or above (official 2025-26 PDF).

### Update: programs and scholarships, medical group started

Added: **Aga Khan University, Khyber Medical University, Dow University of Health Sciences**. Programs and scholarships are now done for 13 of the 42 (GIKI, PIEAS, UVAS, IBA Karachi, LUMS, Air University, UMT, LSE, UET Taxila, UoP, AKU, KMU, DUHS), with NUML scholarships only. Pending: the other 29.

Notes:
1. **AKU** admission is needs-blind and financial aid is available only after an admission offer (official). Programs: MBBS, ASDH and BScN (plus Post-RN BScN on the nursing school's pages).
2. **KMU** is the allied-health powerhouse: about 24 BS/DPT programmes across Peshawar institutes and regional Institutes of Health Sciences, all through the mandatory KMU-CAT. KMU's scholarships were not captured; this is still open.
3. **DUHS** programs span MBBS/BDS, Pharm-D, DPT, nursing, public health, biotechnology and business-health programmes at IBHM; its Financial Aid Office page lists HEC need-based, Sindh HEC, PEF and Qarz-e-Hasna.
4. For all public medical universities, MBBS/BDS merit runs through the provincial admitting body (UHS, KMU, DUHS and others), so MBBS/BDS rows for KEMU, RMU, NMU, FJMU, LUMHS, BUMHS and SMBBMU still need verification individually.

### Update: programs, medical group continued (NUMS, UHS, KEMU)

Added programs for **NUMS** (10, official programmes page), **UHS** (6 official plus 11 of the Fall 2026 Phase-II allied programmes from a news report) and **KEMU** (MBBS plus partly unverified allied programmes). Scholarships for these three were not captured (UHS only showed a one-off flood-relief notice; NUMS scholarship claims were on low-quality pages, so I left them out). Programs are now covered for 16 of the 42; scholarships for 13.

Findings:
1. **KEMU's own admissions page confirms UHS is the admitting university** for MBBS and BDS in all Punjab public medical institutions (upgraded from "appears to" in earlier notes; profile updated).
2. **UHS Phase-II undergraduate admissions (18 BS/allied programmes, Fall 2026) were reported open from 2 Oct 2026**; the last date was not captured, so it is added to the deadlines file as open-but-undated.
3. **NUMS** runs MBBS, BDS, nursing (generic and Post-RN) and several BS programmes; NUMS MDCAT is mandatory for its constituent, affiliated and armed-forces-administered colleges.

### Update: programs and scholarships, engineering group (NUST, FAST)

Added **NUST** (15 programme rows, mostly from secondary pages because no nust.edu.pk page was opened) and **FAST-NUCES** (12 programmes, 10 named in the official prospectus text; per-campus availability not captured). Scholarships added for both. Programs are now covered for 18 of the 42, scholarships for 15.

Notes:
1. **NUST need-based aid is applied for at admission time** (per a NUST publication), like Air University and unlike GIKI/PIEAS. Merit assistance for enrolled students needs a 3.5/4.0 GPA each semester.
2. **NUST's list is partial**: reported as 40+ programmes across 22 schools and 6 campuses, with the same degree offered at several campuses. Use NUST's own programme page before showing campus-level availability.
3. **FAST** applicants pick one of three admission-test options (NU test, SAT or NTS NAT, per the official prospectus), and programmes vary by campus. The official scholarship section was not read; the list shown is from secondary sources.

### Update: COMSATS and UET Lahore

Added **COMSATS** (20 Islamabad-campus BS programmes from a Spring 2026 ad; other campuses offer subsets) and **UET Lahore** (3 sample programmes only; the official programme list was not captured). Scholarships added for both. Programs are now covered for 20 of the 42, scholarships for 17.

Notes:
1. COMSATS has no official page opened, so the programme list and the scholarship list are both secondary. Its list is a campus-by-campus mix, so show campus availability only after checking each campus site.
2. UET Lahore's official FAQ says merit = Intermediate Part-I marks + ECAT; its official scholarship pages (FA&CS) list the UET merit scholarship, alumni scholarships, HEC need-based, PEEF and Honhaar.
3. Still pending: ITU, QAU, PU, GCU Lahore, University of Karachi, BZU, IUB, NUML programmes, Sukkur IBA, UCP, FCC, UAF, PMAS-AAUR, NTU, IST, Bahria, and the six public medical universities RMU, NMU, FJMU, LUMHS, BUMHS, SMBBMU.

### Update: QAU and University of the Punjab

Added **QAU** (6 sample programme rows; official list not captured) and **PU** (28 sample BS rows from a 2024 merit list; official undergraduate programme list not captured). Scholarships added for both, from official pages. Programs are now covered for 22 of the 42, scholarships for 19.

Notes:
1. **QAU** has a strong official scholarship office (OSFA) with named schemes, official totals (Rs 208.4 million awarded 2019-22) and a contact email. The QAU Pakistan Bait-ul-Mal 2026 call closed on 24 Sep 2026 (secondary).
2. **PU** publishes an official scholarship catalogue with per-scheme pages (donor, number, per-student amount). PU's undergraduate programme list is large, so the 28 rows are samples from a 2024 merit list, not a full list.

### Update: ITU and GCU Lahore

Added **ITU** (8 BS programmes, mostly from ITU's own site menu) and **GCU Lahore** (9 sample rows from ads; GCU reports 70+ BS programmes). Scholarships added for both. Programs are now covered for 24 of the 42, scholarships for 21.

Notes:
1. **ITU** names the Chief Minister's HONHAAR Undergraduate Scholarship and 100 PEEF scholarships in its ads, and lists Ehsaas, merit, research-opportunity and employee scholarships on its site. Amounts are not captured.
2. **GCU Lahore** offers a 60% scholarship on selected BS programmes (Fall 2026) and a 100% waiver with hostel for top-three BISE position holders. Both come from ads and news, not an opened GCU page. The Phase-III window (to 2 Oct 2026) and the Endowment Fund window (1-15 Sep 2026) are closed.
3. Still pending: University of Karachi, BZU, IUB, NUML programmes, Sukkur IBA, IST, Bahria, UCP, FCC, UAF, PMAS-AAUR, NTU, and the six public medical universities RMU, NMU, FJMU, LUMHS, BUMHS, SMBBMU.

### Update: University of Karachi and Bahria

Added **University of Karachi** (6 rows: two admission streams plus Pharm-D, DPT, LLB, B.Ed; no department-level list) and **Bahria** (18 BS/BBA/BE rows by campus from a Fall 2026 ad). Scholarships added for both. Programs are now covered for 26 of the 42, scholarships for 23.

Notes:
1. **UoK** has two admission streams, open merit (100% Intermediate marks) and entry-test departments. Department-level programmes need the UoK prospectus (uokadmission.edu.pk), which I did not open. Its official SFAO page covers the HEC need-based programme (morning programmes only).
2. **Bahria** publishes an official scholarship policy (Advance Merit for board toppers, entrance-test toppers and Cambridge performers). Need-based schemes (FAS, Qarz-e-Hasna, HEC, Sindh Endowment, FEF) come from a guide page, not the policy page. Campus-specific programme availability is only partly captured.

### Update: Sukkur IBA

Added **Sukkur IBA** (7 main-campus programmes from its official admission-procedure PDF, plus Media and Communication and six sub-campus rows from a Fall 2025 ad). Scholarships: STHP, OGDCL National Talent Hunt (official OGDCL ad), and the university's up-to-70% aid statement. Programs are now covered for 27 of the 42, scholarships for 24.

Notes:
1. **Deadline conflict:** an STHP 2027 notice says apply before 29 Oct 2026 (past), while a separate Foundation Semester 2027 notice says 26 Nov 2026. These may be different routes. The deadlines file now carries both, so confirm on iba-suk.edu.pk before showing either.
2. The Mirpurkhas and Dadu sub-campuses appear in the ad but not on HEC's campus page (flag kept).
3. Sukkur IBA's talent-hunt schemes run through a six-month Foundation Semester with a 2.2 CGPA cutoff for the fully funded four-year degree.

### Update: IST and UAF

Added **IST** (9 core BS programmes plus 6 from a single source and 2 KICSIT rows, all secondary) and **UAF** (10 rows, several from UAF's own site and notices). Scholarships added for both. Programs are now covered for 29 of the 42, scholarships for 26.

Notes:
1. **IST** has no own-domain page opened; its admission rules differ by programme and year (engineering test vs no test for science programmes; merit formulas conflict across years). Scholarship details come from a 2017 IST document and a 2024 ad.
2. **UAF** official minimum marks (Aug 2025 notice): 50% for Food Science and Technology, BS Computer Science and BS IT, 45% for others. UAF reports 262 UG and PG programmes, so this list is partial. Its scholarship slabs come from a guide page; the official 2015-16 report figures are old.
3. Still pending: PMAS-AAUR, NTU, BZU, IUB, NUML programmes, UCP, FCC and the six public medical universities RMU, NMU, FJMU, LUMHS, BUMHS, SMBBMU.

### Update: PMAS-AAUR and NTU

Added **PMAS-AAUR** (24 rows including Attock sub-campus and a Khushab diploma) and **NTU** (18 rows including the Karachi sub-campus). Scholarships added for both. Programs are now covered for 31 of the 42, scholarships for 28. Both universities rely on secondary sources only.

Notes:
1. **PMAS Khushab** offers a Livestock Assistant Diploma (no entry test), not degrees. That likely explains why HEC's degree-campus page does not list Khushab. Tag diploma level separately.
2. **NTU** merit is reported as 70% Intermediate/A-level + 30% NTU entry test, and NTU's older prospectus names HEC need-based, university merit and industry scholarships. The 2026 guide lists additional schemes that need confirming on ntu.edu.pk.
3. Still pending: BZU, IUB, NUML programmes, UCP, FCC, and the six public medical universities RMU, NMU, FJMU, LUMHS, BUMHS, SMBBMU.

### Update: BZU, IUB, NUML, UCP, FCC, RMU, LUMHS

Added programs and scholarships for **BZU, IUB, NUML, UCP, FCC, RMU and LUMHS**. Programs are now covered for 38 of the 42, scholarships for 35. Pending: NMU, FJMU, BUMHS and SMBBMU.

Notes:
1. **BZU, IUB, NUML** have official own-domain program pages (BZU's undergraduate-programs list runs over 11 pages and only part of it was captured; NUML lists programmes per campus; IUB's Fall 2026 PDF names only four programmes in the captured part). Treat all three program lists as partial.
2. **UCP and FCC** rest on secondary sources only; I opened no ucp.edu.pk or fccollege.edu.pk page. FCC also runs Intermediate programmes, tagged as a separate education level.
3. **RMU** has an official scholarships page and PDF (FAMS awards, class-wise fee remission, Ehsaas with 92 recipients). **LUMHS** has an official HEC need-based circular; its BS 2026-27 applications closed 20 Oct and the test ran 24-26 Oct 2026 (official), now in the deadlines file.
4. **Admitting-body note:** RMU's public MBBS/BDS merit runs through UHS; LUMHS's through the Sindh public-sector process. Their MBBS rows say so.

### Update: last four public medical universities (NMU, FJMU, BUMHS, SMBBMU)

Programs are now covered for **42 of 42** universities (many partially) and scholarships for **35 of 42**. Universities with no scholarship record yet: King Edward Medical University, University of Health Sciences Lahore, Khyber Medical University, Nishtar Medical University, Bolan University of Medical & Health Sciences, Shaheed Mohtarma Benazir Bhutto Medical University, National University of Medical Sciences.

Notes:
1. **FJMU confirms women-only MBBS on its own site** ("the only medical university offering MBBS exclusively for women"). The profile note is updated. BDS offering needs checking (HEC lists an NOC for MBBS and BDS).
2. **NMU** published a Pharm-D (50 seats) and DPT (25 seats) notice for 2025-26 (applications closed 6 Jan 2026); the BS allied list is undated, so verify. NMU also runs a combined BS Human Nutrition and Dietetics with MNS University of Agriculture.
3. **BUMHS** is Balochistan's admitting medical university; BS Nursing runs through its NCAT test. **SMBBMU's** official admissions portal lists MBBS, BDS, Pharm-D, BSN and DPT, and a 2025-26 notice mentions reserved MBBS seats at SMBBMC Lyari, Karachi.
4. No undergraduate scholarship details were found for NMU, BUMHS or SMBBMU; KEMU, UHS and NUMS were also left without records earlier.

### Update: scholarships for KEMU, KMU and UHS

Scholarships are now recorded for **38 of 42** universities. Still without a scholarship record: Nishtar Medical University, Bolan University of Medical & Health Sciences, Shaheed Mohtarma Benazir Bhutto Medical University, National University of Medical Sciences.

Notes:
1. **KMU** has official pages: HEC need-based slots (14 reported), a financial-assistance PDF with merit awards for position holders (Rs 15,000 / 10,000 / 5,000, older amounts) and news of Ehsaas and Pak-USAID cheques. The 2025-26 HEC need-based deadline (2 Apr 2026) is from a secondary source.
2. **KEMU**: the 2026 HEC need-based call is from a news site reproducing the notice; the alumni (KEMCAANA) scholarship page was not read.
3. **UHS**: press reports on Ehsaas awards (Rs 43.10 million for 524 students, year unknown) and a 2026 Scotland-Pakistan BS notice. Only the 2026 notice names a current scheme, and its details were not captured.
4. HEC need-based awards cover full tuition and a Rs 6,000 stipend for 10 months (HEC FAQ); students apply through their university's financial aid office, never to HEC directly.

### Update: verification pass on weakest program lists (NUST, COMSATS, IST)

- **NUST now has an official program list** (text from the official 'List of UG programmes and institutions' page and the 2025 UG brochure, seen in search snippets; the pages themselves block automated fetching). 13 existing rows were upgraded to official, and 18 rows were added: AI, Data Science, Bioinformatics, Mass Communication, Psychology, Liberal Arts, International Relations (CIPS), LLB, Mathematics, Physics, Chemistry, Food Science, Agriculture, MBBS and Human Nutrition and Dietetics (NUST School of Health Sciences), BS English (Quetta), BS Industrial Design and Civil Engineering at Quetta/Risalpur. BE Computer Engineering at SEECS and BE Mechanical Engineering were not in the official snippets, so they stay secondary and flagged.
- **COMSATS**: no official page could be reached. Nine rows were added from the 2026 Islamabad admissions listing (B.Arch, B.Des, BFA, Computer Engineering, Business Analytics, Interior Design, Electronics, Biosciences, International Relations). Still secondary.
- **IST**: two secondary sources, including the 2024 ad, agree on six disciplines (Aerospace, Avionics, Electrical, Mechanical, Materials Science and Engineering, Space Science). BS Computer Science, Physics, Mathematics, AI, Data Science, Software Engineering, Computer Engineering, Chemistry and Biotechnology were not in that list and are now flagged "not confirmed, verify before display".
- **UCP, FCC, PMAS-AAUR and NTU** remain secondary-only; no official page could be reached in this pass.

### Update: closing the scholarship gaps (NUMS, NMU, BUMHS, SMBBMU)

Scholarship records now exist for **42 of 42** universities (missing: none).

- **NUMS** has an official HEC-NUMS Need-Based Scholarship page (Phase VI) for enrolled students; earlier Ehsaas and Phase IV details are from secondary sources. Army-ward fee concessions and merit awards are unverified.
- **BUMHS**: an official PMC letter confirms HEC scholarship seats for Balochistan and FATA students at Bolan Medical College (20 + 4 dental, 2021), and BEEF's own page lists partially funded scholarships for MBBS/BDS/DPT/BS in Balochistan institutions.
- **NMU and SMBBMU**: the only lead is a press list naming them as participating in the Ehsaas Undergraduate Scholarship (2019-20 era). No institution-specific notice, slabs or contacts were found, so these two records are low confidence.

### Update: verification pass on NTU and PMAS-AAUR (UCP and FCC not completed)

- **NTU** now has official confirmation from its own homepage (ntu.edu.pk) and Karachi page: 14 programme rows confirmed or added, including BS Technical Textiles, Garment Engineering Technology, Industrial Engineering Technology, AI, Chemistry, English, and Textile Management and Marketing. Rows not on the official homepage list (BS IT, Textile Design, Interior Design, Visual Arts, Animation and Multimedia, BBA) are flagged "verify before display" (a secondary guide still lists several of them). At Karachi, official page confirms Textile Engineering, Fashion Design and Textile Management and Marketing; CS and Computer Engineering Technology at Karachi are secondary only.
- **PMAS-AAUR**: official 'About' page confirms the faculty and institute structure; 15 more programme rows were added from guides (AI, Data Science, Biochemistry, MLT, Forestry, Soil and Water Conservation, Poultry Science, Animal Sciences, DVM, Sociology, Psychology, Geoinformatics, Business Analytics, FinTech, Computational Biology). Still secondary: no official programme list reached.
- **UCP and FCC** were not re-searched in this pass and remain secondary-only.

### Final status (5 Nov 2026)

New: `daira_final_status.csv` (one row per university with an evidence level) and updated `daira_verification_checklist.*`.

- Universities with records in all three tracks (programs, scholarships, deadlines): **42 of 42**.
- Program records: **567** (258 from an official source, the rest secondary or flagged partial).
- Scholarship records: **77** (49 from an official source).
- Evidence levels: some official source for programs or scholarships: 16; programs+scholarships+deadline all have an official source: 12; programs and scholarships have official sources; deadline not official: 10; secondary sources only: 4.
- UCP: 18 programme rows now confirmed on official ucp.edu.pk pages; FCC: 4 rows confirmed from the official 2023-24 catalog (27 majors total, so list partial).
- No university is marked `research_completed`: every one still has at least one partial list, secondary-only item or unconfirmed date, and several official sites block automated access.

## Batch 5: expanding beyond the original 42 (started)

Added four universities: **Karakoram International University** (Gilgit-Baltistan), **University of Azad Jammu and Kashmir**, **NED University of Engineering and Technology** (Karachi) and **International Islamic University Islamabad**. IDs continue from daira_uni_043. Each has a master/profile record, programs, a deadline row, and scholarships where found (none found yet for IIUI).

Notes:
1. **Regional coverage**: Gilgit-Baltistan (KIU) and Azad Jammu and Kashmir (UAJK) now have an entry each. Balochistan is still represented only by BUMHS among general-purpose gaps (University of Balochistan and BUITEMS are next).
2. **KIU** has an official admissions portal with a Fall 2026 announcement and its own scholarships portal (HEC need-based 2025-26, closed 30 Apr 2026). Its program list comes from Wikipedia citing KIU, so it is flagged.
3. **UAJK** official Fall 2024 notice names HEC need-based, HBL Foundation, PEEF and Islamic Relief scholarships and the UGAT/SEET entry tests. Fall 2026 applications closed 31 Aug 2026.
4. **NED**: official admissions schedule PDF (neduet.edu.pk). The 2026 cycle ran 30 Mar-29 May (Phase I) and 17 Jun-3 Jul (Phase II). Scholarship claim (20% to 100%, Rs 233 million) is from a 2024 news report.
5. **IIUI**: Fall 2026 closed 7 Aug 2026; no scholarship details found yet.

### Batch 5 (continued): University of Balochistan and Riphah

Added **University of Balochistan** (daira_uni_047) and **Riphah International University** (daira_uni_048). Total universities in the files: 48.

- **University of Balochistan:** deadline pattern and scholarship leads (HEC need-based, BEEF) found; **no programme list captured yet**, so it has no programme rows and ranks high in the checklist. Fall 2026 main-campus last date was 20 Jul 2026; a Spring notice is expected around Dec 2026 to Jan 2027.
- **Riphah:** official scholarships page names Talent, Talent Hunt (top five board positions), Ta'meer, Salam, Musabiqat, Mumtaz, Usra Assistantship and need-based aid. Two intakes a year (Fall and Spring). Programme rows are a sample; the official all-undergraduate-programmes page was not opened.

### Final status after Batch 5 (5 Nov 2026)

- Universities in the files: **48** (42 original + 6 added).
- Program records: **630** (265 from an official source).
- Scholarship records: **83** (51 from an official source).
- Evidence levels: some official source for programs or scholarships: 16; programs+scholarships+deadline all have an official source: 13; programs and scholarships have official sources; deadline not official: 11; secondary sources only: 8.
- University of Balochistan has no programme rows yet. No university is marked `research_completed`.

### Batch 5 (continued): SZABIST, MUET, University of Sindh

Added **SZABIST** (daira_uni_049), **Mehran University of Engineering and Technology** (daira_uni_050) and **University of Sindh** (daira_uni_051). Total: 51 universities.

- **SZABIST:** 13 programme rows from ads (campus availability varies); scholarship list (merit for top three, need-based, Pak-USAID, SEEF, BEEF, KP endowment, Sindh Police Shaheed, Orange Tree, sibling discount) is from ads. Fall is the main intake; Spring is limited, and the official Hyderabad site shows Spring 2027.
- **MUET:** 5 BE programmes (partial); the 2026-27 cycle closed 5 May 2026, so the next cycle should open around April 2027. Only an old (2015-16) scholarship lead was found.
- **University of Sindh:** the official 'Admissions 2027' PDF gives the whole schedule (registration 10 Aug-11 Sep 2026, pre-entry tests 4 and 11 Oct 2026, mandatory 40% minimum, Rs 3,000 processing fee). Its programme list (nearly 70) is only sampled; no scholarship details found.
- Still not covered from the earlier wish-list: BUITEMS, Hamdard, Iqra, University of Lahore, Ziauddin, Shifa Tameer-e-Millat, Kinnaird, National College of Arts, AIOU, Virtual University.

### Final status after SZABIST, MUET and University of Sindh (5 Nov 2026)

- Universities: **51** (42 original + 9 added). Program records: **654**. Scholarship records: **85**.
- Evidence levels: some official source for programs or scholarships: 19; programs+scholarships+deadline all have an official source: 13; programs and scholarships have official sources; deadline not official: 11; secondary sources only: 8.
- Universities with no scholarship record: International Islamic University Islamabad, University of Sindh. Universities with no program rows: University of Balochistan.

### Batch 5 (continued): BUITEMS and AIOU

Added **BUITEMS** (daira_uni_052) and **Allama Iqbal Open University** (daira_uni_053). Total: 53 universities, 674 program records, 88 scholarship records. Evidence levels: some official source for programs or scholarships: 19; programs+scholarships+deadline all have an official source: 14; programs and scholarships have official sources; deadline not official: 11; secondary sources only: 9.

- **BUITEMS:** official site shows Fall 2026 admission list, fee deadline 20 Oct 2026 and orientation 8 Oct 2026; Fall 2026 forms closed 24 Jul 2026. The Fall 2026 ad gives 50% four-year tuition scholarships to 20 students per programme in Mining, Geological and Textile Engineering, Mathematics, Physics, Chemistry, Fine Arts and Health and Physical Education. Also BEEF, PEF, Orange Tree and merit schemes; sub-campuses at Muslim Bagh and Zhob.
- **AIOU:** distance-learning university with Spring (admissions about Jan-Apr) and Autumn (about Aug-Sep) cycles; levels run from Matric to PhD, so the Matric/Intermediate row is tagged `pre-university`. Only a financial-assistance lead was found, no scheme details.

### Batch 5 (continued): Virtual University, Hamdard, Iqra, University of Lahore

Added **Virtual University of Pakistan** (daira_uni_054), **Hamdard University** (055), **Iqra University** (056) and **The University of Lahore** (057). Total: 57 universities, 721 program records, 93 scholarship records. Evidence levels: some official source for programs or scholarships: 21; programs+scholarships+deadline all have an official source: 15; programs and scholarships have official sources; deadline not official: 12; secondary sources only: 9.

- **VU:** fully online, Spring (opens about early January) and Fall (Fall 2026 opened 6 Jul, last date 15 Sep 2026) intakes. Scholarship totals conflict between two Spring 2026 ads (Rs 65 million vs Rs 85 million a year).
- **Hamdard:** official Islamabad and law faculty pages show Spring and Fall intakes, a 60% Pre-Medical rule for a 5-year medical programme and a 60% law interview score. BEMS offers merit scholarships up to 100% tuition per an aggregator.
- **Iqra:** official scholarships page seen in a snippet; an Iqra Fall 2026 ad was posted 9 Oct 2026 with no stated last date, so it is marked open and undated.
- **UoL:** up to 100% merit scholarships advertised; Spring 2026 last date reported as both 3 Jan and 23 Feb 2026, so treat the dates as unconfirmed.
- All four are private or online universities with mostly secondary evidence; none is `research_completed`.

### Batch 5 (continued): Ziauddin, Shifa Tameer-e-Millat, Kinnaird

Added **Ziauddin University** (daira_uni_058), **Shifa Tameer-e-Millat University** (059) and **Kinnaird College for Women University** (060). Total: 60 universities, 745 program records, 96 scholarship records. Evidence levels: some official source for programs or scholarships: 23; programs+scholarships+deadline all have an official source: 15; programs and scholarships have official sources; deadline not official: 12; secondary sources only: 10.

- **Ziauddin:** MBBS/BDS 2026-27 last date 7 Aug 2026 (test 9 Aug); an official Sindh Health Department notice for 2025-26 shows private Sindh MBBS/BDS colleges (including Ziauddin) applying via admissions.smbbmu.edu.pk, so SMBBMU's admitting-body note was strengthened.
- **STMU:** its official contact page lists a separate admissions desk (phone and email) for each college and programme: MBBS, BDS, Pharm-D, DPT/SLP/Audiology, Medical Technology, Nursing, BSCS, BBA/BS Management and Clinical Psychology. Scholarship details are secondary only.
- **Kinnaird:** women only; admits Intermediate students once a year (official), plus BS, MPhil and PhD with a Spring intake; Spring 2027 notices likely around Nov-Dec 2026. Programme rows are a sample.
- Still to add from the wish list: National College of Arts, University of Balochistan's programme list, Lahore College for Women University.

### Batch 5 (continued): National College of Arts and Lahore College for Women University

Added **National College of Arts** (daira_uni_061) and **Lahore College for Women University** (062). Total: 62 universities, 767 program records, 97 scholarship records. Evidence levels: some official source for programs or scholarships: 23; programs+scholarships+deadline all have an official source: 16; programs and scholarships have official sources; deadline not official: 12; secondary sources only: 11.

- **NCA:** art, design and architecture programmes (B.Arch, B.Des in visual communication, textile, ceramic and product design, BFA, multimedia, fashion, music, film/TV, cultural studies) at Lahore and Rawalpindi; session 2026 applications ran past the first deadline (15 Jun 2026) through repeated extensions. No scholarship details found.
- **LCWU:** women only; official ad text says 100% free education for board position holders; a Fall 2026 Phase II undergraduate window opened 7 Sep 2026 with no stated last date, so it is marked open and undated. An Intermediate college runs alongside.
- Universities with no scholarship record: International Islamic University Islamabad, University of Sindh, National College of Arts. Universities with no program rows: University of Balochistan.

### University of Balochistan programmes added

Added 25 programme rows for the University of Balochistan (Fall 2026 ad reproduced by an aggregator plus an aggregator summary): physics, chemistry, mathematics, statistics, computer science, IT, geology, environmental sciences, geography, BBA, economics, commerce, library science, biochemistry, botany, microbiology, zoology, biotechnology, nutrition, English linguistics, Pharm-D, DPT, and Mastung sub-campus rows. The list is partial (the university reports many more departments). Totals: 62 universities, 792 programme records, 97 scholarship records. Evidence levels: some official source for programs or scholarships: 23; programs+scholarships+deadline all have an official source: 16; programs and scholarships have official sources; deadline not official: 12; secondary sources only: 11.
Universities still without a scholarship record: International Islamic University Islamabad, University of Sindh, National College of Arts.

## Narrowing the weakest records (round 1)

**Date note:** the working date is 12 Nov 2026. Earlier notes and the column name `status_as_of_2026_11_05` reflect data collected from 5 Nov onward; statuses may have moved since, so file `as_of` fields now read '2026-11-12 (items collected 5-12 Nov 2026)'. Re-check anything marked open or closing around mid-November (NUST Series-1 14 Nov, COMSATS international 15 Nov, DUHS 16/20 Nov, Sukkur IBA 26 Nov, COMSATS Islamabad 16 Nov or 8 Dec).

- **NED:** all 10 program rows upgraded to official (2025 admission notice and scheme of studies) and 19 added (BE Computer Systems, Electronic, Software, Food, Materials, Metallurgical, Mechanical, Mechanical-Automotive, Petroleum, Textile; BS CS with four specialisations, Economics and Finance, Computational Finance, Development Studies, English Linguistics, Chemistry, Management Sciences, Physics, Textile Sciences). NED reports 35 undergraduate programmes (official annual report). 'Urban and Regional Planning' was not in the official list; the official name is Civil (Specialization in Urban).
- **IIUI:** official programme page, faculty page and Fall 2026 test schedule give 29 new rows and confirm tests on 10-13 Aug 2026; some programmes are male-only or female-only.
- **Bahria:** official AdmissionRoadmap/AcademicRoadmap pages confirm 18 rows and add 13 (Robotics and Intelligent Systems, Business Analytics, Maritime Business and Management, IR, English, Mathematics, Social Sciences, Geosciences, Media Studies, Islamic Studies, BS BIT, DPT, Nursing). Programs not matched on official pages are flagged.
- **COMSATS:** Spring 2027 admissions across seven campuses were announced on 10 Nov 2026 (press report); Islamabad last date is 16 Nov or 8 Dec 2026 (conflict); the official Virtual Campus site names three new online BS programmes for Spring 2027 subject to an HEC NOC.
- Evidence levels now: some official source for programs or scholarships: 25; programs+scholarships+deadline all have an official source: 17; programs and scholarships have official sources; deadline not official: 12; secondary sources only: 8.
- Still weak: AIOU, GCU Lahore, IST, KIU, NCA, PMAS-AAUR, UHS.

## Narrowing the weakest records (round 2): UHS, GCU Lahore and a name-change alert

**Name-change alert (important for the site):** a Punjab Higher Education Department notification dated 23 Oct 2026 (Public Sector Universities (Amendment) Act 2026) renames six institutions: Government College University Lahore becomes **Government College Lahore**; Lahore College for Women University becomes **Lahore College for Women**; and Government College Faisalabad, Government College for Women Faisalabad, Government College for Women Sialkot and Government Sadiq College Bahawalpur take their college names. Press (Tribune, ProPakistani, EduVision, Pakistan Observer) says charters, degree-awarding functions and existing degrees are unaffected. Profiles for GCU Lahore and LCWU now carry `former_name`, `current_name_per_notification` and `name_change_note`; `name` is unchanged so IDs stay stable. A separate Nov 2026 press item says Punjab decided in principle to restore historic names for several more Lahore institutions (King Edward Medical College, Forman Christian College, Kinnaird College); those three are NOT in the six-institution notification, so they carry an unconfirmed note only.

- **UHS:** Phase II Fall 2026 (18 BS programmes) closed 14 Oct 2026, UGAT 18 Oct, first merit list 27 Oct, classes 2 Nov; selection lists posted 4 Nov with joining by 6 Nov. The deadline row now says applications closed. UHS board decision (press): BS admissions in 2027 will follow MDCAT, with at least 50% MDCAT exempting candidates from the separate test. Spring 2026 cycle (Jinnah Campus) closed 8 Apr 2026, so expect a Spring 2027 cycle around March-April 2027. Official UHS public-notices page confirms the Phase II lists.
- **GCU Lahore:** 38 more BS and other programme rows added from 2025 ads and a profile site (GCU reports 88 degree programmes, 36 bachelors); all secondary, flagged "verify current".
- Still weak: AIOU, IST, KIU, NCA and PMAS-AAUR.

## Narrowing the weakest records (round 3): KIU, IST, AIOU

- **KIU:** the official degree list on admissions.kiu.edu.pk gave about 52 BS programmes. 11 existing rows were upgraded to official, 36 added (e.g. AI, Data Science, Geography, Forestry, Disaster Management, Rural Development, Project Management, Medical Physics, KIU-China programmes), and rows not on the official list (BS Earthquake Engineering, BCA, BBA) are flagged. KIU's Skardu campus is now the separate University of Baltistan (uobs.edu.pk), a possible future addition.
- **IST:** its official admissions page says BS admissions are announced once a year, in March/April, via ist.edu.pk or eportal.ist.edu.pk, and the automated system allows no late fee. This contradicts an earlier secondary note of a 30 Jun 2026 Fall 2026 last date, so the deadline row now follows the official statement (next announcement expected March-April 2027). Computer Science, Physics and Mathematics keep a "conflicting sources" flag (older lists and an IST summary mention computing and applied sciences; the 2024 ad did not).
- **AIOU:** Autumn 2026 closed 5-6 Oct 2026 after extensions from 10 Aug (press); 11 BS programmes added from an APP report (Arabic, Islamic Studies, Accounting and Finance, English, Gender and Women Studies, History, IR, Pakistan Studies, Urdu, Economics, Computer Science with AI and Data Science specialisations). Next: Spring 2027, expected from about January.
- Still weak: NCA, PMAS-AAUR.

## Narrowing the weakest records (round 4): NCA and PMAS-AAUR

- **NCA:** 11 programme rows upgraded to official (official programmes page and undergraduate prospectus: Fine Arts, Visual Communication, Textile, Fashion, Product and Ceramic Design, Multimedia Art, Architecture, Film and Television, Music, Cultural Studies). The homepage now headlines 'Academic Session 2027 (open merit)'; this appears to be the same intake as the 'admission2026' portal, so naming needs confirming.
- **PMAS-AAUR:** the official uaar.edu.pk banner gives last date 23 Oct 2026 and entry test 25 Oct 2026 (closed); the deadline row now follows it. Four programme rows added from an older profile (Anthropology, Soil Science, B.Ed Education, Business Administration). Programme list still mostly secondary (44+ BS programmes reported).
- Evidence levels now: some official source for programs or scholarships: 27; programs+scholarships+deadline all have an official source: 17; programs and scholarships have official sources; deadline not official: 12; secondary sources only: 6.
