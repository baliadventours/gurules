# PR Pintar

Teman belajar PR untuk pelajar SD, SMP, SMA, dan SMK sesuai Kurikulum Merdeka — lengkap dengan foto soal, upload gambar, ketik soal, penjelasan santai gaya anak muda, dan sistem Koin/Poin yang berjalan di **Cloudflare Workers + D1 SQLite + R2 + Cloudflare Workers AI**.

---

## Deployment & Getting Started

### 1. One-Click Cloudflare Deploy

Click the button below to deploy your instance directly into your Cloudflare account:

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/YOUR_GITHUB_USERNAME/pr-pintar)

The deploy button provisions your **D1 database (`pr-pintar-db`)**, **R2 image bucket (`pr-pintar-images`)**, and **Workers AI (`AI`)** binding automatically from `wrangler.jsonc`. Once deployed, open your `workers.dev` URL — PR Pintar initializes its D1 tables automatically on the first request.

For detailed step-by-step instructions (including GitHub Actions CI/CD auto-deploy and payment gateway setup), see [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md).

### 2. Local Development

#### Prerequisites

- Node.js 22+
- npm 10+

#### Run Locally

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:3000`.

### 3. Deploy via CLI

```bash
npm run build
npm run cf:deploy
```

---

## Coin / Point System

- **Welcome Bonus:** Siswa baru langsung dapat **10 Koin Gratis**.
- **Kerjain 1 Soal PR:** **2 Koin** (otomatis balik lagi kalau AI gagal merespons).
- **Tanya Lanjutan:** **Gratis (0 Koin)** supaya siswa bebas bertanya sampai benar-benar paham.
- **Top-up Koin:** Paket tersedia di menu **Koin** (`Paket Santai`, `Paket Rajin`, `Paket Juara`, `Paket Bestie Sebulan`) dengan pencatatan riwayat transaksi di tabel D1 `coin_transactions`.
