import React, { useEffect, useState } from 'react';
import { FileText, ShieldCheck, X } from 'lucide-react';

export type LegalDocTab = 'privacy' | 'terms';

interface LegalDocumentModalProps {
  isOpen: boolean;
  initialTab: LegalDocTab;
  appName?: string;
  onClose: () => void;
}

export const LegalDocumentModal: React.FC<LegalDocumentModalProps> = ({
  isOpen,
  initialTab,
  appName = 'Guru Les',
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LegalDocTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[#182233]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={
        activeTab === 'privacy' ? 'Kebijakan Privasi Guru Les' : 'Syarat dan Ketentuan Guru Les'
      }
      onClick={onClose}
    >
      <div
        className="animate-calm-enter flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl ring-1 ring-[#FED7AA] sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 border-b border-[#F1EAE0] px-5 pt-5 pb-4 sm:px-6">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E7DED2] sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/pwa-192x192.png"
                alt={appName}
                className="h-9 w-9 shrink-0 rounded-xl object-cover ring-1 ring-[#FED7AA]"
              />
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-[#182233] sm:text-xl truncate">
                  {activeTab === 'privacy' ? 'Kebijakan Privasi' : 'Syarat & Ketentuan'}
                </h2>
                <p className="text-xs font-semibold text-[#64748B]">
                  {appName} · Berlaku efektif 2026
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup dokumen legal"
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-2xl text-[#5B6472] hover:bg-[#FFF7ED] hover:text-[#EA580C] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Interactive segmented tab switch */}
          <div
            role="tablist"
            aria-label="Pilih dokumen legal"
            className="mt-4 inline-flex w-full rounded-2xl bg-[#FFF7ED] p-1 ring-1 ring-[#FED7AA]/80 sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'privacy'}
              onClick={() => setActiveTab('privacy')}
              className={`flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors whitespace-nowrap sm:flex-initial sm:text-sm cursor-pointer ${
                activeTab === 'privacy'
                  ? 'bg-[#EA580C] text-white shadow-xs'
                  : 'text-[#7C2D12] hover:text-[#EA580C]'
              }`}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Privacy Policy</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'terms'}
              onClick={() => setActiveTab('terms')}
              className={`flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors whitespace-nowrap sm:flex-initial sm:text-sm cursor-pointer ${
                activeTab === 'terms'
                  ? 'bg-[#EA580C] text-white shadow-xs'
                  : 'text-[#7C2D12] hover:text-[#EA580C]'
              }`}
            >
              <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Terms & Conditions</span>
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 text-sm leading-relaxed text-[#334155] sm:px-6">
          {activeTab === 'privacy' ? (
            <div className="space-y-5">
              <p>
                Privasi siswa dan orang tua adalah prioritas utama kami di{' '}
                <strong className="text-[#182233]">{appName}</strong>. Dokumen ini menjelaskan data
                apa saja yang kami kumpulkan, bagaimana kami menggunakannya, serta kendali penuh
                yang kamu miliki atas akunmu.
              </p>

              <section className="space-y-2">
                <h3 className="font-sans text-base font-bold text-[#182233]">
                  1. Data yang Kami Kumpulkan
                </h3>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>Informasi Akun:</strong> Nama panggilan/lengkap, jenjang &amp; kelas
                    (SD/SMP/SMA/SMK), nomor WhatsApp, serta kata sandi yang disimpan dalam bentuk
                    terenkripsi (hash) sehingga tidak dapat dibaca oleh siapa pun.
                  </li>
                  <li>
                    <strong>Materi Belajar:</strong> Teks soal dan foto soal PR yang kamu unggah
                    hanya digunakan untuk menyusun pembahasan langkah demi langkah serta ditampilkan
                    pada riwayat belajarmu sendiri.
                  </li>
                  <li>
                    <strong>Transaksi Koin:</strong> Riwayat perolehan koin bonus, koin gratis dari
                    iklan, serta status pembayaran pembelian paket koin melalui penyedia pembayaran
                    resmi (QRIS &amp; Virtual Account).
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="font-sans text-base font-bold text-[#182233]">
                  2. Penggunaan Nomor WhatsApp
                </h3>
                <p>
                  Nomor WhatsApp digunakan sebagai identitas masuk akun dan untuk mengirimkan kode
                  verifikasi sekali pakai (OTP) ketika kamu menggunakan fitur{' '}
                  <strong>Lupa Kata Sandi</strong>. Kami tidak pernah menjual nomor WhatsApp siswa
                  kepada pihak ketiga atau mengirim pesan spam.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="font-sans text-base font-bold text-[#182233]">
                  3. Keamanan &amp; Penyimpanan Data
                </h3>
                <p>
                  Foto soal dan riwayat PR hanya dapat diakses oleh akun pemiliknya sendiri. Seluruh
                  komunikasi aplikasi menggunakan koneksi HTTPS terenkripsi, dan setiap sesi login
                  dilindungi token acak yang dapat dicabut kapan saja saat kamu keluar atau mengganti
                  kata sandi.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="font-sans text-base font-bold text-[#182233]">
                  4. Hak Penghapusan Akun
                </h3>
                <p>
                  Kamu atau orang tua/wali dapat menghapus akun secara permanen kapan saja melalui
                  menu <strong>Profil / Pengaturan &rarr; Hapus Akun</strong>. Saat akun dihapus,
                  profil, nomor WhatsApp, foto soal, riwayat PR, dan saldo koin akan dihapus dari
                  sistem kami secara permanen.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-5">
              <p>
                Dengan mendaftar dan menggunakan aplikasi{' '}
                <strong className="text-[#182233]">{appName}</strong>, kamu (atau orang tua/wali
                bagi pengguna di bawah umur) menyetujui syarat dan ketentuan berikut.
              </p>

              <section className="space-y-2">
                <h3 className="font-sans text-base font-bold text-[#182233]">
                  1. Tujuan Layanan Belajar
                </h3>
                <p>
                  {appName} dirancang sebagai pendamping belajar untuk membantu siswa memahami cara
                  menyelesaikan soal PR langkah demi langkah sesuai jenjang dan Kurikulum Merdeka.
                  Gunakan pembahasan untuk belajar dan memahami konsep, bukan untuk kecurangan saat
                  ujian.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="font-sans text-base font-bold text-[#182233]">
                  2. Akun &amp; Keamanan Kata Sandi
                </h3>
                <p>
                  Pengguna bertanggung jawab menjaga kerahasiaan nomor WhatsApp dan kata sandi akun.
                  Jika lupa kata sandi, pengguna dapat melakukan reset menggunakan kode OTP yang
                  dikirim ke nomor WhatsApp terdaftar.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="font-sans text-base font-bold text-[#182233]">
                  3. Sistem Koin, Koin Gratis &amp; Pembayaran
                </h3>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    Setiap member baru mendapatkan bonus koin selamat datang sesuai ketentuan yang
                    berlaku untuk mencoba mengerjakan PR pertama.
                  </li>
                  <li>
                    Koin tambahan dapat diperoleh melalui fitur Koin Gratis (menonton iklan dengan
                    batas harian) atau dengan membeli paket koin melalui metode pembayaran QRIS /
                    Virtual Account.
                  </li>
                  <li>
                    Jika terjadi kendala teknis saat memproses soal, koin yang terpakai akan
                    dikembalikan otomatis ke saldo akunmu. Pembelian paket koin yang sudah berhasil
                    masuk ke akun tidak dapat diuangkan kembali.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="font-sans text-base font-bold text-[#182233]">
                  4. Penggunaan yang Wajar &amp; Penghapusan Akun
                </h3>
                <p>
                  Pengguna dilarang mengunggah konten yang melanggar hukum, tidak pantas, atau
                  menyalahgunakan sistem otomatis/bot. Kamu berhak berhenti menggunakan layanan dan
                  menghapus akunmu kapan saja langsung dari menu Pengaturan.
                </p>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-[#F1EAE0] bg-[#FFFBF7] px-5 py-3.5 sm:px-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="playful-press min-h-[44px] rounded-2xl bg-[#EA580C] px-6 py-2 font-display text-sm font-bold text-white hover:bg-[#C2410C] cursor-pointer"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  );
};
