# Repository-specific integration notes

Repository checked: https://github.com/solangikhalil92-star/Bollywood-Khabrain

## What is currently in the repository
- The repository is public and its default branch is `main`.
- It currently contains `index.html` and `CNAME`.
- The `index.html` is a large Blogger XML theme/template (about 3,664 lines in GitHub's rendered file view), not a conventional standalone static landing page.
- `CNAME` contains `newzz4bolly.blogspot.com`.

## Safe integration decision
Keep both existing repository files unchanged:
- Do not replace `index.html` with the Worker dashboard.
- Do not change `CNAME`.
- Deploy this AI Publisher as a separate Cloudflare Worker URL, for example `https://newzz4bolly-ai-publisher.<your-subdomain>.workers.dev/admin`.
- Do not add a public dashboard/admin link to the blog. Open the Worker admin URL privately and protect it with the configured admin password.

The Blogger site itself remains the publishing destination. The Worker uses the Blogger API after the owner authorizes the Google account.

## What still needs owner-side configuration
1. Create the Cloudflare Worker and KV namespace.
2. Add the secrets and variables described in `README.md`.
3. Enter the exact OAuth callback URL in Google Cloud Console.
4. Set the correct numeric Blogger Blog ID for Newzz4Bolly.
5. Sign in to the Worker dashboard and connect the Google account that manages the blog.

No changes have been pushed to GitHub, Blogger, Cloudflare, or Google. This package is for manual setup.
