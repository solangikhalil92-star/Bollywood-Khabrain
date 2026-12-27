const FEEDS = {
  news: "https://www.bollywoodhungama.com/rss/news.xml",
  features: "https://www.bollywoodhungama.com/rss/features.xml",
  reviews: "https://www.bollywoodhungama.com/rss/movie-review.xml",
  previews: "https://www.bollywoodhungama.com/rss/movie-preview.xml",
  music: "https://www.bollywoodhungama.com/rss/music-review.xml",
  releases: "https://www.bollywoodhungama.com/rss/movie-release-date.xml",
  boxoffice: "https://www.bollywoodhungama.com/rss/news-bo-special-analysis.xml",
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
    return {
      title: title.slice(0, 240), link: link,
      summary: decodeXml(description).slice(0, 280),
      publishedAt: date && !isNaN(date.getTime()) ? date.toISOString() : null,
      category: type, source: type === "ott" ? "Google News" : "Bollywood Hungama"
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
            (host.indexOf("bollywoodhungama.com") >= 0 ? "Bollywood Hungama" : host);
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
function parseBoxOfficeHtml(html) {
  const rows=html.match(/<tr\b[\s\S]*?<\/tr>/gi)||[], results=[];
  for(const row of rows){
    const cells=(row.match(/<t[dh]\b[\s\S]*?<\/t[dh]>/gi)||[]).map(cleanHtmlText);
    if(cells.length<3)continue;
    const di=cells.findIndex(v=>/^(?:Date\s*)?\d{1,2}\s+[A-Za-z]{3,9}\s+20\d{2}$/i.test(v));
    if(di<0)continue;
    const movie=cells[di+1]||"", raw=cells[di+2]||"", amount=raw.replace(/,/g,"").match(/(\d+(?:\.\d+)?)/);
    if(!movie||!amount)continue;
    const d=new Date(cells[di].replace(/^Date\s*/i,"").trim()+" 12:00:00 GMT+0530");
    if(isNaN(d.getTime()))continue;
    results.push({date:d.toISOString().slice(0,10),movie:movie,collectionCr:Number(amount[1]),status:/live/i.test(raw)?"Live estimate":"Reported",source:"Bollywood Hungama",sourceUrl:"https://www.bollywoodhungama.com/box-office-collections/daily/"});
  }
  return results.slice(0,30);
}
async function fetchBoxOffice(){
  const sourceUrl="https://www.bollywoodhungama.com/box-office-collections/daily/";
  const response=await fetch(sourceUrl,{headers:{"User-Agent":"Mozilla/5.0 (compatible; Newzz4Bolly/1.0; +https://newzz4bolly.blogspot.com)","Accept":"text/html,application/xhtml+xml"},cf:{cacheTtl:900,cacheEverything:true}});
  if(!response.ok)throw new Error("Bollywood Hungama box-office page returned HTTP "+response.status);
  const items=parseBoxOfficeHtml(await response.text());
  if(!items.length)throw new Error("No collection rows could be read from the source page. Please use the source link.");
  return {region:"India",currency:"INR",unit:"crore",updatedAt:new Date().toISOString(),source:"Bollywood Hungama",sourceUrl:sourceUrl,note:"Figures are reproduced from the source and may be revised; LIVE values are estimates, not audited final totals.",count:items.length,items:items};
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

  let source = "Google News";
  let items = googleItems;

  // Publisher RSS fallback keeps the widget useful during Google News outages.
  if (!items.length) {
    try {
      const publisherItems = await fetchFeed("news");
      const movieTerms = /\b(movie|film|actor|actress|star|box office|trailer|teaser|release|director|cinema|bollywood|OTT)\b/i;
      items = publisherItems.filter(function(item) {
        return movieTerms.test(item.title + " " + item.summary);
      });
      source = "Bollywood Hungama";
    } catch (fallbackError) {
      throw new Error("Google News is temporarily unavailable and Bollywood Hungama fallback failed: " +
        (fallbackError && fallbackError.message ? fallbackError.message : "source unavailable"));
    }
  }

  const results = items.map(function(item) {
    return {
      title: item.title, summary: item.summary, publishedAt: item.publishedAt,
      link: item.link, source: source,
      sourceLabel: source === "Google News" ? "News coverage" : "Publisher news"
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
    throw new Error("Google News is temporarily unavailable; no matching movie stories were found in the publisher fallback.");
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
            link: item.link, source: "Bollywood Hungama"
          };
        });
        return json({
          mode: mode, source: "Bollywood Hungama release-date RSS",
          note: "Upcoming release information is fetched from the publisher's public release feed; availability depends on feed updates.",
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
