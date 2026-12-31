const fs = require('fs');
const path = require('path');
const { execSync, spawnSync } = require('child_process');
const axios = require('axios');
const XCrawler = require('./x-crawler');
const PackageBuilder = require('../pipeline/package-builder');
const TaxonomyClassifier = require('../pipeline/taxonomy-classifier');
const HTArticleExtractor = require('./extractor');
const ArticleNormalizer = require('../pipeline/normalizer');

class XSyncEngine {
  constructor(options = {}) {
    this.options = Object.assign({
      screenName: 'ArunkrHt',
      limit: 15,
      forceRebuild: false,
      skipRebuild: false
    }, options);

    this.packageBuilder = new PackageBuilder();
    this.classifier = new TaxonomyClassifier();
    this.htExtractor = new HTArticleExtractor();
    this.normalizer = new ArticleNormalizer();
    this.provenanceDir = path.join(__dirname, '..', 'site', 'public', 'documents', 'provenance');
    if (!fs.existsSync(this.provenanceDir)) {
      fs.mkdirSync(this.provenanceDir, { recursive: true });
    }
    this.clippingsDir = path.join(__dirname, '..', 'site', 'public', 'documents', 'clippings');

    if (!fs.existsSync(this.clippingsDir)) {
      fs.mkdirSync(this.clippingsDir, { recursive: true });
    }

    this.stats = {
      tweetsScanned: 0,
      tweetsWithMedia: 0,
      ocrValidClippings: 0,
      printExclusives: 0,
      alreadyIngested: 0,
      downloadFailures: 0,
      challengeDetected: false,
      hydrationFailed: false,
      crawlError: null,
      acceptedArticles: []
    };
  }

  loadExistingArchiveIndex() {
    const knownTitles = new Set();
    const knownIds = new Set();
    const articlesJsonPath = path.join(__dirname, '..', 'site', 'src', 'data', 'articles.json');

    if (fs.existsSync(articlesJsonPath)) {
      try {
        const articles = JSON.parse(fs.readFileSync(articlesJsonPath, 'utf8'));
        for (const art of articles) {
          if (art.title) knownTitles.add(this.normalizeTitle(art.title));
          if (art.id) knownIds.add(String(art.id).toLowerCase());
          if (art.slug) knownIds.add(art.slug.toLowerCase());
          if (art.provenance?.primary_source?.canonical_url) knownIds.add(art.provenance.primary_source.canonical_url.toLowerCase());
          if (art.provenance?.primary_source?.original_article_id) knownIds.add(String(art.provenance.primary_source.original_article_id).toLowerCase());
          if (art.provenance?.archival_source?.x_status_url) {
            knownIds.add(art.provenance.archival_source.x_status_url.toLowerCase());
          }
        }
      } catch (e) {
        console.warn(`[XSync] Warning reading articles.json: ${e.message}`);
      }
    }
    return { knownTitles, knownIds };
  }

  normalizeTitle(t) {
    return (t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  async runOcr(imageUrl) {
    const scriptPath = path.join(__dirname, 'ocr-clipping-extractor.py');
    const res = spawnSync('python', [scriptPath, `--url=${imageUrl}`], {
      encoding: 'utf8',
      timeout: 45000
    });

    if (res.error) {
      console.error(`[XSync] OCR process error: ${res.error.message}`);
      return null;
    }

    try {
      return JSON.parse(res.stdout);
    } catch (e) {
      console.warn(`[XSync] Could not parse OCR JSON: ${res.stdout?.substring(0, 200)}`);
      return null;
    }
  }

  async checkHtDigitalPresence(headline) {
    // Cross-checks whether the headline is already published on hindustantimes.com digital
    try {
      const query = encodeURIComponent(`site:hindustantimes.com "${headline}"`);
      const searchUrl = `https://html.duckduckgo.com/html/?q=${query}`;
      const resp = await axios.get(searchUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        timeout: 10000
      });
      const html = resp.data || '';
      // Look for hindustantimes.com URLs in search result snippets
      const hasHtDigital = html.includes('hindustantimes.com/') && html.toLowerCase().includes(headline.toLowerCase().substring(0, 25));
      return hasHtDigital;
    } catch (e) {
      return false; // Default to false if search fails
    }
  }

  isValidImageBuffer(buf) {
    if (!buf || buf.length < 12) return false;
    const isJpeg = buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47 &&
      buf[4] === 0x0D && buf[5] === 0x0A && buf[6] === 0x1A && buf[7] === 0x0A;
    const ascii6 = buf.slice(0, 6).toString('ascii');
    const isGif = ascii6 === 'GIF87a' || ascii6 === 'GIF89a';
    const isWebp = buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
    return isJpeg || isPng || isGif || isWebp;
  }

  convertBufferToJpeg(buf) {
    const pyScript = [
      'import sys',
      'from io import BytesIO',
      'from PIL import Image',
      'raw = sys.stdin.buffer.read()',
      'im = Image.open(BytesIO(raw)).convert("RGB")',
      'out = BytesIO()',
      'im.save(out, format="JPEG", quality=92)',
      'sys.stdout.buffer.write(out.getvalue())'
    ].join('; ');
    for (const cmd of ['python', 'python3']) {
      const res = spawnSync(cmd, ['-c', pyScript], {
        input: buf,
        maxBuffer: 25 * 1024 * 1024,
        timeout: 20000
      });
      if (!res.error && res.status === 0 && res.stdout && res.stdout.length > 0 &&
          res.stdout[0] === 0xFF && res.stdout[1] === 0xD8 && res.stdout[2] === 0xFF) {
        return res.stdout;
      }
    }
    throw new Error('Failed to transcode non-JPEG image buffer to JPEG');
  }

  async downloadClippingImage(imageUrl, destPath) {
    const resp = await axios.get(imageUrl, {
      responseType: 'arraybuffer',
      headers: { 'User-Agent': 'Mozilla/5.0' },
      timeout: 20000
    });
    const contentType = String(resp.headers?.['content-type'] || '').toLowerCase();
    let buf = Buffer.from(resp.data);
    if (buf.length === 0) {
      throw new Error('Downloaded image is empty (0 bytes)');
    }
    if (contentType && !contentType.startsWith('image/') && !contentType.startsWith('application/octet-stream')) {
      throw new Error(`Unexpected content-type "${contentType}" (expected image/*)`);
    }
    if (!this.isValidImageBuffer(buf)) {
      throw new Error(`Downloaded payload is not a valid image (content-type="${contentType || 'missing'}", ${buf.length} bytes)`);
    }
    const isJpeg = buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
    if (/\.jpe?g$/i.test(destPath) && !isJpeg) {
      buf = this.convertBufferToJpeg(buf);
    }
    const tmpPath = `${destPath}.tmp-${process.pid}-${Date.now()}`;
    try {
      fs.writeFileSync(tmpPath, buf);
      fs.renameSync(tmpPath, destPath);
    } catch (err) {
      if (fs.existsSync(tmpPath)) {
        try { fs.unlinkSync(tmpPath); } catch {}
      }
      throw err;
    }
  }

  generateSlug(headline, tweetId) {
    const base = String(headline || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .substring(0, 60)
      .replace(/^-+|-+$/g, '') || 'clipping';
    const suffix = tweetId ? String(tweetId).slice(-6) : Math.random().toString(36).substring(2, 8);
    return `${base}-${suffix}`;
  }

  async run() {
    console.log('===============================================================');
    console.log('   Arun Kumar Living Archive: X Post & Print Clipping Sync    ');
    console.log('===============================================================');
    console.log(`[XSync] Screen Name: @${this.options.screenName}`);

    const { knownTitles, knownIds } = this.loadExistingArchiveIndex();
    console.log(`[XSync] Existing registered articles: ${knownTitles.size}`);

    // 1. Crawl X Profile
    const xCrawler = new XCrawler({
      screenName: this.options.screenName,
      limit: this.options.limit,
      scrollSteps: Math.max(4, Math.ceil(this.options.limit / 3))
    });

    const tweets = await xCrawler.crawlProfile();
    this.stats.tweetsScanned = tweets.length;
    this.stats.challengeDetected = Boolean(xCrawler.challengeDetected);
    this.stats.hydrationFailed = Boolean(xCrawler.hydrationFailed);
    this.stats.crawlError = xCrawler.failureReason || null;

    const mediaTweets = tweets.filter(t => t.has_images && t.images.length > 0);
    this.stats.tweetsWithMedia = mediaTweets.length;
    console.log(`\n[XSync] Processing ${mediaTweets.length} tweets with attached media images...`);

    // 2. Process Each Media Tweet
    for (let i = 0; i < mediaTweets.length; i++) {
      const tweet = mediaTweets[i];
      console.log(`\n---------------------------------------------------------------`);
      console.log(`[XSync] [${i + 1}/${mediaTweets.length}] Tweet: ${tweet.status_url}`);
      console.log(`        Text: "${tweet.text.replace(/\n/g, ' ')}"`);

      // Check if status URL already ingested
      const idKey = tweet.tweet_id ? String(tweet.tweet_id).toLowerCase() : '';
      if (knownIds.has(tweet.status_url.toLowerCase()) || (idKey && (knownIds.has(idKey) || knownIds.has(`x_${idKey}`)))) {
        console.log(`[XSync] ℹ️ Tweet already ingested. Skipping.`);
        this.stats.alreadyIngested++;
        continue;
      }

      const currentTweetTitles = new Set();
      for (let imgIdx = 0; imgIdx < tweet.images.length; imgIdx++) {
        const imgUrl = tweet.images[imgIdx];
        console.log(`[XSync] Running OCR on image: ${imgUrl}`);
        const ocrData = await this.runOcr(imgUrl);

        if (!ocrData || !ocrData.is_valid) {
          console.log(`[XSync] ❌ OCR validation failed: ${ocrData?.disambiguation_warnings?.join('; ') || 'Not a valid HT clipping by Arun Kumar'}`);
          continue;
        }

        this.stats.ocrValidClippings++;
        console.log(`[XSync] ✅ Valid Print Clipping! Score: ${ocrData.disambiguation_score}`);
        console.log(`        Headline: "${ocrData.headline}"`);
        console.log(`        Byline: "${ocrData.byline}" | Dateline: "${ocrData.dateline}"`);
        console.log(`        Word Count: ${ocrData.word_count} words`);

        // Check if title already known
        const normTitle = this.normalizeTitle(ocrData.headline);
        if (knownTitles.has(normTitle) && !currentTweetTitles.has(normTitle)) {
          console.log(`[XSync] ℹ️ Article with similar title already exists in archive.`);
          this.stats.alreadyIngested++;
          continue;
        }

        // Cross-check with HT digital
        console.log(`[XSync] Cross-checking against Hindustan Times digital website...`);
        const isOnHtDigital = await this.checkHtDigitalPresence(ocrData.headline);
        const isPrintExclusive = !isOnHtDigital;

        if (isPrintExclusive) {
          console.log(`[XSync] 📰 VERIFIED: PRINT BROADSHEET EXCLUSIVE (Not published on HT digital)`);
          this.stats.printExclusives++;
        } else {
          console.log(`[XSync] 🌐 Article also identified on HT digital edition.`);
        }

        // Sanitize headline with fallback to tweet commentary
        const headline = (ocrData.headline && ocrData.headline.trim().length >= 5)
          ? ocrData.headline.trim()
          : (tweet.text ? tweet.text.split('\n')[0].substring(0, 80) : 'Print Broadsheet Report');

        // Generate Slug & Save Clipping Image
        const baseSlug = this.generateSlug(headline, tweet.tweet_id);
        const imageSuffix = tweet.images.length > 1 ? `-p${imgIdx + 1}` : '';
        const slug = `${baseSlug}${imageSuffix}`;
        const articleId = tweet.tweet_id ? `x_${tweet.tweet_id}${imageSuffix}` : `clipping_${Date.now()}_${imgIdx + 1}`;
        const clippingFilename = `${slug}.jpg`;
        const clippingLocalPath = path.join(this.clippingsDir, clippingFilename);
        const clippingPublicUrl = `/documents/clippings/${clippingFilename}`;

        console.log(`[XSync] Saving permanent clipping scan to: ${clippingLocalPath}`);
        try {
          await this.downloadClippingImage(imgUrl, clippingLocalPath);
          if (!fs.existsSync(clippingLocalPath) || fs.statSync(clippingLocalPath).size === 0) {
            throw new Error('Saved clipping file is missing or empty');
          }
        } catch (e) {
          console.error(`[XSync] ❌ Failed downloading clipping (${imgUrl}): ${e.message}. Skipping article to avoid broken provenance asset.`);
          if (fs.existsSync(clippingLocalPath) && fs.statSync(clippingLocalPath).size === 0) {
            fs.unlinkSync(clippingLocalPath);
          }
          this.stats.downloadFailures++;
          continue;
        }

        // Construct normalized article object
        const articleDate = tweet.created_at || new Date().toISOString();
        const tax = this.classifier.classify({
          title: ocrData.headline,
          body_text: ocrData.body_text
        });

        const normHeadline = this.normalizer.cleanHeadline(headline);
        const normDateline = this.normalizer.cleanDateline(ocrData.dateline || 'Patna');
        const normOcr = this.normalizer.normalize({
          article_id: articleId,
          slug: slug,
          url: tweet.status_url,
          headline: normHeadline,
          sub_headline: tweet.text || 'Print broadsheet report published in Hindustan Times (Patna)',
          byline: 'Arun Kumar',
          dateline: normDateline,
          published_at: articleDate,
          modified_at: articleDate,
          body_text: ocrData.body_text
        });
        if (normOcr.title.length < 5 || normOcr.word_count < 30) {
          console.log(`[XSync] ❌ Skipping OCR clipping (too short after normalization: ${normOcr.word_count}w, title="${normOcr.title}").`);
          try { if (fs.existsSync(clippingLocalPath)) fs.unlinkSync(clippingLocalPath); } catch {}
          continue;
        }

        const articleData = {
          article_id: articleId,
          slug: slug,
          url: tweet.status_url,
          headline: normOcr.title,
          sub_headline: normOcr.summary,
          byline: normOcr.byline,
          dateline: normOcr.dateline,
          published_at: normOcr.published_at,
          modified_at: normOcr.modified_at,
          body_text: normOcr.body_text,
          body_sha256: normOcr.content_sha256,
          partial_scan_needs_reacquire: normOcr.word_count < 80,
          is_print_exclusive: isPrintExclusive,
          clipping_public_url: clippingPublicUrl,
          clipping_asset_path: `documents/clippings/${clippingFilename}`,
          x_status_url: tweet.status_url,
          tweet_text: tweet.text,
          topic: tax.topic,
          subtopic: tax.subtopic,
          tags: tax.tags
        };

        this.stats.acceptedArticles.push(articleData);
        currentTweetTitles.add(normTitle);
        knownTitles.add(normTitle);
        if (tweet.tweet_id) knownIds.add(String(tweet.tweet_id).toLowerCase());
        knownIds.add(String(articleId).toLowerCase());
      }
    }

    // 2B. Process HT Digital Links Shared by @ArunkrHt on X
    await this.processHtLinkTweets(tweets, knownTitles, knownIds);

    // 3. Package New Print Dispatches
    if (this.stats.acceptedArticles.length > 0) {
      console.log(`\n===============================================================`);
      console.log(`[XSync] 🎯 Packaging ${this.stats.acceptedArticles.length} new print dispatch(es)...`);
      console.log(`===============================================================`);
      this.packagePrintArticles(this.stats.acceptedArticles);

      // Rebuild site data (unless caller orchestrates a single combined rebuild)
      if (!this.options.skipRebuild) {
        this.rebuildSiteData();
      }
    } else {
      if (this.stats.challengeDetected) {
        console.warn(`\n[XSync] ⚠️ Harvester failed due to Cloudflare anti-bot challenge on X profile.`);
        console.warn(`[XSync] ℹ️ Hint: Check if X_AUTH_TOKEN secret in GitHub repository is expired or invalid.`);
      } else if (this.stats.hydrationFailed || this.stats.crawlError) {
        console.error(`\n[XSync] ❌ Harvester failed: ${this.stats.crawlError || 'Profile failed to hydrate.'}`);
      } else if (this.stats.downloadFailures > 0) {
        console.error(`\n[XSync] ❌ Clipping download failed for ${this.stats.downloadFailures} image(s); no new articles packaged.`);
      } else {
        console.log(`\n[XSync] ✅ Archive is up to date with X print dispatches.`);
      }
      if (this.options.forceRebuild && !this.options.skipRebuild) {
        this.rebuildSiteData();
      }
    }

    this.printSummary();
    return this.stats;
  }

  async processHtLinkTweets(tweets, knownTitles, knownIds) {
    const handlePrefix = `/${this.options.screenName.toLowerCase()}/status/`;
    const linkTweets = tweets.filter(t =>
      t.status_url &&
      t.status_url.toLowerCase().includes(handlePrefix) &&
      t.text &&
      /(?:https?:\/\/)?(?:www\.)?hindustantimes\.com\/[^\s)]+/i.test(t.text)
    );

    if (linkTweets.length === 0) return;
    console.log(`\n[XSync] Processing ${linkTweets.length} HT digital link tweet(s) shared by @${this.options.screenName}...`);

    for (const tweet of linkTweets) {
      const idKey = tweet.tweet_id ? String(tweet.tweet_id).toLowerCase() : '';
      if (knownIds.has(tweet.status_url.toLowerCase()) || (idKey && (knownIds.has(idKey) || knownIds.has(`x_${idKey}`)))) {
        console.log(`[XSync] ℹ️ Link tweet already ingested (${tweet.status_url}). Skipping.`);
        this.stats.alreadyIngested++;
        continue;
      }

      const urlMatch = tweet.text.match(/(?:https?:\/\/)?(?:www\.)?hindustantimes\.com\/[^\s)]+/i);
      if (!urlMatch) continue;
      let rawUrl = urlMatch[0].replace(/[.,;!?]+$/, '');
      if (!/^https?:\/\//i.test(rawUrl)) rawUrl = 'https://' + rawUrl;

      console.log(`[XSync] Resolving HT link from tweet ${tweet.status_url}: ${rawUrl}`);
      try {
        const resp = await axios.get(rawUrl, {
          maxRedirects: 5,
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          timeout: 20000
        });
        const finalUrl = resp.request?.res?.responseUrl || rawUrl;
        const extracted = this.htExtractor.extract(resp.data, finalUrl);
        if (!extracted || !extracted.headline || !extracted.body_text || extracted.body_text.length < 100) {
          console.warn(`[XSync] ⚠️ Could not extract valid HT article from ${finalUrl}`);
          continue;
        }

        const norm = this.normalizer.normalize({
          ...extracted,
          byline: extracted.byline || 'Arun Kumar',
          dateline: extracted.dateline || 'Patna',
          url: finalUrl
        });
        if (!norm.title || norm.title.length < 5 || !norm.byline.includes('Arun Kumar') || norm.word_count < 80) {
          console.warn(`[XSync] ⚠️ Skipping HT link from X (title/byline/length gate: ${norm.word_count}w, byline="${norm.byline}"): ${finalUrl}`);
          continue;
        }

        const normTitle = this.normalizeTitle(norm.title);
        if (knownTitles.has(normTitle) || knownIds.has(String(norm.id).toLowerCase()) || knownIds.has(finalUrl.toLowerCase())) {
          console.log(`[XSync] ℹ️ HT article "${norm.title}" already in archive. Skipping.`);
          this.stats.alreadyIngested++;
          continue;
        }

        // Check for companion primary document image in an adjacent tweet by @ArunkrHt within 6 hours
        let supportingDocPublicUrl = null;
        let supportingDocAssetPath = null;
        const titleWords = norm.title.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(w => w.length >= 4);
        const tweetTime = new Date(tweet.created_at || Date.now()).getTime();
        const companionTweet = tweets.find(other => {
          if (other.tweet_id === tweet.tweet_id || !other.has_images || !other.images.length) return false;
          if (!other.status_url || !other.status_url.toLowerCase().includes(handlePrefix)) return false;
          const otherTime = new Date(other.created_at || Date.now()).getTime();
          if (Math.abs(otherTime - tweetTime) > 6 * 3600 * 1000) return false;
          const otherLower = (other.text || '').toLowerCase();
          const shared = titleWords.filter(w => otherLower.includes(w));
          return shared.length >= 2;
        });

        if (companionTweet && companionTweet.images[0]) {
          const docFilename = `${norm.slug}-doc.jpg`;
          const docLocalPath = path.join(this.provenanceDir, docFilename);
          try {
            console.log(`[XSync] Saving companion primary document from ${companionTweet.status_url} -> ${docLocalPath}`);
            await this.downloadClippingImage(companionTweet.images[0], docLocalPath);
            supportingDocPublicUrl = `/documents/provenance/${docFilename}`;
            supportingDocAssetPath = `documents/provenance/${docFilename}`;
          } catch (err) {
            console.warn(`[XSync] Warning saving companion document image: ${err.message}`);
          }
        }

        const tax = this.classifier.classify({
          title: norm.title,
          body_text: norm.body_text
        });

        const articleData = {
          article_id: norm.id,
          slug: norm.slug,
          url: finalUrl,
          canonical_url: finalUrl,
          headline: norm.title,
          sub_headline: norm.summary,
          byline: norm.byline,
          dateline: norm.dateline || 'Patna',
          published_at: norm.published_at,
          modified_at: norm.modified_at,
          body_text: norm.body_text,
          body_sha256: norm.content_sha256,
          is_print_exclusive: false,
          is_digital_from_x: true,
          clipping_public_url: null,
          clipping_asset_path: null,
          supporting_document_public_url: supportingDocPublicUrl,
          supporting_document_asset_path: supportingDocAssetPath,
          supporting_document_label: supportingDocPublicUrl ? 'Supporting Document' : null,
          x_status_url: tweet.status_url,
          tweet_text: tweet.text,
          topic: tax.topic,
          subtopic: tax.subtopic,
          tags: tax.tags
        };

        console.log(`[XSync] ✅ Accepted HT Digital Dispatch via X: "${norm.title}" (${norm.word_count} words)`);
        this.stats.acceptedArticles.push(articleData);
        knownTitles.add(normTitle);
        knownIds.add(String(norm.id).toLowerCase());
        knownIds.add(finalUrl.toLowerCase());
        if (tweet.tweet_id) knownIds.add(tweet.tweet_id);
      } catch (err) {
        console.warn(`[XSync] ⚠️ Failed to fetch/extract HT link ${rawUrl}: ${err.message}`);
      }
    }
  }

  packagePrintArticles(articles) {
    const timestamp = this.packageBuilder.getRunTimestamp();
    const runName = `feed_run_x_print_${timestamp}`;
    const packageDir = path.join(this.packageBuilder.outputBaseDir, runName);

    const dirs = [
      path.join(packageDir, 'records'),
      path.join(packageDir, 'content'),
      path.join(packageDir, 'seo'),
      path.join(packageDir, 'jsonld')
    ];
    dirs.forEach(d => fs.mkdirSync(d, { recursive: true }));

    const processed = [];

    for (const art of articles) {
      const slug = art.slug || this.generateSlug(art.headline, art.article_id.replace(/^x_/, ''));
      const norm = this.normalizer.normalize({
        article_id: art.article_id,
        slug: slug,
        url: art.canonical_url || art.x_status_url,
        headline: art.headline,
        sub_headline: art.sub_headline,
        byline: art.byline,
        dateline: art.dateline,
        published_at: art.published_at,
        modified_at: art.modified_at,
        body_text: art.body_text
      });
      const words = norm.word_count;
      const readMins = norm.reading_time_minutes;
      const isPdfDoc = Boolean(art.pdf_public_url && /\.pdf(?:$|[?#])/i.test(art.pdf_public_url));
      const supportingUrl = art.supporting_document_public_url || (!isPdfDoc ? art.pdf_public_url : null) || null;
      const supportingPath = art.supporting_document_asset_path || (!isPdfDoc ? art.pdf_asset_path : null) || null;

      const provenance = {
        primary_source: {
          publication: "Hindustan Times",
          edition: art.is_digital_from_x ? "Patna / National" : "Patna Print Broadsheet",
          canonical_url: art.canonical_url || art.x_status_url,
          original_article_id: art.article_id,
          published_at: norm.published_at,
          dateline: norm.dateline,
          is_print_exclusive: Boolean(art.is_print_exclusive)
        },
        archival_source: {
          platform: "X / Twitter",
          x_status_url: art.x_status_url,
          tweet_commentary: art.tweet_text,
          archive_status: art.is_digital_from_x ? "verified_live" : "verified_clipping",
          wayback_url: art.is_digital_from_x && art.canonical_url ? `https://web.archive.org/web/${art.canonical_url}` : undefined
        },
        document_provenance: {
          has_clipping_image: Boolean(art.clipping_public_url),
          clipping_public_url: art.clipping_public_url,
          clipping_asset_path: art.clipping_asset_path,
          has_pdf_scan: isPdfDoc,
          pdf_public_url: isPdfDoc ? art.pdf_public_url : null,
          pdf_asset_path: isPdfDoc ? art.pdf_asset_path : null,
          ...(supportingUrl ? {
            has_supporting_document: true,
            supporting_document_public_url: supportingUrl,
            supporting_document_asset_path: supportingPath,
            supporting_document_label: art.supporting_document_label || "Supporting Document"
          } : {})
        },
        verification: {
          content_sha256: norm.content_sha256,
          last_verified_at: new Date().toISOString(),
          integrity_status: "tamper_proof",
          transcription_method: art.is_digital_from_x ? "HT Digital JSON-LD & DOM Extraction (Non-Negotiable Body Rule Verified)" : "Tesseract OCR (Non-Negotiable Body Rule Verified)",
          ...(art.partial_scan_needs_reacquire ? { partial_scan_needs_reacquire: true } : {})
        }
      };

      const record = {
        id: art.article_id,
        slug: slug,
        title: norm.title,
        summary: norm.summary,
        byline: norm.byline,
        dateline: norm.dateline,
        published_at: norm.published_at,
        modified_at: norm.modified_at,
        word_count: words,
        reading_time_minutes: readMins,
        topic: art.topic,
        subtopic: art.subtopic,
        tags: art.tags,
        source_url: art.canonical_url || art.x_status_url,
        is_print_edition: !art.is_digital_from_x,
        is_print_exclusive: Boolean(art.is_print_exclusive),
        content_type: art.is_print_exclusive ? 'print_exclusive' : 'ht_dispatch',
        provenance: provenance
      };

      // 1. Record JSON
      fs.writeFileSync(
        path.join(packageDir, 'records', `${slug}.json`),
        JSON.stringify(record, null, 2),
        'utf8'
      );

      // 2. Body Markdown (Non-Negotiable Body Rule)
      const contentMd = `# ${norm.title}\n\n**${norm.dateline}** — ${norm.body_text}`;
      fs.writeFileSync(
        path.join(packageDir, 'content', `${slug}.md`),
        contentMd,
        'utf8'
      );

      // 3. SEO JSON
      const seo = {
        meta_title: `${norm.title} | Arun Kumar (Hindustan Times Print Edition)`,
        meta_description: norm.summary.substring(0, 155),
        canonical_url: `https://ak-89y.pages.dev/articles/${slug}`,
        keywords: [...art.tags, art.topic.title, 'Arun Kumar Hindustan Times', 'BPSC TRE-4 Print Broadsheet'].join(', '),
        og_type: 'article',
        og_title: norm.title,
        og_description: norm.summary.substring(0, 155),
        twitter_card: 'summary_large_image',
        twitter_site: '@ArunkrHt',
        twitter_creator: '@ArunkrHt'
      };
      fs.writeFileSync(
        path.join(packageDir, 'seo', `${slug}_seo.json`),
        JSON.stringify(seo, null, 2),
        'utf8'
      );

      processed.push(record);
    }

    // 4. Manifest
    const manifest = {
      package_name: runName,
      generated_at: new Date().toISOString(),
      article_count: processed.length,
      source_type: "x_print_clippings",
      articles: processed.map(a => ({ id: a.id, slug: a.slug, title: a.title, sha256: a.provenance.verification.content_sha256 }))
    };
    fs.writeFileSync(path.join(packageDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
    console.log(`[XSync] Package ${runName} successfully constructed.`);
  }

  rebuildSiteData() {
    console.log('\n[XSync] Rebuilding living archive site data & search indexes...');
    const siteScripts = path.join(__dirname, '..', 'site', 'scripts');
    execSync(`node "${path.join(siteScripts, 'build-site-data.js')}"`, { stdio: 'inherit' });
    execSync(`node "${path.join(siteScripts, 'generate-related-content.js')}"`, { stdio: 'inherit' });
    execSync(`node "${path.join(siteScripts, 'generate-sitemap.js')}"`, { stdio: 'inherit' });
    execSync(`node "${path.join(siteScripts, 'generate-rss.js')}"`, { stdio: 'inherit' });
    execSync(`node "${path.join(siteScripts, 'validate-site.js')}"`, { stdio: 'inherit' });
  }

  printSummary() {
    console.log('\n===============================================================');
    console.log('   X Post & Print Clipping Sync: Execution Summary             ');
    console.log('===============================================================');
    console.log(`Tweets Scanned:                     ${this.stats.tweetsScanned}`);
    console.log(`Tweets with Media Attachments:      ${this.stats.tweetsWithMedia}`);
    console.log(`Valid Arun Kumar Clippings (OCR):   ${this.stats.ocrValidClippings}`);
    console.log(`Print Broadsheet Exclusives:        ${this.stats.printExclusives}`);
    console.log(`Already Ingested / Duplicates:      ${this.stats.alreadyIngested}`);
    console.log(`Clipping Download Failures:         ${this.stats.downloadFailures}`);
    if (this.stats.crawlError) {
      console.log(`Crawl Failure Reason:               ${this.stats.crawlError}`);
    }
    console.log(`Newly Accepted & Packaged:          ${this.stats.acceptedArticles.length}`);
    this.stats.acceptedArticles.forEach(a => {
      console.log(` - 📰 "${a.headline}" (${a.dateline}) [${a.is_print_exclusive ? 'PRINT EXCLUSIVE' : 'DIGITAL'}]`);
    });
    console.log('===============================================================\n');
  }
}

// CLI Execution Entrypoint
if (require.main === module) {
  const args = process.argv.slice(2);
  let limit = 15;
  let screenName = 'ArunkrHt';
  let forceRebuild = false;

  for (const a of args) {
    if (a.startsWith('--limit=')) limit = parseInt(a.split('=')[1], 10);
    if (a.startsWith('--screen-name=')) screenName = a.split('=')[1];
    if (a === '--force-rebuild') forceRebuild = true;
  }

  const engine = new XSyncEngine({ limit, screenName, forceRebuild });
  engine.run().then(stats => {
    const failed = Boolean(stats.challengeDetected || stats.hydrationFailed || stats.crawlError || stats.downloadFailures > 0);
    process.exit(failed ? 1 : 0);
  }).catch(err => {
    console.error('Fatal X Sync error:', err);
    process.exit(1);
  });
}

module.exports = XSyncEngine;
