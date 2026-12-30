# Arun Kumar Hindustan Times Archive — Forensic Quality, Authorship, Reading-Format & Provenance Audit

**Audit Date:** 2026-12-30  
**Repository:** `c:\Users\Mayank Shekhar\Documents\Website_repos\Arun_Kumar`  
**Commit Audited:** `2c5645c` (`Checkpoint note: document X Search empty-results cooldown at Aug 24, 2019 (1250 live)`)  
**Live Site:** `https://ak-89y.pages.dev/`  
**Mode:** Strictly read-only (no repo files edited, no records deleted, no commits pushed, zero requests made to X/Twitter, `crawler/.env` never accessed).

**Corpus Snapshot:**
- **Total articles:** `1,250` (`568` print broadsheet + `682` HT digital; `0` Author's Blog)
- **Date range (stored `published_at`):** `2007-01-25` to `2026-12-30` (plus 1 early-1990s archival throwback mis-dated `2019-10-01`)
- **Packages by wave:** Pre-existing HT (`284`), Pre-existing Print (`92`, including the 2 Dec 28–30 daily sync print records), Wave 1 (`232` total / `160` print), Wave 2 (`135` / `100` print), Wave 3 (`94` / `54` print), Wave 4 (`92` / `58` print), Wave 5 (`53` / `28` print), Wave 6 (`40` / `7` print), Wave 7 (`29` / `12` print), Wave 8 (`36` / `6` print), Wave 9 (`128` / `38` print), Wave 10 (`34` / `13` print).
- **Clipping files on disk:** `569` files under `site/public/documents/clippings/` (`568` unique active references + `1` orphaned WebP file misnamed `.jpg`).
- **Automated validation (`node site/scripts/validate-site.js`):** `[PASS]` — `1250/1250` SHA-256 verified, `569/569` assets verified, `0` warnings. *(Note: `validate-site.js` misses several systemic defects documented below.)*
- **Live HTTP verification:** `100/100` sampled URLs returned HTTP `200`; live `/search-index.json` returned HTTP `200` (`1,066,249` bytes, `1,250` items: `568` `print_exclusive`, `682` `ht_dispatch`).

---

## 1. Executive Summary

| Audit Category | Status | Critical / High | Medium / Low | Summary Finding |
| :--- | :---: | :---: | :---: | :--- |
| **1. Print Broadsheet Authenticity & Assets** | **WARN / FAIL** | **12** uncropped multi-story / wrong-author / ad-bleed scans + **2** severely cut-off/tiny scans + **1** orphaned `.webp`-as-`.jpg` | **11** print scans with X/mobile overlays, clipped edges, or rotated layouts; `134` scans `<500 px` wide (`37` `<300 px`) | Every visually inspected print clipping is a genuine *Hindustan Times* broadsheet (no memos/circulars/other newspapers found among inspected items), **but** multiple scans include adjacent other-author stories, house ads, mobile status bars, or severe edge cropping. |
| **2. Authorship & Byline Disambiguation** | **FAIL** | **3** confirmed non-Arun Kumar HT digital articles (`Prashasti Singh`, `Subhash Pathak`, and Yale homonym `7b89d01f84307cbf`) | **26** byline formatting variants (duplicated names, editor suffixes, inconsistent `&` / `and` / `,` / `/`, `Ray` vs `Roy` typo) | Automated bio-footer masking caught **1** hidden homonym whose only Bihar keyword was HT's scraped author bio. Two other HT articles explicitly credit non-Arun journalists. |
| **3. Deduplication & Uniqueness** | **FAIL** | **1** exact HT duplicate pair + **1** 5-year throwback duplicate + **20** shared `canonical_url` groups (multi-part) + **1** duplicate print title | **13** high-overlap cross-format pairs (`b_jacc ≥ 0.70`) & **10** same-format HT pairs (`b_jacc ≥ 0.70`) within `±10` days | Most high-overlap cross-format pairs are expected print-vs-digital editions of the same report, but at least **3** pairs are true duplicates (`5a72c64cc2fe7388` / `891b1d57c1338fb7`, `x_2132737917298803015` / `101639552400335`, `x_2044609659672392147-p1`/`-p2` title collision). |
| **4. Reading Format, Body & OCR Quality** | **FAIL** | **3** stub bodies (`<80` words, incl. **1** HT article with **0 words** of reporting) + **649** HT digital bio-footer leaks + **4** print `sw < 0.25` + **8** multi-story/ad OCR corruptions + **2** historical throwback date mismatches | **58** headline flags, **257** on-disk `# H1` HT suffixes, **127** duplicated `PATNA:` leads, **32** print OCR garble-rate `>0.03`, **12** `<a ...` OCR artifacts, **87** wall-of-text/huge paras, **13** placeholder + **6** broken summaries, **3** zero-width spaces, **2** HT `"Click here..."` boilerplate lines, **42** uppercase `PATNA` datelines | `524/568` (`92.3%`) print records still rely on Tesseract OCR; even recent daily sync `x_2138094128936456572` (Dec 30, 2026) has interleaved multi-column OCR garble. **649/682** HT digital articles append Arun Kumar's HT bio inside the article body. |
| **5. Provenance & Cryptographic Integrity** | **WARN / FAIL** | **1** mislabeled HT `has_pdf_scan: true` pointing to a Hindi JD(U) office-order `.jpg` + **284** pre-existing HT records missing `is_print_exclusive`, `transcription_method`, and `x_status_url` | **682/682** HT `wayback_url`s use un-timestamped `/web/https://` redirect template; `568/568` print `canonical_url`s mirror `x_status_url`; **1,250/1,250** `content_type: null` in `articles.json`; **47** CRLF-only disk-vs-JSON diffs | SHA-256 matches **`1,250/1,250`** (`body_stripped_h1_and_dateline`). However, `validate-site.js` never checks `art.body_markdown` vs disk file, `byline` validity, MIME-vs-extension, or missing `transcription_method`. |
| **6. Live Website UI & Rendering** | **WARN** | `ProvenanceBar.astro` is **never rendered** on HT digital or print pages; SHA-256 hash, `integrity_status`, `transcription_method`, and HT `x_status_url` are invisible on screen | Desktop modal shows mobile `"Rotate..."` hint overlapping the date; initial lightbox fit slightly clips headline sides; inline preview crops tall/square scans (`max-height: 480px`); header nav links render blue on dark theme; `/topics/` cards clip right edge on `390 px` mobile; hidden `img.circle-img` has `src=""` | All 100 sampled routes/images return HTTP `200`, 0 console errors, 0 failed requests. Typography is cohesive between HT digital and print accordions, but provenance transparency and print preview framing need UI fixes. |

### Vision AI Visual Inspection Coverage
Visual inspection via `read_file` covered:
- **100% of Wave 5** (`28/28` print clippings — contact sheets `wave5_a`, `wave5_b`)
- **100% of Wave 6** (`7/7` print clippings — `strat_w6_w7_w8`)
- **100% of Wave 8** (`6/6` print clippings — `strat_w6_w7_w8`)
- **100% of Wave 9** (`38/38` print clippings — `wave9_a`, `wave9_b`, `wave9_c`)
- **100% of Wave 10** (`13/13` print clippings — `wave10_all`)
- **Stratified + extreme/suspicious samples** of Pre-existing Print (`8` + suspicious), Wave 1 (`8` + suspicious), Wave 2 (`8` + suspicious), Wave 3 (`6` + suspicious), Wave 4 (`6` + suspicious), Wave 7 (`6` + suspicious)
- **19 individual full-resolution inspections** (`17` active flagged/anomalous broadsheets + `1` orphaned WebP file + `1` HT provenance office-order `.jpg`)

> **Honest Scope Note:** The remaining ~415+ active print clippings (primarily standard-aspect, `sw ≥ 0.30` items from Waves 1–4 and pre-existing print) were screened programmatically (keyword audit, other-author/email leak scan, OCR quality metrics, JPEG magic bytes, dimensions, aspect ratio, word-count outliers) rather than opened individually by Vision AI. A targeted Vision pass on Waves 1–4 is recommended during remediation, especially for any clipping with `w < 500 px` or garble-rate `> 0.03`.

> **Note on the 7 previously flagged low-res Twitter media IDs in `reports/x_backfill_checkpoint.json`:**  
> `F7-E0vGbsAAcJUQ`, `F-iqB5saYAABmxN`, `F-oBY4pbcAAUa3k`, `GCvxzqaaQAA3n9d` (Wave 5) and `EwkcKJUVIAgE_o6_p1`, `EwZZ3tjVIAIGptV`, `EqslwAMVEAEGopH` (Wave 9) **do not appear anywhere** in `site/input/`, `site/src/data/articles.json`, `site/public/documents/clippings/`, or `reports/local_x_sync.log` — they exist solely in `x_backfill_checkpoint.json`. By visually inspecting **100% of Wave 5 (28/28) and 100% of Wave 9 (38/38)**, the lowest-resolution / most degraded items in those two waves were identified directly below (see §3.3).

---

## 2. Critical & High Defects (Exact `id`, `slug`, Evidence & Cause)

### 2.1 Wrong Author / Homonym Articles (CRITICAL — 3 Records)

| Severity | `id` | `slug` | Byline | Date | Issue & Evidence |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **CRITICAL** | `101619772896799` | `bihar-chief-secretary-arun-kumar-singh-dies-while-undergoing-covid-19-treatment--896799` | `Prashasti Singh` | `2021-04-30` | **Wrong author.** Subject is Bihar Chief Secretary *Arun Kumar Singh* (name-collision ingestion error); authored by Prashasti Singh. |
| **CRITICAL** | `101614528376180` | `arun-kumar-singh-takes-charge-as-bihar-chief-secretary-hindustan-times-376180` | `Subhash Pathak I Edited by Shilpa Ambardar` | `2021-02-28` | **Wrong author.** Subject is Bihar Chief Secretary *Arun Kumar Singh* (name-collision ingestion error); authored by Subhash Pathak. |
| **CRITICAL** | `7b89d01f84307cbf` | `indian-artists-featured-at-yale-universitys-new-art-gallery-hindustan-times-307cbf` | `Arun Kumar` | `2009-01-28` | **Confirmed homonym.** URL section `/art-and-culture/`; story covers an exhibition at Yale University School of Art (New Haven, Connecticut; artists from Mumbai, New Delhi, Toronto, New York) — zero Bihar/Patna reporting. Passed prior automated filters **only** because HT's scraped author-bio footer (`"Arun Kumar is Senior Assistant Editor... covering Bihar..."`) was appended to the body! |

*(Note: Two other HT digital records returned 0 word-boundary Bihar keywords after stripping the bio footer — `101783258616987` "Chancellor's secretariat asks varsities to clear salary/pension backlogs by July 20" and `c37e59b34f10d54a` "Rationalisation: Chancellor asks VCs to submit report" — both are genuinely Arun Kumar's Bihar Raj Bhawan/university reporting.)*

### 2.2 Multi-Story / Wrong-Author / House-Ad Contamination in Print Clippings & OCR (CRITICAL / HIGH — 10 Records)

| Severity | `id` | `slug` | Wave | Evidence (Visual + Body Text) |
| :---: | :--- | :--- | :--- | :--- |
| **CRITICAL** | `x_1861980187409461449` | `bedlam-in-bihar-assembly-over-waqf-461449` | Wave 3 | **Uncropped multi-story page + wrong-author OCR!** Left half is Arun Kumar's *"Bedlam in Bihar Assembly over Waqf"*; bottom-right is **Anirban Guha Roy's** separate story *"CM should relook at JD-U stand: Yadav"* (`anirban.roy@htlive.com`). Body OCR (`sw=0.1987`) literally begins with mangled text from **Anirban Guha Roy's** story (`"Leader of Uke opposition openly eupperted Oar bill..."`). |
| **CRITICAL** | `x_2022144859512221927` | `govt-will-ensure-water-toevery-farm-indrapuri-barrage-on-tra-221927` | Wave 1 | **Uncropped multi-story page + 2 wrong-author stories in OCR!** Bottom-right of scan and OCR body (`1,220` words) append **HT Correspondent** (*"Govt may mull waiving off compound interest on pending energy bills"*) and **HTC** (*"'SURVEY OF ALL UNSURVEYED LAND TO START'"*, ending `"the minister said. HTC"`), plus a sliver of a third column on the right edge. |
| **CRITICAL** | `x_2044609659672392147-p2` | `bjps-first-states-24th-sombre-ceremony-marks-beginning-of-po-392147-p2` | Wave 1 | **Wrong-author OCR bleed + duplicate title with `-p1`.** Body OCR includes **Subhash Pathak** (`subhash.pathak@btlive.com`) separate story *"29 PORTFOLIOS..."*. |
| **CRITICAL** | `x_2044214037148532893-p1` | `nitish-steps-down-samrat-to-take-oath-as-ist-bjp-bihar-532893-p1` | Wave 1 | **Wrong-author OCR bleed.** Body OCR includes **HT Correspondent** (`letters@tindustantemes.com`) separate story (*"From RJD to BJP, meteoric rise for Choudhary"*). |
| **CRITICAL** | `x_2021418855046971846` | `govt-building-next-level-network-to-cut-travel-time-jaiswal-971846` | Wave 1 | **Wrong-author OCR bleed.** Body OCR includes **HT Correspondent** (`htpatna@hindusatantimes.com`) separate story on minister Pramod Kumar. |
| **CRITICAL** | `x_2011988938953834966` | `nitishs-samriddhi-yatra-from-today-on-10th-yr-of-prohibition-834966` | Wave 1 | **Wrong-author OCR bleed.** Body OCR includes **Sandeep Bhaskar** (`htpatna@hindustantimes.com`, Bettiah) separate story. |
| **CRITICAL** | `x_1947507814257086702-p1` | `first-day-of-session-ends-in-chaos-amid-oppn-stir-086702-p1` | Wave 2 | **Wire-copy OCR bleed.** Body OCR includes **Press Trust of India (PTI)** (`letters@hindustantimes.com`) separate story (*"₹1,000-cr tender fraud by JD(U)"*). |
| **CRITICAL** | `x_1962694126799053015` | `india-bloc-rally-a-damp-squib-people-behind-cm-nitish-nda-053015` | Wave 1 | **Wrong-author OCR bleed.** Body OCR includes **Aditya Nath Jha** (`htpatna@hindustantimes.com`, Purnia) separate story (*"Yatra with high octane / PM Modi visit on Sept 15"*). |
| **CRITICAL** | `x_2127924502399275370-p2` | `from-page-1-ihar-bills-tuted-by-the-ministry-of-home-high-ri-275370-p2` | Pre-existing Print | **House-ad contamination in OCR!** Body starts directly with full-page ad copy: `"Hindustan Times siast voice Last EVERYONE HAS A THEORY OURS HAS THE NUMBERS Hindustan Times NUMBER THEORY..."`. Also summary typo `'Ihar Vidhan Sabha passed four Bills'`. |
| **HIGH** | `x_1744564368233394416` | `jd-u-firm-on-17-seats-says-rjd-allies-can-decide-on-rest-394416` | Wave 5 | **Uncropped multi-story broadsheet** (image only — body OCR was already cleaned via Vision AI). Right half displays **Subhash Pathak's** separate story *"Eye on a bigger pie, Congress plays hard ball"* (`subhash.pathak@hindustantimes.com`). |

*(Note: `x_1986993230056243507` legitimately credits `"with inputs from Aditya Nath Jha in Purnea, Sandeep Bhaskar in Bettiah"` — not a leak. `x_2120319015168221348`, `x_2063047437099647480-p1`, `x_1967458862958870654`, `x_1941850324270301512`, `x_1940589491124830521` matched `"Anil Kumar"` in prose — verified unrelated to byline leakage.)*

### 2.3 Duplicates & Date Integrity Defects (HIGH — 5 Cases)

| Severity | Type | Records (`id` / `slug`) | Evidence |
| :---: | :--- | :--- | :--- |
| **HIGH** | **Exact HT Duplicate** | `5a72c64cc2fe7388` (`cbi-to-probe-death-of-bihar-engineer-hindustan-times-fe7388`, 2009-06-24 18:45, `349w`) vs `891b1d57c1338fb7` (`cbi-to-probe-death-of-bihar-engineer-hindustan-times-338fb7`, 2009-06-24 18:02, `351w`) | Same normalized title, **title Jaccard `1.00`, body Jaccard `1.00`, `bmin=1.00`**, published 43 min apart under two legacy HT story hashes (`story-CQFmQc5VouQDfTONoeplRM.html` vs `story-YLta66ypFiNs1J6lCVDV6L.html`). |
| **HIGH** | **5-Year Throwback Duplicate + Wrong Date + Garbled Slug** | `x_2132737917298803015` (`patna-mee-4-me-kk-aer-varewrva-803015`, stored `2026-12-15`, `1,782w`) vs HT `101639552400335` (`2021-12-15`, `1,004w`) | Broadsheet masthead visibly reads **`PATNA, WEDNESDAY, DECEMBER 15, 2021` — `Hindustan Times | MY INDIA`**. Cross-format duplicate (`body_jacc=0.51`, `bmin=0.85`, `313` shared tokens) posted as a 5-year throwback; `published_at` is wrongly set to the tweet date (`2026-12-15`), `summary` is just `'Arun Kumar'`, slug is raw OCR garble, and right edge shows adjacent column bleed. |
| **HIGH** | **Wrong Historical Date** | `x_1178871815378100224` (`modi-ends-fast-on-cms-assurance-modi-threatens-to-resume-agi-100224`, stored `2019-10-01`) | Visual inspection confirms an **early-1990s** *Hindustan Times* Patna report (`Sep 24`; Sushil Kumar Modi MLA fast, CM Laloo Prasad Yadav) shared on X in 2019. Stored `published_at` (`2019-10-01`) misplaces an archival 1990s clip into 2019. Photo is also tilted on a desk with lead rotated 90° clockwise, causing garbled OCR. *(Contrast with `x_1178697687278841856` Gutter Patna, properly dated `2007-09-29`.)* |
| **HIGH** | **Near-Duplicate HT Wire Updates** | `101748604785920` vs `101748597640535` (2025-05-30, **`body_jacc=0.99`, `bmin=1.00`**) + `101771529442088` vs `101771487520367` (2026-02-19/20, **`b_jacc=0.90`**) + `101797190022086` vs `101797164522857` (2026-12-13/14, **`b_jacc=0.86`**) + `101767034363747` vs `101767016469646` (2025-12-29, **`b_jacc=0.85`**) | 10 total same-format HT pairs within `±10` days have `body_jacc ≥ 0.70` (likely HT URL re-writes / updated headlines of the same story). Review whether to canonicalize/keep latest. |
| **HIGH** | **Duplicate Print Title (`-p1`/`-p2`)** | `x_2044609659672392147-p1` (`samrat-sworn-in-as-bihar-cm-with-two-deputies-from-jdu-392147-p1`, `452w`) vs `x_2044609659672392147-p2` (`bjps-first-states-24th-sombre-ceremony-marks-beginning-of-po-392147-p2`, `761w`) | Identical normalized title, plus `-p2` leaks Subhash Pathak's separate story (see §2.2). *(Note: The remaining `19` shared `canonical_url` groups — `20` total — are legitimate multi-page `-p1`/`-p2`/`-p3` splits of the same X thread/post, though `-p1`/`-p2` UX could be unified as multi-page attachments on one record.)* |

### 2.4 Stub Bodies, Empty Reporting & Severely Degraded OCR (HIGH — 8 Records)

| Severity | `id` | `slug` | Format / Wave | Word Count / `sw` | Evidence |
| :---: | :--- | :--- | :--- | :---: | :--- |
| **CRITICAL** | `101759203244997` | `prashant-kishor-dares-nitish-to-remove-arrest-bihar-deputy-cm-samrat-choudhary-i-244997` | HT / Pre-existing | `22w` (**`0w` reporting!**) | Entire rendered body is **only** the scraped HT author bio (`"Patna — Arun Kumar is Senior Assistant Editor with Hindustan Times..."`). Live page verified in browser. |
| **HIGH** | `x_2133380235303506194-p1` | `wont-affect-us-rjd-reacts-to-break-up-with-congress-506194-p1` | Print / Pre-existing | `79w` | Clipping is crisp & readable (`continued on ->11`), **but** Tesseract failed on the light-blue box and wrote `"SWRTEE NETERE RAP SP ATTDAE COPEE PRAT TY is still desperate..."`. Needs Vision AI re-transcription. |
| **HIGH** | `x_2132330292354658736-p1` | `sanjay-jha-succeeds-nitish-as-jdu-chief-658736-p1` | Print / Pre-existing | `51w` | Clipping is crisp & readable (`->P11`), **but** OCR dropped the first 3 paragraphs entirely, starting mid-sentence (`"Sanjay Kumar Jha responsibility as Nation President..."`). Needs Vision AI re-transcription. |
| **HIGH** | `x_1371658537516945410-p1` | `tejashwis-remark-on-minister-rocks-house-945410` | Print / Wave 9 | `334w` / `sw=0.1495` | **Lowest `sw` in entire corpus.** Low-res (`348×373`, `65 KB`), right & bottom edges cut off (headline truncated `"Tejashwi's remark on n"`). OCR reads `"Miler Legietative Ma ritty teteeed uprienous siwnan..."`. |
| **HIGH** | `x_1850012331570495627` | `lalu-jumps-into-bjp-mps-remark-row-questions-nitishs-silence-495627` | Print / Wave 3 | `315w` / `sw=0.2247` | **Smallest image in corpus (`101×557`, `22.6 KB`).** Genuine Arun Kumar clipping, but resolution is barely legible. |
| **HIGH** | `x_1370881959895830529` | `minister-hails-states-health-care-set-up-after-tejashwi-says-830529` | Print / Wave 9 | `347w` / `sw=0.2445` | `653×150` (`32 KB`, aspect ratio `4.35`). **Left edge clipped** + **blue X carousel `>` arrow overlay** covering bottom-left text. |
| **HIGH** | `x_1311196538022932480` | `unfazed-by-stir-bjp-plans-blitz-to-back-new-farm-laws-932480` | Print / Wave 9 | `396w` / `sw=0.3547` | **Right ~60% of clipping completely cut off** (headline truncated `"Unfazed b / blitz to bac"`) + **blue X carousel `>` arrow overlay**. |
| **HIGH** | `x_2138094128936456572` | `samrat-invites-sikh-pilgrims-from-punjab-to-prakash-parv-456572` | Print / Daily Sync (2026-12-30) | `708w` / `sw=0.3692` | **Featured Lead Dispatch on homepage!** Crisp `844×709` scan, **but** severe interleaved multi-column Tesseract OCR (`"visit Buhar for the 'Praies Bary'..."`, `"new politiRJD chief Lalu Prasad listened Prakash Singh Badal"`). Shows the automated daily sync pipeline lacks Vision OCR cleanup. |

### 2.5 Orphaned / Mismatched Asset & Provenance Schema Defects (HIGH — 3 Findings)

| Severity | Finding | Exact Details |
| :---: | :--- | :--- |
| **HIGH** | **Orphaned WebP file disguised as `.jpg`** | `site/public/documents/clippings/bpsc-postpones-online-768537.jpg` (`124,212` bytes, SHA-256 `86ebac01a25561e8...`, **actual magic bytes: `image/webp`**) is NOT referenced by any article (superseded by active JPEG `bpsc-postpones-online-applications-for-tre-4-768537.jpg`, `135,062` bytes, identical story), yet is still served live at HTTP `200`. It is the **only** magic-byte/extension mismatch among all 569 files. |
| **HIGH** | **HT Digital Record Mislabeled `has_pdf_scan: true`** | `101792845822306` (`jdu-expels-mokama-mla-anant-singh-from-party-for-6-years-days-after-controversia-822306`): `document_provenance.has_pdf_scan` is `true`, and `pdf_public_url` points to `/documents/provenance/jdu-expels-mokama-mla-anant-singh-from-party-for-6-years-days-after-controversia-822306-doc.jpg` (`182,739` bytes). Visually verified: it is a **genuine Hindi JD(U) Bihar Pradesh office order (`कार्यालय आदेश`, Letter No. `234/26`, dated `24.10.26`)** — valuable primary evidence, **not** a PDF! Should be modeled as a supporting document image (`supporting_document_url` / image label), not `"PDF Scan ↗"`. |
| **HIGH** | **Pre-existing HT Provenance & Schema Gaps (`284` records)** | All `284` pre-existing HT digital records (`archive_status: "pending_snapshot"`) are missing `primary_source.is_print_exclusive`, `verification.transcription_method`, `archival_source.x_status_url`, and have `wayback_timestamp: null`. Additionally, **all `1,250/1,250` records** have `content_type: null` in `articles.json` (`build-site-data.js` only infers it in `search-index.json`). |

### 2.6 Systemic HT Digital Author-Bio Footer Leak (HIGH — `649/682` Articles)
- **`649` out of `682` HT digital articles (`95.2%`)** retain HT's scraped author bio inside `body_markdown` (*`"Arun Kumar is Senior Assistant Editor with Hindustan Times. He has spent two-and-half decades covering Bihar, including politics, educational and social issues."`*).
- **Three compounding harms:**
  1. It causes **homonym-screening bypass** (directly hid Yale art story `7b89d01f84307cbf`).
  2. It inflates `word_count` by ~22 words per article (and produces `0w` stub `101759203244997`).
  3. It duplicates the `"About the Author"` card rendered directly beneath, and **contradicts** the site's title `"Associate Editor"` vs `"Senior Assistant Editor"`.

---

## 3. Medium & Low Defects

### 3.1 Byline Normalization (`26` Non-Standard Variants, excl. 2 Wrong-Author)
- **Duplicated names (2):**
  - `8e045060bcaf823d` — `'Arun Kumar Arun Kumar'`
  - `b9f133e0e3545048` — `'Arun Kumar and Ramashankar Arun Kumar and Ramashankar'`
- **Desk/editor suffix inside byline (1):**
  - `57f5b167cdc29e38` — `'Arun Kumar | Edited by Abhinav Sahay'`
- **Spelling drift on co-author (1):**
  - `74257bda4214ee31` — `'Anirban Guha Ray and Arun Kumar'` (`Ray` vs `Roy` in 4 other records!)
- **Inconsistent co-byline separators across 22 valid co-bylines:** mixes `and`, `&`, `,`, and `/` (`Arun Kumar & Vijay Swaroop` [2], `Arun Kumar and Vijay Swaroop` [1], `Vijay Swaroop, Arun Kumar` [1], `Arun Kumar and Ramashankar` [1], `Arun Kumar/Ramashankar` [1], `Arun Kumar/Amitabh Srivastava` [1], `Anirban Guha Roy, Arun Kumar` [1], `Anirban Guha Roy & Arun Kumar` [1], `Arun Kumar and Anirban Guha Roy` [2], `Arun Kumar and Avinash Kumar` [2], `Arun Kumar, Amitabh Jha and Jyotindra` [1] [verified on Sept 29, 2007 front page], `Manish Chandra Pandey and Arun Kumar` [1], etc.). No trailing spaces or invisible Unicode characters were found in `byline` strings.

### 3.2 Cross-Format Near-Duplicates (`72` pairs `≤10` days; `13` with `body_jacc ≥ 0.70`)
Strongest cross-format overlaps (same-day HT print vs HT digital versions of the same report — **not** errors per se, but readers currently see duplicate entries without cross-linking):
- `x_2043857975618814155` ↔ `101776099963903` (`b_jacc=0.89`, 2026-04-13/14, Nitish usual day)
- `x_1981547774526337095` ↔ `101761299739393` (`b_jacc=0.87`, 2025-10-24, Vijay Kumar Choudhary interview)
- `x_2101107418411434239` ↔ `101789753130534` (`b_jacc=0.85`, 2026-09-19, Nishant JD(U) meet)
- `x_2121422895352320093` ↔ `101794618745464` (`b_jacc=0.83`, 2026-11-14, Ashok Choudhary scanner)
- `x_1940589491124830521` ↔ `101751512311957` (`b_jacc=0.83`, 2025-07-03, PU principals)
- `x_2004196259746455589` ↔ `101766581889734` (`b_jacc=0.79`, 2025-12-24/25, BUHS/BEU campuses)
- `x_2126484200647999656-p2` ↔ `101795832922688` (`b_jacc=0.79`, 2026-11-28, Ashok Choudhary resigns)
- `x_1858710400742945051` ↔ `101732032636359` (`b_jacc=0.79`, 2024-11-19, Bihar land survey)
- `x_2011294543002693899` ↔ `101768312305801` (`b_jacc=0.77`, 2026-01-13/14, BBABU Pol Science)
- `x_2132330292354658736-p2` ↔ `101797190022086` (`b_jacc=0.75`, 2026-12-14, Sanjay Jha interview)
- `x_2040984395767841261` ↔ `101775457670972` (`b_jacc=0.73`, 2026-04-06, BBABU experience certs)
- `x_2100397666706596085` ↔ `101789579575991` (`b_jacc=0.73`, 2026-09-16/17, Council chairman)
- `x_2024679757640847566` ↔ `101771529922195` (`b_jacc=0.72`, 2026-02-20, ₹60K-cr edu budget)

### 3.3 Print OCR Quality Tiers (`568` Print Records) & Wave Breakdown
- **Transcription method split:** `524` Tesseract OCR (`92.3%`) vs `44` Vision AI Verbatim (`7.7%`).
- **Stopword ratio (`sw`) buckets:** `sw < 0.25`: **`4`** | `0.25–0.30`: **`7`** | `0.30–0.35`: **`26`** | `sw ≥ 0.35`: **`531`**.
- **Junk token ratio `> 0.08`:** **`10`** | **Alpha ratio `< 0.75`:** **`11`** | **Garble-rate `> 0.03` (regex heuristic):** **`32`**.
- **Wave OCR Summary:** Wave 9 (`min sw=0.149`, `avg 0.385`), Wave 8 (`min 0.305`, `avg 0.377`), Wave 10 (`min 0.309`, `avg 0.388`), Wave 3 (`min 0.199`, `avg 0.433`), Wave 5 (`min 0.265`, `avg 0.431`), Pre-existing (`min 0.298`, `avg 0.431`).

**`0.25 ≤ sw < 0.30` (7 newly listed borderline OCR records):**
- `x_1345210427920191488` (Wave 9, `sw=0.2593`, `444×330`)
- `x_1741751559439135090` (Wave 5, `sw=0.2650`, `549×694`, `1,610w`, uncropped full page with adjacent `"State of Finance"`)
- `x_1711232430890451180` (Wave 5, `sw=0.2687`, `362×538`, uncropped mobile status bar `"9:32 AM"`)
- `x_1863068673860370599` (Wave 3, `sw=0.2741`, `448×353`)
- `x_1358622066010771456` (Wave 9, `sw=0.2821`, `659×525`, Tesseract lead `'Wert Otrdectentine com CAPRA:'`)
- `x_1723191366803755213` (Wave 5, `sw=0.2929`, `595×510`, Tesseract `'Bdartiya Jana Party (BIP) bexitanors...'`)
- `x_2132284823553364255-p1` (Pre-existing, `sw=0.2980`, `627×502`)

**Highest OCR-garble Tesseract records (garble-rate `> 0.05`, even with `sw ≥ 0.30`):**  
`x_1937401115718431005` (`0.109`, `"DIVO TEAS... t—S™S"`), `x_1841306027477836054` (`0.101`), `x_1369873861420871681-p1` (`0.083`), `x_1370599772487254019` (`0.083`), `x_1849641493570650454` (`0.077`), `x_2003665364987838748` (`0.077`), `x_1919401519058747889` (`0.073`, `255×1555`), `x_2057014944252781051` (`0.066`), `x_1944583958861365396-p1` (`0.065`), `x_1940590225564356812` (`0.064`, leaked `arunks@ hindustantimes.com`), `x_1945309449226514578` (`0.062`), `x_1908356160178024686` (`0.053`, `126×518` `25 KB`, leaked `aranhr@ hinchustastioes voce`), plus `x_1369873861420871681-p2` (`0.037`, `"i 1 6 rey | © = «a..."`), `x_2046035157631787301` (`aruntr@ Mndustantimes com`), and `x_2134847461210685669` (`sronbs G@hindastentimes. com`).

**`<a ...` OCR artifact hits (12 print records, false-matched as HTML tags):**  
`x_2138094128936456572`, `x_2103276129050406959`, `x_2013815357635756436` (also `1,652w` single block!), `x_1977935160956862565`, `x_1959804109600821482`, `x_1941850324270301512`, `x_1938054366671548766`, `x_1905114923279270300`, `x_1879126873499959519`, `x_1861248312680333403`, `x_1813444253898645903`, `x_1723191366803755213`. *(HTML-escaped safely by `escapeHtml()` in `[slug].astro`, so no XSS risk — pure OCR junk.)*

### 3.4 Headline Hygiene, Slugs & Summary Defects
- **Severe OCR-corrupted / bleed headlines (12+ concrete items):**
  - `x_2124369756983795831` — `'weatra sent CONVERNOR’S CECRETARIAT'`
  - `x_1990252288389398789` — `"Individual vote shares don't translate into higher seats Arun Kumar Accardant CeanlhWsA wee"` (leaked byline + box kicker + chart garble!)
  - `x_2114898777970823368-p1` — `'ee Anant Singh Ta Devi JD(U) SEEKS EARLY DISQUALIFICATION OF MOKAMA MLA, SACKS WIFE FROM KEY PARTY PANEL'`
  - `x_2127924821610893461-p1` — `'Gautam Krishna AFTER SDM) MIN, RJD MLA RESIGNS AS ASST PROF OVER ‘OFFICE OF PROFIT’'`
  - `x_2073198237901795651-p1` — `'i PLAN TO START 211 NEW COLLEGES BY AUGUST j Bihar govt notifies 3,687 vacancies for Asst Profs'`
  - `x_2055471370633642004` — `'My INDIA 05 Dy CM Vijay reviews drought, flood preparedness in Patna'` (masthead/page bleed)
  - `x_1969959375528710153` — `'fir Bihar CM inaugurates science City in Patna'`
  - `x_2126485856106209413-p1` — `'BIHAR NOTIFIES ESTABLISHMENT OF DINAKR UNIV IN BEGUSARAI'` (`DINAKR` → `DINKAR`)
  - `x_2105115374991880262` — `'NEW LAWYERS IN BIHAR TO GET %5K MONTHLY STIPEND FROM OCTOBER'` (`%5K` → `₹5K`)
  - `x_2099664147105583120` — `'Guv summons AKU VCas probe panel ‘prevented’'` (`VCas` → `VC as`)
  - `x_2105121087898132718` — `'Dy CM downplays feud’ within JD(U)'` (stray quote)
  - `c46300d66dafa906` — `"Bihar lands on ?Cape of Good Hope'"` (`?` mojibake for opening quote)
- **Formatting / stylistic headline flags:** `15` ALL-CAPS print headlines, `19` `(From Page 1)` suffixes, `4` trailing punctuation (`-`, `—`, `;`) (`x_2068141089861902457`, `x_2061982203819745749`, `x_2023957171789328829`, `x_1976850520334536938`), `2` pipe suffixes (`101797164522857` `"HT Interview | ..."`, `101756990861278` `"| Education"`), `1` leading curly apostrophe (`x_1874332837115289805` `"’25: ..."`).
- **21 OCR-garbled / `(from-page-1)` / `hindustan-times` print slugs** (URL cosmetic issue — changing slugs requires redirects to avoid breaking existing links!): e.g. `patna-mee-4-me-kk-aer-varewrva-803015`, `meinem-hindustan-times-03-my-patna-neet-aspirants-death-in-p-756436`, `wraeepey-sone-hindustan-times-my-ind-bbabu-third-varsity-to-693899`, `honda-sone-hindustan-times-my-ind-amid-experience-certificat-841261`, `ee-anant-singh-ta-devi-jdu-seeks-early-disqualification-of-m-823368-p1`, `sev-28-hindustan-times-sanjay-jha-elevation-set-to-consolida-658736-p2`, `kumar-rma-ow-hits-out-at-sonia-for-nitish-remarks-in-book-309383-p1`.
- **Summary defects:**
  - `x_2102212571692745139`: `'1 2'`
  - `x_2132737917298803015`, `x_2130886988974985601`: `'Arun Kumar'`
  - `f7a3f6078c4d3b63`: `'PATNA'`
  - `x_2127924502399275370-p1` & `-p2`: `'Ihar Vidhan Sabha passed four Bills'` (missing `'B'`)
  - `x_2071424525645103283`: contains raw handle `'@samrat4bjp'`
  - **13 print records** still carry generic placeholder `'Print broadsheet report published in Hindustan Times (Patna)'` (`x_2113929740403016019`, `x_2095316516824842658`, `x_2094346199050699209`, `x_2094617200493756667`, `x_2057647590632771779`, `x_2043857975618814155`, `x_2018524655171317835`, `x_1986993461506224368-p1`, `x_1985901290539638968`, `x_1984096993019621601`, `x_1981941675808408058`, `x_1977935160956862565`, `x_1976482149877600584`).
  - `26` records have `summary == title`; `3` tweet-exclamation summaries (`'Chancellor’s take!!!'`, `'Home truth!!!'`, `'Just take a deep breath!'`).

### 3.5 Body Markdown, Dateline & Disk-Parity Hygiene
- **`257` HT digital on-disk `.md` files** retain `| Hindustan Times` / `| India News` / `| Patna News` on their `# H1` line (stripped in display by `[slug].astro`, `cleanTitle()` in `build-site-data.js` only cleans `record.title`).
- **`127` articles** (`94` HT digital + `33` print) duplicate `PATNA:` / `Patna:` / `PATNA\n\n` immediately after the synthetic `**Patna** — ` dateline lead.
- **`42` articles** store uppercase `dateline: "PATNA"` vs `1,208` `"Patna"`.
- **`59` single-block walls of text** (`>250w` with 0 paragraph breaks) + **`28` huge paragraphs** (`>450w`, worst: `x_2013815357635756436` `1,652w`).
- **`2` HT digital boilerplate lines:** `44b46be28afafb7b` and `7a75f1b51c7420a2` (`"Click here for full coverage of Bihar Assembly Elections..."`).
- **`3` HT digital zero-width space (`U+200B`) leaks:** `101793259718322` (6), `101782470726381` (1), `101777393918510` (1).
- **`47` CRLF-only (`\r\n` vs `\n`) diffs** between `articles.json` and on-disk `.md` files (harmless, zero content divergence).
- **`682/682` HT digital `wayback_url`s** use un-timestamped `https://web.archive.org/web/https://...` redirect templates rather than verified snapshot URLs (overstates `methodology.astro`'s claim of `"permanent snapshot preserved"`).

### 3.6 Cropping, Overlay & Resolution Issues Observed Visually
- **Uncropped mobile screenshot status bars (2):** `x_1711232430890451180` (`"9:32 AM"`), `x_1758717362252230977` (`"10:26 AM / 36%"`).
- **Blue X/Twitter carousel `>` arrow overlays (6):** `x_1370881959895830529`, `x_1311196538022932480`, `x_1382534755367874564`, `x_1314474543092621312`, `x_1289555212282163200`, `x_1306028636656880384`.
- **Adjacent-column / sidebar / sports-banner bleed (4+):** `x_1746732195249795079` (right sliver), `x_1759785796498800917` (right sidebar), `x_1760137450448617908` (right sidebar), `x_1178697687278841856` (Sept 29, 2007 full front page incl. cricket banner & `"Tall on promises"`), `x_1468751643961294848` (side slivers).
- **Clipped headline/bottom/margin (3):** `x_1372020534460911629` (headline cropped off above byline), `x_1545604100359737344` (bottom line clipped, `265×461`), `x_1361873680758755328` (left edge clips `"I"` in `"INTACH"`).
- **Resolution distribution (`568` print):** `w < 300 px`: **`37`** | `300–499 px`: **`97`** | `500–799 px`: **`231`** | `≥ 800 px`: **`203`**. Size `< 50 KB`: **`24`** | `50–99 KB`: **`131`** | `≥ 100 KB`: **`413`**. Extreme aspect ratio (`> 2.6` or `< 0.35`): **`52`**.

---

## 4. Live Website UI & Rendering Audit (`https://ak-89y.pages.dev/`)

Tested on desktop (`1280×800`) and mobile (`390×844`): **0 console errors, 0 failed network requests, 100/100 HTTP `200`**.

1. **Reading-Format Cohesion (HT Digital vs Print):**
   - Headline (`h1`), summary standfirst, taxonomy badge, `By Arun Kumar`, formatted date, reading time / word count, `Patna —` dateline lead, and serif body typography render cohesively across both formats.
   - **Key UX difference:** HT digital articles show body text expanded immediately, whereas print articles display `BroadsheetViewer` first and collapse the transcript inside `<details class="accessible-transcript-accordion">` (closed by default) — reasonable for scan-first viewing, **except** Tesseract OCR errors degrade accessibility when users expand it (e.g., homepage lead `samrat-invites-sikh-pilgrims-from-punjab-to-prakash-parv-456572`).
2. **`ProvenanceBar.astro` Unused & Incomplete Provenance Display:**
   - `ArticleLayout.astro` only renders `<ProvenanceBar>` when `isAuthorBlog` is true (currently **`0`** articles!), so **`ProvenanceBar.astro` never renders anywhere live**.
   - Neither `ArticleLayout.astro`, `BroadsheetViewer.astro` (which accepts `canonicalUrl` prop and **never renders it**), nor `ProvenanceBar.astro` renders `verification.content_sha256`, `integrity_status`, `transcription_method`, or HT digital's `x_status_url`. Print pages omit `edition` (`"Patna Print Broadsheet"`) and any link to a canonical HT digital companion.
3. **`BroadsheetViewer.astro` Framing & Modal Issues:**
   - Inline preview stage caps height at `480 px` (`708×480 px` on desktop), visually cropping the top/bottom of squarer/taller broadsheets such as `gutter-patna-priorities-change-when-in-power-841856` (`2048×1877`) and `samrat-invites-sikh-pilgrims-from-punjab-to-prakash-parv-456572` (`844×709`).
   - Lightbox modal displays `"Rotate for full landscape view"` pill on desktop landscape (`1280×800`), overlapping the date text (`"Wednesday, 30 December 2026"`).
   - Initial lightbox zoom (`115%` in observed viewport) slightly clips left/right headline edges on both desktop and mobile.
4. **Navigation, Mobile Layout & Theme Bugs:**
   - **Mobile `/topics/` overflow (visually confirmed in screenshot):** At `390×844`, beat card text (`"Bihar's coalition"`) and right card borders clip off the right viewport edge.
   - **Header nav contrast (dark mode):** Links (`Home`, `Living Archive`, `About`) render in browser-default blue against the dark header (`#121316`).
   - **Home hidden empty `<img>`:** `img.circle-img` has `src=""` (`visible: false`).
   - **Archive year-jump pills:** When filtering to `Print Exclusive (568)`, section headings update (`2026: 198 dispatches`), but top year-jump pills keep all-source totals (`2026 (381)`).
   - **Search:** Works cleanly (`1250` indexed; `"BPSC"` returns `122` results with badges).

---

## 5. Prioritized Fix Plan (Awaiting Approval Before Any Edits)

### Tier 1 — Immediate Removals & Data-Integrity Fixes (Critical)
1. **Remove 3 non-Arun / homonym HT articles** (`101619772896799`, `101614528376180`, `7b89d01f84307cbf`) and the **0-word stub** (`101759203244997` — or re-fetch its full body from HT).
2. **Deduplicate exact duplicates:** delete older copy of `5a72c64cc2fe7388` / `891b1d57c1338fb7`, and decide whether to merge/delete throwback dup `x_2132737917298803015` (if retained, fix date to `2021-12-15`, summary, and crop right edge — add redirect if slug changes). Fix `x_1178871815378100224` archival date metadata (`1990s` note / preserve `published_at` handling) and `x_2044609659672392147-p2` title.
3. **Quarantine/delete orphaned WebP file** `site/public/documents/clippings/bpsc-postpones-online-768537.jpg`.
4. **Reclassify `101792845822306`'s JD(U) office-order `.jpg`** out of `has_pdf_scan` / `pdf_public_url` into a dedicated `supporting_document` image field (do not label a `.jpg` as `"PDF Scan ↗"`).

### Tier 2 — Vision AI Re-Transcription & Image Cropping (High)
5. **Re-transcribe & isolate body text with Vision AI (removing wrong-author/ad bleed)** for all **10** multi-story/ad-bleed records (§2.2), **2** crisp stub print records (`x_2133380235303506194-p1`, `x_2132330292354658736-p1`), **featured lead** `x_2138094128936456572`, and **4+1** low-OCR/garbled priority records (`x_1371658537516945410-p1`, `x_1850012331570495627`, `x_1370881959895830529`, `x_1311196538022932480`, plus the top garble-rate `>0.05` batch & `12` `<a ...` records).
6. **Re-crop broadsheet JPEGs** for uncropped multi-story/sidebar/mobile-bar scans (`x_1861980187409461449`, `x_2022144859512221927`, `x_1744564368233394416`, `x_1711232430890451180`, `x_1758717362252230977`, `x_2044609659672392147-p2`, `x_1178697687278841856`) and upright/deskew `x_1178871815378100224`. Note: cropped/truncated scans `x_1371658537516945410-p1`, `x_1311196538022932480`, `x_1370881959895830529`, `x_1372020534460911629`, and `x_1850012331570495627` need better source scans if/when X access is safely restored (no requests made now).
7. **Run systematic batch cleanup script** (recomputing SHA-256 + `word_count` + `reading_time_minutes`!) to:
   - Strip leaked HT author-bio footer from **`649`** HT digital articles (and reconcile `"Associate Editor"` vs `"Senior Assistant Editor"`).
   - Strip duplicated leading `PATNA:` / `Patna:` datelines (`127` articles), normalize `dateline` casing (`42` `'PATNA'` → `'Patna'`), remove `2` `"Click here..."` boilerplate lines, remove `3` zero-width space leaks, normalize CRLF→LF (`47` files).
   - Clean `# H1` HT suffixes in `257` on-disk `.md` files (or clean in `build-site-data.js`).
   - Normalize `byline` formatting (`26` variants: fix duplicated names, `Ray`→`Roy`, unify co-byline separator convention).
   - Fix `12+` garbled/bleed headlines, `13` placeholder + `6` broken summaries, and break up `87` wall-of-text/huge print paragraphs.

### Tier 3 — Provenance, Validation Hardening & UI Fixes (Medium)
8. **Backfill provenance schema fields** on `284` pre-existing HT records (`primary_source.is_print_exclusive: false`, `verification.transcription_method`, and populate `content_type` explicitly across all `1,250` records). Replace un-timestamped `wayback_url` claims or update `methodology.astro` wording until actual Wayback snapshots are verified.
9. **Cross-link** the `13`+ high-overlap print/digital companion pairs (`b_jacc ≥ 0.70`), and review the `10` same-format HT near-duplicates (`b_jacc ≥ 0.70`).
10. **Harden `site/scripts/validate-site.js`** to enforce: `art.body_markdown === diskContent` (LF-normalized), no non-Arun bylines without allowlist, no orphaned/extension-mismatched files in `clippings/`, `has_pdf_scan` must point to `.pdf`, minimum body words `≥ 80` (excl. author bio), `transcription_method` & `content_type` required, and OCR `sw ≥ 0.25` warning gate.
11. **Fix UI issues:**
    - Wire `ProvenanceBar.astro` into HT digital and print pages and surface `content_sha256` (truncated copyable fingerprint), `integrity_status`, `transcription_method`, `edition`, and HT `x_status_url`.
    - Fix `BroadsheetViewer.astro`: hide `.modal-center-pill` on desktop (`min-width: 769px`), stop initial `115%` edge clipping, ensure inline preview uses `object-fit: contain` without cropping tall/square scans (`max-height` / `img` height rule).
    - Fix `/topics/` mobile right-edge card clipping (`min-width: 0` / `overflow-wrap`), dark-mode header nav link colors, hidden empty `img.circle-img` `src=""`, and archive year-jump counts under active source filter.
12. *(Optional / Low)* Decide whether to redirect + clean the `21` OCR-garbled print slugs and complete a Vision AI spot-check across the remaining uninspected Waves 1–4 scans (`w < 500 px` first).
