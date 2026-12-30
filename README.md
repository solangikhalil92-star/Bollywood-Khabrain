# Newzz4Bolly AI Publisher

A separate Cloudflare Worker admin app for drafting original entertainment articles and sending reviewed posts to the Newzz4Bolly Blogger blog. It does **not** replace or modify the existing GitHub Pages `index.html` or `CNAME`.

## Included
- `/admin` dashboard: sign-in, Blogger connection status, AI draft generation, editing, and manual Blogger Draft saving. The separate daily automation publishes one reviewed-source article publicly.
- Cloudflare Worker API: OpenAI article drafting and Blogger API integration.
- Google OAuth with offline access; refresh token is encrypted before storage in Cloudflare KV.
- No automatic bulk publishing. A human must review the article and choose Draft or Publish.

## 1. Create Cloudflare resources
1. Use the existing Cloudflare Worker named `newzz4bolly-ai-news`; do not create a second publisher Worker.
2. Create a KV namespace (for example `N4B_PRIVATE`) and bind it to the Worker as `PRIVATE_KV`.
3. Deploy `worker/worker.js` as the Worker entry point.
4. Set the Worker compatibility date in `wrangler.toml` or in the Cloudflare dashboard.

## 2. Configure secrets and variables
Set these as Worker secrets (not in GitHub source):
- `ADMIN_PASSWORD` — a long, unique dashboard password.
- `SESSION_SECRET` — random secret, at least 32 bytes.
- `TOKEN_ENCRYPTION_KEY` — base64url-encoded 32-byte key.
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `OPENAI_API_KEY`
- `CF_IMAGES_TOKEN` — Cloudflare Images API token with Images Write permission.

Set these as Worker variables:
- `GOOGLE_REDIRECT_URI` — `https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev/oauth/callback`
- `BLOGGER_BLOG_ID` — numeric Blogger blog ID for Newzz4Bolly.
- `BLOGGER_BLOG_NAME` — `Newzz4Bolly` (display-only fallback).
- `OPENAI_MODEL` — optional; default is `gpt-4.1-mini`.
- `CF_ACCOUNT_ID` — Cloudflare account ID used by the Images upload API (Worker variable).
- `OPENAI_IMAGE_MODEL` — optional; default is `gpt-image-2.6-flare`.

Generate secrets locally (examples):
```bash
openssl rand -base64 48
openssl rand -base64 32
```
For `TOKEN_ENCRYPTION_KEY`, generate 32 random bytes and base64url encode them without padding. Do not reuse `SESSION_SECRET` as the encryption key.

## 3. Google OAuth setup
1. In Google Cloud Console, create/select a project and enable **Blogger API v3**.
2. Configure the OAuth consent screen and add your Google account as a test user if the app is in Testing.
3. Create an OAuth Client ID of type **Web application**.
4. Add the exact Worker callback URL above to **Authorized redirect URIs**.
5. Put the client ID and secret into Cloudflare Worker secrets.
6. Open the Worker `/admin`, sign in, and click **Connect Google Blogger**.
7. Approve access using the Google account that owns or can edit Newzz4Bolly.

The Worker stores the refresh token encrypted in the bound KV namespace. Do not expose or paste credentials into chat.

## 4. Find the Blogger Blog ID
In Blogger, open the Newzz4Bolly dashboard and inspect the blog ID in the address bar or use the Blogger API `blogs.getByUrl` method. Set it as `BLOGGER_BLOG_ID`.

## 5. Test safely
1. Open `https://YOUR-WORKER...workers.dev/admin`.
2. Sign in and connect Blogger.
3. Generate a test draft using verified source notes.
4. Check names, dates, quotes, film details, image rights, and source accuracy.
5. Click **Save as Blogger draft** first.
6. Publish only after your own editorial review.

## Important editorial and AdSense notes
- AI output can be wrong or outdated. Source notes should be factual and verifiable.
- Do not publish copied, spun, thin, misleading, or mass-produced articles.
- Add your own reporting, context, useful information, and legitimate image permissions.
- The dashboard does not guarantee Google Search ranking or AdSense approval.
- The Google Blogger OAuth permission is broad enough to manage Blogger content for the authorizing Google account. Authorize only the intended account.

## Security / deployment notes
- Keep all secrets in Cloudflare Worker Secrets. Never commit `.dev.vars` or real credentials.
- Protect access to the Worker URL and use a strong unique admin password.
- This starter is intended for a single site owner/admin. Before multi-user use, add role management and audit logging.
- The OAuth callback uses a short-lived state value stored in KV. The callback route is intentionally reachable without the dashboard cookie because Google redirects the browser there after consent; state validation protects the flow.
- Use HTTPS only. Cloudflare Workers URLs provide HTTPS by default.

## Current limitations
- The article editor accepts HTML; review markup before saving.
- Search description is sent as Blogger `customMetaData`; confirm how it appears in the chosen Blogger theme and search snippets.
- Topic discovery reads RSS headlines and feed summaries; it does not crawl full publisher articles or bypass paywalls. Articles are generated only when the supplied feed record has enough detail. Always open and verify the source before publishing.
- Each generated article now receives three original 16:9 AI-generated editorial illustrations and one short looping animated GIF. Assets are uploaded to Cloudflare Images and embedded directly into Blogger HTML with alt text and captions.
- The third still image uses a promotional-style editorial treatment, but is labelled as illustration and is not a paid ad, endorsement or official movie poster. Generated images avoid real-actor likenesses and are not presented as documentary photos or official film stills.
- Image creation uses the OpenAI Images API; image hosting requires `CF_ACCOUNT_ID` and `CF_IMAGES_TOKEN`. The OpenAI organization may need image-generation verification. Image generation and hosting incur provider usage charges; review current pricing before enabling.
- Existing GitHub `index.html` and `CNAME` are not included or modified. To wire a dashboard link into the current site, first share the GitHub repository URL or the current site files.

## Homepage data widgets (new)
The Blogger theme now includes remote modules for recent Bollywood headlines, release dates, features, reviews, music reviews, box-office analysis headlines, Hindi movie posters/ratings, Hindi-film acting profiles, and optional YouTube trailer search.

The read-only data API lives in `widgets/worker.js` and has its own `widgets/wrangler.toml`. Follow [widgets/README.md](widgets/README.md) to deploy it, set the `TMDB_API_KEY` (and optional `YOUTUBE_API_KEY`) secrets, then replace the `API_BASE` placeholder in `index.html` with the deployed Worker URL. Upload the updated Blogger XML theme to Blogger after the API is configured.

This widgets API is separate from the private Blogger publishing/admin workflow. It does not publish articles. RSS cards link to their original source; box-office cards are editorial analysis rather than live collection figures; trending periods measure publication recency rather than views.


## AI article publisher (separate Worker)

The publisher source is `worker/worker.js`. It is deliberately separate from `widgets/worker.js` and deploys to the existing `newzz4bolly-ai-news` Worker.

- `/admin`: password-protected editorial dashboard.
- `/api/topics`: discovers recent Bollywood coverage from Google News RSS and Bollywood Hungama RSS.
- `/api/generate`: generates an original, source-attributed article from a selected source record.
- `/api/daily-draft`: creates one article from a fresh, non-duplicate topic and publishes it publicly to Blogger.
- Scheduled trigger: `0 */2 * * *` UTC. The Worker checks every two hours and uses the Pakistan-local date guard to publish no more than one article per day. This scheduled path publishes publicly; manual dashboard saves remain drafts.
- Recent topic URLs/titles are retained in the bound KV namespace to avoid repeats.
- Google refresh tokens are encrypted with AES-GCM before being stored in KV.

### Publisher deployment setup

Keep the existing publisher KV namespace so the encrypted Blogger OAuth connection remains available. In GitHub repository Settings → Secrets and variables → Actions, set:
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_KV_NAMESPACE_ID` — the ID of the existing KV namespace already bound to the live publisher.

The Cloudflare Worker must also have these existing secrets configured: `ADMIN_PASSWORD`, `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `OPENAI_API_KEY`. Set Worker variables `GOOGLE_REDIRECT_URI` and `BLOGGER_BLOG_ID`. The redirect URI must be the exact publisher Worker callback URL ending in `/oauth/callback`.

The GitHub Actions workflow `.github/workflows/deploy-publisher.yml` deploys only the publisher Worker. It requires the three GitHub Actions secrets above and substitutes the existing KV namespace ID at deploy time. Do not use a new KV namespace unless you are intentionally reconnecting Blogger from scratch.

Before the first deployment, confirm the existing KV namespace ID and confirm that all publisher secrets/variables are configured in Cloudflare. After deployment, open the publisher Worker URL at `/admin`, sign in, and verify Blogger connection status. No Blogger theme upload is required for this separate admin dashboard.


### Article image pipeline

Set `CF_ACCOUNT_ID` as a Worker variable and `CF_IMAGES_TOKEN` as a Worker secret. Give the token Cloudflare Images write permission. The Worker uses `OPENAI_IMAGE_MODEL` (default `gpt-image-2.6-flare`) to generate three 16:9 JPEG editorial illustrations plus a six-frame looping GIF, uploads all four assets to Cloudflare Images, and inserts their delivery URLs into the Blogger article HTML. `/api/status` reports missing image credentials so drafts are not saved without the requested visuals.


## GitHub Actions Blogger publisher (new)

The Blogger publishing automation runs in GitHub Actions; it does not deploy or call the Cloudflare Worker.

- Workflow: .github/workflows/daily-blogger-publisher.yml
- Script: scripts/daily-publisher.mjs
- Schedule: daily at 08:00 Pakistan time (03:00 UTC).
- A scheduled run publishes at most one public Blogger post per Pakistan calendar day.
- Manual runs default to a safe preview. Select publish = true only when you want that manual run to publish publicly.
- Required GitHub Actions secrets already configured for the Blogger connection: BLOGGER_BLOG_ID, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, BLOGGER_REFRESH_TOKEN, and OPENAI_API_KEY.

### Editorial and SEO rules

The generator researches recent Bollywood RSS topics and attempts to read the original source page. It skips weak or duplicate source material rather than inventing details. It creates original, reader-first articles with natural primary, secondary and long-tail keywords; semantic entities and related questions; direct answers; useful headings, bullets and FAQs; a search description; relevant Blogger internal links where available; and a link to the source.

Each article receives three original AI-generated promotional-style editorial images: a landscape hero image, a horizontal banner-style image, and a vertical campaign-style image. Every image has descriptive alt text and a caption clarifying that it is an AI-generated editorial illustration, not an official film still or paid endorsement. Images are stored in this public repository and embedded using their raw GitHub URLs.

The article HTML includes two AdSense placement markers: BK_AD_SLOT_HORIZONTAL and BK_AD_SLOT_VERTICAL. These are insertion points only; they do not display real AdSense ads until valid AdSense publisher and ad-slot code is supplied. Do not replace them with fabricated ad content.

### Run and review

1. Open the repository Actions tab.
2. Select Bollywood Khabrain Daily Publisher.
3. Choose Run workflow.
4. Leave publish false for a safe preview, then download the bollywood-khabrain-article-preview artifact.
5. Set publish true only when you intend to publish that run publicly.

The scheduled workflow publishes publicly once per Pakistan calendar day when a sufficiently detailed, non-duplicate source is available. OpenAI text and image API usage may incur charges. Search ranking and AdSense approval are not guaranteed. The existing Cloudflare workflows and Worker files are left untouched until the GitHub publisher has been tested successfully.
