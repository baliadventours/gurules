# Deploying PR Pintar to Cloudflare

PR Pintar is built natively for **Cloudflare Workers**, **Cloudflare D1 (SQLite)**, **Cloudflare R2 (Image Storage)**, and **Cloudflare Workers AI**.

---

## Option 1: One-Click Deploy (Recommended)

1. Push this repository to your GitHub account.
2. Update the repository URL in the **Deploy to Cloudflare** button inside `README.md` (replace `YOUR_GITHUB_USERNAME/pr-pintar` with your own repo).
3. Click the **Deploy to Cloudflare** button.
4. Cloudflare Workers Builds will automatically:
   - Clone the repository and link Git auto-deploys
   - Provision the **D1 database** (`pr-pintar-db`) from `wrangler.jsonc`
   - Provision the **R2 bucket** (`pr-pintar-images`) from `wrangler.jsonc`
   - Enable the native **Workers AI** binding (`AI`) — no API token needed in production!
   - Build the frontend (`npm run build`) and publish the Worker + Static Assets to `*.workers.dev`
5. Visit your live `*.workers.dev` URL. On the first API call, `worker/index.ts` automatically creates all required SQLite tables (`students`, `homework_sessions`, `coin_transactions`).

> **Note on R2:** Make sure R2 is enabled once inside your Cloudflare Dashboard (Cloudflare requires a payment method on file to activate R2 even on the generous free tier).

---

## Option 2: Automatic Deploy with GitHub Actions

This repo includes `.github/workflows/deploy-cloudflare.yml` which automatically builds and deploys on every push to `main`.

1. Create a Cloudflare API Token with permissions:
   - `Account > Workers Scripts > Edit`
   - `Account > D1 > Edit`
   - `Account > Workers R2 Storage > Edit`
2. In your GitHub repo, go to **Settings → Secrets and variables → Actions** and add:
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
3. Push to `main` — GitHub Actions builds the Vite bundle and deploys straight to Cloudflare Workers!

---

## Option 3: Manual Wrangler CLI

```bash
# 1. Authenticate with Cloudflare
npx wrangler login

# 2. Create D1 & R2 (skip if already auto-provisioned)
npx wrangler d1 create pr-pintar-db
npx wrangler r2 bucket create pr-pintar-images

# 3. Apply SQL migrations (optional — Worker also auto-bootstraps tables)
npm run cf:migrate:remote

# 4. Build SPA & deploy Worker
npm run cf:deploy
```

---

## Optional Secrets

When running on Cloudflare Workers, **Workers AI uses the native `AI` binding automatically** (no API key required). You only need secrets if you want to connect an external payment gateway:

```bash
npx wrangler secret put PAYMENT_GATEWAY_KEY
```
