const FEEDS = {
  news: "https://news.google.com/rss/search?q=Bollywood+film+industry+latest+news&hl=en-IN&gl=IN&ceid=IN:en",
  features: "https://news.google.com/rss/search?q=Bollywood+celebrity+features+interviews&hl=en-IN&gl=IN&ceid=IN:en",
  reviews: "https://news.google.com/rss/search?q=Hindi+film+movie+reviews&hl=en-IN&gl=IN&ceid=IN:en",
  previews: "https://news.google.com/rss/search?q=Bollywood+movie+trailers+teasers+first+look&hl=en-IN&gl=IN&ceid=IN:en",
  music: "https://news.google.com/rss/search?q=Bollywood+film+music+songs+reviews&hl=en-IN&gl=IN&ceid=IN:en",
  releases: "https://news.google.com/rss/search?q=Bollywood+Hindi+movie+release+dates+upcoming&hl=en-IN&gl=IN&ceid=IN:en",
  boxoffice: "https://news.google.com/rss/search?q=Bollywood+India+box+office+collection+trade+reports&hl=en-IN&gl=IN&ceid=IN:en",
  ott: "https://news.google.com/rss/search?q=Bollywood+OTT+Netflix+Prime+Video+JioHotstar+web+series&hl=en-IN&gl=IN&ceid=IN:en",
  celebs: "https://news.google.com/rss/search?q=Bollywood+actors+actresses+celebrity+news&hl=en-IN&gl=IN&ceid=IN:en"
};
const ALLOWED_ORIGIN = "https://newzz4bolly.blogspot.com";
const TMDB_BASE = "https://api.themoviedb.org/3";

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}
function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=600"
    }, cors(origin))
  });
}
function decodeXml(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(Number(n)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/\s+/g, " ").trim();
}
function tagValue(xml, name) {
  const re = new RegExp("<(?:[\\w.-]+:)?" + name + "\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?" + name + "\\s*>", "i");
  const match = xml.match(re);
  return match ? decodeXml(match[1]) : "";
}
function attrValue(xml, name) {
  const re = new RegExp("\\b" + name + "\\s*=\\s*['\"]([^'\"]+)['\"]", "i");
  const match = xml.match(re);
  return match ? match[1] : "";
}
function parseFeed(xml, type) {
  const blocks = xml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)\s*>/gi) || [];
  return blocks.map(function (block) {
    const title = tagValue(block, "title");
    let link = tagValue(block, "link");
    if (!link) link = attrValue((block.match(/<(?:[\w.-]+:)?link\b[^>]*>/i) || [""])[0], "href");
    const description = tagValue(block, "description") || tagValue(block, "summary") || tagValue(block, "encoded");
    const pubDate = tagValue(block, "pubDate") || tagValue(block, "published") || tagValue(block, "updated") || tagValue(block, "date");
    const date = pubDate ? new Date(pubDate) : null;
    if (!title || !/^https?:\/\//i.test(link)) return null;
    const imageTag = (block.match(/<(?:media:)?(?:thumbnail|content)\b[^>]*>/i) || [""])[0];
    const image = attrValue(imageTag, "url") ||
      attrValue((block.match(/<enclosure\b[^>]*>/i) || [""])[0], "url") ||
      (function () {
        const raw = description.match(/<img[^>]+src=["']([^"']+)["']/i);
        return raw ? raw[1] : "";
      })();
    return {
      title: title.slice(0, 240), link: link,
      summary: decodeXml(description).slice(0, 280),
      image: image,
      publishedAt: date && !isNaN(date.getTime()) ? date.toISOString() : null,
      category: type, source: "Google News"
    };
  }).filter(Boolean);
}
function feedCandidates(type) {
  const google = function (q, region) {
    const r = region || "IN";
    return "https://news.google.com/rss/search?q=" + encodeURIComponent(q) +
      "&hl=en-" + r + "&gl=" + r + "&ceid=" + r + ":en";
  };
  if (type === "ott") return [
    FEEDS.ott,
    google("Bollywood OTT streaming Netflix Prime Video JioHotstar web series", "IN"),
    google("Indian streaming releases Bollywood films series", "GB"),
    google("Netflix India Prime Video JioHotstar Indian series", "US"),
    FEEDS.news,
    FEEDS.features
  ];
  if (type === "news") return [
    FEEDS.news,
    FEEDS.features,
    google("Bollywood film industry latest news actors films", "IN"),
    google("Hindi cinema Bollywood latest news", "GB"),
    FEEDS.reviews,
    FEEDS.previews
  ];
  return [FEEDS[type]].filter(Boolean);
}
async function fetchFeed(type) {
  if (!FEEDS[type]) throw new Error("Unknown feed category");
  const candidates = feedCandidates(type);
  const errors = [];
  const headers = {
    "User-Agent": "Mozilla/5.0 (compatible; Newzz4Bolly-FeedReader/2.0; +https://newzz4bolly.blogspot.com)",
    "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*"
  };
  for (let i = 0; i < candidates.length; i++) {
    const source = candidates[i];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(source, {
          headers: headers,
          cf: { cacheTtl: 900, cacheEverything: true }
        });
        if (!response.ok) {
          errors.push(new URL(source).hostname + " HTTP " + response.status);
          // A rate limit or server outage should move to another independent feed.
          if (response.status === 429 || response.status >= 500) break;
          break;
        }
        const items = parseFeed(await response.text(), type);
        if (!items.length) {
          errors.push(new URL(source).hostname + " returned an empty/unreadable feed");
          break;
        }
        const host = new URL(source).hostname.replace(/^www\\./, "");
        return items.map(function(item) {
          item.source = host.indexOf("google.com") >= 0 ? "Google News" :
            "Google News";
          return item;
        }).slice(0, 30);
      } catch (error) {
        errors.push(error && error.message ? error.message : "Feed request failed");
      }
      if (attempt === 0) await new Promise(function(resolve) { setTimeout(resolve, 350); });
    }
  }
  throw new Error("All " + type + " news sources are temporarily unavailable. Last checks: " +
    errors.slice(0, 4).join("; "));
}
async function tmdb(path, env) {
  if (!env.TMDB_API_KEY) throw new Error("TMDB_API_KEY is not configured");
  const url = new URL(TMDB_BASE + path);
  url.searchParams.set("api_key", env.TMDB_API_KEY);
  const response = await fetch(url.toString(), { cf: { cacheTtl: 1800 } });
  if (!response.ok) throw new Error("TMDB returned HTTP " + response.status);
  return response.json();
}
function imageUrl(path, size) {
  return path ? "https://image.tmdb.org/t/p/" + (size || "w500") + path : "";
}

function cleanHtmlText(value) {
  return String(value || "").replace(/<script\b[\s\S]*?<\/script>/gi," ").replace(/<style\b[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/\s+/g," ").trim();
}
async function fetchSearch(query, limit) {
  const q = String(query || "").trim().slice(0, 160);
  if (!q) throw new Error("Search query is required");
  const url = "https://news.google.com/rss/search?q=" + encodeURIComponent(q) +
    "&hl=en-IN&gl=IN&ceid=IN:en";
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; Newzz4Bolly-Search/1.0)",
      "Accept": "application/rss+xml, application/xml, text/xml, */*"
    },
    cf: { cacheTtl: 600, cacheEverything: true }
  });
  if (!response.ok) throw new Error("Google News search returned HTTP " + response.status);
  const items = parseFeed(await response.text(), "search");
  if (!items.length) throw new Error("No readable search results were returned");
  return items.slice(0, Math.max(1, Math.min(Number(limit) || 12, 20)));
}
async function fetchGallery(query) {
  const items = await fetchSearch(String(query || "Bollywood celebrity") + " photos", 10);
  const results = await Promise.all(items.map(async function(item) {
    let image = item.image || "";
    if (!image) {
      try {
        const response = await fetch(item.link, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; Newzz4Bolly-Gallery/1.0)" },
          cf: { cacheTtl: 1800 }
        });
        if (response.ok) {
          const html = (await response.text()).slice(0, 600000);
          const match = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/i) ||
            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i);
          if (match) image = match[1].replace(/&amp;/g, "&");
        }
      } catch (e) {}
    }
    return image ? {
      title: item.title, url: item.link, image: image,
      source: item.source, publishedAt: item.publishedAt
    } : null;
  }));
  return results.filter(Boolean).slice(0, 7);
}
async function fetchBoxOffice(){
  throw new Error("Verified box-office collection figures are not available from a first-party source. Showing news coverage instead of unverified numbers.");
}

const YOUTUBE_CHANNELS = [
  { id: "UCq-Fj5jknLsUf-MWSy4_brA", name: "T-Series" },
  { id: "UCbTLwN10NoCU4WDzLf1JMOA", name: "YRF" },
  { id: "UCKQKIY2YlI4L5QVg7hhfjrQ", name: "Dharma Productions" },
  { id: "UC3jMepkLKF8y4iiwWmAB3RA", name: "Zee Studios" },
  { id: "UCjJKg01HAP01xCLVhDmnLhw", name: "Red Chillies Entertainment" }
];
function youtubeEntryValue(xml, name) {
  return tagValue(xml, name);
}
async function fetchYoutubeVideos(type) {
  const patterns = {
    trailers: /\b(trailer|teaser|official promo|first look)\b/i,
    interviews: /\b(interview|conversation|talks|press meet|press conference)\b/i,
    songs: /\b(song|lyric video|jukebox|music video|title track)\b/i,
    ott: /\b(ott|web series|series trailer|netflix|prime video|jiohotstar|zee5)\b/i
  };
  const pattern = patterns[type];
  if (!pattern) throw new Error("Unknown video category");
  const feedResults = await Promise.allSettled(YOUTUBE_CHANNELS.map(async function(channel) {
    const feedUrl = "https://www.youtube.com/feeds/videos.xml?channel_id=" + channel.id;
    const response = await fetch(feedUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; Newzz4Bolly/1.0)" },
      cf: { cacheTtl: 900, cacheEverything: true }
    });
    if (!response.ok) throw new Error(channel.name + " feed returned HTTP " + response.status);
    const xml = await response.text();
    const entries = xml.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];
    return entries.map(function(entry) {
      const title = youtubeEntryValue(entry, "title");
      const videoId = youtubeEntryValue(entry, "videoId");
      const linkTag = (entry.match(/<link\b[^>]*>/i) || [""])[0];
      const href = attrValue(linkTag, "href");
      const idMatch = (href || "").match(/[?&]v=([^&]+)/);
      const id = videoId || (idMatch ? idMatch[1] : "");
      const thumbTag = (entry.match(/<(?:media:)?thumbnail\b[^>]*>/i) || [""])[0];
      const thumbnail = attrValue(thumbTag, "url") || (id ? "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg" : "");
      const authorBlock = (entry.match(/<author\b[\s\S]*?<\/author>/i) || [""])[0];
      const channelName = youtubeEntryValue(authorBlock, "name") || channel.name;
      const published = youtubeEntryValue(entry, "published");
      const date = published ? new Date(published) : null;
      if (!id || !title || !pattern.test(title)) return null;
      if (type === "trailers" && /\b(song|lyric|jukebox|full movie|making of)\b/i.test(title)) return null;
      return {
        title: title,
        channel: channelName,
        thumbnail: thumbnail,
        videoUrl: "https://www.youtube.com/watch?v=" + id,
        publishedAt: date && !isNaN(date.getTime()) ? date.toISOString() : null,
        source: "YouTube"
      };
    }).filter(Boolean);
  }));
  const feeds = feedResults.filter(function(result) { return result.status === "fulfilled"; }).map(function(result) { return result.value; });
  if (!feeds.length) throw new Error("Official YouTube channel feeds are temporarily unavailable");
  const results = feeds.flat().sort(function(a, b) {
    return (b.publishedAt ? Date.parse(b.publishedAt) : 0) - (a.publishedAt ? Date.parse(a.publishedAt) : 0);
  }).slice(0, 12);
  return {
    type: type,
    source: "Official YouTube channel RSS feeds",
    channelsChecked: YOUTUBE_CHANNELS.length,
    count: results.length,
    results: results
  };
}

async function fetchMovieNews(mode) {
  const queries = {
    popular: "Bollywood Hindi movies popular films latest releases",
    trending: "Bollywood movies trending buzz latest film news"
  };
  const query = queries[mode] || queries.popular;
  const googleUrls = [
    "https://news.google.com/rss/search?q=" + encodeURIComponent(query) + "&hl=en-IN&gl=IN&ceid=IN:en",
    "https://news.google.com/rss/search?q=" + encodeURIComponent(query + " Hindi cinema") + "&hl=en-IN&gl=IN&ceid=IN:en",
    "https://news.google.com/rss/search?q=" + encodeURIComponent(query) + "&hl=en-US&gl=US&ceid=US:en"
  ];
  const headers = {
    "User-Agent": "Mozilla/5.0 (compatible; Newzz4Bolly-MovieFeed/1.0)",
    "Accept": "application/rss+xml, application/xml, text/xml, */*"
  };
  let googleError = null;
  let googleItems = [];

  // Google News can intermittently return 429/5xx. Retry each feed briefly,
  // then try alternate query/region feeds before using the publisher fallback.
  for (let i = 0; i < googleUrls.length && !googleItems.length; i++) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(googleUrls[i], {
          headers: headers,
          cf: { cacheTtl: 900, cacheEverything: true }
        });
        if (!response.ok) {
          googleError = new Error("Google News movie feed returned HTTP " + response.status);
          if (response.status < 500 && response.status !== 429) break;
        } else {
          const xml = await response.text();
          const parsed = parseFeed(xml, mode);
          if (parsed.length) {
            googleItems = parsed;
            break;
          }
          googleError = new Error("Google News movie feed returned no readable articles");
          break;
        }
      } catch (error) {
        googleError = error;
      }
      if (attempt === 0) await new Promise(function(resolve) { setTimeout(resolve, 400); });
    }
  }

  const source = "Google News";
  const items = googleItems;
  if (!items.length) {
    throw new Error("Google News is temporarily unavailable. No third-party publisher fallback is configured.");
  }

  const results = items.map(function(item) {
    return {
      title: item.title, summary: item.summary, publishedAt: item.publishedAt,
      link: item.link, source: source,
      sourceLabel: "News coverage"
    };
  });
  const seen = new Set();
  const unique = results.filter(function(item) {
    const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 12);

  if (!unique.length && googleError) {
    throw new Error("Google News is temporarily unavailable; no matching movie stories were found.");
  }
  return unique;
}

async function handle(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin") || "";
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, origin);
  try {
    if (url.pathname === "/api/health") {
      return json({ ok: true, service: "Newzz4Bolly Widgets API", features: {
        rssFeeds: true, ottNews: true, tmdb: Boolean(env.TMDB_API_KEY), movieNews: true, movieNewsMode: "google-news-rss-no-api-key", youtube: true, youtubeMode: "official-channel-rss-no-api-key"
      } }, 200, origin);
    }
    if (url.pathname === "/api/search") {
      const items = await fetchSearch(url.searchParams.get("q") || "", url.searchParams.get("limit"));
      return json({ count: items.length, items: items }, 200, origin);
    }
    if (url.pathname === "/api/gallery") {
      const items = await fetchGallery(url.searchParams.get("q") || "Bollywood celebrity");
      return json({ count: items.length, items: items }, 200, origin);
    }
    if (url.pathname === "/api/boxoffice") {
      const data = await fetchBoxOffice();
      return json(data, 200, origin);
    }
    if (url.pathname === "/api/feeds") {
      const type = (url.searchParams.get("type") || "news").toLowerCase();
      const items = await fetchFeed(type);
      return json({ type: type, count: items.length, items: items }, 200, origin);
    }
    if (url.pathname === "/api/ott") {
      const items = await fetchFeed("ott");
      return json({ type: "ott", region: "India", count: items.length, items: items }, 200, origin);
    }
    if (url.pathname === "/api/trending") {
      const period = (url.searchParams.get("period") || "24h").toLowerCase();
      const hours = period === "live" ? 3 : period === "12h" ? 12 : period === "3d" ? 72 : 24;
      const items = (await fetchFeed("news")).filter(function (item) {
        return item.publishedAt && new Date(item.publishedAt).getTime() >= Date.now() - hours * 3600000;
      });
      return json({ period: period, basis: "recent publication time; not page-view popularity", count: items.length, items: items.slice(0, 12) }, 200, origin);
    }
    if (url.pathname === "/api/movies") {
      const mode = (url.searchParams.get("mode") || "popular").toLowerCase();
      if (mode === "popular" || mode === "trending") {
        const results = await fetchMovieNews(mode);
        return json({
          mode: mode, source: "Google News RSS", count: results.length,
          note: "Live Bollywood movie news coverage. This is an editorial trend signal, not verified search-volume or audience-popularity data.",
          results: results
        }, 200, origin);
      }
      if (mode === "upcoming") {
        const items = await fetchFeed("releases");
        const results = items.slice(0, 12).map(function(item) {
          return {
            title: item.title, summary: item.summary, publishedAt: item.publishedAt,
            link: item.link, source: "Google News"
          };
        });
        return json({
          mode: mode, source: "Google News RSS",
          note: "Upcoming release coverage is news discovery, not a verified release-date catalogue.",
          results: results
        }, 200, origin);
      }
      return json({ error: "Unknown movie mode", results: [] }, 400, origin);
    }
    if (url.pathname === "/api/people") {
      const celebrities = [
        "Shah Rukh Khan", "Salman Khan", "Aamir Khan", "Amitabh Bachchan",
        "Akshay Kumar", "Ranbir Kapoor", "Ranveer Singh", "Deepika Padukone",
        "Alia Bhatt", "Priyanka Chopra", "Kareena Kapoor Khan", "Katrina Kaif"
      ];
      const profiles = await Promise.allSettled(celebrities.map(async function (name) {
        const response = await fetch("https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(name), {
          headers: { "User-Agent": "Newzz4Bolly-CelebrityProfiles/1.0 (https://newzz4bolly.blogspot.com)" },
          cf: { cacheTtl: 86400, cacheEverything: true }
        });
        if (!response.ok) throw new Error("Wikipedia profile unavailable: " + name);
        const person = await response.json();
        const image = person.thumbnail && person.thumbnail.source ? person.thumbnail.source :
          (person.originalimage && person.originalimage.source ? person.originalimage.source : "");
        return {
          name: person.title || name,
          knownFor: person.description ? [person.description] : ["Indian film industry"],
          profile: image,
          source: "Wikipedia",
          sourceUrl: person.content_urls && person.content_urls.desktop ? person.content_urls.desktop.page :
            "https://en.wikipedia.org/wiki/" + encodeURIComponent(name.replace(/ /g, "_"))
        };
      }));
      const results = profiles.filter(function (item) {
        return item.status === "fulfilled";
      }).map(function (item) { return item.value; });
      return json({
        source: "Wikipedia",
        attribution: "Biographical summaries and profile photos are provided by Wikipedia. Each profile links to its source.",
        count: results.length,
        results: results
      }, 200, origin);
    }
    if (url.pathname === "/api/videos") {
      const videoType = (url.searchParams.get("type") || "trailers").toLowerCase();
      if (!["trailers", "interviews", "songs", "ott"].includes(videoType)) {
        return json({ error: "Unknown video category", results: [] }, 400, origin);
      }
      const data = await fetchYoutubeVideos(videoType);
      return json(data, 200, origin);
    }
    return json({ error: "Not found" }, 404, origin);
  } catch (error) {
    return json({ error: error && error.message ? error.message : "Unexpected API error" }, 502, origin);
  }
}
export default { fetch: handle };
