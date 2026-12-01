const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const cheerio = require('cheerio');
const TaxonomyClassifier = require('./taxonomy-classifier');

const ROOT_DIR = path.join(__dirname, '..');
const WORD_BLOGS_DIR = path.join(ROOT_DIR, 'site', 'input', 'word_blogs');
const PROCESSED_DIR = path.join(WORD_BLOGS_DIR, 'processed');
const PACKAGE_BASE_DIR = path.join(ROOT_DIR, 'site', 'input', 'Periodic_Article_update');
const BLOG_IMAGES_BASE_DIR = path.join(ROOT_DIR, 'site', 'public', 'images', 'blogs');
const ARTICLES_JSON_PATH = path.join(ROOT_DIR, 'site', 'src', 'data', 'articles.json');
const SITE_CANONICAL_BASE = 'https://ak-89y.pages.dev';

/**
 * Pure-Node ZIP reader supporting stored (method 0) and deflate (method 8) entries.
 * Returns Map<string, Buffer> keyed by normalized forward-slash paths.
 */
function extractZipEntries(buffer) {
  const entries = new Map();
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error('Invalid or empty .docx buffer');
  }

  // Locate End of Central Directory (EOCD: 0x06054b50) scanning backwards
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('ZIP End of Central Directory not found (not a valid .docx archive)');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  let cursor = centralDirOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      break;
    }

    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const fileNameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const fileName = buffer
      .toString('utf8', cursor + 46, cursor + 46 + fileNameLen)
      .replace(/\\/g, '/');

    cursor += 46 + fileNameLen + extraLen + commentLen;

    if (fileName.endsWith('/')) continue;

    if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Invalid local file header for ZIP entry: ${fileName}`);
    }

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedData = buffer.subarray(dataStart, dataStart + compressedSize);

    if (compressionMethod === 0) {
      entries.set(fileName, Buffer.from(compressedData));
    } else if (compressionMethod === 8) {
      entries.set(fileName, zlib.inflateRawSync(compressedData));
    } else {
      throw new Error(`Unsupported ZIP compression method ${compressionMethod} for ${fileName}`);
    }
  }

  return entries;
}

/**
 * Helper to return direct child elements of a cheerio DOM node matching tag name(s).
 */
function childElements(node, tagName = null) {
  if (!node || !node.children) return [];
  return node.children.filter(c => c.type === 'tag' && (!tagName || c.name === tagName));
}

/**
 * Helper to find first direct child element matching tag name.
 */
function firstChild(node, tagName) {
  if (!node || !node.children) return null;
  return node.children.find(c => c.type === 'tag' && c.name === tagName) || null;
}

/**
 * Recursively find all descendant tag elements matching tagName.
 */
function findDescendants(node, tagName, acc = []) {
  if (!node || !node.children) return acc;
  for (const child of node.children) {
    if (child.type === 'tag') {
      if (child.name === tagName) acc.push(child);
      findDescendants(child, tagName, acc);
    }
  }
  return acc;
}

function getAttr(node, name) {
  return node && node.attribs ? node.attribs[name] : undefined;
}

function parseStylesMap(entries) {
  const styleMap = new Map();
  const stylesBuf = entries.get('word/styles.xml');
  if (!stylesBuf) return styleMap;

  const $ = cheerio.load(stylesBuf.toString('utf8'), { xmlMode: true });
  const root = $.root()[0];
  for (const styleEl of findDescendants(root, 'w:style')) {
    const styleId = getAttr(styleEl, 'w:styleId');
    const nameEl = firstChild(styleEl, 'w:name');
    const styleName = nameEl ? getAttr(nameEl, 'w:val') : null;
    if (styleId) {
      styleMap.set(styleId, (styleName || styleId).toLowerCase());
    }
  }
  return styleMap;
}

function parseRelsMap(entries) {
  const relsMap = new Map();
  const relsBuf = entries.get('word/_rels/document.xml.rels');
  if (!relsBuf) return relsMap;

  const $ = cheerio.load(relsBuf.toString('utf8'), { xmlMode: true });
  const root = $.root()[0];
  for (const relEl of findDescendants(root, 'Relationship')) {
    const id = getAttr(relEl, 'Id');
    const target = getAttr(relEl, 'Target');
    const type = getAttr(relEl, 'Type') || '';
    const targetMode = getAttr(relEl, 'TargetMode') || '';
    if (id && target) {
      relsMap.set(id, { target, type, targetMode });
    }
  }
  return relsMap;
}

function parseNumberingMap(entries) {
  const numFmtByAbstractId = new Map();
  const numIdToFmt = new Map();
  const numBuf = entries.get('word/numbering.xml');
  if (!numBuf) return numIdToFmt;

  const $ = cheerio.load(numBuf.toString('utf8'), { xmlMode: true });
  const root = $.root()[0];

  for (const absEl of findDescendants(root, 'w:abstractNum')) {
    const absId = getAttr(absEl, 'w:abstractNumId');
    const lvl0 = findDescendants(absEl, 'w:lvl').find(l => getAttr(l, 'w:ilvl') === '0') || firstChild(absEl, 'w:lvl');
    const fmtEl = lvl0 ? firstChild(lvl0, 'w:numFmt') : null;
    const fmtVal = fmtEl ? (getAttr(fmtEl, 'w:val') || '').toLowerCase() : 'bullet';
    if (absId) {
      numFmtByAbstractId.set(absId, fmtVal === 'bullet' ? 'ul' : 'ol');
    }
  }

  for (const numEl of findDescendants(root, 'w:num')) {
    const numId = getAttr(numEl, 'w:numId');
    const absRef = firstChild(numEl, 'w:abstractNumId');
    const absId = absRef ? getAttr(absRef, 'w:val') : null;
    if (numId && absId && numFmtByAbstractId.has(absId)) {
      numIdToFmt.set(numId, numFmtByAbstractId.get(absId));
    }
  }

  return numIdToFmt;
}

function isRunFlagEnabled(rPrEl, flagTag) {
  if (!rPrEl) return false;
  const el = firstChild(rPrEl, flagTag);
  if (!el) return false;
  const val = getAttr(el, 'w:val');
  if (val === undefined) return true;
  return val !== '0' && val.toLowerCase() !== 'false';
}

function normalizeImageExt(targetPath) {
  const ext = path.extname(targetPath || '').toLowerCase().replace(/^\./, '');
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) {
    return ext === 'jpeg' ? 'jpg' : ext;
  }
  return 'png';
}

function resolveZipMediaPath(target) {
  if (!target) return '';
  const cleaned = target.replace(/\\/g, '/').replace(/^\/+/, '');
  if (cleaned.startsWith('word/')) return cleaned;
  if (cleaned.startsWith('../')) return cleaned.replace(/^\.\.\//, '');
  return `word/${cleaned}`;
}

/**
 * Merges adjacent inline segments with identical (bold, italic, href)
 * and renders clean Markdown without touching internal text content.
 */
function renderSegmentsToMarkdown(segments) {
  const merged = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.bold === seg.bold &&
      prev.italic === seg.italic &&
      prev.href === seg.href &&
      !seg.text.includes('\n') &&
      !prev.text.includes('\n')
    ) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }

  return merged
    .map(seg => {
      if (seg.text === '\n') return '\n';
      const leadMatch = seg.text.match(/^\s*/);
      const trailMatch = seg.text.match(/\s*$/);
      const lead = leadMatch ? leadMatch[0] : '';
      const trail = trailMatch ? trailMatch[0] : '';
      const core = seg.text.slice(lead.length, seg.text.length - trail.length);
      if (!core) return seg.text;

      let formatted = core;
      if (seg.bold && seg.italic) {
        formatted = `***${formatted}***`;
      } else if (seg.bold) {
        formatted = `**${formatted}**`;
      } else if (seg.italic) {
        formatted = `*${formatted}*`;
      }

      if (seg.href) {
        formatted = `[${formatted}](${seg.href})`;
      }

      return `${lead}${formatted}${trail}`;
    })
    .join('');
}

/**
 * Parses a .docx file into ordered content blocks and extracted images.
 */
function parseDocx(docxPath) {
  const fileBuf = fs.readFileSync(docxPath);
  const entries = extractZipEntries(fileBuf);
  const docBuf = entries.get('word/document.xml');
  if (!docBuf) {
    throw new Error(`Missing word/document.xml inside ${path.basename(docxPath)}`);
  }

  const styleMap = parseStylesMap(entries);
  const relsMap = parseRelsMap(entries);
  const numMap = parseNumberingMap(entries);

  const $ = cheerio.load(docBuf.toString('utf8'), { xmlMode: true });
  const root = $.root()[0];
  const docEl = firstChild(root, 'w:document') || root;
  const bodyEl = firstChild(docEl, 'w:body');
  if (!bodyEl) {
    throw new Error(`Missing w:body inside ${path.basename(docxPath)}`);
  }

  const blocks = [];
  const extractedImages = [];
  let imageCounter = 0;

  function registerImageByRelId(relId, altText) {
    const rel = relsMap.get(relId);
    if (!rel || !rel.target) return null;
    const zipPath = resolveZipMediaPath(rel.target);
    const imgBuf = entries.get(zipPath);
    if (!imgBuf) return null;

    imageCounter += 1;
    const ext = normalizeImageExt(rel.target);
    const filename = `image-${imageCounter}.${ext}`;
    const cleanAlt = (altText || '').replace(/[\r\n]+/g, ' ').trim();
    const imgObj = {
      index: imageCounter,
      relId,
      zipPath,
      filename,
      ext,
      alt: cleanAlt || `Figure ${imageCounter}`,
      buffer: imgBuf
    };
    extractedImages.push(imgObj);
    return imgObj;
  }

  function processRun(runEl, href, segments, inlineImages) {
    const rPr = firstChild(runEl, 'w:rPr');
    const bold = isRunFlagEnabled(rPr, 'w:b');
    const italic = isRunFlagEnabled(rPr, 'w:i');

    for (const child of childElements(runEl)) {
      if (child.name === 'w:t') {
        const text = $(child).text();
        if (text.length > 0) {
          segments.push({ text, bold, italic, href });
        }
      } else if (child.name === 'w:tab') {
        segments.push({ text: ' ', bold: false, italic: false, href });
      } else if (child.name === 'w:br' || child.name === 'w:cr') {
        segments.push({ text: '\n', bold: false, italic: false, href: null });
      } else if (child.name === 'w:drawing') {
        const docPr = findDescendants(child, 'wp:docPr')[0];
        const descr = docPr ? (getAttr(docPr, 'descr') || getAttr(docPr, 'title') || getAttr(docPr, 'name') || '') : '';
        const blips = findDescendants(child, 'a:blip');
        for (const blip of blips) {
          const rEmbed = getAttr(blip, 'r:embed') || getAttr(blip, 'r:link');
          if (rEmbed) {
            const img = registerImageByRelId(rEmbed, descr);
            if (img) inlineImages.push(img);
          }
        }
      } else if (child.name === 'w:pict') {
        const imgDatas = findDescendants(child, 'v:imagedata');
        for (const imgData of imgDatas) {
          const rId = getAttr(imgData, 'r:id');
          const alt = getAttr(imgData, 'o:title') || '';
          if (rId) {
            const img = registerImageByRelId(rId, alt);
            if (img) inlineImages.push(img);
          }
        }
      }
    }
  }

  function processParagraph(pEl) {
    const pPr = firstChild(pEl, 'w:pPr');
    const pStyleEl = pPr ? firstChild(pPr, 'w:pStyle') : null;
    const rawStyleId = pStyleEl ? getAttr(pStyleEl, 'w:val') : '';
    const styleName = (styleMap.get(rawStyleId) || rawStyleId || '').toLowerCase();
    const numPr = pPr ? firstChild(pPr, 'w:numPr') : null;

    let blockType = 'paragraph';
    if (styleName === 'title' || styleName === 'heading 1' || styleName === 'heading1') {
      blockType = 'h1';
    } else if (styleName === 'heading 2' || styleName === 'heading2') {
      blockType = 'h2';
    } else if (styleName === 'heading 3' || styleName === 'heading3') {
      blockType = 'h3';
    } else if (styleName === 'heading 4' || styleName === 'heading4') {
      blockType = 'h4';
    } else if (styleName === 'quote' || styleName === 'intense quote' || styleName === 'intensequote' || styleName === 'block text') {
      blockType = 'quote';
    } else if (numPr) {
      const numIdEl = firstChild(numPr, 'w:numId');
      const numId = numIdEl ? getAttr(numIdEl, 'w:val') : null;
      blockType = (numId && numMap.get(numId)) || (styleName.includes('number') ? 'ol' : 'ul');
    } else if (styleName.includes('list bullet')) {
      blockType = 'ul';
    } else if (styleName.includes('list number')) {
      blockType = 'ol';
    }

    const segments = [];
    const inlineImages = [];

    for (const child of childElements(pEl)) {
      if (child.name === 'w:r') {
        processRun(child, null, segments, inlineImages);
      } else if (child.name === 'w:hyperlink') {
        const relId = getAttr(child, 'r:id');
        const rel = relId ? relsMap.get(relId) : null;
        const href = rel && rel.target ? rel.target : null;
        for (const hRun of childElements(child, 'w:r')) {
          processRun(hRun, href, segments, inlineImages);
        }
      } else if (child.name === 'w:sdt') {
        const sdtContent = firstChild(child, 'w:sdtContent');
        if (sdtContent) {
          for (const sRun of childElements(sdtContent, 'w:r')) {
            processRun(sRun, null, segments, inlineImages);
          }
        }
      }
    }

    const rawPlain = segments.map(s => s.text).join('').replace(/[ \t]+/g, ' ').trim();
    const rawMd = renderSegmentsToMarkdown(segments).trim();

    if (rawPlain.length > 0) {
      blocks.push({
        type: blockType,
        text: rawMd,
        plainText: rawPlain
      });
    }

    for (const img of inlineImages) {
      blocks.push({
        type: 'image',
        image: img
      });
    }
  }

  function processTable(tblEl) {
    const rows = [];
    for (const tr of childElements(tblEl, 'w:tr')) {
      const cells = [];
      for (const tc of childElements(tr, 'w:tc')) {
        const cellTexts = [];
        for (const p of childElements(tc, 'w:p')) {
          const segs = [];
          const imgs = [];
          for (const child of childElements(p)) {
            if (child.name === 'w:r') processRun(child, null, segs, imgs);
          }
          const t = renderSegmentsToMarkdown(segs).trim();
          if (t) cellTexts.push(t);
          for (const img of imgs) {
            blocks.push({ type: 'image', image: img });
          }
        }
        cells.push(cellTexts.join(' ').replace(/\s+/g, ' ').trim());
      }
      if (cells.some(Boolean)) {
        rows.push(cells.join(' — '));
      }
    }
    if (rows.length > 0) {
      blocks.push({
        type: 'paragraph',
        text: rows.join('\n\n'),
        plainText: rows.join('\n\n')
      });
    }
  }

  function walkBodyNodes(container) {
    for (const child of childElements(container)) {
      if (child.name === 'w:p') {
        processParagraph(child);
      } else if (child.name === 'w:tbl') {
        processTable(child);
      } else if (child.name === 'w:sdt') {
        const sdtContent = firstChild(child, 'w:sdtContent');
        if (sdtContent) walkBodyNodes(sdtContent);
      }
    }
  }

  walkBodyNodes(bodyEl);

  return { blocks, extractedImages };
}

/**
 * Parses leading Title + optional Metadata lines (Date, Topic, Subtopic, Summary, Tags, Byline, Dateline)
 * and keeps all remaining blocks verbatim as the body.
 */
function extractTitleMetadataAndBody(blocks, filename) {
  const metadata = {
    date: null,
    topic: null,
    subtopic: null,
    summary: null,
    tags: null,
    byline: null,
    dateline: null
  };

  let title = '';
  const bodyBlocks = [];
  let inHeader = true;

  const metaRegex = /^(?:\*{1,2})?(date|topic|subtopic|summary|tags|byline|dateline)(?:\*{1,2})?\s*:\s*(.+)$/i;

  for (const block of blocks) {
    if (!inHeader) {
      bodyBlocks.push(block);
      continue;
    }

    if (block.type === 'h1' && !title) {
      title = block.plainText.trim();
      continue;
    }

    if (block.type === 'paragraph') {
      const lines = block.plainText
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);

      if (lines.length > 0 && lines.every(l => metaRegex.test(l))) {
        for (const line of lines) {
          const m = line.match(metaRegex);
          if (m) {
            metadata[m[1].toLowerCase()] = m[2].trim();
          }
        }
        continue;
      }

      if (!title) {
        title = block.plainText.trim();
        continue;
      }
    }

    inHeader = false;
    bodyBlocks.push(block);
  }

  if (!title) {
    title = path
      .basename(filename, path.extname(filename))
      .replace(/[-_]+/g, ' ')
      .trim();
  }

  return { title, metadata, bodyBlocks };
}

function generateSlug(title, fallbackFilename) {
  let slug = (title || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 80)
    .replace(/-+$/, '');

  if (!slug) {
    slug = path
      .basename(fallbackFilename, path.extname(fallbackFilename))
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .substring(0, 80) || `blog-${Date.now()}`;
  }
  return slug;
}

function collectExistingSlugs() {
  const slugs = new Set();

  if (fs.existsSync(PACKAGE_BASE_DIR)) {
    const folders = fs.readdirSync(PACKAGE_BASE_DIR).filter(f => {
      try {
        return fs.statSync(path.join(PACKAGE_BASE_DIR, f)).isDirectory();
      } catch {
        return false;
      }
    });

    for (const folder of folders) {
      const recordsDir = path.join(PACKAGE_BASE_DIR, folder, 'records');
      if (!fs.existsSync(recordsDir)) continue;
      for (const file of fs.readdirSync(recordsDir)) {
        if (file.endsWith('.json')) {
          slugs.add(path.basename(file, '.json'));
        }
      }
    }
  }

  if (fs.existsSync(ARTICLES_JSON_PATH)) {
    try {
      const articles = JSON.parse(fs.readFileSync(ARTICLES_JSON_PATH, 'utf8'));
      for (const art of articles) {
        if (art.slug) slugs.add(art.slug);
      }
    } catch {
      // Ignore parse errors on stale cache
    }
  }

  return slugs;
}

function parsePublishDate(dateStr, fallbackDate) {
  if (dateStr) {
    const cleaned = dateStr.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
      return `${cleaned}T06:30:00.000Z`;
    }
    const parsed = new Date(cleaned.replace(/\bIST\b/gi, '+0530'));
    if (!isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return (fallbackDate instanceof Date ? fallbackDate : new Date()).toISOString();
}

function resolveTaxonomy(classifier, title, summary, plainBodyText, metadataTopic, metadataSubtopic, metadataTags) {
  const autoResult = classifier.classify({
    title,
    summary: summary || '',
    body_text: plainBodyText
  });

  let topic = autoResult.topic;
  let subtopic = autoResult.subtopic;

  if (metadataTopic) {
    const target = metadataTopic.toLowerCase().trim();
    const topics = (classifier.taxonomy && classifier.taxonomy.topics) || [];
    const matchedTopic =
      topics.find(t =>
        t.id.toLowerCase() === target ||
        t.slug.toLowerCase() === target ||
        t.title.toLowerCase() === target ||
        (t.short_title && t.short_title.toLowerCase() === target)
      ) ||
      topics.find(t =>
        t.title.toLowerCase().includes(target) ||
        (t.short_title && t.short_title.toLowerCase().includes(target))
      );

    if (matchedTopic) {
      topic = {
        id: matchedTopic.id,
        slug: matchedTopic.slug,
        title: matchedTopic.title
      };

      const subs = matchedTopic.subtopics || [];
      if (metadataSubtopic) {
        const subTarget = metadataSubtopic.toLowerCase().trim();
        const matchedSub =
          subs.find(s =>
            s.id.toLowerCase() === subTarget ||
            s.slug.toLowerCase() === subTarget ||
            s.title.toLowerCase() === subTarget
          ) ||
          subs.find(s => s.title.toLowerCase().includes(subTarget));

        if (matchedSub) {
          subtopic = { id: matchedSub.id, slug: matchedSub.slug, title: matchedSub.title };
        }
      }

      const belongsToMatched = subtopic && subs.some(s => s.id === subtopic.id);
      if (!belongsToMatched && subs.length > 0) {
        subtopic = { id: subs[0].id, slug: subs[0].slug, title: subs[0].title };
      }
    }
  }

  let tags;
  if (metadataTags) {
    tags = metadataTags
      .split(',')
      .map(t => t.trim())
      .filter(Boolean);
  } else {
    tags = (autoResult.tags || []).map(t => (t === 'Hindustan Times' ? "Author's Blog" : t));
  }

  return { topic, subtopic, tags };
}

function formatBodyMarkdown(bodyBlocks, slug) {
  const chunks = [];
  let i = 0;

  while (i < bodyBlocks.length) {
    const b = bodyBlocks[i];

    if (b.type === 'ul') {
      const listLines = [];
      while (i < bodyBlocks.length && bodyBlocks[i].type === 'ul') {
        listLines.push(`- ${bodyBlocks[i].text.replace(/\n+/g, ' ')}`);
        i++;
      }
      chunks.push(listLines.join('\n'));
      continue;
    }

    if (b.type === 'ol') {
      const listLines = [];
      let num = 1;
      while (i < bodyBlocks.length && bodyBlocks[i].type === 'ol') {
        listLines.push(`${num}. ${bodyBlocks[i].text.replace(/\n+/g, ' ')}`);
        num++;
        i++;
      }
      chunks.push(listLines.join('\n'));
      continue;
    }

    if (b.type === 'quote') {
      const quoteLines = b.text.split(/\r?\n/).map(line => `> ${line}`);
      chunks.push(quoteLines.join('\n'));
      i++;
      continue;
    }

    if (b.type === 'h1' || b.type === 'h2') {
      chunks.push(`## ${b.text}`);
      i++;
      continue;
    }

    if (b.type === 'h3') {
      chunks.push(`### ${b.text}`);
      i++;
      continue;
    }

    if (b.type === 'h4') {
      chunks.push(`#### ${b.text}`);
      i++;
      continue;
    }

    if (b.type === 'image') {
      const altSafe = (b.image.alt || `Figure ${b.image.index}`).replace(/[\[\]]/g, '');
      chunks.push(`![${altSafe}](/images/blogs/${slug}/${b.image.filename})`);
      i++;
      continue;
    }

    chunks.push(b.text);
    i++;
  }

  return chunks.join('\n\n').replace(/\r\n/g, '\n').trim();
}

function getRunTimestamp() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}${m}${d}_${hh}${mm}`;
}

function moveToProcessed(srcPath, filename) {
  fs.mkdirSync(PROCESSED_DIR, { recursive: true });
  let destPath = path.join(PROCESSED_DIR, filename);
  if (fs.existsSync(destPath)) {
    const ext = path.extname(filename);
    const stem = path.basename(filename, ext);
    destPath = path.join(PROCESSED_DIR, `${stem}_${Date.now()}${ext}`);
  }
  try {
    fs.renameSync(srcPath, destPath);
  } catch {
    fs.copyFileSync(srcPath, destPath);
    fs.unlinkSync(srcPath);
  }
  return destPath;
}

function ingestWordBlogs() {
  console.log('===============================================================');
  console.log('   Arun Kumar Living Archive — Word (.docx) Blog Ingestion Port');
  console.log('===============================================================');

  if (!fs.existsSync(WORD_BLOGS_DIR)) {
    fs.mkdirSync(WORD_BLOGS_DIR, { recursive: true });
  }

  const docxFiles = fs
    .readdirSync(WORD_BLOGS_DIR)
    .filter(name => {
      if (name.startsWith('~$') || name.startsWith('.')) return false;
      if (!/\.docx$/i.test(name)) return false;
      const fullPath = path.join(WORD_BLOGS_DIR, name);
      return fs.statSync(fullPath).isFile();
    })
    .sort();

  if (docxFiles.length === 0) {
    console.log('[IngestWordBlogs] No new .docx files found in site/input/word_blogs/. Nothing to ingest.');
    return { ingestedCount: 0, skippedCount: 0, packageDir: null };
  }

  console.log(`[IngestWordBlogs] Found ${docxFiles.length} .docx draft(s): ${docxFiles.join(', ')}`);

  const classifier = new TaxonomyClassifier();
  const existingSlugs = collectExistingSlugs();
  const stagedArticles = [];
  let skippedCount = 0;

  for (const filename of docxFiles) {
    const docxPath = path.join(WORD_BLOGS_DIR, filename);
    const fileStat = fs.statSync(docxPath);
    console.log(`\n[IngestWordBlogs] Parsing: ${filename}`);

    const { blocks, extractedImages } = parseDocx(docxPath);
    const { title, metadata, bodyBlocks } = extractTitleMetadataAndBody(blocks, filename);
    const slug = generateSlug(title, filename);

    if (existingSlugs.has(slug)) {
      console.warn(`[IngestWordBlogs] [SKIP] Duplicate slug "${slug}" already exists in archive (file: ${filename}).`);
      skippedCount++;
      continue;
    }

    const plainBodyText = bodyBlocks
      .filter(b => b.type !== 'image' && b.plainText)
      .map(b => b.plainText)
      .join('\n\n')
      .trim();

    if (plainBodyText.length < 20) {
      console.warn(`[IngestWordBlogs] [SKIP] Body text too short (< 20 chars) in ${filename}.`);
      skippedCount++;
      continue;
    }

    const bodyMarkdown = formatBodyMarkdown(bodyBlocks, slug);
    const contentMd = `# ${title}\n\n${bodyMarkdown}\n`;
    const contentSha256 = crypto.createHash('sha256').update(contentMd, 'utf8').digest('hex');

    const firstParagraphBlock = bodyBlocks.find(b => b.type === 'paragraph' && b.plainText);
    const autoSummary = firstParagraphBlock
      ? (firstParagraphBlock.plainText.length > 220
          ? `${firstParagraphBlock.plainText.substring(0, 217).trim()}...`
          : firstParagraphBlock.plainText)
      : title;
    const summary = metadata.summary || autoSummary;

    const { topic, subtopic, tags } = resolveTaxonomy(
      classifier,
      title,
      summary,
      plainBodyText,
      metadata.topic,
      metadata.subtopic,
      metadata.tags
    );

    const publishedAt = parsePublishDate(metadata.date, fileStat.mtime);
    const wordCount = plainBodyText.split(/\s+/).filter(Boolean).length;
    const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));
    const byline = metadata.byline || 'Arun Kumar';
    const dateline = metadata.dateline || 'Patna';
    const canonicalUrl = `${SITE_CANONICAL_BASE}/articles/${slug}/`;
    const articleId = `blog_${slug}`;

    // Write embedded images to site/public/images/blogs/<slug>/
    const savedImagePaths = [];
    if (extractedImages.length > 0) {
      const imgDir = path.join(BLOG_IMAGES_BASE_DIR, slug);
      fs.mkdirSync(imgDir, { recursive: true });
      for (const img of extractedImages) {
        const outImgPath = path.join(imgDir, img.filename);
        fs.writeFileSync(outImgPath, img.buffer);
        savedImagePaths.push(`/images/blogs/${slug}/${img.filename}`);
        console.log(`  [Image] Extracted ${img.zipPath} -> ${outImgPath}`);
      }
    }

    const record = {
      id: articleId,
      slug,
      title,
      summary,
      byline,
      dateline,
      published_at: publishedAt,
      modified_at: publishedAt,
      word_count: wordCount,
      reading_time_minutes: readingTimeMinutes,
      topic,
      subtopic,
      tags,
      source_url: canonicalUrl,
      is_author_blog: true,
      content_type: 'author_blog',
      is_print_edition: false,
      is_print_exclusive: false,
      provenance: {
        primary_source: {
          publication: "Author's Blog",
          edition: 'Original Essay / Commentary',
          canonical_url: canonicalUrl,
          original_article_id: articleId,
          published_at: publishedAt,
          dateline,
          is_author_blog: true
        },
        archival_source: {
          platform: "Author's Own Blog",
          archive_status: 'author_original'
        },
        document_provenance: {
          has_pdf_scan: false,
          pdf_public_url: null,
          pdf_asset_path: null,
          source_docx: filename,
          embedded_images: savedImagePaths
        },
        verification: {
          content_sha256: contentSha256,
          last_verified_at: new Date().toISOString(),
          integrity_status: 'tamper_proof',
          transcription_method: 'Direct Word (.docx) Verbatim Ingestion (Non-Negotiable Body Rule)'
        }
      }
    };

    existingSlugs.add(slug);
    stagedArticles.push({
      record,
      contentMd,
      sourceDocxPath: docxPath,
      sourceFilename: filename
    });
  }

  if (stagedArticles.length === 0) {
    console.log(`\n[IngestWordBlogs] Completed with 0 ingested articles (${skippedCount} skipped).`);
    return { ingestedCount: 0, skippedCount, packageDir: null };
  }

  let runName = `feed_run_blog_${getRunTimestamp()}`;
  let packageDir = path.join(PACKAGE_BASE_DIR, runName);
  if (fs.existsSync(packageDir)) {
    const sec = String(new Date().getSeconds()).padStart(2, '0');
    runName = `${runName}_${sec}`;
    packageDir = path.join(PACKAGE_BASE_DIR, runName);
  }

  const recordsDir = path.join(packageDir, 'records');
  const contentDir = path.join(packageDir, 'content');
  fs.mkdirSync(recordsDir, { recursive: true });
  fs.mkdirSync(contentDir, { recursive: true });

  for (const item of stagedArticles) {
    const { record, contentMd, sourceDocxPath, sourceFilename } = item;
    fs.writeFileSync(
      path.join(recordsDir, `${record.slug}.json`),
      JSON.stringify(record, null, 2),
      'utf8'
    );
    fs.writeFileSync(
      path.join(contentDir, `${record.slug}.md`),
      contentMd,
      'utf8'
    );
    const processedDest = moveToProcessed(sourceDocxPath, sourceFilename);
    console.log(`  [Ingested] ${record.slug} (${record.word_count} words, topic="${record.topic.title}")`);
    console.log(`  [Moved] ${sourceFilename} -> ${path.relative(ROOT_DIR, processedDest)}`);
  }

  const manifest = {
    package_name: runName,
    generated_at: new Date().toISOString(),
    source_type: 'word_blog_ingestion',
    article_count: stagedArticles.length,
    status: 'ready_for_ingestion',
    checksum_algorithm: 'SHA-256',
    articles: stagedArticles.map(({ record }) => ({
      id: record.id,
      slug: record.slug,
      title: record.title,
      is_author_blog: true,
      sha256: record.provenance.verification.content_sha256
    }))
  };

  fs.writeFileSync(
    path.join(packageDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  console.log(`\n[IngestWordBlogs] Package created: ${path.relative(ROOT_DIR, packageDir)}`);
  console.log(`[IngestWordBlogs] Summary: ${stagedArticles.length} ingested, ${skippedCount} skipped.`);

  return {
    ingestedCount: stagedArticles.length,
    skippedCount,
    packageDir,
    runName,
    articles: stagedArticles.map(s => s.record)
  };
}

if (require.main === module) {
  ingestWordBlogs();
}

module.exports = {
  ingestWordBlogs,
  parseDocx,
  extractTitleMetadataAndBody,
  generateSlug
};
