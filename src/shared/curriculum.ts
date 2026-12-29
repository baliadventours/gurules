import type { EducationStage, SubjectOption } from './types.ts';

export interface CurriculumMatch {
  stage: EducationStage;
  fase: string;
  gradeLabel: string;
  smkMajor: string;
  subjects: SubjectOption[];
}

export interface GradePickerGroup {
  stage: EducationStage;
  title: string;
  subtitle: string;
  options: string[];
}

export const GRADE_PICKER_GROUPS: GradePickerGroup[] = [
  {
    stage: 'SD',
    title: 'SD / MI',
    subtitle: 'Sekolah Dasar',
    options: ['Kelas 1 SD', 'Kelas 2 SD', 'Kelas 3 SD', 'Kelas 4 SD', 'Kelas 5 SD', 'Kelas 6 SD'],
  },
  {
    stage: 'SMP',
    title: 'SMP / MTs',
    subtitle: 'Sekolah Menengah Pertama',
    options: ['Kelas 7 SMP', 'Kelas 8 SMP', 'Kelas 9 SMP'],
  },
  {
    stage: 'SMA',
    title: 'SMA / MA',
    subtitle: 'Sekolah Menengah Atas',
    options: ['Kelas 10 SMA', 'Kelas 11 SMA', 'Kelas 12 SMA'],
  },
  {
    stage: 'SMK',
    title: 'SMK',
    subtitle: 'Sekolah Menengah Kejuruan',
    options: ['Kelas 10 SMK', 'Kelas 11 SMK', 'Kelas 12 SMK'],
  },
];

export const QUICK_GRADE_PRESETS = [
  'Kelas 5 SD',
  'Kelas 7 SMP',
  'Kelas 8 SMP',
  'Kelas 9 SMP',
  'Kelas 10 SMA',
  'Kelas 11 SMA',
  'Kelas 12 SMA',
  'Kelas 11 SMK',
] as const;

const SUBJECT_POOL: Record<string, SubjectOption> = {
  matematika: {
    id: 'matematika',
    name: 'Matematika',
    shortLabel: 'Matematika',
    sampleQuestion: 'Tentukan nilai x dari persamaan 3x - 7 = 2x + 5',
  },
  ipa: {
    id: 'ipa',
    name: 'IPA',
    shortLabel: 'IPA',
    sampleQuestion: 'Sebuah benda bermassa 4 kg didorong gaya 12 N. Berapa percepatannya?',
  },
  fisika: {
    id: 'fisika',
    name: 'Fisika',
    shortLabel: 'Fisika',
    sampleQuestion: 'Balok 5 kg ditarik gaya 20 N di lantai licin selama 4 detik dari diam. Hitung percepatannya.',
  },
  kimia: {
    id: 'kimia',
    name: 'Kimia',
    shortLabel: 'Kimia',
    sampleQuestion: 'Berapa gram NaOH (Mr = 40) untuk membuat 500 mL larutan 0,2 M?',
  },
  biologi: {
    id: 'biologi',
    name: 'Biologi',
    shortLabel: 'Biologi',
    sampleQuestion: 'Jelaskan perbedaan utama mitosis dan meiosis.',
  },
  bindo: {
    id: 'bindo',
    name: 'Bahasa Indonesia',
    shortLabel: 'B. Indonesia',
    sampleQuestion: 'Apa perbedaan kalimat fakta dan opini? Berikan masing-masing 1 contoh.',
  },
  bing: {
    id: 'bing',
    name: 'Bahasa Inggris',
    shortLabel: 'B. Inggris',
    sampleQuestion: 'Change into passive voice: "The students clean the classroom every morning."',
  },
  ips: {
    id: 'ips',
    name: 'IPS',
    shortLabel: 'IPS',
    sampleQuestion: 'Apa pengaruh letak geografis Indonesia terhadap iklim?',
  },
  ekonomi: {
    id: 'ekonomi',
    name: 'Ekonomi',
    shortLabel: 'Ekonomi',
    sampleQuestion: 'Harga naik dari Rp10.000 ke Rp12.000, permintaan turun dari 100 ke 80 unit. Hitung elastisitasnya.',
  },
  produktif_smk: {
    id: 'produktif_smk',
    name: 'Produktif SMK',
    shortLabel: 'Produktif',
    sampleQuestion: 'Tentukan subnet mask dan jumlah host valid dari jaringan 192.168.10.0/26.',
  },
  lainnya: {
    id: 'lainnya',
    name: 'Mata Pelajaran Lain',
    shortLabel: 'Lainnya',
    sampleQuestion: 'Ketik atau foto soal PR apa saja di sini.',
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
  const defaultNum = gradeNum || (stage === 'SD' ? 5 : stage === 'SMP' ? 8 : 10);

  const gradeLabel = smkMajor
    ? `Kelas ${defaultNum} ${stage} · ${smkMajor}`
    : `Kelas ${defaultNum} ${stage}`;

  // Simplified, focused core subjects (5-6 clean choices per stage)
  let subjectIds: string[];
  if (stage === 'SD') {
    subjectIds = ['matematika', 'ipa', 'bindo', 'bing', 'ips', 'lainnya'];
  } else if (stage === 'SMP') {
    subjectIds = ['matematika', 'ipa', 'bindo', 'bing', 'ips', 'lainnya'];
  } else if (stage === 'SMK') {
    subjectIds = ['matematika', 'produktif_smk', 'bing', 'fisika', 'bindo', 'lainnya'];
  } else {
    subjectIds = ['matematika', 'fisika', 'kimia', 'biologi', 'bing', 'ekonomi', 'lainnya'];
  }

  return {
    stage,
    fase,
    gradeLabel,
    smkMajor,
    subjects: subjectIds.map((id) => SUBJECT_POOL[id]).filter(Boolean),
  };
}
