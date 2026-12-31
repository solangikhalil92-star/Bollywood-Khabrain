import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const BLOG_ID = process.env.BLOGGER_BLOG_ID;
const REPO = 'solangikhalil92-star/Bollywood-Khabrain';
const BLOG_URL = 'https://newzz4bolly.blogspot.com/';
const HISTORY_FILE = path.join(ROOT, 'data', 'published-history.json');
const WORK_DIR = path.join(ROOT, '.automation');
const ARTICLE_FILE = path.join(WORK_DIR, 'article.json');
const PREVIEW_FILE = path.join(WORK_DIR, 'preview.html');
const IMAGE_DIR = path.join(ROOT, 'public', 'article-images');
const FEEDS = [
  { url: 'https://www.bollywoodhungama.com/rss/news.xml', source: 'Bollywood Hungama', rank: 0 },
  { url: 'https://www.hindustantimes.com/feeds/rss/entertainment/bollywood/rssfeed.xml', source: 'Hindustan Times', rank: 0 },
  { url: 'https://indianexpress.com/section/entertainment/bollywood/feed/', source: 'The Indian Express', rank: 0 },
  { url: 'https://api.livehindustan.com/feeds/rss/entertainment/rssfeed.xml', source: 'Live Hindustan', rank: 0 },
  { url: 'https://news.google.com/rss/search?q=Bollywood+OR+Hindi+cinema+when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google News', rank: 1 },
  { url: 'https://news.google.com/rss/search?q=Bollywood+film+trailer+actor+actress+box+office+OTT+when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google News', rank: 1 },
  { url: 'https://news.google.com/rss/search?q=Bollywood+film+industry+celebrity+news+when:1d&hl=en-IN&gl=IN&ceid=IN:en', source: 'Google News', rank: 1 }
];

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error('Missing GitHub Actions secret: ' + name);
  return value;
}
function out(name, value) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, name + '=' + String(value) + '\n');
}
function pkDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(date);
}
function decodeEntities(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}
function stripHtml(value) {
  return decodeEntities(String(value || '')
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/h[1-6]|\/li|\/div|\/section|\/article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
}
function xmlTag(block, tag) {
  const re = new RegExp('<(?:[\\w.-]+:)?' + tag + '\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?' + tag + '\\s*>', 'i');
  const m = block.match(re);
  return m ? decodeEntities(m[1].replace(/<[^>]+>/g, ' ').trim()) : '';
}
function parseFeed(xml, fallbackSource = 'RSS publisher') {
  const blocks = xml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)\s*>/gi) || [];
  return blocks.map(block => {
    const title = xmlTag(block, 'title');
    let link = xmlTag(block, 'link');
    if (!link) {
      const m = block.match(/<(?:[\w.-]+:)?link\b[^>]*href=["']([^"']+)["']/i);
      link = m ? m[1] : '';
    }
    const dateText = xmlTag(block, 'pubDate') || xmlTag(block, 'published') || xmlTag(block, 'updated');
    const date = dateText ? new Date(dateText) : null;
    const summary = xmlTag(block, 'description') || xmlTag(block, 'summary') || xmlTag(block, 'content');
    const sourceName = xmlTag(block, 'source') || fallbackSource;
    if (!title || !/^https?:\/\//i.test(link)) return null;
    return { title, link, summary, sourceName, publishedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null };
  }).filter(Boolean);
}
async function fetchText(url, headers = {}) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'BollywoodKhabrainPublisher/1.0 (+https://newzz4bolly.blogspot.com/)', ...headers },
    redirect: 'follow',
    signal: AbortSignal.timeout(18000)
  });
  if (!response.ok) throw new Error('HTTP ' + response.status + ' while reading ' + url);
  return { text: await response.text(), url: response.url };
}
async function discoverTopics() {
  const settled = await Promise.allSettled(FEEDS.map(async feed => {
    const result = await fetchText(feed.url, { accept: 'application/rss+xml, application/xml, text/xml' });
    return parseFeed(result.text, feed.source).map(item => ({ ...item, feedRank: feed.rank, feedUrl: feed.url }));
  }));
  const all = settled.filter(x => x.status === 'fulfilled').flatMap(x => x.value);
  const failed = settled.map((x, i) => x.status === 'rejected' ? FEEDS[i].source + ': ' + x.reason.message : null).filter(Boolean);
  console.log('RSS feeds: ' + (FEEDS.length - failed.length) + '/' + FEEDS.length + ' fetched; stories parsed: ' + all.length);
  if (failed.length) console.log('RSS feed errors: ' + failed.join(' | '));
  if (!all.length) throw new Error('No Bollywood RSS stories could be fetched from direct publishers or Google News.');
  const cutoff = Date.now() - 72 * 60 * 60 * 1000;
  const seen = new Set();
  return all.filter(item => {
    const time = item.publishedAt ? Date.parse(item.publishedAt) : 0;
    if (!time || time < cutoff || time > Date.now() + 60 * 60 * 1000) return false;
    const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => (a.feedRank - b.feedRank) || (Date.parse(b.publishedAt) - Date.parse(a.publishedAt)));
}
function words(value) {
  return new Set(String(value || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/).filter(w => w.length > 3));
}
function similarity(a, b) {
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return 0;
  let overlap = 0;
  for (const word of x) if (y.has(word)) overlap++;
  return overlap / Math.min(x.size, y.size);
}
function readHistory() {
  try {
    const parsed = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}
function isAlreadyPublished(topic, history) {
  const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
  return history.some(item => {
    const created = Date.parse(item.createdAt || '');
    return created >= cutoff && (item.sourceUrl === topic.link || similarity(item.sourceTitle || '', topic.title) >= 0.78);
  });
}
function extractArticleText(html) {
  const source = String(html || '');
  const candidates = [];
  for (const tag of ['article', 'main', 'body']) {
    const match = source.match(new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)<\\/' + tag + '\\s*>', 'i'));
    if (match) candidates.push(stripHtml(match[1]));
  }
  candidates.push(stripHtml(source));
  const articleBodyMatches = [...source.matchAll(/"articleBody"\s*:\s*"((?:\\.|[^"\\])*)"/gi)];
  for (const match of articleBodyMatches) {
    try { candidates.push(stripHtml(JSON.parse('"' + match[1] + '"'))); } catch {}
  }
  return candidates.sort((a, b) => b.length - a.length)[0] || '';
}
function extractMetaDescription(html) {
  const tags = String(html || '').match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    if (!/(name|property)=["'](?:description|og:description|twitter:description)["']/i.test(tag)) continue;
    const match = tag.match(/content=["']([^"']+)["']/i);
    if (match) return decodeEntities(match[1]);
  }
  return '';
}
async function getSourceEvidence(topic, allTopics = []) {
  let fetched;
  try {
    fetched = await fetchText(topic.link, { accept: 'text/html,application/xhtml+xml' });
  } catch (error) {
    fetched = { text: '', url: topic.link, fetchError: error.message };
  }
  const html = fetched.text || '';
  const pageText = extractArticleText(html).slice(0, 18000);
  const pageTitleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const description = extractMetaDescription(html);
  const feedSummary = stripHtml(topic.summary).slice(0, 1800);
  // When publisher pages block automated readers, build evidence from multiple
  // independent RSS reports about the same event instead of discarding every story.
  const relatedFeedItems = allTopics
    .filter(item => item.link !== topic.link &&
      item.sourceName !== topic.sourceName &&
      similarity(topic.title, item.title) >= 0.38 &&
      stripHtml(item.summary).length >= 80)
    .sort((a, b) => similarity(topic.title, b.title) - similarity(topic.title, a.title))
    .slice(0, 5);
  const relatedFeedEvidence = relatedFeedItems.map(item =>
    '[Related report from ' + item.sourceName + '] ' + item.title + '\n' + stripHtml(item.summary).slice(0, 1200)
  );
  const evidenceParts = [pageText, description, feedSummary, ...relatedFeedEvidence]
    .map(value => String(value || '').trim())
    .filter((value, index, all) => value.length >= 80 && all.indexOf(value) === index);
  const evidenceText = evidenceParts.join('\n\n[Additional independent publisher evidence]\n\n').slice(0, 15000);
  const usableEvidenceLength = evidenceText.replace(/\s/g, '').length;
  const independentPublisherCount = new Set([
    topic.sourceName,
    ...relatedFeedItems.map(item => item.sourceName)
  ]).size;
  if (usableEvidenceLength < 400 || (pageText.replace(/\s/g, '').length < 450 && independentPublisherCount < 2)) {
    throw new Error('Publisher page and independent RSS reports provided only ' + usableEvidenceLength +
      ' usable characters across ' + independentPublisherCount + ' publisher(s)' +
      (fetched.fetchError ? ' (' + fetched.fetchError + ')' : ''));
  }
  const finalUrl = /^https?:\/\//i.test(fetched.url) && !fetched.url.includes('news.google.com') ? fetched.url : topic.link;
  const relatedCandidates = allTopics
    .filter(item => item.link !== topic.link && similarity(topic.title, item.title) >= 0.28)
    .slice(0, 8);
  const relatedResults = await Promise.allSettled(relatedCandidates.map(async item => {
    const page = await fetchText(item.link, { accept: 'text/html,application/xhtml+xml' });
    const relatedHtml = page.text || '';
    const relatedText = extractArticleText(relatedHtml).slice(0, 7000);
    const relatedDescription = extractMetaDescription(relatedHtml);
    const relatedEvidence = [relatedText, relatedDescription, stripHtml(item.summary).slice(0, 1000)]
      .filter(value => String(value || '').trim().length >= 80).join('\n\n');
    if (relatedEvidence.replace(/\s/g, '').length < 350) throw new Error('Insufficient related source text');
    const url = page.url.includes('news.google.com') ? item.link : page.url;
    return { title: item.title, publisher: item.sourceName, url, publishedAt: item.publishedAt, evidence: relatedEvidence };
  }));
  const usedHosts = new Set();
  try { usedHosts.add(new URL(finalUrl).hostname); } catch {}
  const corroboratingSources = relatedResults
    .filter(result => result.status === 'fulfilled')
    .map(result => result.value)
    .filter(item => {
      try {
        if (item.url === finalUrl || usedHosts.has(new URL(item.url).hostname)) return false;
        usedHosts.add(new URL(item.url).hostname);
        return true;
      } catch { return false; }
    }).slice(0, 2);
  return {
    headline: topic.title, publisher: topic.sourceName, publishedAt: topic.publishedAt,
    sourceUrl: finalUrl, pageTitle: pageTitleMatch ? stripHtml(pageTitleMatch[1]) : '',
    pageDescription: description.slice(0, 900), sourceEvidence: evidenceText,
    feedSummary, sourcePageFetched: pageText.replace(/\s/g, '').length >= 450,
    corroboratingSources
  };
}
async function getInternalLinks() {
  try {
    const result = await fetchText(BLOG_URL + 'feeds/posts/default?alt=json&max-results=40');
    const data = JSON.parse(result.text);
    const entries = data.feed?.entry || [];
    return entries.map(entry => ({
      title: entry.title?.$t || '',
      url: (entry.link || []).find(x => x.rel === 'alternate')?.href || ''
    })).filter(x => x.title && x.url && x.url.startsWith(BLOG_URL)).slice(0, 30);
  } catch (error) {
    console.log('Internal-link feed unavailable; article will not invent internal URLs:', error.message);
    return [];
  }
}
async function groqJson(system, prompt) {
  const endpoint = 'https://api.groq.com/openai/v1/chat/completions';
  const headers = { authorization: 'Bearer ' + required('GROQ_API_KEY'), 'content-type': 'application/json' };
  const messages = [
    { role: 'system', content: system + ' Your complete response must be exactly one valid JSON object. Do not use Markdown fences or add commentary.' },
    { role: 'user', content: prompt + '\\n\\nIMPORTANT: Output exactly one complete JSON object and nothing else. Escape HTML and string characters correctly.' }
  ];
  const request = async (jsonMode) => {
    const body = {
      model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
      temperature: 0.35,
      max_completion_tokens: 8192,
      messages
    };
    if (jsonMode) body.response_format = { type: 'json_object' };
    const response = await fetch(endpoint, {
      method: 'POST', headers, body: JSON.stringify(body),
      signal: AbortSignal.timeout(120000)
    });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  };
  let result = await request(true);
  if (!result.response.ok && /Failed to generate JSON|failed_generation/i.test(result.data.error?.message || '')) {
    console.log('Groq JSON mode could not complete; retrying once with explicit JSON-only prompt.');
    result = await request(false);
  }
  if (!result.response.ok) {
    throw new Error('Groq article request failed (HTTP ' + result.response.status + '): ' +
      (result.data.error?.message || 'Unknown API error'));
  }
  const choice = result.data.choices?.[0];
  let output = choice?.message?.content;
  if (Array.isArray(output)) output = output.map(part => part.text || '').join('');
  if (!output) throw new Error('Groq returned an empty article response (finish reason: ' + (choice?.finish_reason || 'unknown') + ').');
  output = String(output).trim().replace(/^\`\`\`(?:json)?\\s*/i, '').replace(/\\s*\`\`\`$/, '');
  const start = output.indexOf('{');
  const end = output.lastIndexOf('}');
  if (start >= 0 && end > start) output = output.slice(start, end + 1);
  try {
    return JSON.parse(output);
  } catch (error) {
    throw new Error('Groq returned malformed JSON: ' + error.message + '. Finish reason: ' + (choice?.finish_reason || 'unknown'));
  }
}
function safeHtml(value) {
  return String(value || '')
    .replace(/<\s*(script|style|iframe|object|embed|form)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');
}
function validateArticleLinks(html, evidence, internalLinks) {
  const allowed = new Set([evidence.sourceUrl, ...(evidence.corroboratingSources || []).map(item => item.url), ...internalLinks.map(item => item.url)]);
  return String(html || '').replace(/<a\b([^>]*?)href=(["'])(.*?)\2([^>]*)>([\s\S]*?)<\/a>/gi,
    (whole, before, quote, url, after, label) => allowed.has(url) ? whole : label);
}
function escapeHtml(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function slugify(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, 65) || 'bollywood-news';
}
function addFigure(html, url, alt, caption, kind) {
  const style = kind === 'vertical'
    ? 'display:block;width:min(100%,360px);height:auto;aspect-ratio:2/3;object-fit:cover;margin:22px auto;border-radius:14px;'
    : kind === 'horizontal'
      ? 'display:block;width:100%;height:auto;aspect-ratio:16/5;object-fit:cover;margin:22px auto;border-radius:14px;'
      : 'display:block;width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;margin:22px auto;border-radius:14px;';
  const figure = '<figure class="bk-editorial-image bk-' + kind + '" style="margin:24px auto;text-align:center;max-width:100%;">' +
    '<img src="' + escapeHtml(url) + '" alt="' + escapeHtml(alt) + '" loading="lazy" decoding="async" style="' + style + '">' +
    '<figcaption style="font-size:13px;line-height:1.45;color:#777;margin-top:7px;">' + escapeHtml(caption) + '</figcaption></figure>';
  if (kind === 'hero') return html.replace(/(<p\b[^>]*>[\s\S]*?<\/p>\s*<p\b[^>]*>[\s\S]*?<\/p>)/i, '$1' + figure);
  if (kind === 'horizontal') return html.replace(/(<h2\b[^>]*>[\s\S]*?<\/h2>\s*<p\b[^>]*>[\s\S]*?<\/p>)/i, '$1' + figure);
  const headings = [...html.matchAll(/<h2\b[^>]*>[\s\S]*?<\/h2>/gi)];
  if (headings.length >= 2) {
    const index = headings[1].index + headings[1][0].length;
    const nextParagraph = html.slice(index).match(/^\s*<p\b[^>]*>[\s\S]*?<\/p>/i);
    if (nextParagraph) {
      const at = index + nextParagraph[0].length;
      return html.slice(0, at) + figure + html.slice(at);
    }
  }
  return html + figure;
}
function insertAfterParagraphs(html, count, marker) {
  let seen = 0;
  return html.replace(/<\/p>/gi, match => {
    seen++;
    return match + (seen === count ? marker : '');
  });
}
function svgEscape(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').slice(0, 180);
}
function createEditorialSvg(article, variant) {
  const title = svgEscape(article.title || 'Bollywood entertainment news');
  const lower = String(article.title || '').toLowerCase();
  const isMusic = /music|song|singer|album|soundtrack/.test(lower);
  const isOtt = /ott|stream|netflix|prime|series|web series/.test(lower);
  const isBoxOffice = /box office|collection|theatrical|ticket/.test(lower);
  const accent = isMusic ? '#ff4f91' : isOtt ? '#31c6b5' : isBoxOffice ? '#ffb02e' : '#ff795e';
  const accent2 = isMusic ? '#7547d8' : isOtt ? '#477de0' : isBoxOffice ? '#ef557b' : '#4b70d8';
  const scene = isMusic
    ? '<path d="M620 245v245c-45-20-105 5-105 55 0 38 40 57 80 42 33-12 55-39 55-73V300l130-30v175c-45-20-105 5-105 55 0 38 40 57 80 42 33-12 55-39 55-73V210z" fill="none" stroke="#2d3154" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="M250 260q-50-45-85 5t20 90q-35 55 15 90t90-20q55 25 85-25t-15-85q20-60-35-80t-75 25z" fill="' + accent + '" opacity=".8"/>'
    : isOtt
    ? '<rect x="470" y="205" width="390" height="265" rx="30" fill="#fff" stroke="#2d3154" stroke-width="14"/><rect x="495" y="230" width="340" height="215" rx="18" fill="' + accent2 + '"/><path d="M625 280l110 70-110 70z" fill="#fff" stroke="#2d3154" stroke-width="8" stroke-linejoin="round"/><path d="M575 505h180M665 470v35" stroke="#2d3154" stroke-width="14" stroke-linecap="round"/>'
    : isBoxOffice
    ? '<path d="M490 230h330v270H490z" fill="#fff" stroke="#2d3154" stroke-width="13"/><path d="M490 285h330M490 445h330" stroke="#2d3154" stroke-width="9" stroke-dasharray="14 12"/><path d="M555 340h190" stroke="' + accent + '" stroke-width="22" stroke-linecap="round"/><path d="M555 390h130" stroke="' + accent2 + '" stroke-width="17" stroke-linecap="round"/>'
    : '<path d="M490 230l95-55 95 55v210l-95 55-95-55z" fill="#fff" stroke="#2d3154" stroke-width="13" stroke-linejoin="round"/><path d="M585 175v320M490 230l95 55 95-55M490 440l95-55 95 55" fill="none" stroke="#2d3154" stroke-width="10"/><circle cx="585" cy="335" r="52" fill="' + accent + '" stroke="#2d3154" stroke-width="10"/>';
  const variantArt = variant === 'hero'
    ? '<path d="M90 500l90-155 90 155z" fill="' + accent + '" stroke="#2d3154" stroke-width="10" stroke-linejoin="round"/><circle cx="180" cy="310" r="62" fill="#ffd36b" stroke="#2d3154" stroke-width="10"/><path d="M120 580q60-65 120 0" fill="none" stroke="#2d3154" stroke-width="12" stroke-linecap="round"/>'
    : '<path d="M100 220q70-80 140 0t140 0" fill="none" stroke="' + accent + '" stroke-width="17" stroke-linecap="round"/><path d="M110 520q90-90 180 0t180 0" fill="none" stroke="' + accent2 + '" stroke-width="17" stroke-linecap="round"/><circle cx="190" cy="370" r="54" fill="#ffd36b" stroke="#2d3154" stroke-width="10"/>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675" role="img" aria-label="' + title + '">' +
    '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff0d6"/><stop offset=".52" stop-color="#f9d8ed"/><stop offset="1" stop-color="#d9e9ff"/></linearGradient><pattern id="grain" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M2 5l4-2m5 9l4-2m-9 5l3-1" stroke="#7c6680" stroke-width="1" opacity=".16"/></pattern></defs>' +
    '<rect width="1200" height="675" rx="38" fill="url(#bg)"/><rect width="1200" height="675" rx="38" fill="url(#grain)"/>' +
    '<path d="M45 90q160-80 310 0M850 590q150-80 300 0" fill="none" stroke="#fff" stroke-width="20" opacity=".65" stroke-linecap="round"/>' +
    '<g opacity=".95">' + variantArt + scene + '</g>' +
    '<g fill="none" stroke="#2d3154" stroke-width="8" stroke-linecap="round" opacity=".7"><path d="M930 140l18 32 36 5-26 25 6 36-34-17-33 17 6-36-27-25 37-5z"/><path d="M1010 390l12 22 25 4-18 17 4 25-23-12-22 12 4-25-18-17 25-4z"/></g>' +
    '<path d="M70 615q240-35 480 0t580 0" fill="none" stroke="#fff" stroke-width="10" opacity=".8"/>' +
    '</svg>';
}
async function createArticleImages(article, evidence) {
  fs.mkdirSync(IMAGE_DIR, { recursive: true });
  const baseName = pkDate() + '-' + slugify(article.slug || article.title);
  const specs = [
    { key: 'hero', variant: 'hero', alt: 'Colourful hand-drawn editorial illustration for ' + article.title },
    { key: 'horizontal', variant: 'detail', alt: 'Second colourful pencil-style editorial illustration about ' + article.title }
  ];
  const images = [];
  for (const spec of specs) {
    const filename = baseName + '-' + spec.key + '.svg';
    fs.writeFileSync(path.join(IMAGE_DIR, filename), createEditorialSvg(article, spec.variant), 'utf8');
    const url = 'https://raw.githubusercontent.com/' + REPO + '/main/public/article-images/' + filename;
    images.push({
      key: spec.key, url, alt: spec.alt,
      caption: 'Original computer-generated editorial illustration for Bollywood Khabrain; not an official film still or endorsement.'
    });
  }
  return images;
}
function buildArticleHtml(article, evidence, images) {
  let html = safeHtml(article.html);
  const sourceUrl = evidence.sourceUrl;
  if (!html.includes(sourceUrl)) {
    html += '<h2>Source and Further Reading</h2><p>For the original report and source details, read <a href="' +
      escapeHtml(sourceUrl) + '" target="_blank" rel="nofollow noopener">' +
      escapeHtml(evidence.publisher || 'the original source') + '</a>.</p>';
  }
  const additionalSources = evidence.corroboratingSources || [];
  if (additionalSources.length) {
    html += '<ul>' + additionalSources.map(item => '<li><a href="' + escapeHtml(item.url) +
      '" target="_blank" rel="nofollow noopener">' + escapeHtml(item.publisher || item.title) +
      '</a> — related coverage</li>').join('') + '</ul>';
  }
  const hero = images.find(x => x.key === 'hero');
  const horizontal = images.find(x => x.key === 'horizontal');
  html = addFigure(html, hero.url, hero.alt, hero.caption, 'hero');
  html = addFigure(html, horizontal.url, horizontal.alt, horizontal.caption, 'horizontal');
  html = insertAfterParagraphs(html, 3, '\n<!-- BK_AD_SLOT_HORIZONTAL: connect an approved AdSense responsive display unit here. -->');
  const h2s = [...html.matchAll(/<h2\b[^>]*>/gi)];
  if (h2s.length >= 3) {
    const at = h2s[2].index;
    html = html.slice(0, at) + '<!-- BK_AD_SLOT_VERTICAL: connect an approved AdSense vertical display unit here. -->\n' + html.slice(at);
  } else {
    html += '\n<!-- BK_AD_SLOT_VERTICAL: connect an approved AdSense vertical display unit here. -->';
  }
  return html;
}
async function prepare() {
  required('BLOGGER_BLOG_ID');
  required('GROQ_API_KEY');
  const history = readHistory();
  const todayRecord = history.find(item => item.pakistanDate === pkDate() && item.postId);
  if (todayRecord?.status === 'PUBLISHED') {
    console.log('SKIP: A public Blogger article is already recorded for Pakistan date ' + pkDate() + '.');
    out('article_ready', 'false');
    out('publish_existing_draft', 'false');
    return;
  }
  if (todayRecord?.status === 'DRAFT') {
    console.log('RECOVERY: Found an existing Blogger draft for today. It will be published instead of generating a duplicate.');
    out('article_ready', 'false');
    out('publish_existing_draft', 'true');
    return;
  }
  out('publish_existing_draft', 'false');
  const topics = await discoverTopics();
  let topic = null;
  let evidence = null;
  for (const candidate of topics) {
    if (isAlreadyPublished(candidate, history)) continue;
    try {
      const candidateEvidence = await getSourceEvidence(candidate, topics);
      topic = candidate;
      evidence = candidateEvidence;
      break;
    } catch (error) {
      console.log('Skipping weak source: ' + candidate.title + ' — ' + error.message);
    }
  }
  if (!topic || !evidence) {
    throw new Error('No sufficiently detailed, non-duplicate Bollywood source was available after checking ' + topics.length + ' recent RSS stories. No article was generated and nothing was sent to Blogger.');
  }
  const internalLinks = await getInternalLinks();
  const system = 'You are the senior editor and SEO researcher for Bollywood Khabrain. Write original, genuinely useful English entertainment journalism. Never copy source wording, never fabricate facts, quotes, dates, figures, people, release details, links or claims. Use only evidence supplied; distinguish confirmed facts from attributed reports and uncertainty. Do not claim independent interviews or reporting. Return valid JSON only.';
  const prompt = [
    'Create one researched, original, human-sounding Bollywood news article for the reader and search intent.',
    'ARTICLE RULES:',
    '- Use the source evidence as factual grounding; paraphrase independently and do not reproduce source sentences.',
    '- Answer the reader query directly in the opening two paragraphs.',
    '- Use one clear title, then HTML fragment with useful H2/H3 headings, short readable paragraphs, bullet points where helpful, and 3–5 genuinely relevant FAQs.',
    '- Target roughly 700–1,000 words only when evidence supports that depth. Never pad, repeat, or invent details to reach a word count.',
    '- Identify a primary keyword, natural secondary keywords and long-tail phrases. Place them naturally in title, opening, relevant headings, body and search description; never stuff keywords.',
    '- Cover relevant semantic topics, entities, context, related questions and practical reader takeaways only when supported.',
    '- Match search intent. Explain what happened, who/what is involved, why it matters, what is confirmed, and what remains unknown when relevant.',
    '- Use a neutral newsroom tone, not promotional hype. No fake quotes, fake sources, invented statistics or unsupported predictions.',
    '- Add 1–3 internal links only from supplied Blogger links and only when genuinely relevant. Never invent an internal URL.',
    '- Include the exact source URL in a source/further-reading link. External link should be useful and correctly attributed.',
    '- Do not insert H1; Blogger post title is the H1. Return clean Blogger-compatible HTML, no scripts, no CSS, no markdown fences.',
    '- Use a concise SEO search description under 160 characters, a clean lowercase slug, and 3–6 relevant Blogger labels.',
    'RETURN JSON KEYS: title, searchDescription, primaryKeyword, secondaryKeywords (array), longTailKeywords (array), semanticEntities (array), slug, html, labels (array).',
    'SOURCE EVIDENCE JSON:\n' + JSON.stringify(evidence),
    'POSSIBLE INTERNAL LINKS JSON (use only if relevant):\n' + JSON.stringify(internalLinks)
  ].join('\n\n');
  let article = await groqJson(system, prompt);
  if (!article.title || !article.html || !article.searchDescription) {
    throw new Error('Article output missed required SEO fields; no post was published.');
  }
  if (article.searchDescription.length > 159) article.searchDescription = article.searchDescription.slice(0, 159).trim();
  article.html = validateArticleLinks(article.html, evidence, internalLinks);
  let wordCount = stripHtml(article.html).split(/\\s+/).filter(Boolean).length;
  if (wordCount < 450) {
    console.log('Groq article was short (' + wordCount + ' words); requesting one evidence-bound expansion retry.');
    const retryPrompt = [
      'Revise and expand the previous article into a complete, useful newsroom article of approximately 500–700 words.',
      'The previous draft was only ' + wordCount + ' words. Add meaningful context, explain confirmed details, clarify what remains unconfirmed, explain reader relevance, and write 3–5 concise FAQs only where supplied evidence supports them.',
      'Do not pad, repeat points, invent facts, quotes, dates, names, numbers, release details or speculate. Never add unsupported details to meet length.',
      'Keep the same JSON keys and clean Blogger-compatible HTML. Return one JSON object only.',
      'PREVIOUS ARTICLE JSON:\\n' + JSON.stringify(article),
      'SOURCE EVIDENCE JSON:\\n' + JSON.stringify(evidence),
      'POSSIBLE INTERNAL LINKS JSON:\\n' + JSON.stringify(internalLinks)
    ].join('\\n\\n');
    article = await groqJson(system, retryPrompt);
    if (!article.title || !article.html || !article.searchDescription) {
      throw new Error('Groq expansion retry missed required SEO fields; no post was published.');
    }
    if (article.searchDescription.length > 159) article.searchDescription = article.searchDescription.slice(0, 159).trim();
    article.html = validateArticleLinks(article.html, evidence, internalLinks);
    wordCount = stripHtml(article.html).split(/\\s+/).filter(Boolean).length;
  }
  if (wordCount < 450) throw new Error('Generated article remained too short after one retry (' + wordCount + ' words); source evidence may not support a longer article. No post was published.');
  article.labels = Array.isArray(article.labels) ? article.labels.slice(0, 6) : ['Bollywood News'];
  const images = await createArticleImages(article, evidence);
  article.html = buildArticleHtml(article, evidence, images);
  article.sourceUrl = evidence.sourceUrl;
  article.sourceTitle = topic.title;
  article.pakistanDate = pkDate();
  article.wordCount = wordCount;
  article.internalLinksUsed = (article.html.match(/href=["']https:\/\/newzz4bolly\.blogspot\.com\//gi) || []).length;
  fs.mkdirSync(WORK_DIR, { recursive: true });
  fs.writeFileSync(ARTICLE_FILE, JSON.stringify(article, null, 2));
  const previewHtml = article.html.replaceAll(
    'https://raw.githubusercontent.com/' + REPO + '/main/public/article-images/',
    '../public/article-images/'
  );
  fs.writeFileSync(PREVIEW_FILE, '<!doctype html><meta charset="utf-8"><title>' +
    escapeHtml(article.title) + '</title><h1>' + escapeHtml(article.title) + '</h1>' + previewHtml);
  console.log('Prepared article: ' + article.title);
  console.log('Words: ' + wordCount + '; images: 2; internal links: ' + article.internalLinksUsed);
  console.log('Primary keyword: ' + article.primaryKeyword);
  console.log('Source: ' + evidence.sourceUrl);
  out('article_ready', 'true');
}
async function refreshAccessToken() {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: required('GOOGLE_CLIENT_ID'),
      client_secret: required('GOOGLE_CLIENT_SECRET'),
      refresh_token: required('BLOGGER_REFRESH_TOKEN'),
      grant_type: 'refresh_token'
    })
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) {
    throw new Error('Google token refresh failed: ' + (data.error_description || data.error || response.status));
  }
  return data.access_token;
}
async function bloggerRequest(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error('Blogger API HTTP ' + response.status + ': ' + (data.error?.message || JSON.stringify(data)));
  return data;
}
async function saveDraft() {
  const article = JSON.parse(fs.readFileSync(ARTICLE_FILE, 'utf8'));
  const token = await refreshAccessToken();
  const base = 'https://www.googleapis.com/blogger/v3/blogs/' + encodeURIComponent(BLOG_ID);
  const drafts = await bloggerRequest(base + '/posts?status=DRAFT&maxResults=100', token);
  const existing = (drafts.items || []).find(item =>
    item.title === article.title || (item.content || '').includes(article.sourceUrl)
  );
  let post = existing;
  if (!post) {
    post = await bloggerRequest(base + '/posts/?isDraft=true', token, {
      method: 'POST',
      body: JSON.stringify({
        kind: 'blogger#post', title: article.title, content: article.html,
        labels: article.labels, customMetaData: article.searchDescription
      })
    });
  } else {
    console.log('Duplicate guard: matching Blogger draft already exists; not creating another.');
  }
  const history = readHistory();
  history.unshift({
    pakistanDate: article.pakistanDate, createdAt: new Date().toISOString(),
    title: article.title, sourceTitle: article.sourceTitle, sourceUrl: article.sourceUrl,
    postId: post.id, postUrl: post.url || null, status: 'DRAFT'
  });
  fs.mkdirSync(path.dirname(HISTORY_FILE), { recursive: true });
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(history.slice(0, 180), null, 2) + '\n');
  console.log('DRAFT SAVED: ' + post.title);
  console.log('Blogger draft ID: ' + post.id);
  console.log('This article was saved as a draft and was NOT published publicly.');
}

async function publishToday() {
  const today = pkDate();
  let history = readHistory();
  const record = history.find(item => item.pakistanDate === today && item.status === 'DRAFT' && item.postId);
  if (!record) {
    const alreadyPublished = history.find(item => item.pakistanDate === today && item.status === 'PUBLISHED');
    if (alreadyPublished) throw new Error('Today\'s article is already marked PUBLISHED; refusing a duplicate publish.');
    throw new Error('No reviewed Blogger draft for today was found. Prepare and review the draft first.');
  }
  const token = await refreshAccessToken();
  const base = 'https://www.googleapis.com/blogger/v3/blogs/' + encodeURIComponent(BLOG_ID);
  const published = await bloggerRequest(base + '/posts/' + encodeURIComponent(record.postId) + '/publish', token, { method: 'POST' });
  history = readHistory();
  const index = history.findIndex(item => item.postId === record.postId);
  if (index >= 0) {
    history[index].status = 'PUBLISHED';
    history[index].publishedAt = new Date().toISOString();
    history[index].postUrl = published.url || history[index].postUrl || null;
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2) + '\n');
  }
  console.log('PUBLISHED TODAY: ' + (published.title || record.title));
  console.log('PUBLIC URL: ' + (published.url || 'Blogger returned no post URL'));
  console.log('Only the existing reviewed draft for today was published.');
}

const mode = process.argv[2];
try {
  if (mode === 'prepare') await prepare();
  else if (mode === 'save-draft') await saveDraft();
  else if (mode === 'publish-today') await publishToday();
  else throw new Error('Use: node scripts/daily-publisher.mjs prepare|save-draft|publish-today');
} catch (error) {
  console.error('PUBLISHER ERROR: ' + error.message);
  process.exitCode = 1;
}
