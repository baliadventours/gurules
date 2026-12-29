# PR Pintar — Product Memory & Build Guide

**Versi:** 1.0
**Tujuan:** Dokumen konteks utama untuk Google AI Studio agar dapat membangun aplikasi Homework Helper untuk siswa SMP, SMA, dan SMK di Indonesia.

---

## 1. Visi Produk

Bangun aplikasi mobile-first bernama sementara **PR Pintar**: pendamping belajar berbasis AI yang membantu siswa memahami PR, bukan sekadar menyalin jawaban.

### Prinsip utama

1. Bahasa utama: Bahasa Indonesia yang jelas, ramah, dan sesuai usia.
2. Utamakan proses berpikir, penjelasan bertahap, contoh, dan latihan serupa.
3. Jangan mengklaim jawaban selalu benar. Tampilkan ketidakpastian dan minta foto/teks yang lebih jelas jika perlu.
4. Buat antarmuka sederhana, cepat, responsif, dan mudah dipakai di ponsel.
5. Hemat biaya AI melalui routing model, batas token, cache, dan verifikasi selektif.
6. Lindungi pengguna di bawah umur: minimalkan data, sediakan kontrol wali dan penghapusan akun, serta hindari iklan perilaku atau dark patterns.

Nama PR Pintar masih sementara; periksa merek dan domain sebelum peluncuran.

## 2. Pengguna Sasaran

- Siswa SMP kelas 7–9.
- Siswa SMA kelas 10–12.
- Siswa SMK kelas 10–12, termasuk kebutuhan mata pelajaran produktif.
- Orang tua/wali sebagai pembayar dan pengelola persetujuan.
- Pada tahap berikutnya: guru, tutor, sekolah, dan bimbingan belajar.

## 3. Masalah Pengguna

- Sulit memulai mengerjakan soal.
- Tidak memahami langkah atau konsep di balik jawaban.
- Membutuhkan penjelasan dalam Bahasa Indonesia sesuai jenjang.
- Membutuhkan bantuan membaca soal dari foto.
- Membutuhkan rangkuman, kerangka esai, dan latihan untuk menguji pemahaman.
- Orang tua membutuhkan transparansi penggunaan dan pengeluaran.

## 4. Fitur Produk

### MVP — wajib

- Beranda dengan saldo koin dan pintasan fitur.
- Registrasi/login.
- Profil jenjang, kelas, dan (untuk SMK) jurusan jika relevan.
- Tanya AI melalui teks.
- Unggah/foto soal, dengan konfirmasi teks yang terbaca bila OCR tidak pasti.
- Jawaban dengan langkah-langkah, ringkasan, dan latihan serupa.
- Riwayat percakapan dan pembahasan tersimpan.
- Dompet koin dan riwayat transaksi.
- Pemotongan koin yang transparan, refund otomatis untuk kegagalan teknis.
- Pengaturan privasi, hapus akun, bantuan, dan mekanisme laporan jawaban.
- Batas pemakaian dan proteksi biaya di backend.

### Tahap berikutnya

- Rangkuman bab dan bantuan membuat kerangka esai.
- Latihan adaptif dan kuis.
- Paket keluarga serta kontrol orang tua.
- Konten yang dipetakan ke kurikulum setelah divalidasi.
- Dashboard guru/sekolah dan lisensi institusi.
- Materi khusus jurusan SMK.

## 5. Alur Pengguna

1. Pengguna membuka aplikasi dan melihat manfaatnya.
2. Pengguna mendaftar dengan metode yang tersedia.
3. Pengguna memilih SMP/SMA/SMK dan kelas; jurusan SMK opsional.
4. Tampilkan persetujuan wali dan pengaturan privasi sesuai umur serta ketentuan hukum yang berlaku.
5. Pengguna menerima bonus koin awal, misalnya 50 koin, sebagai nilai konfigurasi yang dapat diubah.
6. Pengguna memilih foto soal, ketik soal, atau bantuan tugas.
7. Sebelum pemrosesan, aplikasi menampilkan biaya koin.
8. Backend memeriksa saldo dan membuat reservasi transaksi idempoten.
9. AI memproses soal melalui router.
10. Jika sukses, simpan hasil dan finalisasi debit koin.
11. Jika gagal, batalkan reservasi/refund otomatis.
12. Tampilkan pembahasan, opsi latihan serupa, dan simpan ke riwayat.

## 6. Wireframe / Navigasi

Navigasi bawah yang disarankan: - Beranda - Riwayat - Belajar - Profil

### Beranda

- Logo dan salam.
- Saldo koin serta tombol beli koin.
- CTA “Foto soal”, “Tanya AI Tutor”, “Bantu tugas sekolah”.
- Kartu mata pelajaran.
- Riwayat terbaru.

### Layar input soal

- Pilih foto/kamera, ketik teks, atau unggah dokumen jika didukung.
- Pilih mata pelajaran dan kelas secara opsional.
- Preview foto dan crop/retake.
- Tampilkan biaya koin sebelum kirim.
- Tombol “Jelaskan soal”.

### Layar hasil

- Soal yang terdeteksi.
- Jawaban ringkas.
- Langkah-langkah penjelasan.
- “Cek pemahaman” / latihan serupa.
- Tombol simpan, salin, laporkan jawaban.
- Jangan memungut koin ulang untuk membuka hasil tersimpan.

### Dompet

- Saldo bonus dan saldo berbayar ditampilkan terpisah.
- Paket koin, riwayat transaksi, waktu, biaya, dan status refund.
- Konfirmasi pembelian dan perlindungan wali sesuai kebutuhan.

### Profil

- Jenjang/kelas.
- Preferensi mata pelajaran.
- Pengaturan wali/privasi.
- Riwayat dan bantuan.
- Hapus akun dan logout.

## 7. Model Koin

Semua angka di bawah adalah **konfigurasi awal untuk diuji**, bukan keputusan harga final.

### Contoh biaya fitur

- Pertanyaan teks sederhana: 3 koin.
- Foto satu soal: 5 koin.
- Penjelasan mendalam: 8 koin.
- Rangkuman satu bab: 10 koin.
- Kerangka esai: 10 koin.
- Analisis dokumen: mulai 15 koin.
- Paket latihan 10 soal: 10 koin.

### Prinsip transaksi

- Tampilkan biaya sebelum pengguna mengirim.
- Gunakan ledger transaksi di server; jangan percaya saldo yang dikirim klien.
- Semua operasi debit/refund harus idempoten.
- Reservasi koin saat permintaan mulai diproses; finalisasi saat sukses.
- Refund otomatis jika provider gagal, timeout permanen, atau tidak ada jawaban yang bisa digunakan.
- Pisahkan saldo bonus dan saldo berbayar.
- Tidak ada biaya per membuka kembali jawaban tersimpan.
- Buat batas harian dan batas pengeluaran akun.
- Jangan membuat koin bisa diuangkan atau dipindahtangankan kecuali ada kebutuhan bisnis dan tinjauan hukum khusus.

### Contoh paket awal untuk eksperimen

- Rp5.000 — 40 koin.
- Rp10.000 — 100 koin.
- Rp20.000 — 220 koin.
- Rp35.000 — 400 koin.

### Monetisasi

1. Freemium: bonus pendaftaran dan bonus harian terbatas.
2. Paket koin untuk pemakaian sesekali.
3. Langganan pelajar dengan kuota bulanan yang jelas.
4. Paket keluarga dengan beberapa profil dan kontrol wali.
5. Lisensi sekolah/B2B setelah produk terbukti.
6. Hindari iklan perilaku dan mekanisme pembelian yang menekan anak.

Contoh harga langganan yang perlu diuji: Rp29.000–Rp59.000 per bulan. Jangan menjanjikan penggunaan AI tanpa batas; gunakan kuota yang wajar.

## 8. Multi-Model / Multi-Agent Switch

### Tujuan

Memilih model termurah yang memenuhi kualitas untuk tiap jenis tugas. Jangan memanggil semua agen untuk setiap pertanyaan.

### Arsitektur

1. Input processor: validasi file dan ekstraksi teks/OCR bila perlu.
2. Router: klasifikasi jenis tugas, kompleksitas, bahasa, dan kebutuhan vision.
3. Solver: menyelesaikan soal dan menjelaskan langkah.
4. Verifier: dipanggil selektif untuk soal kompleks, hasil berisiko, atau pemeriksaan aturan.
5. Tutor formatter: menyesuaikan penjelasan dengan jenjang siswa; gabungkan dengan solver bila memungkinkan.
6. Fallback: provider/model alternatif bila timeout, error, atau kuota habis.
7. Cost logger: catat model, token, latency, hasil, dan estimasi biaya tanpa menyimpan data pribadi yang tidak diperlukan.

### Aturan routing awal

- Pertanyaan definisi atau soal sederhana: model hemat, satu panggilan.
- Matematika dasar: model hemat, jawaban + langkah dalam satu panggilan.
- Foto soal: model vision yang sudah lulus tes akurasi.
- Tulisan tangan atau foto buram: minta konfirmasi atau gunakan OCR/vision kedua bila dibutuhkan.
- Soal kompleks: model lebih kuat, verifier selektif.
- Esai/dokumen panjang: model teks yang cocok, hasil berbentuk kerangka dan panduan.
- Provider gagal: fallback dengan batas retry.
- Jika semua provider gagal: refund koin dan tampilkan pesan yang ramah.

### Provider

Buat adapter/provider interface yang tidak mengunci aplikasi ke satu vendor. Kandidat untuk dievaluasi adalah Gemini API, GroqCloud, OpenRouter, dan model open-weight yang dijalankan sendiri melalui runtime seperti Ollama. Harga, kuota gratis, ID model, kebijakan data, lisensi, dan ketersediaan dapat berubah. Jangan hardcode harga atau menganggap tier gratis boleh dipakai tanpa batas dalam produksi.

### Konfigurasi

- Simpan API key hanya di server/secret manager.
- Gunakan env vars, misalnya `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`.
- Jangan expose key di frontend, log, source map, atau repositori.
- Tetapkan batas pengeluaran, token maksimum, timeout, concurrency, retry, dan circuit breaker.
- Gunakan cache untuk pertanyaan identik yang aman untuk dicache.
- Catat penggunaan biaya per request dan per akun.
- Pastikan ketentuan provider mengizinkan penggunaan komersial serta pemrosesan data yang direncanakan.

## 9. Standar Kualitas AI

- Jawab dalam Bahasa Indonesia kecuali siswa meminta bahasa lain.
- Gunakan tingkat bahasa sesuai jenjang dan hindari nada menghakimi.
- Jelaskan cara, bukan hanya jawaban.
- Untuk matematika, validasi langkah dan substitusi jawaban jika memungkinkan.
- Jangan mengarang kutipan, sumber, rumus, atau fakta.
- Jika gambar tidak terbaca, minta foto ulang; jangan menebak isi soal.
- Untuk soal yang ambigu, tanyakan satu klarifikasi.
- Untuk esai, bantu dengan ide, struktur, dan revisi; dorong siswa menulis dengan pemahamannya sendiri.
- Sediakan tombol “Laporkan jawaban” dan evaluasi sampel secara berkala.
- Ukur akurasi menurut mata pelajaran, kelas, dan jenis input.

## 10. Keamanan, Privasi, dan Anak

- Kumpulkan data seminimal mungkin.
- Jangan minta nama lengkap, tanggal lahir lengkap, alamat, atau nama sekolah kecuali benar-benar diperlukan.
- Rancang persetujuan wali, akses orang tua, retensi data, penghapusan akun, dan mekanisme pengaduan berdasarkan aturan Indonesia yang berlaku.
- Jangan menggunakan data anak untuk iklan perilaku.
- Jangan kirim identitas anak ke provider AI jika tidak diperlukan.
- Buat moderasi input/output yang sesuai usia.
- Jangan menyimpan foto tugas lebih lama dari kebutuhan produk tanpa alasan dan persetujuan yang jelas.
- Jangan mengklaim aplikasi memenuhi hukum sebelum ditinjau secara profesional.

## 11. Arsitektur Teknis yang Disarankan

Pilih stack yang didukung oleh lingkungan pengembangan yang digunakan dan dokumentasikan keputusan sebelum implementasi. Contoh opsi:
- Frontend: React + TypeScript dengan desain responsif, atau stack lain yang didukung Google AI Studio.
- Backend: server-side API untuk routing model, transaksi koin, pembayaran, dan logging.
- Database/auth: layanan yang mendukung autentikasi, data terstruktur, aturan akses, dan penghapusan data.
- Penyimpanan gambar: private object storage dengan batas ukuran dan validasi tipe file.
- Provider layer: adapter per model.
- Pembayaran: integrasi penyedia pembayaran yang sesuai kebijakan platform dan perlindungan pengguna anak.

Jangan membuat UI demo seolah-olah pembayaran, login, database, atau AI sudah berfungsi jika belum dihubungkan. Jika suatu bagian belum terkonfigurasi, beri label demo dan instruksi setup yang jelas.

### Entitas data minimal

- `users`: id, role, grade_level, created_at, guardian_status.
- `wallets`: user_id, bonus_balance, paid_balance.
- `coin_transactions`: id, user_id, request_id, type, amount, status, created_at.
- `homework_requests`: id, user_id, subject, input_type, status, model_route, cost_estimate, created_at.
- `homework_results`: request_id, answer, explanation, quality_flags, created_at.
- `provider_usage`: request_id, provider, model, input_tokens, output_tokens, latency_ms, estimated_cost.
- `consents`: user_id, consent_type, status, timestamp, version.

Terapkan access control server-side dan jangan mempercayai `user_id`, saldo, atau harga dari klien.

## 12. Analitik Produk

Pantau:
- Aktivasi: pengguna menyelesaikan pendaftaran dan permintaan pertama.
- Retensi D1/D7/D30.
- Permintaan per pengguna aktif.
- Persentase permintaan sukses.
- Tingkat laporan jawaban salah.
- Latensi p50/p95.
- Biaya AI rata-rata per permintaan sukses.
- Persentase pengguna yang membayar.
- Pendapatan per pembayar.
- Refund dan kegagalan pembayaran.
- Margin kontribusi setelah biaya AI dan pembayaran.

Jangan mengoptimalkan jumlah pesan semata; optimalkan hasil belajar, retensi sehat, kualitas, dan unit economics.

## 13. Kriteria Selesai MVP

MVP dianggap siap diuji jika:
- Siswa dapat mendaftar dan mengatur jenjang.
- Siswa dapat mengirim teks dan gambar.
- Aplikasi menunjukkan biaya koin sebelum proses.
- Debit/refund aman dan idempoten.
- Hasil berisi jawaban dan langkah penjelasan.
- Riwayat bisa dibuka tanpa biaya tambahan.
- Router bisa memilih model utama dan fallback.
- Kegagalan provider tidak menghilangkan koin.
- API key hanya ada di backend.
- Ada batas penggunaan dan logging biaya.
- Tampilan nyaman di ponsel.
- Status fitur demo dan fitur produksi dibedakan dengan jelas.
- Ada instruksi setup dan file `.env.example` tanpa secret.
- Ada tes untuk saldo, refund, error provider, akses data, dan routing.

## 14. Tahapan Pengembangan

1. Bangun UI dan alur inti dengan data mock, tetapi tandai dengan jelas sebagai demo.
2. Implementasikan autentikasi dan profil.
3. Implementasikan satu provider AI.
4. Implementasikan ledger koin dan refund.
5. Tambahkan upload/foto soal.
6. Tambahkan router dan satu fallback.
7. Tambahkan verifier selektif.
8. Uji akurasi dan biaya dengan dataset soal yang representatif.
9. Uji bersama kelompok siswa dan orang tua dengan persetujuan yang sesuai.
10. Perbaiki berdasarkan data sebelum memperbesar pemasaran.

## 15. Asumsi yang Harus Divalidasi

- Bonus awal 50 koin.
- Harga fitur dalam koin.
- Harga paket koin.
- Harga langganan.
- Persentase pengguna yang bersedia membayar.
- Model AI terbaik untuk Bahasa Indonesia dan soal sekolah.
- Kualitas OCR pada foto dan tulisan tangan.
- Biaya aktual per permintaan.
- Provider yang cocok untuk produksi dan sesuai ketentuan privasi.
- Kesesuaian kurikulum per kelas dan jurusan.

Jangan menganggap angka contoh sebagai fakta pasar. Gunakan eksperimen, survei, dan logging biaya nyata.
