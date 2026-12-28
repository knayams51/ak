const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

class XCrawler {
  constructor(options = {}) {
    this.options = Object.assign({
      screenName: 'ArunkrHt',
      limit: 20,
      scrollSteps: 4,
      scrollDelayMs: 2500,
      chromePath: this.findChromePath()
    }, options);
    this.challengeDetected = false;
    this.hydrationFailed = false;
    this.failureReason = null;
  }

  findChromePath() {
    if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
      return process.env.CHROME_PATH;
    }
    const candidates = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    throw new Error('Chrome or Edge executable not found. Please set CHROME_PATH environment variable.');
  }

  async crawlProfile(screenName = null, limit = null) {
    const targetUser = screenName || this.options.screenName;
    const maxTweets = limit || this.options.limit;
    const profileUrl = `https://x.com/${targetUser}`;

    console.log('===============================================================');
    console.log(`   X (Twitter) Profile Harvester: @${targetUser}               `);
    console.log('===============================================================');
    console.log(`[XCrawler] Target URL: ${profileUrl}`);
    console.log(`[XCrawler] Using Browser: ${this.options.chromePath}`);

    const browser = await puppeteer.launch({
      executablePath: this.options.chromePath,
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-blink-features=AutomationControlled',
        '--window-size=1280,900'
      ]
    });

    const harvestedTweets = new Map();

    try {
      const page = await browser.newPage();
      const browserVersion = await browser.version();
      const chromeMajorMatch = browserVersion.match(/(?:Chrome|Edg)\/(\d+)/);
      const chromeMajor = chromeMajorMatch ? chromeMajorMatch[1] : '133';
      await page.setUserAgent(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.0.0 Safari/537.36`);
      await page.setViewport({ width: 1280, height: 900 });

      // Stealth evasion to bypass Cloudflare / bot heuristics in cloud datacenter runners
      await page.evaluateOnNewDocument(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        window.chrome = { runtime: {} };
        Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
        Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
      });

      // Avoid Upgrade-Insecure-Requests and stale Sec-Ch-Ua headers: api.x.com CORS preflight rejects them
      await page.setExtraHTTPHeaders({
        'Accept-Language': 'en-US,en;q=0.9'
      });

      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          const text = msg.text();
          if (/cors|access-control|preflight|upgrade-insecure-requests/i.test(text)) {
            console.warn(`[XCrawler] Browser CORS/network error: ${text}`);
          }
        }
      });

      // Inject auth_token cookie if provided (via env or .env file)
      if (!process.env.X_AUTH_TOKEN) {
        for (const envCandidate of [path.join(__dirname, '..', '.env'), path.join(__dirname, '.env')]) {
          if (fs.existsSync(envCandidate)) {
            const m = fs.readFileSync(envCandidate, 'utf8').match(/^\s*X_AUTH_TOKEN\s*=\s*['"]?([^'"\r\n]+)['"]?/m);
            if (m && m[1]) {
              process.env.X_AUTH_TOKEN = m[1].trim();
              break;
            }
          }
        }
      }
      if (process.env.X_AUTH_TOKEN) {
        console.log(`[XCrawler] Authenticating session via X_AUTH_TOKEN secret...`);
        const tokenVal = process.env.X_AUTH_TOKEN.trim();
        await page.setCookie(
          {
            name: 'auth_token',
            value: tokenVal,
            domain: '.x.com',
            path: '/',
            httpOnly: true,
            secure: true,
            sameSite: 'Lax'
          },
          {
            name: 'auth_token',
            value: tokenVal,
            domain: 'x.com',
            path: '/',
            httpOnly: true,
            secure: true,
            sameSite: 'Lax'
          },
          {
            name: 'auth_token',
            value: tokenVal,
            domain: '.twitter.com',
            path: '/',
            httpOnly: true,
            secure: true,
            sameSite: 'Lax'
          }
        );
      }

      // Block unnecessary heavy resources
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const resourceType = req.resourceType();
        if (resourceType === 'font' || (resourceType === 'stylesheet' && req.url().includes('font'))) {
          req.abort();
        } else {
          req.continue();
        }
      });

      console.log(`[XCrawler] Loading profile page...`);
      await page.goto(profileUrl, { waitUntil: 'domcontentloaded', timeout: 35000 });

      // Wait for client-side tweet hydration or exit immediately on anti-bot challenge title
      await page.waitForFunction(() => {
        const title = document.title || '';
        if (/just a moment|cloudflare|attention required|challenge|verify you are human|turnstile/i.test(title)) {
          return true;
        }
        return document.querySelectorAll('article').length > 0;
      }, { timeout: 20000 }).catch(() => {});

      const challengeCheckTitle = await page.title();
      if (!/just a moment|cloudflare|attention required|challenge|verify you are human|turnstile/i.test(challengeCheckTitle)) {
        await new Promise(r => setTimeout(r, 1500));
      }

      const pageTitle = await page.title();
      console.log(`[XCrawler] Page title: "${pageTitle}"`);

      const initialArticleCount = await page.evaluate(() => document.querySelectorAll('article').length);
      const isUnhydratedTitle = !pageTitle || /^(profile\s*\/\s*x|x|x\.com|log in.*|sign in.*)$/i.test(pageTitle.trim());

      // Check for Cloudflare Turnstile or anti-bot challenge
      if (/just a moment|cloudflare|attention required|challenge|verify you are human|turnstile/i.test(pageTitle)) {
        console.warn(`[XCrawler] ⚠️ Anti-bot challenge detected (Page title: "${pageTitle}").`);
        console.warn(`[XCrawler] ⚠️ Cloudflare/X security challenge prevented automated profile hydration.`);
        console.warn(`[XCrawler] ℹ️ Hint: Verify or refresh the repository secret X_AUTH_TOKEN with a fresh session cookie.`);
        this.challengeDetected = true;
        this.failureReason = `Anti-bot challenge detected (Page title: "${pageTitle}")`;
      } else if (initialArticleCount === 0) {
        this.hydrationFailed = true;
        this.failureReason = isUnhydratedTitle
          ? `Profile page failed to hydrate (Page title: "${pageTitle}", 0 <article> elements)`
          : `Profile page rendered 0 <article> elements (Page title: "${pageTitle}")`;
        console.warn(`[XCrawler] ⚠️ ${this.failureReason}`);
        console.warn(`[XCrawler] ℹ️ Hint: Check browser CORS/network errors, X DOM changes, or login-wall redirects.`);
      } else {
        // Scroll and harvest loop
        let stagnantSteps = 0;
        let sawAnyStatusLink = false;
        for (let step = 0; step < this.options.scrollSteps; step++) {
          const prevSize = harvestedTweets.size;
          const evalResult = await page.evaluate((targetUserLower) => {
            const results = [];
            let foundAnyStatusLink = false;
            const articles = Array.from(document.querySelectorAll('article'));

            const normalizeStatusHref = (rawHref) => {
              if (!rawHref) return null;
              try {
                const u = new URL(rawHref, 'https://x.com');
                const m = u.pathname.match(/^\/([^/]+)\/status\/(\d+)(?:\/|$)/i);
                if (!m) return null;
                return {
                  handle: m[1],
                  handleLower: m[1].toLowerCase(),
                  tweetId: m[2],
                  canonicalUrl: `https://x.com/${m[1]}/status/${m[2]}`,
                  isMediaSubpath: /\/(?:photo|video|analytics)\b/i.test(u.pathname)
                };
              } catch {
                return null;
              }
            };

            articles.forEach(art => {
              // Scope all queries strictly to this <article> so nested quote tweets do not leak into parent tweets
              const ownEls = (selector) =>
                Array.from(art.querySelectorAll(selector)).filter(el => el.closest('article') === art);

              const ownStatusLinks = ownEls('a[href*="/status/"]')
                .map(a => normalizeStatusHref(a.getAttribute('href') || a.href))
                .filter(Boolean);
              if (ownStatusLinks.length > 0) foundAnyStatusLink = true;

              // Keep only tweets authored by the target user (includes outer tweets AND nested self-quotes;
              // excludes foreign quoted tweets and reposts of other accounts)
              const ownTargetLinks = ownStatusLinks.filter(l => l.handleLower === targetUserLower);
              const primaryLink = ownTargetLinks.find(l => !l.isMediaSubpath) || ownTargetLinks[0];
              if (!primaryLink) return;

              const tweetId = primaryLink.tweetId;
              const statusUrl = primaryLink.canonicalUrl;

              // Extract tweet body text (skip display-name/handle/UI-chrome div[dir="auto"] nodes in guest DOM)
              let text = '';
              const tweetTextEl = ownEls('div[data-testid="tweetText"]').find(el => el.innerText.trim());
              if (tweetTextEl) {
                text = tweetTextEl.innerText.trim();
              } else {
                const langEl = ownEls('div[dir="auto"][lang]').find(el => el.innerText.trim());
                if (langEl) {
                  text = langEl.innerText.trim();
                } else {
                  const chirpEl = ownEls('div[dir="auto"].letterforms-chirp, div[dir="auto"].font-chirp, div[dir="auto"].whitespace-pre-wrap')
                    .find(el => el.innerText.trim());
                  if (chirpEl) {
                    text = chirpEl.innerText.trim();
                  } else {
                    const fallbackEl = ownEls('div[dir="auto"]').find(el => {
                      const t = (el.innerText || '').trim();
                      if (!t) return false;
                      if (el.closest('[data-testid="User-Name"]')) return false;
                      const cls = String(el.className || '');
                      if (/\btruncate\b|\bfont-semibold\b/.test(cls)) return false;
                      const linkAncestor = el.closest('a[href]');
                      if (linkAncestor) {
                        const href = (linkAncestor.getAttribute('href') || '').toLowerCase();
                        if (href === `/${targetUserLower}` || href.startsWith(`/${targetUserLower}?`)) return false;
                      }
                      if (t.toLowerCase() === targetUserLower || t.startsWith('@')) return false;
                      if (/^(quote|reposted|pinned|show more|translate post|reply|post)$/i.test(t)) return false;
                      return true;
                    });
                    text = fallbackEl ? fallbackEl.innerText.trim() : '';
                  }
                }
              }

              // Extract timestamp: prefer own <time> tag, otherwise mathematically decode Twitter Snowflake ID
              let time = '';
              const timeEl = ownEls('time')[0];
              if (timeEl && timeEl.getAttribute('datetime')) {
                time = timeEl.getAttribute('datetime');
              } else if (tweetId) {
                try {
                  const ms = Number((BigInt(tweetId) >> 22n) + 1288834974657n);
                  time = new Date(ms).toISOString();
                } catch (e) {
                  time = new Date().toISOString();
                }
              }

              // Extract attached images strictly from this <article> (skipping avatars and emojis)
              const images = [];
              ownEls('div[data-testid="tweetPhoto"] img, img[src*="pbs.twimg.com/media"]').forEach(img => {
                const src = img.src || '';
                if (src && src.includes('pbs.twimg.com/media') && !src.includes('profile_images')) {
                  // Ensure uncompressed original JPG format via URL API
                  let highRes = src;
                  try {
                    const u = new URL(src);
                    u.searchParams.set('format', 'jpg');
                    u.searchParams.set('name', 'orig');
                    highRes = u.toString();
                  } catch {
                    highRes = src;
                  }
                  if (!images.includes(highRes)) images.push(highRes);
                }
              });

              if (tweetId || text || images.length > 0) {
                results.push({
                  tweet_id: tweetId,
                  status_url: statusUrl,
                  created_at: time,
                  text: text,
                  images: images,
                  has_images: images.length > 0
                });
              }
            });

            return { results, foundAnyStatusLink };
          }, targetUser.toLowerCase());

          const batch = evalResult.results;
          if (evalResult.foundAnyStatusLink) sawAnyStatusLink = true;

          // Store into map
          for (const t of batch) {
            const key = t.tweet_id || t.status_url || t.text.substring(0, 40);
            if (!harvestedTweets.has(key)) {
              harvestedTweets.set(key, t);
            }
          }

          console.log(`[XCrawler] Scroll step ${step + 1}/${this.options.scrollSteps} — Collected: ${harvestedTweets.size} unique tweets`);

          if (harvestedTweets.size >= maxTweets) break;

          if (harvestedTweets.size === prevSize) {
            stagnantSteps++;
            if (stagnantSteps >= 2) {
              console.log(`[XCrawler] No new tweets after ${stagnantSteps} scroll attempts; stopping early (guest view cap or end of feed).`);
              break;
            }
          } else {
            stagnantSteps = 0;
          }

          // Scroll down
          await page.evaluate(() => window.scrollBy(0, 1200));
          await new Promise(r => setTimeout(r, this.options.scrollDelayMs));
        }

        if (harvestedTweets.size === 0 && !sawAnyStatusLink) {
          this.hydrationFailed = true;
          this.failureReason = `Rendered ${initialArticleCount} <article> elements but found 0 parseable status links (possible X DOM change)`;
          console.warn(`[XCrawler] ⚠️ ${this.failureReason}`);
        }
      }

    } catch (err) {
      this.failureReason = err.message;
      console.error(`[XCrawler] Error during crawl: ${err.message}`);
    } finally {
      await browser.close();
    }

    const tweetList = Array.from(harvestedTweets.values());
    console.log(`\n[XCrawler] Total harvested tweets: ${tweetList.length}`);
    const withImages = tweetList.filter(t => t.has_images);
    console.log(`[XCrawler] Tweets with attached images/clippings: ${withImages.length}`);

    return tweetList;
  }
}

// CLI test runner
if (require.main === module) {
  const args = process.argv.slice(2);
  let limit = 20;
  let screenName = 'ArunkrHt';

  for (const a of args) {
    if (a.startsWith('--limit=')) limit = parseInt(a.split('=')[1], 10);
    if (a.startsWith('--screen-name=')) screenName = a.split('=')[1];
  }

  const crawler = new XCrawler({ screenName, limit });
  crawler.crawlProfile().then(tweets => {
    console.log('\n--- Harvesting Results ---');
    tweets.forEach((t, i) => {
      console.log(`\n[#${i + 1}] ID: ${t.tweet_id} | Images: ${t.images.length}`);
      console.log(`     URL: ${t.status_url}`);
      console.log(`     Text: "${t.text.replace(/\n/g, ' ')}"`);
      if (t.images.length > 0) {
        console.log(`     Image: ${t.images[0]}`);
      }
    });
    if (crawler.challengeDetected || crawler.hydrationFailed || crawler.failureReason) {
      process.exit(1);
    }
  }).catch(e => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = XCrawler;
