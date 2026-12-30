import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataPath = path.join(__dirname, '..', 'src', 'data', 'articles.json');
const inputDir = path.join(__dirname, '..', 'input', 'Periodic_Article_update');
const publicDir = path.join(__dirname, '..', 'public');
const resolvedPublicDir = path.resolve(publicDir);
const clippingsDir = path.join(publicDir, 'documents', 'clippings');

console.log('===============================================================');
console.log('   Running Hardened QA & Integrity Verification Suite');
console.log('===============================================================');

let errors = 0;
let warnings = 0;

if (!fs.existsSync(dataPath)) {
  console.error('[FAIL] articles.json not found! Run npm run build:data first.');
  process.exit(1);
}

const articles = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
console.log(`[Validation] Checking ${articles.length} ingested articles...`);

const STOPWORDS = new Set([
  'the','be','to','of','and','a','in','that','have','i','it','for','not','on','with','he','as','you',
  'do','at','this','but','his','by','from','they','we','say','her','she','or','an','will','my','one',
  'all','would','there','their','what','so','up','out','if','about','who','get','which','go','me',
  'when','make','can','like','time','no','just','him','know','take','into','your','good','some','could',
  'them','see','other','than','then','now','only','its','over','also','after','use','two','how','our',
  'first','well','way','even','new','because','any','these','most','us','is','was','are','were','been',
  'being','has','had','said','did','does','done','may','might','must','shall','should','here','where',
  'why','while','during','before','under','between','through','against','within','without','both','each',
  'more','much','such','very','still','back','many','same','another','those','own','off','down','yet'
]);

function checkMagicBytes(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(12);
  const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
  fs.closeSync(fd);
  if (bytesRead < 4) return { ok: false, reason: 'file too short' };
  if (ext === '.jpg' || ext === '.jpeg') {
    return {
      ok: buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
      reason: `expected JPEG (FF D8 FF), got ${buf.subarray(0, 4).toString('hex')}`
    };
  }
  if (ext === '.pdf') {
    return {
      ok: buf.subarray(0, 4).toString('ascii') === '%PDF',
      reason: `expected %PDF, got ${buf.subarray(0, 4).toString('hex')}`
    };
  }
  if (ext === '.png') {
    return {
      ok: buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47,
      reason: `expected PNG, got ${buf.subarray(0, 4).toString('hex')}`
    };
  }
  if (ext === '.webp') {
    return {
      ok: buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP',
      reason: `expected WEBP, got ${buf.subarray(0, 12).toString('hex')}`
    };
  }
  return { ok: true, reason: '' };
}

function stripBioAndLead(text) {
  let body = text.replace(/\r\n/g, '\n');
  body = body.replace(/^# [^\n]+\n+(?:\*\*[^*]+\*\*\s*—\s*)?/, '');
  body = body.replace(/Arun Kumar is Senior Assistant Editor with Hindustan Times\.[\s\S]*$/i, '');
  return body.trim();
}

function countWords(text) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function stopwordRatio(text) {
  const words = text.toLowerCase().match(/[a-z]+/g) || [];
  if (words.length < 30) return 1.0;
  let hits = 0;
  for (const w of words) {
    if (STOPWORDS.has(w)) hits++;
  }
  return hits / words.length;
}

// 1. Check duplicate slugs
const slugSet = new Set();
for (const art of articles) {
  if (slugSet.has(art.slug)) {
    console.error(`[FAIL] Duplicate slug detected: ${art.slug}`);
    errors++;
  }
  slugSet.add(art.slug);
}

// 2. Build index of on-disk content files in Periodic_Article_update packages
const diskContentMap = new Map();
if (fs.existsSync(inputDir)) {
  const packageFolders = fs.readdirSync(inputDir).filter(f => {
    try {
      return fs.statSync(path.join(inputDir, f)).isDirectory();
    } catch {
      return false;
    }
  });

  for (const folder of packageFolders) {
    const contentDir = path.join(inputDir, folder, 'content');
    if (fs.existsSync(contentDir)) {
      const files = fs.readdirSync(contentDir).filter(f => f.endsWith('.md'));
      for (const file of files) {
        const slug = path.basename(file, '.md');
        if (!diskContentMap.has(slug)) {
          diskContentMap.set(slug, path.join(contentDir, file));
        }
      }
    }
  }
}
console.log(`[Validation] Indexed ${diskContentMap.size} content files across update packages on disk.`);

// 3. Full per-article integrity, schema, authorship, body parity & SHA-256 verification
let verifiedHashes = 0;
let activeClippings = new Set();
const VALID_CONTENT_TYPES = new Set(['print_exclusive', 'ht_dispatch', 'author_blog']);

for (const art of articles) {
  if (!art.title || art.title.length < 5) {
    console.error(`[FAIL] Missing or invalid title for ${art.slug}`);
    errors++;
  }
  if (/\|\s*(?:Hindustan Times|India News|Patna News)\s*$/i.test(art.title || '')) {
    console.error(`[FAIL] Un-cleaned HT suffix in title for ${art.slug}: ${art.title}`);
    errors++;
  }
  if (!art.published_at || isNaN(new Date(art.published_at).getTime())) {
    console.error(`[FAIL] Invalid publication date for ${art.slug}: ${art.published_at}`);
    errors++;
  }

  // Byline checks
  const byline = art.byline || '';
  if (!byline) {
    console.error(`[FAIL] Missing byline for ${art.slug}`);
    errors++;
  } else {
    if (!byline.includes('Arun Kumar')) {
      console.error(`[FAIL] Byline does not contain "Arun Kumar" for ${art.slug}: "${byline}"`);
      errors++;
    }
    if (/Arun Kumar\s+Arun Kumar|Edited by/i.test(byline)) {
      console.error(`[FAIL] Malformed byline (duplicate/editor suffix) for ${art.slug}: "${byline}"`);
      errors++;
    }
    if (/[\u00a0\u2009\u200b\u200c\u200d\ufeff]/.test(byline)) {
      console.error(`[FAIL] Hidden unicode whitespace in byline for ${art.slug}`);
      errors++;
    }
  }

  // Dateline check
  if (art.dateline === 'PATNA') {
    console.error(`[FAIL] Uppercase PATNA dateline for ${art.slug}`);
    errors++;
  }

  // Explicit content_type & provenance fields
  if (!VALID_CONTENT_TYPES.has(art.content_type)) {
    console.error(`[FAIL] Missing or invalid content_type for ${art.slug}: ${art.content_type}`);
    errors++;
  }
  const prov = art.provenance;
  const ps = prov?.primary_source;
  const vf = prov?.verification;
  if (!prov || !ps || !ps.canonical_url) {
    console.error(`[FAIL] Missing primary provenance canonical URL for ${art.slug}`);
    errors++;
  }
  if (typeof ps?.is_print_exclusive !== 'boolean') {
    console.error(`[FAIL] Missing boolean primary_source.is_print_exclusive for ${art.slug}`);
    errors++;
  }
  if (!vf?.transcription_method) {
    console.error(`[FAIL] Missing verification.transcription_method for ${art.slug}`);
    errors++;
  }
  if (!vf?.content_sha256) {
    console.error(`[FAIL] Missing SHA-256 content verification hash for ${art.slug}`);
    errors++;
    continue;
  }

  if (!art.body_markdown || art.body_markdown.length < 20) {
    console.error(`[FAIL] Missing or truncated body_markdown for ${art.slug}`);
    errors++;
    continue;
  }

  // Disk parity (LF-normalized)
  const diskPath = diskContentMap.get(art.slug);
  let contentToVerify = art.body_markdown;
  if (diskPath) {
    try {
      const diskContent = fs.readFileSync(diskPath, 'utf8');
      if (!diskContent || diskContent.length < 20) {
        console.error(`[FAIL] On-disk content corrupted or empty for ${art.slug} (${diskPath})`);
        errors++;
      }
      if (diskContent.includes('\r\n')) {
        console.error(`[FAIL] CRLF line endings detected on disk for ${art.slug}`);
        errors++;
      }
      const normDisk = diskContent.replace(/\r\n/g, '\n');
      const normJson = art.body_markdown.replace(/\r\n/g, '\n');
      if (normDisk !== normJson) {
        console.error(`[FAIL] body_markdown diverges from on-disk .md for ${art.slug}`);
        errors++;
      }
      contentToVerify = normDisk;
    } catch (err) {
      console.error(`[FAIL] Error reading on-disk content for ${art.slug}: ${err.message}`);
      errors++;
    }
  } else {
    console.error(`[FAIL] On-disk content markdown not found for ${art.slug}`);
    errors++;
  }

  // Content hygiene checks
  const normContent = contentToVerify.replace(/\r\n/g, '\n');
  const h1Match = normContent.match(/^# ([^\n]+)\n+/);
  if (h1Match && /\|\s*(?:Hindustan Times|India News|Patna News)\s*$/i.test(h1Match[1])) {
    console.error(`[FAIL] Un-cleaned HT suffix in # H1 for ${art.slug}: ${h1Match[1]}`);
    errors++;
  }
  if (/[\u200b\u200c\u200d\ufeff]/.test(normContent)) {
    console.error(`[FAIL] Zero-width/BOM unicode leak in body for ${art.slug}`);
    errors++;
  }
  if (/Arun Kumar is Senior Assistant Editor with Hindustan Times\./i.test(normContent)) {
    console.error(`[FAIL] Leaked HT author-bio footer in body for ${art.slug}`);
    errors++;
  }
  if (/Click here for full coverage of Bihar Assembly Election/i.test(normContent)) {
    console.error(`[FAIL] Leaked HT election boilerplate in body for ${art.slug}`);
    errors++;
  }
  if (/\*\*Patna\*\*\s*—\s*(?:PATNA|Patna)\s*(?::|\n\n)/.test(normContent)) {
    console.error(`[FAIL] Duplicated PATNA: lead after dateline for ${art.slug}`);
    errors++;
  }

  // Minimum word count excluding author bio
  const cleanBodyNoBio = stripBioAndLead(normContent);
  const wcNoBio = countWords(cleanBodyNoBio);
  const needsReacquire = Boolean(vf.partial_scan_needs_reacquire);
  if (wcNoBio < 80) {
    if (needsReacquire) {
      console.warn(`[WARN] Partial scan (<80w, flagged partial_scan_needs_reacquire): ${art.slug} (${wcNoBio}w)`);
      warnings++;
    } else {
      console.error(`[FAIL] Stub body (<80 words excl. bio) for ${art.slug}: ${wcNoBio}w`);
      errors++;
    }
  }

  // Print OCR stopword ratio gate
  if (art.is_print_exclusive && wcNoBio >= 80) {
    const sw = stopwordRatio(cleanBodyNoBio);
    if (sw < 0.25) {
      if (needsReacquire) {
        console.warn(`[WARN] Low OCR sw (${sw.toFixed(3)}) on partial_scan_needs_reacquire: ${art.slug}`);
        warnings++;
      } else {
        console.warn(`[WARN] Low OCR stopword ratio (${sw.toFixed(3)} < 0.25) for ${art.slug}`);
        warnings++;
      }
    }
  }

  // Cryptographic SHA-256 verification (exact stripped-H1-and-dateline convention)
  const expectedHash = vf.content_sha256;
  const headerMatch = normContent.match(/^# [^\n]+\n\n(?:\*\*[^*]+\*\*\s*—\s*)?/);
  const bodyTextA = headerMatch ? normContent.slice(headerMatch[0].length) : normContent;
  const hashA = crypto.createHash('sha256').update(bodyTextA, 'utf8').digest('hex');

  if (expectedHash === hashA) {
    verifiedHashes++;
  } else {
    console.error(`[FAIL] SHA-256 mismatch (body_stripped_h1_and_dateline) for ${art.slug}! Expected ${expectedHash}, got ${hashA}`);
    errors++;
  }
}
console.log(`[Validation] Cryptographically verified ${verifiedHashes}/${articles.length} article content SHA-256 hashes.`);

// 3b. Verify document provenance assets (clipping / pdf / supporting document) + magic bytes + case sensitivity
let checkedAssets = 0;
let verifiedAssets = 0;
for (const art of articles) {
  const docProv = art.provenance?.document_provenance;
  if (!docProv) continue;
  const checks = [
    ['has_clipping_image', docProv.has_clipping_image, 'clipping_public_url', docProv.clipping_public_url, false],
    ['has_pdf_scan', docProv.has_pdf_scan, 'pdf_public_url', docProv.pdf_public_url, true],
    ['has_supporting_document', docProv.has_supporting_document, 'supporting_document_public_url', docProv.supporting_document_public_url, false],
  ];
  for (const [flagLabel, flagVal, label, assetUrl, mustBePdf] of checks) {
    if (flagVal === true && !assetUrl) {
      console.error(`[FAIL] ${flagLabel} is true but ${label} is missing for ${art.slug}`);
      errors++;
      continue;
    }
    if (!assetUrl) continue;
    checkedAssets++;
    const rawUrl = String(assetUrl);
    if (label === 'clipping_public_url') {
      activeClippings.add(path.basename(rawUrl.split(/[?#]/)[0]));
    }
    if (mustBePdf && !/\.pdf(?:$|[?#])/i.test(rawUrl)) {
      console.error(`[FAIL] ${flagLabel}: true must point to a .pdf file for ${art.slug}: ${rawUrl}`);
      errors++;
      continue;
    }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:|^\/\//.test(rawUrl)) {
      console.error(`[FAIL] External or non-local ${label} is not allowed under site/public/ for ${art.slug}: ${assetUrl}`);
      errors++;
      continue;
    }
    let decoded;
    try {
      decoded = decodeURIComponent(rawUrl.split(/[?#]/)[0]);
    } catch {
      console.error(`[FAIL] Malformed URL encoding in ${label} for ${art.slug}: ${assetUrl}`);
      errors++;
      continue;
    }
    if (decoded.includes('\0')) {
      console.error(`[FAIL] Invalid null byte in ${label} for ${art.slug}: ${assetUrl}`);
      errors++;
      continue;
    }
    const relPath = decoded.replace(/^\/+/, '');
    const assetPath = path.resolve(resolvedPublicDir, relPath);
    if (!assetPath.startsWith(resolvedPublicDir + path.sep)) {
      console.error(`[FAIL] Invalid ${label} path outside site/public/ for ${art.slug}: ${assetUrl}`);
      errors++;
      continue;
    }
    if (!fs.existsSync(assetPath)) {
      console.error(`[FAIL] Missing ${label} asset for ${art.slug}: ${assetUrl}`);
      errors++;
      continue;
    }
    const stat = fs.statSync(assetPath);
    if (!stat.isFile() || stat.size === 0) {
      console.error(`[FAIL] Invalid or 0-byte ${label} asset for ${art.slug}: ${assetUrl}`);
      errors++;
      continue;
    }
    const magic = checkMagicBytes(assetPath);
    if (!magic.ok) {
      console.error(`[FAIL] Magic-byte mismatch for ${label} (${art.slug}): ${rawUrl} (${magic.reason})`);
      errors++;
      continue;
    }
    // Enforce exact segment casing for Linux/Cloudflare Pages
    const segments = path.relative(resolvedPublicDir, assetPath).split(path.sep);
    let curDir = resolvedPublicDir;
    let caseOk = true;
    for (const seg of segments) {
      if (!fs.readdirSync(curDir).includes(seg)) {
        console.error(`[FAIL] Case mismatch in ${label} for ${art.slug}: ${assetUrl} (segment "${seg}")`);
        errors++;
        caseOk = false;
        break;
      }
      curDir = path.join(curDir, seg);
    }
    if (caseOk) verifiedAssets++;
  }
}

// 3c. Enforce zero orphaned files & magic-byte validity across ALL files in clippings/
let diskClippingsCount = 0;
if (fs.existsSync(clippingsDir)) {
  const files = fs.readdirSync(clippingsDir).filter(f => fs.statSync(path.join(clippingsDir, f)).isFile());
  diskClippingsCount = files.length;
  for (const f of files) {
    if (!activeClippings.has(f)) {
      console.error(`[FAIL] Orphaned file in clippings/: ${f}`);
      errors++;
    }
    const magic = checkMagicBytes(path.join(clippingsDir, f));
    if (!magic.ok) {
      console.error(`[FAIL] Magic-byte mismatch in clippings/${f}: ${magic.reason}`);
      errors++;
    }
  }
}
console.log(`[Validation] Verified ${verifiedAssets}/${checkedAssets} provenance assets and ${diskClippingsCount} clipping files on disk (0 orphans expected).`);

// 4. Check search index
const searchIndexPath = path.join(publicDir, 'search-index.json');
if (!fs.existsSync(searchIndexPath)) {
  console.error('[FAIL] search-index.json missing in public directory.');
  errors++;
} else {
  const index = JSON.parse(fs.readFileSync(searchIndexPath, 'utf8'));
  if (index.length !== articles.length) {
    console.error(`[FAIL] Search index length (${index.length}) does not match articles length (${articles.length})`);
    errors++;
  }
}

console.log('---------------------------------------------------------------');
if (errors === 0) {
  console.log(`[PASS] 100% Hardened Quality Gates Passed! (${articles.length} articles verified, ${warnings} warnings)`);
  process.exit(0);
} else {
  console.error(`[FAIL] Validation failed with ${errors} errors and ${warnings} warnings.`);
  process.exit(1);
}
