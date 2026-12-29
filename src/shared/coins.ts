import type { CoinPackage, PaymentMethodId } from './types.ts';

export const WELCOME_BONUS_COINS = 10;
export const SOLVE_COST_COINS = 2;
export const FOLLOWUP_COST_COINS = 0;

export const COIN_PACKAGES: CoinPackage[] = [
  {
    id: 'pack_santai',
    name: 'Paket Santai',
    tagline: 'Pas buat beresin 10 soal PR minggu ini',
    coins: 20,
    priceIdr: 5000,
  },
  {
    id: 'pack_rajin',
    name: 'Paket Rajin',
    tagline: 'Paling laris — cukup buat 30 soal PR!',
    coins: 60,
    priceIdr: 12000,
    bonusLabel: 'Hemat 20%',
    featured: true,
  },
  {
    id: 'pack_juara',
    name: 'Paket Juara',
    tagline: 'Aman sampai UTS/UAS, bisa 75 soal PR',
    coins: 150,
    priceIdr: 25000,
    bonusLabel: 'Hemat 33%',
  },
  {
    id: 'pack_sultan',
    name: 'Paket Bestie Sebulan',
    tagline: 'Bebas ngerjain 200 soal PR kapan aja',
    coins: 400,
    priceIdr: 55000,
    bonusLabel: 'Hemat 45%',
  },
];

export const PAYMENT_METHODS: Array<{
  id: PaymentMethodId;
  label: string;
  note: string;
}> = [
  { id: 'qris', label: 'QRIS', note: 'Scan pakai e-wallet atau m-banking apa aja' },
  { id: 'gopay', label: 'GoPay', note: 'Langsung beres dalam hitungan detik' },
  { id: 'dana', label: 'DANA', note: 'Praktis tanpa ribet transfer manual' },
  { id: 'ovo', label: 'OVO', note: 'Bayar cepat langsung dari aplikasi OVO' },
  { id: 'va', label: 'Transfer Bank VA', note: 'BCA, Mandiri, BNI, BRI' },
];

export function findCoinPackage(packageId: string): CoinPackage | undefined {
  return COIN_PACKAGES.find((p) => p.id === packageId);
}

export function isValidPaymentMethod(method: string): method is PaymentMethodId {
  return PAYMENT_METHODS.some((m) => m.id === method);
}

export function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}
