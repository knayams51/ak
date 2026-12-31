const crypto = require('crypto');

class ArticleNormalizer {
  /**
   * Strictly normalizes article text and metadata according to the Non-Negotiable Body Rule.
   * Preserves exact journalistic wording, paragraphs, and datelines without any rewriting.
   */
  normalize(rawArticle) {
    const headline = this.cleanHeadline(rawArticle.headline || rawArticle.title || '');
    const subHeadline = this.cleanString(rawArticle.sub_headline || rawArticle.summary || '');
    const byline = this.cleanByline(rawArticle.byline || 'Arun Kumar');
    const dateline = this.cleanDateline(rawArticle.dateline || 'Patna');
    const url = (rawArticle.url || rawArticle.canonical_url || rawArticle.source_url || '').trim();

    // 1. Exact Paragraph Preservation (with deterministic hygiene stripping)
    let paragraphs = [];
    if (Array.isArray(rawArticle.paragraphs) && rawArticle.paragraphs.length > 0) {
      paragraphs = rawArticle.paragraphs.map(p => this.cleanParagraph(p)).filter(Boolean);
    } else if (rawArticle.body_text) {
      paragraphs = rawArticle.body_text
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .split(/\n\s*\n/)
        .map(p => this.cleanParagraph(p))
        .filter(Boolean);
    }

    paragraphs = this.stripNoiseAndBoilerplate(paragraphs, dateline);

    const cleanBodyText = paragraphs.join('\n\n');

    // 2. Cryptographic Content Hash (SHA-256 of LF body without H1/dateline)
    const contentSha256 = crypto.createHash('sha256').update(cleanBodyText, 'utf8').digest('hex');

    // 3. Slug Generation
    const slug = rawArticle.slug || this.generateSlug(headline, rawArticle.article_id);

    // 4. Standardized ISO Timestamps
    const publishedIso = this.parseDate(rawArticle.published_at);
    const modifiedIso = this.parseDate(rawArticle.modified_at) || publishedIso;

    // 5. Reading Time Calculation (~200 words per minute)
    const wordCount = cleanBodyText.split(/\s+/).filter(Boolean).length;
    const readingTimeMin = Math.max(1, Math.ceil(wordCount / 200));

    return {
      id: rawArticle.article_id || slug,
      slug: slug,
      title: headline,
      summary: subHeadline || (paragraphs[0] ? paragraphs[0].substring(0, 160) + '...' : ''),
      byline: byline,
      dateline: dateline,
      published_at: publishedIso,
      modified_at: modifiedIso,
      word_count: wordCount,
      reading_time_minutes: readingTimeMin,
      source_url: url,
      content_sha256: contentSha256,
      body_text: cleanBodyText,
      paragraphs: paragraphs
    };
  }

  cleanString(str) {
    if (!str) return '';
    return str
      .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
      .replace(/[\u00a0\u2009]/g, ' ')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
  }

  cleanHeadline(str) {
    return this.cleanString(str)
      .replace(/\s*\|\s*(?:Hindustan Times|India News|Patna News).*$/i, '')
      .replace(/\s*-\s*Hindustan Times.*$/i, '')
      .trim();
  }

  cleanByline(str) {
    let b = this.cleanString(str)
      .replace(/^By:?\s*/i, '')
      .replace(/\s*\|\s*Edited by.*$/i, '')
      .replace(/\bArun Kumar(?:\s+Arun Kumar)+\b/gi, 'Arun Kumar')
      .trim();
    return b || 'Arun Kumar';
  }

  cleanDateline(str) {
    const d = this.cleanString(str).replace(/:$/, '').trim();
    if (!d) return 'Patna';
    if (/^PATNA$/i.test(d)) return 'Patna';
    if (d === d.toUpperCase() && /^[A-Z\s]{3,25}$/.test(d)) {
      return d.toLowerCase().replace(/\b[a-z]/g, ch => ch.toUpperCase());
    }
    return d;
  }

  stripNoiseAndBoilerplate(paragraphs, dateline) {
    const filtered = [];
    for (let i = 0; i < paragraphs.length; i++) {
      let p = paragraphs[i];
      if (!p) continue;
      if (/Click here for full coverage of Bihar Assembly Election/i.test(p)) continue;
      if (/^Arun Kumar is (?:a |an )?(?:Senior Assistant |Associate |Deputy |Assistant |Senior )?Editor (?:with|at) Hindustan Times\./i.test(p)) continue;
      if (i === paragraphs.length - 1 && /Read More$/i.test(p) && /journalist|covers|writes regularly|bureau|correspondent|hindustan times/i.test(p)) continue;
      p = p
        .replace(/\s+Arun Kumar is (?:a |an )?(?:Senior Assistant |Associate |Deputy |Assistant |Senior )?Editor (?:with|at) Hindustan Times\.[\s\S]*$/i, '')
        .trim();
      if (p) filtered.push(p);
    }
    if (filtered.length > 0) {
      // Strip duplicated leading dateline (e.g. "PATNA:" or "Patna:") so "**Patna** — " is never doubled
      if (/^patna$/i.test(dateline || '')) {
        filtered[0] = filtered[0].replace(/^(?:PATNA|Patna)\s*:\s*/i, '').trim();
        if (/^(?:PATNA|Patna)$/i.test(filtered[0])) {
          filtered.shift();
        }
      } else if (dateline) {
        const escaped = dateline.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filtered[0] = filtered[0].replace(new RegExp(`^${escaped}\\s*:\\s*`, 'i'), '').trim();
      }
      if (filtered.length > 0 && !filtered[0]) filtered.shift();
    }
    return filtered;
  }

  cleanParagraph(p) {
    if (!p) return '';
    const cleaned = p
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
      .replace(/[\u00a0\u2009]/g, ' ')
      .replace(/\t/g, ' ')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned;
  }

  generateSlug(headline, id) {
    let slug = headline
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .substring(0, 80);

    if (!slug) slug = 'article';
    if (id) {
      const shortId = id.toString().slice(-6);
      slug = `${slug}-${shortId}`;
    }
    return slug;
  }

  parseDate(dateStr) {
    if (!dateStr) return new Date().toISOString();
    try {
      const sanitized = String(dateStr)
        .replace(/\bIST\b/gi, '+0530')
        .replace(/\s+/g, ' ')
        .trim();
      const d = new Date(sanitized);
      if (!isNaN(d.getTime())) {
        return d.toISOString();
      }
    } catch (e) {}
    return new Date().toISOString();
  }
}

module.exports = ArticleNormalizer;
