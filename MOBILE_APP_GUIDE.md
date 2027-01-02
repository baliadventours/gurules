# Panduan Build Aplikasi iOS & Android — Guru Les

Proyek **Guru Les** (`id.web.gurules.app`) sudah dilengkapi fondasi **Capacitor** (iOS & Android), kamera/galeri native, autentikasi lintas-origin yang aman ke `https://gurules.web.id`, serta halaman publik legal wajib App Store & Google Play.

---

## Cara Termudah (Tanpa Install Android Studio): Build `.apk` & `.aab` di Cloud via GitHub Actions

> **Catatan Penting Google Play Store:** Untuk upload aplikasi baru ke Google Play Console, Google **wajib memakai format `.aab` (Android App Bundle)**, bukan `.apk`. File `.apk` digunakan untuk instal & tes langsung di HP Android. Workflow di repo ini otomatis membuat **keduanya sekaligus**!

### A. Tes `.apk` di HP Android Sekarang (Tanpa Keystore)
1. Push / Sync proyek ini ke repository GitHub kamu.
2. Buka tab **Actions** di GitHub → pilih workflow **Build Android APK & Play Store AAB** → klik **Run workflow**.
3. Setelah selesai (~4–6 menit), unduh artifact **`gurules-v1.0.0-test-apk`** — di dalamnya ada file **`GuruLes-v1.0.0-debug.apk`** siap dipasang di HP Android.

### B. Build Signed `.aab` & `.apk` Siap Upload ke Google Play Store
1. Buat upload keystore sekali saja di komputer (atau Cloud Shell):
   ```bash
   keytool -genkey -v -keystore gurules-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias gurules
   base64 -i gurules-upload.jks | tr -d '\n'
   ```
   *(Simpan file `gurules-upload.jks` dan password-nya di tempat sangat aman — hilang = tidak bisa update aplikasi di Play Store.)*
2. Di GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**, tambahkan 4 secret ini:
   - `ANDROID_KEYSTORE_BASE64`: hasil output `base64` di atas
   - `ANDROID_KEYSTORE_PASSWORD`: password keystore
   - `ANDROID_KEY_ALIAS`: `gurules`
   - `ANDROID_KEY_PASSWORD`: password key alias
3. Jalankan ulang **Actions → Build Android APK & Play Store AAB → Run workflow**.
4. Unduh artifact **`gurules-v1.0.0-playstore-release`** yang berisi:
   - **`GuruLes-v1.0.0-playstore.aab`** → unggah langsung ke **Google Play Console**!
   - **`GuruLes-v1.0.0-release.apk`** → APK rilis bertanda tangan untuk uji coba.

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

## 7. Catatan Penting Pembayaran Koin di App Store & Google Play

Apple App Store dan Google Play mewajibkan pembelian item digital (seperti **paket koin**) di dalam aplikasi native menggunakan **In-App Purchase (Apple IAP / Google Play Billing)**.
- Di versi **Web (`gurules.web.id`)**, pembayaran QRIS & Virtual Account via BinderPay tetap bekerja normal.
- Untuk versi **App Store & Google Play**, disarankan memasang **RevenueCat (`@revenuecat/purchases-capacitor`)** dan webhook server-side sebelum submit review agar pembelian koin lolos 100% kebijakan kedua store.
