# Panduan Build Aplikasi iOS & Android — Guru Les

Proyek **Guru Les** (`id.web.gurules.app`) sudah dilengkapi fondasi **Capacitor** (iOS & Android), kamera/galeri native, autentikasi lintas-origin yang aman ke `https://gurules.web.id`, serta halaman publik legal wajib App Store & Google Play.

---

## 1. Deploy Backend Terbaru ke Cloudflare Dulu

Sebelum menjalankan aplikasi di iPhone/Android, pastikan perubahan CORS mobile dan halaman legal sudah aktif di `https://gurules.web.id`:

```bash
npm run cf:deploy
```

Pastikan 3 URL publik ini sudah bisa dibuka di browser tanpa login:
- **Kebijakan Privasi (Privacy Policy):** `https://gurules.web.id/privacy`
- **Syarat & Ketentuan (Terms):** `https://gurules.web.id/terms`
- **Penghapusan Akun (Google Play Data Safety):** `https://gurules.web.id/delete-account`

---

## 2. Prasyarat di Laptop (Mac untuk iOS + Android)

- **Node.js 20+**
- **Xcode** (dari Mac App Store) + **CocoaPods** (`sudo gem install cocoapods`) untuk iOS
- **Android Studio** (dengan Android SDK 34/35) untuk Android

---

## 3. Generate Proyek Native iOS & Android (Sekali di Awal)

Jalankan perintah ini di folder proyek pada laptop Mac kamu:

```bash
npm install
npm run mobile:init
```

Perintah di atas akan membuat folder `ios/` dan `android/` secara otomatis.

---

## 4. Atur Izin Kamera & Galeri (Wajib Sebelum Build)

### iOS (`ios/App/App/Info.plist`)
Buka `ios/App/App/Info.plist` di Xcode dan tambahkan 3 key berikut agar tidak ditolak App Review:
- `NSCameraUsageDescription`: `Guru Les membutuhkan kamera untuk memfoto soal PR yang ingin dibahas.`
- `NSPhotoLibraryUsageDescription`: `Guru Les membutuhkan akses galeri agar kamu bisa memilih foto soal PR.`
- `NSPhotoLibraryAddUsageDescription`: `Guru Les membutuhkan izin menyimpan hasil gambar jika diperlukan.`

### Android (`android/app/src/main/AndroidManifest.xml`)
Pastikan permission berikut ada di dalam `<manifest>`:
```xml
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
```

---

## 5. Generate Ikon & Splash Screen Native

Gunakan ikon PWA yang sudah ada (`public/pwa-512x512.png`) dengan Capacitor Assets:

```bash
mkdir -p assets
cp public/pwa-512x512.png assets/icon-only.png
cp public/pwa-512x512.png assets/icon-foreground.png
npx @capacitor/assets generate --iconBackgroundColor '#FFF7ED' --splashBackgroundColor '#FFF7ED'
```

---

## 6. Jalankan & Build untuk Store

Setiap kali ada pembaruan tampilan web, sinkronkan lalu buka Xcode atau Android Studio:

- **Buka di Xcode (iOS):**
  ```bash
  npm run mobile:ios
  ```
  Di Xcode: pilih **Team (Apple Developer Account)** pada *Signing & Capabilities*, tes di simulator/iPhone, lalu **Product → Archive → Distribute App** ke App Store Connect / TestFlight.

- **Buka di Android Studio (Android):**
  ```bash
  npm run mobile:android
  ```
  Di Android Studio: tes di emulator/HP Android, lalu **Build → Generate Signed Bundle / APK → Android App Bundle (.aab)** untuk diunggah ke Google Play Console.

---

## 7. Setup Pembayaran Koin (Google Play Billing) & Iklan (Google AdMob)

Aplikasi sudah otomatis memisahkan alur **Web** dan **Android/iOS Native**:
- **Website (`gurules.web.id`)** → tetap memakai **BinderPay (QRIS/VA)** & **Monetag**
- **Aplikasi Android (`.aab` Play Store)** → memakai **Google Play Billing (via RevenueCat)** & **Google AdMob Rewarded Video** (aman & patuh kebijakan Google Play!)

### A. Setup Google Play Billing (via RevenueCat)
1. Di **Google Play Console** → **Monetize → Products → In-app products**, buat 4 produk **consumable** dengan Product ID persis sama:
   - `pack_santai` (Rp 5.000 — 20 Koin)
   - `pack_rajin` (Rp 12.000 — 60 Koin)
   - `pack_juara` (Rp 25.000 — 150 Koin)
   - `pack_sultan` (Rp 55.000 — 400 Koin)
2. Buat akun gratis di **RevenueCat** (`revenuecat.com`), hubungkan ke Google Play Console (app package `id.web.gurules.app`), lalu impor 4 produk di atas.
3. Di RevenueCat → **Integrations → Webhooks**, arahkan ke:
   - **URL:** `https://gurules.web.id/api/payments/revenuecat/webhook`
   - **Authorization header:** `Bearer <REVENUECAT_WEBHOOK_SECRET>`
4. Pasang secret webhook di Cloudflare:
   ```bash
   wrangler secret put REVENUECAT_WEBHOOK_SECRET
   ```
5. Salin **Public Android API Key** dari RevenueCat (`goog_...`), lalu build mobile dengan:
   ```bash
   VITE_REVENUECAT_ANDROID_KEY=goog_xxxx npm run mobile:sync
   ```

### B. Setup Google AdMob (Rewarded Video — Aman untuk Siswa)
1. Buat akun di **Google AdMob** (`admob.google.com`) dan daftarkan aplikasi Android `Guru Les` (`id.web.gurules.app`).
2. Di menu **Blocking controls**, blokir kategori sensitif (judi/dewasa/dll.) agar aman untuk siswa SD/SMP/SMA.
3. Buat 1 unit iklan bertipe **Rewarded** (catat **App ID** `ca-app-pub-...~...` dan **Rewarded Ad Unit ID** `ca-app-pub-.../...`).
4. Sebelum build rilis di Android Studio, jalankan di Terminal:
   ```bash
   ADMOB_ANDROID_APP_ID=ca-app-pub-XXXX~YYYY \
   VITE_ADMOB_REWARDED_ID_ANDROID=ca-app-pub-XXXX/ZZZZ \
   VITE_REVENUECAT_ANDROID_KEY=goog_xxxx \
   npm run mobile:build && npm run mobile:android:configure && npx cap sync android
   ```
   *(Selama masih tahap uji coba, jika variabel AdMob dikosongkan, aplikasi otomatis memakai **Google Official Test Ad ID** supaya aman dari ban/invalid traffic.)*

