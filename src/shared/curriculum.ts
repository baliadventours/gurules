import type { EducationStage, SubjectOption } from './types.ts';

export interface CurriculumMatch {
  stage: EducationStage;
  fase: string;
  gradeLabel: string;
  smkMajor: string;
  subjects: SubjectOption[];
}

export const QUICK_GRADE_PRESETS = [
  'Kelas 5 SD',
  'Kelas 7 SMP',
  'Kelas 8 SMP',
  'Kelas 9 SMP',
  'Kelas 10 SMA',
  'Kelas 11 SMA',
  'Kelas 12 SMA',
  'Kelas 11 SMK TKJ',
] as const;

const SUBJECT_POOL: Record<string, SubjectOption> = {
  matematika: {
    id: 'matematika',
    name: 'Matematika',
    shortLabel: 'Matematika',
    sampleQuestion: 'Tentukan nilai x dari persamaan 3x - 7 = 2x + 5, lalu jelaskan setiap langkahnya.',
  },
  ipas: {
    id: 'ipas',
    name: 'IPAS (IPA & IPS)',
    shortLabel: 'IPAS',
    sampleQuestion: 'Jelaskan proses fotosintesis pada tumbuhan dan sebutkan bahan serta hasilnya.',
  },
  ipa: {
    id: 'ipa',
    name: 'IPA',
    shortLabel: 'IPA',
    sampleQuestion: 'Sebuah benda bermassa 4 kg didorong dengan gaya 12 N. Berapa percepatannya?',
  },
  fisika: {
    id: 'fisika',
    name: 'Fisika',
    shortLabel: 'Fisika',
    sampleQuestion: 'Sebuah balok bermassa 5 kg ditarik gaya mendatar 20 N pada lantai licin selama 4 detik dari keadaan diam. Hitung percepatan dan kecepatan akhirnya.',
  },
  kimia: {
    id: 'kimia',
    name: 'Kimia',
    shortLabel: 'Kimia',
    sampleQuestion: 'Berapa gram massa NaOH (Mr = 40) yang dibutuhkan untuk membuat 500 mL larutan NaOH 0,2 M?',
  },
  biologi: {
    id: 'biologi',
    name: 'Biologi',
    shortLabel: 'Biologi',
    sampleQuestion: 'Jelaskan perbedaan utama pembelahan sel mitosis dan meiosis beserta contoh tempat terjadinya.',
  },
  bindo: {
    id: 'bindo',
    name: 'Bahasa Indonesia',
    shortLabel: 'B. Indonesia',
    sampleQuestion: 'Sebutkan perbedaan kalimat fakta dan kalimat opini beserta masing-masing 1 contoh tentang lingkungan sekolah.',
  },
  bing: {
    id: 'bing',
    name: 'Bahasa Inggris',
    shortLabel: 'B. Inggris',
    sampleQuestion: 'Change this sentence into passive voice and explain the rule: "The students clean the classroom every morning."',
  },
  ips: {
    id: 'ips',
    name: 'IPS',
    shortLabel: 'IPS',
    sampleQuestion: 'Apa pengaruh letak geografis Indonesia terhadap iklim dan keragaman budaya?',
  },
  ekonomi: {
    id: 'ekonomi',
    name: 'Ekonomi & Akuntansi',
    shortLabel: 'Ekonomi',
    sampleQuestion: 'Jika harga barang naik dari Rp10.000 menjadi Rp12.000 dan jumlah yang diminta turun dari 100 menjadi 80 unit, hitung elastisitas permintaannya.',
  },
  sejarah: {
    id: 'sejarah',
    name: 'Sejarah',
    shortLabel: 'Sejarah',
    sampleQuestion: 'Jelaskan makna penting peristiwa Sumpah Pemuda 28 Oktober 1928 bagi persatuan Indonesia.',
  },
  geografi: {
    id: 'geografi',
    name: 'Geografi',
    shortLabel: 'Geografi',
    sampleQuestion: 'Apa perbedaan antara pelapukan fisika, kimia, dan biologis pada batuan? Berikan contohnya.',
  },
  informatika: {
    id: 'informatika',
    name: 'Informatika',
    shortLabel: 'Informatika',
    sampleQuestion: 'Jelaskan perbedaan algoritma perulangan for dan while disertai contoh sederhana.',
  },
  ppkn: {
    id: 'ppkn',
    name: 'Pendidikan Pancasila',
    shortLabel: 'Pancasila',
    sampleQuestion: 'Berikan 3 contoh penerapan nilai sila ke-2 Pancasila dalam kehidupan sehari-hari di sekolah.',
  },
  produktif_smk: {
    id: 'produktif_smk',
    name: 'Produktif SMK',
    shortLabel: 'Produktif SMK',
    sampleQuestion: 'Pada jaringan 192.168.10.0/26, tentukan subnet mask, jumlah host yang bisa dipakai, dan rentang IP validnya.',
  },
};

function detectSmkMajor(raw: string): string {
  const lower = raw.toLowerCase();
  if (/(tkj|tjkt|jaringan)/.test(lower)) return 'TKJ / TJKT';
  if (/(rpl|pplg|perangkat lunak|coding|software)/.test(lower)) return 'RPL / PPLG';
  if (/(akl|akuntansi|keuangan)/.test(lower)) return 'AKL / Akuntansi';
  if (/(dkv|desain|multimedia)/.test(lower)) return 'DKV / Multimedia';
  if (/(tkr|tkro|otomotif|tsm)/.test(lower)) return 'Otomotif';
  if (/(bdp|pemasaran|bisnis)/.test(lower)) return 'Pemasaran';
  if (/(perhotelan|pariwisata|kuliner)/.test(lower)) return 'Pariwisata';
  return '';
}

export function resolveCurriculum(gradeRaw: string): CurriculumMatch {
  const cleaned = gradeRaw.trim();
  const lower = cleaned.toLowerCase();

  // Extract first number 1..12
  const numMatch = lower.match(/\b(1[0-2]|[1-9])\b/);
  const gradeNum = numMatch ? Number(numMatch[1]) : 0;

  let stage: EducationStage = 'SMP';
  if (/(smk|mak|kejuruan|tkj|tjkt|rpl|pplg|akl|dkv|tkro|otomotif)/.test(lower)) {
    stage = 'SMK';
  } else if (/(sma|ma\b|aliyah|ipa|ips\b|mipa)/.test(lower)) {
    stage = 'SMA';
  } else if (/(sd|mi\b|dasar)/.test(lower)) {
    stage = 'SD';
  } else if (/(smp|mts)/.test(lower)) {
    stage = 'SMP';
  } else if (gradeNum >= 1 && gradeNum <= 6) {
    stage = 'SD';
  } else if (gradeNum >= 7 && gradeNum <= 9) {
    stage = 'SMP';
  } else if (gradeNum >= 10 && gradeNum <= 12) {
    stage = 'SMA';
  }

  let fase = 'Fase D';
  if (stage === 'SD') {
    if (gradeNum >= 1 && gradeNum <= 2) fase = 'Fase A';
    else if (gradeNum >= 3 && gradeNum <= 4) fase = 'Fase B';
    else fase = 'Fase C';
  } else if (stage === 'SMP') {
    fase = 'Fase D';
  } else if (stage === 'SMA' || stage === 'SMK') {
    fase = gradeNum === 10 ? 'Fase E' : 'Fase F';
  }

  const smkMajor = stage === 'SMK' ? detectSmkMajor(cleaned) : '';

  const defaultNum =
    gradeNum || (stage === 'SD' ? 5 : stage === 'SMP' ? 8 : 10);

  const gradeLabel = smkMajor
    ? `Kelas ${defaultNum} ${stage} · ${smkMajor}`
    : `Kelas ${defaultNum} ${stage}`;

  let subjectIds: string[];
  if (stage === 'SD') {
    subjectIds = ['matematika', 'ipas', 'bindo', 'bing', 'ppkn'];
  } else if (stage === 'SMP') {
    subjectIds = ['matematika', 'fisika', 'biologi', 'bindo', 'bing', 'ips', 'informatika', 'ppkn'];
  } else if (stage === 'SMK') {
    subjectIds = [
      'matematika',
      'produktif_smk',
      'fisika',
      'informatika',
      'bindo',
      'bing',
      'ekonomi',
      'ppkn',
    ];
  } else {
    // SMA
    subjectIds = [
      'matematika',
      'fisika',
      'kimia',
      'biologi',
      'bindo',
      'bing',
      'ekonomi',
      'sejarah',
      'geografi',
      'informatika',
    ];
  }

  return {
    stage,
    fase,
    gradeLabel,
    smkMajor,
    subjects: subjectIds.map((id) => SUBJECT_POOL[id]).filter(Boolean),
  };
}
