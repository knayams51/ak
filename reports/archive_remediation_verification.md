# Archive Remediation & Verification Report

**Date:** 2026-12-30  
**Repository:** `c:\Users\Mayank Shekhar\Documents\Website_repos\Arun_Kumar`  
**Baseline Commit:** `2c5645c` (`1,250` articles: `568` print + `682` HT digital)  
**Safety Compliance:** Zero requests made to X/Twitter; `crawler/.env` never read, modified, or touched; all edits made to upstream package files (`site/input/Periodic_Article_update/<pkg>/records/*.json` and `content/*.md`); local commit only (not pushed/deployed).

---

## 1. Before / After Corpus Summary

| Metric | Baseline (`2c5645c`) | After Remediation | Status |
| :--- | :---: | :---: | :---: |
| Total Articles | `1,250` | **`1,243`** (`-7` removed/merged) | PASS |
| Print Broadsheet (`print_exclusive`) | `568` | **`567`** | PASS |
| HT Digital (`ht_dispatch`) | `682` | **`676`** | PASS |
| `search-index.json` entries | `1,250` | **`1,243`** (exact match) | PASS |
| Wrong-author / homonym articles | `3` | **`0`** | PASS |
| 0-word HT stub articles | `1` | **`0`** | PASS |
| Orphaned / disguised WebP files in `clippings/` | `1` | **`0`** (`568` active / `568` disk) | PASS |
| Magic-byte / extension mismatches | `1` | **`0`** | PASS |
| Mislabeled `has_pdf_scan: true` pointing to `.jpg` | `1` | **`0`** (reclassified as supporting doc image) | PASS |
| HT digital author-bio footer leaks | `649` (`652` paras incl. co-authors) | **`0`** | PASS |
| Duplicated leading `PATNA:` / `Patna:` datelines | `127` | **`0`** | PASS |
| Uppercase `PATNA` datelines | `42` | **`0`** | PASS |
| Zero-width / BOM Unicode leaks | `3` files (`8` chars) | **`0`** | PASS |
| HT `"Click here for full coverage..."` / `"Full coverage"` lines | `2+` (`3` total stripped) | **`0`** | PASS |
| `# H1` HT suffix leaks on disk | `257` | **`0`** | PASS |
| CRLF `.md` files | `47` | **`0`** (all LF `\n`) | PASS |
| `content_type: null` in `articles.json` | `1,250` | **`0`** (`567` print + `676` HT) | PASS |
| Missing `primary_source.is_print_exclusive` | `284` | **`0`** | PASS |
| Missing `verification.transcription_method` | `284` | **`0`** | PASS |
| Non-normalized byline variants | `26` (`17` changed) | **`0`** malformed | PASS |
| Duplicate normalized titles | `2` | **`0`** | PASS |
| Placeholder print summaries | `13` | **`0`** | PASS |
| `<a ...` OCR artifact hits | `12` (`11` matched) | **`0`** | PASS |
| Wrong-author / house-ad leaks in print bodies | `10` | **`0`** | PASS |
| Companion print/HT cross-links (`companion_slug`) | `0` | **`38`** records (`19` pairs) | PASS |
| `articles.json` vs disk `.md` mismatches | unchecked | **`0`** | PASS |
| SHA-256 hash matches (`body_stripped_h1_and_dateline`) | `1,250/1,250` | **`1,243/1,243`** (`100%`) | PASS |
| Built Astro pages | — | **`1,255`** pages built | PASS |

---

## 2. Tier 1 — Deletions, Deduplication & Asset Fixes

### Deleted / Merged Records (`7` removed; `3` 301 redirects added in `site/public/_redirects`)
1. `101619772896799` — Removed (wrong author: Prashasti Singh; Arun Kumar Singh obituary).
2. `101614528376180` — Removed (wrong author: Subhash Pathak; Arun Kumar Singh appointment).
3. `7b89d01f84307cbf` — Removed (Yale University art gallery homonym, zero Bihar reporting; masked previously by HT author-bio footer).
4. `101759203244997` — Removed (single fetch of canonical `hindustantimes.com` URL returned HTTP `200` with empty JSON-LD `articleBody` `len=0`; no full body available).
5. `5a72c64cc2fe7388` — Removed exact duplicate of `891b1d57c1338fb7` (`CBI to probe death of Bihar engineer`, June 24, 2009). Kept `891b1d57c1338fb7` because it preserves 2 extra paragraphs (`351w` vs `349w`). Added `301` redirect in `site/public/_redirects`.
6. `101748597640535` — Removed `0.996` near-duplicate superseded 2 hours later by cleaner `101748604785920` (no duplicated `PATNA:` lead, updated headline). Added `301` redirect in `site/public/_redirects`.
7. `x_2132737917298803015` — Removed throwback duplicate (Dec 15, 2021 broadsheet mis-dated `2026-12-15`). Cropped its right-edge bleed and attached it cleanly as the companion print scan (`corruption-or-diarchy-bihars-varsities-search-for-answers-400335-print.jpg`) on `101639552400335`. Deleted superseded `patna-mee-4-me-kk-aer-varewrva-803015.jpg`. Added `301` redirect in `site/public/_redirects`.

### Asset & Metadata Fixes
- **Orphaned disguised WebP deleted:** `site/public/documents/clippings/bpsc-postpones-online-768537.jpg` (confirmed zero active references; active JPEG is `bpsc-postpones-online-applications-for-tre-4-768537.jpg`).
- **Supporting document reclassification (`101792845822306`):** Moved `/documents/provenance/jdu-expels-mokama-mla-anant-singh-from-party-for-6-years-days-after-controversia-822306-doc.jpg` (verified genuine Hindi JD(U) office order `234/26`, dated `24.10.26`) out of `has_pdf_scan` / `pdf_public_url` into `has_supporting_document: true`, `supporting_document_public_url`, `supporting_document_asset_path`, `supporting_document_label: "JD(U) Expulsion Order (Hindi)"`.
- **Title collision resolved (`x_2044609659672392147-p2`):** Updated title to `"Samrat sworn in as Bihar CM: Sombre ceremony marks beginning of post-Nitish government"` (distinct from `-p1`).
- **Archival throwback metadata (`x_1178871815378100224`):** Added `archival_throwback: true`, `published_date_precision: "tweet_share_date_only_archival_clip"`, and `original_print_date_note` explaining it is an early-1990s Patna print clip stamped `'PATNA, Sept 24'` (exact year not printed; stored `2019-10-01` reflects X post date).

### Same-Format HT Near-Duplicate Audit (`10` pairs `body_jacc >= 0.70`)
| Pair | Overlap | Decision |
| :--- | :---: | :--- |
| `891b1d57c1338fb7` vs `5a72c64cc2fe7388` | `1.000` | Deleted `5a72c64cc2fe7388` (301 redirect), kept fuller `891b1d57c1338fb7` (`351w`) |
| `101748604785920` vs `101748597640535` | `0.996` | Deleted earlier `101748597640535` (301 redirect), kept updated `101748604785920` |
| `101771487520367` vs `101771529442088` | `0.907` | Kept both (distinct day-after expanded filing, `633w` → `707w`) |
| `101797164522857` vs `101797190022086` | `0.875` | Kept both (prose profile vs full Q&A edited-excerpts interview) |
| `101767034363747` vs `101767016469646` | `0.860` | Kept both (updated India News vs Patna News edition with revised lead) |
| `101706195328671` vs `101706207049758` | `0.856` | Kept both (evolving breaking political coverage, `771w` → `902w`) |
| `101740735332971` vs `101740736107069` | `0.775` | Kept both (separate employment/city desk rewrites, `429w` vs `471w`) |
| `101619243339487` vs `101619195817670` | `0.764` | Kept both (next-day expanded court report, `505w` → `625w`) |
| `101774805136492` vs `101774784968505` | `0.742` | Kept both (distinct topper/pass-percentage angles) |
| `101776520149543` vs `101776508867335` | `0.714` | Kept both (updated confidence-vote report, `326w` → `377w`) |

---

## 3. Tier 2 — Vision AI Re-Transcription, Cropping & Batch Cleanup

### Vision AI Verbatim Re-Transcriptions Applied (`10` records directly updated; `53` Vision total incl. `40` pre-existing)
- **Crisp stubs (2):** `x_2133380235303506194-p1`, `x_2132330292354658736-p1`.
- **Homepage featured lead (1):** `x_2138094128936456572` (Dec 30, 2026).
- **House-ad & primary letter (2):** `x_2127924502399275370-p2` (Number Theory ad stripped), `x_2124369756983795831` (Governor's Secretariat letter `BSU-42/2026-2804`).
- **Multi-story isolated (5):** `x_2044609659672392147-p2`, `x_2022144859512221927`, `x_2044214037148532893-p1`, `x_2021418855046971846`, `x_2011988938953834966`.
- **Programmatically isolated from adjacent wrong-author / wire / Agencies bleed + OCR email/`<a ` junk (4+11):** `x_1947507814257086702-p1`, `x_1962694126799053015`, `x_2046035157631787301`, `x_1759785796498800917`, plus `<a ` / email-leak cleanup across `11` print records (`x_2103276129050406959`, `x_2013815357635756436`, `x_1977935160956862565`, `x_1959804109600821482`, `x_1940590225564356812`, `x_1938054366671548766`, `x_1905114923279270300`, `x_1879126873499959519`, `x_1861248312680333403`, `x_1813444253898645903`, `x_1723191366803755213`).
- `x_1744564368233394416` verified isolated from Subhash Pathak's column (both image & body).

### Broadsheet Cropping / Column Isolation (all visually verified via `read_file`)
- **Pure rectangular crops:** `after-jd-u-mp-rjd-mlc-questions-caste-survey-451180.jpg`, `after-offline-test-relief-bihar-raises-heat-on-truant-teache-230977.jpg`, `corruption-or-diarchy-bihars-varsities-search-for-answers-400335-print.jpg`, `modi-ends-fast-on-cms-assurance-modi-threatens-to-resume-agi-100224.jpg` (deskewed `-0.5°`), `gutter-patna-priorities-change-when-in-power-841856.jpg` (un-spliced Sept 29, 2007 masthead preserved), `219-from-14-nations-awarded-degrees-781051.jpg`, `hc-questions-recruitment-process-of-asst-profs-bsusc-to-file-514578.jpg`, `all-party-meet-on-prohibition-speaker-calls-meeting-on-march-871681-p1.jpg`.
- **White-margin gutter masking (preserving full-width headlines, bylines & photos intact; `image_edit_note` recorded in provenance):** `bjps-first-states-24th-sombre-ceremony-marks-beginning-of-po-392147-p2.jpg`, `govt-will-ensure-water-toevery-farm-indrapuri-barrage-on-tra-221927.jpg`, `govt-building-next-level-network-to-cut-travel-time-jaiswal-971846.jpg`, `nitishs-samriddhi-yatra-from-today-on-10th-yr-of-prohibition-834966.jpg`, `cm-residence-was-once-known-as-extortion-den-800917.jpg`, `two-former-education-ministers-wage-credit-war-on-teachers-r-617908.jpg`, `bedlam-in-bihar-assembly-over-waqf-461449.jpg`, `jd-u-firm-on-17-seats-says-rjd-allies-can-decide-on-rest-394416.jpg`, `nitish-steps-down-samrat-to-take-oath-as-ist-bjp-bihar-532893-p1.jpg`, `first-day-of-session-ends-in-chaos-amid-oppn-stir-086702-p1.jpg`, `india-bloc-rally-a-damp-squib-people-behind-cm-nitish-nda-053015.jpg`, `cm-tears-into-oppn-for-bjps-legislative-setback-787301.jpg`.

### `partial_scan_needs_reacquire` Watchlist (`5` records)
- `x_1371658537516945410-p1` — Low-resolution (`348×373`), right & bottom edges cut off.
- `x_1850012331570495627` — Very narrow low-resolution (`101×557`, `22.6 KB`).
- `x_1370881959895830529` — Left edge clipped + blue X carousel arrow overlay.
- `x_1311196538022932480` — Right ~60% cut off + blue X carousel arrow overlay.
- `x_1372020534460911629` — Top headline cropped off above byline.

### Honest Remaining OCR Follow-Up Backlog
- `x_1861980187409461449` (`bedlam-in-bihar-assembly-over-waqf-461449`) image is cleanly masked, and `validate-site.js` still emits a documented warning (`sw=0.192 < 0.25`) — recommend a dedicated Vision AI verbatim pass on its text plus the remaining lower-OCR `Tesseract OCR` items from Waves 1–10 in a future polish pass (not guessed or fabricated here).
- The `21` cosmetic OCR-garbled print slugs were preserved intact to avoid breaking existing live URLs.

---

## 4. Tier 3 — Provenance Backfill, Validator Hardening & UI Fixes

- **Build pipeline (`site/scripts/build-site-data.js`):** Explicitly emits `content_type` and `is_print_exclusive` on every article.
- **Hardened validator (`site/scripts/validate-site.js`):** Now enforces LF-normalized `articles.json` ↔ disk `.md` parity, valid `Arun Kumar` bylines (no duplicates/editor suffixes/invisible Unicode), zero CRLF, zero leaked bio footers, zero duplicated `PATNA:` leads, zero `# H1` HT suffixes, zero ZWSP, zero boilerplate lines, `>= 80w` minimum (excl. bio unless `partial_scan_needs_reacquire`), explicit `content_type` + `is_print_exclusive` + `transcription_method`, zero orphaned files in `clippings/`, exact magic-byte checks (`.jpg`/`.pdf`/`.png`/`.webp`), `has_pdf_scan` `.pdf`-only enforcement, `has_supporting_document` checks, exact filename casing, and expanded English stopword ratio checks.
- **UI Fixes:**
  - `ProvenanceBar.astro` now renders on **all** article types (HT digital, print broadsheet, and Author's Blog) with edition, canonical/HT link, `X Post ↗`, honest `Wayback Lookup ↗` (when un-timestamped), supporting document image pill, companion cross-link, `Integrity`, `Method`, copyable `SHA-256` fingerprint, archival throwback notice, and partial-scan warning.
  - `ArticleLayout.astro` renders `BroadsheetViewer` cleanly for print exclusives (with transcript accordion) AND companion print scan above expanded HT digital body for `101639552400335`, plus accurate `supporting_document_label` for `101792845822306`.
  - `BroadsheetViewer.astro` hides `.modal-center-pill` on desktop (`>= 769px`), starts lightbox Fit mode at `100%` (removed `115%` initial zoom), uses uncropped `object-fit: contain` inline preview framing (`max-height: 680px`), and renders `canonicalUrl` as `Source ↗`.
  - `Header.astro` sets explicit dark/light nav link colors (`var(--text-primary)`) instead of browser-default blue.
  - `topics/index.astro` fixes `390×844` mobile right-edge card clipping (`minmax(0, 1fr)`, `min-width: 0`, `overflow-wrap`).
  - `archive.astro` dynamically updates year-jump pill counts and visibility when filtering by source.
  - `methodology.astro` updated honestly to distinguish `Wayback Lookup` vs timestamped `Wayback Snapshot`.

---

## 5. Verification Evidence

- **`npm run build` (inside `site/`):** Exit code `0`, **`1,255` pages built in `13.89s`**.
- **Hardened `node site/scripts/validate-site.js`:** Exit code `0`, **`1,243/1,243` SHA-256 verified, `569/569` provenance assets verified, `568` clipping files, `0` orphans, `0` errors, `4` documented OCR `sw` warnings** (`3` flagged `partial_scan_needs_reacquire` + `bedlam-in-bihar-assembly-over-waqf-461449`).
- **Python forensic re-audit (`reaudit.py`, scratch dir):** Exit code `0` — `0` deleted IDs remaining, `0` bad bylines, `0` orphans, `0` bad magic bytes, `0` bio leaks, `0` dup `PATNA:` leads, `0` ZWSP, `0` boilerplate lines, `0` `# H1` HT suffixes, `0` uppercase `PATNA`, `0` `null` `content_type`, `0` missing `transcription_method`/`is_print_exclusive`, `0` CRLF, `0` SHA mismatches, `0` disk mismatches, `0` `<a ` OCR hits, `0` unflagged stubs, `0` duplicate normalized titles, `0` placeholder summaries, `0` wrong-author/ad-bleed leaks.
- **Local built-site browser QA (`http://127.0.0.1:4173/`, `desktop 1280×800` + `mobile 390×844`):** All **9/9** checks passed, **`0` console errors**, **`0` failed network requests (`status >= 400`)**:
  - Home (`1280×800`): Featured lead clean, total `1243`, light/dark nav links high-contrast (not blue), `img.circle-img` carries valid `/images/author/arun_kumar_portrait.jpg` (`HTTP 200`).
  - `101639552400335`: No bio footer in `.article-body`, `ProvenanceBar` shows `SHA-256 Verified`, `Method`, `Copy`, `Wayback Lookup ↗`, `X Post ↗`, companion print scan renders above expanded HT body.
  - `101792845822306`: Renders `JD(U) Expulsion Order (Hindi) ↗` (`HTTP 200`), zero `"PDF Scan"` labels.
  - `x_2138094128936456572`: Uncropped inline preview (`692×581.31px`), lightbox Fit `100%` with `.modal-center-pill` hidden on desktop, `ProvenanceBar` shows `Vision AI Verbatim Transcription`, expanded transcript clean.
  - `x_1178697687278841856` & `x_1178871815378100224`: Co-byline verified; `Archival Throwback Notice:` visibly rendered.
  - `/topics/` (`390×844`): All 5 `.topic-beat-card` elements `right = 359 <= 390`, zero horizontal overflow.
  - `/archive/`: `2026` pill dynamically updates `380` (`All`) → `197` (`Print Exclusive`) → `183` (`Hindustan Times`).
  - `/search/`: Displays `"Showing 1243 of 1243 entries."`.
