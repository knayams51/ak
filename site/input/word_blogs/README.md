# Word (`.docx`) Blog Ingestion Inbox

Drop Microsoft Word (`.docx`) blog drafts into this folder (`site/input/word_blogs/`) — or upload them to Google Drive (`My Drive > AK_Blog > AK_Blog_Inbox`) if using the Drive bridge — to publish original essays and commentaries directly to **Arun Kumar's Living Archive** as **Author's Blog** posts.

## Word File Format for Writers

Write naturally in Microsoft Word or Google Docs (exported as `.docx`). Keep this simple structure at the top of your document:

1. **Title (Required)**
   - Format the headline using Word **Heading 1** (or **Title** style), **or** simply place the headline as the very first line of the document.

2. **Optional Metadata Lines** *(place immediately below the title, one per line)*
   - `Date: YYYY-MM-DD` *(e.g. `Date: 2026-12-01` — defaults to file/ingestion date if omitted)*
   - `Topic: Higher Education` *(optional — automatically classified via `pipeline/taxonomy-classifier.js` if omitted)*
   - `Subtopic: University Reforms & Governance` *(optional — automatically assigned if omitted)*
   - `Summary: A concise 1–2 sentence lead summary for article cards and SEO.` *(optional — derived from the first paragraph if omitted)*
   - `Tags: Patna University, Higher Education, Governance` *(optional — comma-separated; auto-extracted if omitted)*
   - `Dateline: Patna` *(optional — defaults to `Patna`)*
   - `Byline: Arun Kumar` *(optional — defaults to `Arun Kumar`)*

3. **Body (Verbatim — Non-Negotiable Body Rule)**
   - All remaining paragraphs, subheadings (`Heading 2`, `Heading 3`, `Heading 4`), bulleted and numbered lists, blockquotes, **bold**, *italic*, hyperlinks, and embedded images are preserved verbatim with zero paraphrasing or rewriting.
   - Embedded images in the `.docx` are automatically extracted to `site/public/images/blogs/<slug>/` and rendered inline in the published article.

## Example Draft Layout

```text
[Heading 1] Patna's Higher Education at a Crossroads

Date: 2026-12-01
Topic: Higher Education
Summary: Why institutional autonomy and predictable academic calendars remain the decisive challenge for Bihar's universities.
Tags: Patna University, Higher Education, Academic Reforms

First paragraph of your essay goes here with **bold** or *italic* emphasis preserved verbatim.

[Heading 2] The Case for Governance Reform

Second paragraph and bullet points...
```

## Processing Lifecycle

- Pushing a `.docx` file to `site/input/word_blogs/` triggers `.github/workflows/ingest-word-blogs.yml` (or run `node pipeline/ingest-word-blogs.js` locally).
- Each new draft is converted into a verified package under `site/input/Periodic_Article_update/feed_run_blog_<YYYYMMDD_HHMM>/` containing `records/<slug>.json`, `content/<slug>.md`, and `manifest.json`.
- Duplicate slugs are skipped safely, and processed `.docx` files are moved to `site/input/word_blogs/processed/` so they are never re-ingested.
