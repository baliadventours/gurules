# PR Pintar — Pendamping Belajar AI untuk Siswa SMP, SMA & SMK

Aplikasi web responsif *mobile-first* berbahasa Indonesia yang membantu siswa SMP, SMA, dan SMK memahami proses berpikir, langkah-langkah penyelesaian, rangkuman konsep, serta latihan serupa untuk pekerjaan rumah (PR).

Seluruh implementasi dibangun berdasarkan spesifikasi utama di [`PR_PINTAR_PRODUCT_MEMORY.md`](./PR_PINTAR_PRODUCT_MEMORY.md) dan [`memori.md`](./memori.md).

---

## 1. Ringkasan Arsitektur & Model Data

### Arsitektur Sistem
- **Frontend (`src/`)**: React 19 + TypeScript + Tailwind CSS dengan navigasi bawah 4 tab (**Beranda**, **Riwayat**, **Belajar**, **Profil**).
- **Konfigurasi Koin Terpusat (`src/config/coinConfig.ts`)**: Satu sumber kebenaran (*single source of truth*) untuk biaya koin per fitur, bonus pendaftaran (`50 koin`), batas harian (`150 koin/hari`), validasi ukuran file (`<= 5 MB`), dan paket koin eksperimen.
- **Backend Server (`server.ts`)**:
  - **Lapisan AI Router & Multi-Provider Adapter**: Memilih rute model berdasarkan jenis tugas (`text_simple` → `gemini-3.1-flash-lite`, `photo_question` → `gemini-3.8-flash` Vision, `deep_explanation` → `gemini-flash-latest` + *Selective Verifier*), dilengkapi *automatic failover* lintas slot API key serta adapter *Mode Demo Terlabel* (`[MODE DEMO]`) jika API key belum dikonfigurasi.
  - **Ledger Transaksi Koin Atomik & Idempoten**:
    - Memisahkan **Saldo Bonus (`bonusCoins`)** dan **Saldo Berbayar (`paidCoins`)**.
    - Memotong `bonusCoins` terlebih dahulu sebelum `paidCoins`, dan menjamin saldo tidak pernah negatif.
    - Menggunakan `requestId` unik untuk mencegah pendebitan ganda saat *retry* dan menjamin **Refund Otomatis 100%** tepat satu kali apabila semua provider AI gagal.
    - Membuka kembali pembahasan yang sudah tersimpan di **Riwayat** selalu gratis (**0 koin**).

### Entitas Data (`PR_PINTAR_PRODUCT_MEMORY.md` §11)
- `users`: Profil siswa, jenjang (`SMP`/`SMA`/`SMK`/`SD`), kelas, jurusan SMK opsional, status persetujuan wali (`guardianStatus`), serta batas pemakaian harian.
- `wallets` (`bonusCoins` & `paidCoins`): Pemisahan saldo bonus pendaftaran/harian dan saldo koin berbayar.
- `coin_transactions`: Ledger server (`RESERVE`, `DEBIT`, `REFUND`, `BONUS`, `TOPUP_DEMO`) dengan status `RESERVED`, `SETTLED`, atau `REFUNDED`.
- `homework_requests` & `homework_results` (`historyByUser`): Hasil pembahasan, bacaan OCR, langkah penyelesaian, dan soal latihan serupa (*Cek Pemahaman*).
- `provider_usage`: Pencatatan model, token, latensi (`latencyMs`), rute, dan estimasi biaya dalam Rupiah.
- `consents` & `reports`: Rekaman persetujuan wali/privasi serta laporan evaluasi kualitas jawaban dari siswa.

---

## 2. Instalasi, Konfigurasi & Cara Menjalankan

### Prasyarat
- Node.js 20+ dan npm

### Langkah Menjalankan
1. Salin file contoh variabel lingkungan:
   ```bash
   cp .env.example .env
   ```
2. Isi variabel lingkungan di `.env` (atau gunakan panel **Settings > Secrets** di Google AI Studio):
   - `GEMINI_API_KEY`: Kunci API utama Google Gemini (hanya di server, tidak pernah diekspos ke browser).
   - `GEMINI_API_KEY_BACKUP_1..3` *(Opsional)*: Kunci cadangan untuk *auto-switch failover*.
   - Jika belum ada API key yang diisi, aplikasi tetap berjalan lancar menggunakan **Mode Demo Terlabel (`[MODE DEMO]`)**.
3. Instal dependensi dan jalankan server pengembangan (Port 3000):
   ```bash
   npm install
   npm run dev
   ```
4. Untuk memeriksa tipe TypeScript dan mem-build aplikasi produksi:
   ```bash
   npm run lint
   npm run build
   ```

---

## 3. Cara Menambah Provider AI Baru

Lapisan routing di `server.ts` dirancang agar tidak mengunci aplikasi ke satu vendor:
1. Tambahkan variabel kredensial baru di `.env.example` (misalnya `GROQ_API_KEY` atau `OPENROUTER_API_KEY`).
2. Di `server.ts`, tambahkan fungsi pemanggil pada bagian `executeWithAgentFailover` atau fungsi adapter baru yang menerima `{ systemInstruction, promptLines, imageBase64 }` dan mengembalikan objek `AISolutionResult`.
3. Daftarkan node provider baru melalui endpoint `POST /api/admin/agents/add` atau melalui panel **Profil → AI Router & Multi-Agent Failover**.

---

## 4. Pengujian Wajib (11 Skenario MVP)

Aplikasi menyediakan runner pengujian otomatis di endpoint `POST /api/tests/run-all` yang dapat dijalankan langsung melalui antarmuka **Tab Profil → "Jalankan 11 Tes Wajib"**:
1. **Registrasi & Onboarding**: Memastikan pengguna baru menerima `50` koin bonus, `0` koin berbayar, jenjang sesuai pilihan, dan status persetujuan wali tercatat.
2. **Routing Tiap Tipe Soal**: Memastikan `text_simple` memilih model hemat (`gemini-3.1-flash-lite`), `photo_question` memilih model Vision (`gemini-3.8-flash`), dan `deep_explanation` mengaktifkan *Selective Verifier*.
3. **Provider Timeout/Error & Fallback**: Memastikan antrean failover mengambil alih saat node utama mengalami batas kuota/error.
4. **Saldo Tidak Pernah Negatif**: Memastikan permintaan sebesar `5 koin` saat saldo `2 koin` ditolak (`402 OUT_OF_COINS`) dan saldo tetap `2 koin`.
5. **Debit Transaksi Idempoten**: Memastikan pengiriman ulang (`retry`) dengan `requestId` yang sama tidak memotong koin dua kali.
6. **Refund Otomatis Hanya Satu Kali**: Memastikan kegagalan provider mengembalikan koin tepat satu kali (`REFUNDED`), dan percobaan refund ulang untuk `requestId` yang sama ditolak.
7. **Pembukaan Hasil Tersimpan Tanpa Debit Ulang**: Memastikan pembukaan item dari tab **Riwayat** memungut `0 koin`.
8. **Isolasi Akses Data Antarpengguna**: Memastikan header `x-user-id` diverifikasi di server sehingga siswa A tidak dapat membaca riwayat atau transaksi siswa B (`403 Forbidden`).
9. **Validasi Upload File**: Memastikan hanya menerima `image/jpeg`, `image/png`, `image/webp` dengan ukuran maksimal `5 MB`.
10. **State UI Mobile, Loading, Empty & Error**: Memastikan seluruh tampilan mobile-first, empty state riwayat, dan banner error + bukti refund otomatis berfungsi.
11. **Mode Demo vs Mode AI Aktif**: Memastikan respons simulasi selalu ditandai dengan `isDemoMode: true` dan label eksplisit `[MODE DEMO]`.

---

## 5. Batasan Demo & Daftar Kebutuhan Produksi

Sebelum peluncuran komersial penuh, hal-hal berikut masih memerlukan kredensial, layanan eksternal, atau keputusan produk:
1. **Kredensial Payment Gateway Produksi**: Saat ini pembelian paket koin berjalan dalam **Mode Simulasi Demo** yang diberi label jelas. Untuk menerima pembayaran nyata (QRIS/E-Wallet/VA), diperlukan akun merchant resmi (Tripay/Midtrans/Xendit) beserta peninjauan kebijakan perlindungan konsumen anak.
2. **Kredensial WhatsApp OTP Produksi**: Jika `WHAPI_TOKEN` belum diatur, pengiriman OTP berjalan dalam simulasi demo terlabel.
3. **Tinjauan Hukum & Kepatuhan Perlindungan Data Pribadi (UU PDP Indonesia)**: Mekanisme verifikasi persetujuan orang tua/wali dan kebijakan retensi foto tugas perlu ditinjau oleh penasihat hukum sebelum diklaim patuh secara regulasi.
4. **Validasi Harga & Ekonomi Unit**: Angka bonus awal (`50 koin`), biaya fitur (`3–15 koin`), dan harga paket koin (`Rp5.000–Rp35.000`) adalah konfigurasi eksperimen awal yang harus diuji dengan data penggunaan nyata.
