# Repository integration notes

Repository: https://github.com/solangikhalil92-star/Bollywood-Khabrain

## Existing Blogger site
- Default branch: `main`.
- `index.html` is the Blogger XML theme/template, not a conventional standalone static landing page.
- `CNAME` remains unchanged and points to `newzz4bolly.blogspot.com`.
- The original theme structure and existing Blogger feed-powered widgets have been preserved.

## Homepage widgets added
- Remote homepage sections for recent headlines, release dates, featured stories, reviews, music reviews, box-office analysis headlines, Hindi movie cards, Hindi-film acting profiles, and optional YouTube trailer search.
- A separate read-only Cloudflare Worker at `widgets/worker.js`, configured by `widgets/wrangler.toml`.
- Deployment instructions and API/rights limitations in `widgets/README.md`.

## Owner setup still required
1. Deploy the widgets Worker from the `widgets` directory.
2. Add `TMDB_API_KEY` as a Cloudflare Worker secret; add `YOUTUBE_API_KEY` only if trailer search is wanted.
3. Replace the `API_BASE` placeholder in the Blogger homepage script with the exact deployed Worker URL.
4. Upload the updated `index.html` XML template through Blogger Theme → Edit HTML (keep a backup first).

## Important boundaries
- The widgets Worker is read-only; it does not publish posts or change Blogger content.
- The existing article-publisher workflow remains separate.
- RSS results are short headline metadata linking to the original publisher; do not republish full articles or copyrighted photos without permission.
- TMDB posters/profile images require compliance with TMDB's terms and attribution.
- Box-office feed cards show analysis headlines, not verified live collection numbers.
- Trending period filters use RSS publication time, not page views or popularity scores.
- No Worker deployment, Cloudflare secret setup, or Blogger theme upload has been performed by this repository commit.
