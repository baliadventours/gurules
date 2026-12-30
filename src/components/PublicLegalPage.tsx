import React from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  FileText,
  Lock,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';

export type PublicLegalSection = 'privacy' | 'terms' | 'delete-account';

interface PublicLegalPageProps {
  section: PublicLegalSection;
  appName?: string;
  onNavigateSection: (next: PublicLegalSection) => void;
  onBackToApp: () => void;
}

const TABS: Array<{
  id: PublicLegalSection;
  label: string;
  path: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'privacy', label: 'Kebijakan Privasi', path: '/privacy', icon: ShieldCheck },
  { id: 'terms', label: 'Syarat & Ketentuan', path: '/terms', icon: FileText },
  { id: 'delete-account', label: 'Hapus Akun', path: '/delete-account', icon: Trash2 },
];

export const PublicLegalPage: React.FC<PublicLegalPageProps> = ({
  section,
  appName = 'Guru Les',
  onNavigateSection,
  onBackToApp,
}) => {
  const pageTitle =
    section === 'privacy'
      ? 'Kebijakan Privasi'
      : section === 'terms'
        ? 'Syarat & Ketentuan'
        : 'Panduan Penghapusan Akun & Data';

  const pageSubtitle =
    section === 'privacy'
      ? `Bagaimana ${appName} mengumpulkan, melindungi, dan memberi kendali penuh atas data siswa dan orang tua.`
      : section === 'terms'
        ? `Aturan penggunaan layanan pendamping belajar ${appName} di Web, iOS, dan Android.`
        : `Langkah resmi menghapus akun ${appName} beserta seluruh data pribadi secara permanen.`;

  return (
    <div className="sky-daylight-canvas flex h-[100dvh] flex-col overflow-hidden text-[#182233]">
      {/* Sticky header with iOS safe-area top inset */}
      <header className="z-30 shrink-0 border-b border-[#F3DFC8]/80 bg-[#FFFDF9]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={onBackToApp}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-[#F97316] cursor-pointer"
          >
            <img
              src="/pwa-192x192.png"
              alt={appName}
              className="h-9 w-9 rounded-xl object-cover shadow-xs ring-1 ring-[#FED7AA]"
            />
            <span className="font-display text-lg tracking-tight text-[#182233] sm:text-xl">
              {appName}
            </span>
          </button>

          <button
            type="button"
            onClick={onBackToApp}
            className="playful-press inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F97316] px-4 py-1.5 text-sm font-bold text-white hover:bg-[#EA580C] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Buka Aplikasi</span>
          </button>
        </div>
      </header>

      {/* Scrollable legal document body */}
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
          {/* Interactive tab bar */}
          <nav
            aria-label="Navigasi dokumen resmi"
            className="inline-flex w-full flex-wrap gap-1.5 rounded-2xl bg-white p-1.5 shadow-xs ring-1 ring-[#F3DFC8] sm:w-auto"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = section === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onNavigateSection(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap sm:flex-initial sm:text-sm cursor-pointer ${
                    isActive
                      ? 'bg-[#EA580C] text-white shadow-xs'
                      : 'text-[#5B6472] hover:bg-[#FFF7ED] hover:text-[#C2410C]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Main editorial document container */}
          <article className="animate-calm-enter mt-5 rounded-3xl bg-white p-5 shadow-[0_8px_28px_-12px_rgba(234,88,12,0.12)] ring-1 ring-[#F3DFC8] sm:p-8">
            <div className="border-b border-[#F3DFC8] pb-5">
              <p className="text-xs font-bold uppercase tracking-wide text-[#C2410C]">
                Dokumen Resmi {appName} · Berlaku Efektif 2026
              </p>
              <h1 className="mt-1.5 font-display text-2xl text-[#182233] sm:text-3xl">
                {pageTitle}
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#5B6472] sm:text-base">
                {pageSubtitle}
              </p>
            </div>

            {section === 'privacy' && (
              <div className="mt-6 space-y-6 text-sm leading-relaxed text-[#334155] sm:text-[15px]">
                <section className="space-y-2">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    1. Data yang Kami Kumpulkan
                  </h2>
                  <ul className="list-disc space-y-2 pl-5">
                    <li>
                      <strong className="text-[#182233]">Informasi Akun Siswa:</strong> Nama
                      panggilan atau nama lengkap, jenjang dan kelas (SD/SMP/SMA/SMK), nomor
                      WhatsApp, serta kata sandi yang disimpan dalam bentuk terenkripsi satu arah
                      (hash PBKDF2) sehingga tidak dapat dibaca oleh siapa pun.
                    </li>
                    <li>
                      <strong className="text-[#182233]">Materi Soal &amp; Foto PR:</strong> Teks
                      soal dan foto lembar PR yang kamu unggah semata-mata digunakan untuk menyusun
                      pembahasan langkah demi langkah sesuai Kurikulum Merdeka dan disimpan di
                      riwayat belajarmu sendiri.
                    </li>
                    <li>
                      <strong className="text-[#182233]">Riwayat Koin &amp; Transaksi:</strong>{' '}
                      Catatan bonus koin pendaftaran, koin gratis, serta status pembayaran paket
                      koin melalui penyedia pembayaran resmi atau sistem pembelian dalam aplikasi
                      (In-App Purchase) pada perangkat iOS/Android.
                    </li>
                  </ul>
                </section>

                <section className="space-y-2">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    2. Izin Kamera &amp; Galeri Foto (iOS &amp; Android)
                  </h2>
                  <div className="flex items-start gap-3 rounded-2xl bg-[#FFFBF7] p-4 ring-1 ring-[#F3DFC8]">
                    <Camera className="mt-0.5 h-5 w-5 shrink-0 text-[#EA580C]" aria-hidden="true" />
                    <p>
                      Aplikasi meminta izin akses <strong>Kamera</strong> dan{' '}
                      <strong>Galeri Foto</strong> hanya ketika kamu menekan tombol <em>Foto</em>{' '}
                      atau <em>Upload</em> untuk memindai soal PR. Kami tidak pernah mengakses
                      kamera di latar belakang atau mengambil foto lain di perangkatmu tanpa
                      persetujuan langsung darimu.
                    </p>
                  </div>
                </section>

                <section className="space-y-2">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    3. Penggunaan Nomor WhatsApp
                  </h2>
                  <p>
                    Nomor WhatsApp digunakan sebagai identitas masuk akun dan pengiriman kode
                    verifikasi sekali pakai (OTP) saat kamu menggunakan fitur{' '}
                    <strong>Lupa Kata Sandi</strong>. {appName} tidak pernah menjual, menyewakan,
                    atau membagikan nomor WhatsApp siswa kepada pihak ketiga untuk keperluan
                    pemasaran atau spam.
                  </p>
                </section>

                <section className="space-y-2">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    4. Keamanan, Enkripsi &amp; Privasi Anak
                  </h2>
                  <div className="flex items-start gap-3 rounded-2xl bg-[#FFFBF7] p-4 ring-1 ring-[#F3DFC8]">
                    <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#EA580C]" aria-hidden="true" />
                    <p>
                      Seluruh komunikasi antara aplikasi dan server menggunakan koneksi HTTPS
                      terenkripsi. Foto soal dan riwayat PR bersifat privat dan hanya dapat diakses
                      oleh akun pemiliknya sendiri. Orang tua atau wali berhak mendampingi,
                      meninjau, atau menghapus akun anak kapan saja.
                    </p>
                  </div>
                </section>

                <section className="space-y-2">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    5. Retensi &amp; Penghapusan Data
                  </h2>
                  <p>
                    Data akun disimpan selama akun aktif agar riwayat PR dan saldo koin tetap
                    tersedia di perangkatmu. Kamu dapat menghapus akun dan seluruh datamu secara
                    permanen kapan saja melalui menu <strong>Profil &rarr; Hapus Akun</strong> di
                    dalam aplikasi, atau baca panduan lengkapnya di halaman{' '}
                    <button
                      type="button"
                      onClick={() => onNavigateSection('delete-account')}
                      className="font-bold text-[#EA580C] underline underline-offset-2 hover:text-[#C2410C] cursor-pointer"
                    >
                      Panduan Penghapusan Akun
                    </button>
                    .
                  </p>
                </section>
              </div>
            )}

            {section === 'terms' && (
              <div className="mt-6 space-y-6 text-sm leading-relaxed text-[#334155] sm:text-[15px]">
                <section className="space-y-2">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    1. Ruang Lingkup Layanan Belajar
                  </h2>
                  <p>
                    <strong className="text-[#182233]">{appName}</strong> adalah pendamping belajar
                    digital untuk siswa SD, SMP, SMA, dan SMK yang menyajikan penjelasan soal PR
                    langkah demi langkah sesuai Kurikulum Merdeka. Layanan ini bertujuan membantu
                    pemahaman konsep belajar dan tidak diperkenankan untuk kecurangan selama ujian
                    resmi sekolah.
                  </p>
                </section>

                <section className="space-y-2">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    2. Pendaftaran Akun &amp; Persetujuan Orang Tua
                  </h2>
                  <p>
                    Dengan membuat akun {appName}, pengguna (atau orang tua/wali bagi siswa di bawah
                    usia 18 tahun) menyatakan setuju terhadap syarat ini. Pengguna bertanggung jawab
                    menjaga kerahasiaan nomor WhatsApp dan kata sandi akunnya.
                  </p>
                </section>

                <section className="space-y-2">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    3. Koin Belajar, Koin Gratis &amp; Pembelian
                  </h2>
                  <ul className="list-disc space-y-2 pl-5">
                    <li>
                      Pengguna baru memperoleh bonus koin selamat datang sesuai kebijakan yang
                      berlaku untuk mencoba mengerjakan soal pertama.
                    </li>
                    <li>
                      Pengguna dapat menambah koin melalui fitur Koin Gratis (dengan batas harian)
                      atau membeli paket koin melalui metode pembayaran resmi yang tersedia pada
                      platform Web, App Store (iOS), maupun Google Play (Android).
                    </li>
                    <li>
                      Apabila sistem gagal memproses soal karena kendala teknis, koin yang digunakan
                      akan dikembalikan otomatis ke saldo akun. Paket koin yang sudah berhasil
                      masuk ke saldo akun tidak dapat ditukar menjadi uang tunai.
                    </li>
                  </ul>
                </section>

                <section className="space-y-2">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    4. Etika Penggunaan &amp; Penghentian Layanan
                  </h2>
                  <p>
                    Pengguna dilarang mengunggah konten yang melanggar hukum, mengandung unsur
                    kekerasan/pornografi, atau menyalahgunakan sistem dengan skrip otomatis. Kamu
                    berhak berhenti menggunakan {appName} dan menghapus akunmu secara permanen kapan
                    saja langsung dari dalam aplikasi.
                  </p>
                </section>
              </div>
            )}

            {section === 'delete-account' && (
              <div className="mt-6 space-y-6 text-sm leading-relaxed text-[#334155] sm:text-[15px]">
                <div className="rounded-2xl bg-[#FFF7ED] p-4 ring-1 ring-[#FED7AA]">
                  <div className="flex items-start gap-3">
                    <Smartphone
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#EA580C]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-bold text-[#9A3412]">
                        Penghapusan Akun Mandiri &amp; Instan di Aplikasi {appName}
                      </p>
                      <p className="mt-1 text-sm text-[#7C2D12]">
                        Sesuai kebijakan Google Play dan Apple App Store, siswa atau orang tua/wali
                        dapat menghapus akun beserta seluruh data pribadi secara langsung tanpa
                        perlu menunggu proses manual.
                      </p>
                    </div>
                  </div>
                </div>

                <section className="space-y-3">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    Langkah Menghapus Akun Permanen
                  </h2>
                  <ol className="space-y-2.5">
                    {[
                      `Buka aplikasi ${appName} (di Android, iOS, atau web gurules.web.id) dan masuk ke akunmu.`,
                      'Buka menu Profil di pojok kanan bawah (atau navigasi atas pada desktop).',
                      'Gulir ke bagian bawah menu Profil, lalu pilih tombol "Hapus Akun Permanen".',
                      'Masukkan kata sandi akunmu untuk konfirmasi keamanan, lalu tekan "Ya, Hapus Akun Saya".',
                      'Akun akan langsung keluar otomatis dan seluruh data dihapus permanen dari server kami.',
                    ].map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-3 rounded-2xl border border-[#F3DFC8] bg-[#FFFDF9] px-4 py-3"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#EA580C] font-mono text-xs font-bold text-white">
                          {idx + 1}
                        </span>
                        <span className="text-[#182233]">{step}</span>
                      </li>
                    ))}
                  </ol>
                </section>

                <section className="space-y-2.5">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    Data yang Dihapus Secara Permanen
                  </h2>
                  <ul className="space-y-2">
                    {[
                      'Profil siswa (nama, kelas, jenjang) dan nomor WhatsApp terdaftar.',
                      'Seluruh riwayat soal PR, pembahasan, dan percakapan tanya lanjutan.',
                      'Seluruh foto soal PR yang pernah diunggah ke server penyimpanan.',
                      'Saldo koin, riwayat transaksi koin, token sesi login, dan kode OTP.',
                    ].map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="space-y-2">
                  <h2 className="font-sans text-base font-bold text-[#182233] sm:text-lg">
                    Catatan Penting &amp; Bantuan
                  </h2>
                  <p>
                    Penghapusan akun bersifat <strong>permanen dan tidak dapat dibatalkan</strong>.
                    Sisa saldo koin yang belum digunakan akan ikut terhapus dan tidak dapat
                    dikembalikan. Jika kamu lupa kata sandi sebelum menghapus akun, silakan gunakan
                    fitur <strong>Lupa Kata Sandi</strong> melalui WhatsApp di halaman Masuk, lalu
                    ulangi langkah penghapusan di atas.
                  </p>
                </section>
              </div>
            )}

            {/* Document footer */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#F3DFC8] pt-5">
              <p className="text-xs font-semibold text-[#64748B]">
                &copy; {new Date().getFullYear()} {appName} · gurules.web.id
              </p>
              <button
                type="button"
                onClick={onBackToApp}
                className="playful-press inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#EA580C] px-5 py-2 font-display text-sm font-bold text-white hover:bg-[#C2410C] cursor-pointer"
              >
                Kembali ke {appName}
              </button>
            </div>
          </article>
        </div>
      </main>
    </div>
  );
};
