# Newzz4Bolly widgets API

Separate read-only Cloudflare Worker for Blogger homepage widgets. It does not replace the Blogger XML theme or the article-publisher workflow.

## Endpoints
- GET /api/health — configuration status.
- GET /api/boxoffice — daily India collection rows parsed from Bollywood Hungama, with source URL and checked timestamp.\n- GET /api/feeds?type=news|features|reviews|previews|music|releases|boxoffice|ott|celebs — short headline metadata and links from public RSS sources. OTT and celebrity feeds use Google News RSS search results and link to the original publishers.
- GET /api/ott — OTT and web-series headlines (India-focused search).
- GET /api/trending?period=live|12h|24h|3d — recent headlines filtered by publication time. This is a recency list, not a page-view popularity ranking.
- GET /api/movies?mode=popular|upcoming|trending — movie metadata, ratings and posters from TMDB.
- GET /api/people — popular acting profiles from TMDB.
- GET /api/videos?type=trailers|interviews|songs|ott — recent videos from selected official Bollywood studio YouTube channel feeds; no YouTube API key required.

RSS cards link to the original publisher and do not republish full articles. The box-office widget reads the daily India collection table from Bollywood Hungama. Figures are attributed to the source, marked reported/live-estimate where indicated, and may be revised; the widget shows a fallback source link if parsing fails.

## Deploy
From the widgets directory:
```powershell
npx.cmd wrangler deploy
npx.cmd wrangler secret put TMDB_API_KEY
```
The TMDB key is required for movie and celebrity cards. YouTube trailer cards use public official-channel RSS feeds and do not require a YouTube API key. Never place keys in index.html, wrangler.toml or GitHub.

After deployment, replace API_BASE in the homepage script in index.html with your exact Worker URL, for example https://newzz4bolly-widgets.YOUR-SUBDOMAIN.workers.dev. Upload the updated XML theme to Blogger if your blog does not automatically use this repository file.

## Rights and attribution
- RSS is used for headline discovery and source links only. Respect the publisher's terms; do not copy full articles or reuse copyrighted photos without permission.
- TMDB data and images are subject to TMDB terms and attribution requirements. The homepage displays TMDB attribution.
- YouTube videos are read from public RSS feeds for selected official studio channels (T-Series, YRF, Dharma Productions, Zee Studios and Red Chillies Entertainment). Results link to YouTube; use the official player/embed and follow each video's embedding settings.
- The existing gallery continues to use images from your own Blogger posts.

## Limitations
- Box-office figures are sourced from Bollywood Hungama’s public daily India table. Source availability or markup changes can temporarily prevent parsing; the widget then displays a direct source link. Figures are trade-reported and may be estimates/revised.
- RSS publication time is used for recency. There is no verified views-based trending, Celeb Meter or Film Meter ranking without a licensed analytics source. OTT headlines are news discovery, not a verified streaming availability catalogue. TMDB movie/celebrity images require a valid key, attribution, and any commercial-use permission required by TMDB; do not assume the free API tier permits a monetized site.

## Deploy directly from GitHub (no local setup)

A GitHub Actions workflow is included at `.github/workflows/deploy-widgets.yml`. In the repository's **Settings → Secrets and variables → Actions**, add these repository secrets:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token with permission to edit Workers and deploy scripts for the correct account.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID.

Then open **Actions → Deploy Newzz4Bolly Widgets Worker → Run workflow**. Future pushes that change files under `widgets/` on `main` will also trigger deployment automatically.

The workflow deploys only the separate `newzz4bolly-widgets` Worker. It does not deploy or modify the existing `newzz4bolly-ai-news` Worker. After the first successful deployment, verify `https://newzz4bolly-widgets.<your-workers-subdomain>.workers.dev/api/health` and update `API_BASE` in the Blogger theme if the actual Worker URL differs.
