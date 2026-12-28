import {
  AppData,
  AppSettings,
  CapacityThresholds,
  DailyFreeTimeOverride,
  DailyFreeTimeTag,
  DayOfWeekKey,
  DensityPercentThresholds,
  ErrorRootCause,
  MockBranch,
  MockBranchResult,
  MockExam,
  MockExamType,
  PlannerTask,
  PlannerTaskKind,
  QuestionBankBook,
  QuestionBankTest,
  Season,
  StudyLog,
  Subject,
  ThemeId,
  TieredExamPriority,
  WeeklyFreeTimeTemplate,
  WrongReview,
  WrittenExam,
} from '../types';

export const SUBJECTS: Subject[] = [
  'Matematik',
  'Türkçe',
  'Fen Bilimleri',
  'Sosyal Bilgiler / İnkılap',
  'Din Kültürü',
  'İngilizce',
  'Almanca',
  'Paragraf/Mantık',
  'Diğer',
];

export const SCHOOL_EXAM_SUBJECTS: Subject[] = [
  'Matematik',
  'Türkçe',
  'Fen Bilimleri',
  'Sosyal Bilgiler / İnkılap',
  'Din Kültürü',
  'İngilizce',
  'Almanca',
];

export const SUBJECT_BADGE_STYLES: Record<Subject, { bg: string; text: string; border: string }> = {
  Matematik: {
    bg: 'rgba(37, 99, 235, 0.12)',
    text: '#2563eb',
    border: 'rgba(37, 99, 235, 0.25)',
  },
  Türkçe: {
    bg: 'rgba(220, 38, 38, 0.12)',
    text: '#dc2626',
    border: 'rgba(220, 38, 38, 0.24)',
  },
  'Fen Bilimleri': {
    bg: 'rgba(5, 150, 105, 0.12)',
    text: '#059669',
    border: 'rgba(5, 150, 105, 0.25)',
  },
  'Sosyal Bilgiler / İnkılap': {
    bg: 'rgba(217, 119, 6, 0.13)',
    text: '#d97706',
    border: 'rgba(217, 119, 6, 0.25)',
  },
  'Din Kültürü': {
    bg: 'rgba(13, 148, 136, 0.12)',
    text: '#0d9488',
    border: 'rgba(13, 148, 136, 0.25)',
  },
  İngilizce: {
    bg: 'rgba(124, 58, 237, 0.12)',
    text: '#7c3aed',
    border: 'rgba(124, 58, 237, 0.25)',
  },
  Almanca: {
    bg: 'rgba(234, 88, 12, 0.13)',
    text: '#ea580c',
    border: 'rgba(234, 88, 12, 0.26)',
  },
  'Paragraf/Mantık': {
    bg: 'rgba(219, 39, 119, 0.12)',
    text: '#db2777',
    border: 'rgba(219, 39, 119, 0.24)',
  },
  Diğer: {
    bg: 'rgba(100, 116, 139, 0.13)',
    text: '#64748b',
    border: 'rgba(100, 116, 139, 0.25)',
  },
};

export function getSubjectBadgeStyle(subject: Subject) {
  return SUBJECT_BADGE_STYLES[subject] || SUBJECT_BADGE_STYLES.Diğer;
}

/**
 * Only 'Test / Soru Çözümü' logs with positive questions and duration are eligible
 * for question pace (dk/soru) averages and slow/fast pace warnings.
 * 'Yazılı Hazırlık / Açık Uçlu' and 'Konu Tekrarı' count toward study minutes, NOT pace.
 */
export function isPaceEligibleStudyLog(
  log: Pick<StudyLog, 'studyType' | 'totalQuestions' | 'durationMinutes'>
): boolean {
  return (
    log.studyType === 'Test / Soru Çözümü' &&
    Number(log.totalQuestions) > 0 &&
    Number(log.durationMinutes) > 0
  );
}

export const MOCK_BRANCHES: MockBranch[] = [
  'Türkçe',
  'Matematik',
  'Fen Bilimleri',
  'İnkılap / Sosyal',
  'Din Kültürü',
  'İngilizce',
];

export const STANDARD_LGS_BRANCH_QUESTIONS: Record<MockBranch, number> = {
  Türkçe: 20,
  Matematik: 20,
  'Fen Bilimleri': 20,
  'İnkılap / Sosyal': 10,
  'Din Kültürü': 10,
  İngilizce: 10,
};

export const AGIS_DEFAULT_BRANCH_QUESTIONS: Record<MockBranch, number> = {
  Türkçe: 12,
  Matematik: 12,
  'Fen Bilimleri': 12,
  'İnkılap / Sosyal': 6,
  'Din Kültürü': 6,
  İngilizce: 6,
};

export const AGIS_DEFAULT_TOTAL_QUESTIONS = 54;

export const LGS_BRANCH_COEFFICIENTS: Record<MockBranch, number> = {
  Türkçe: 4,
  Matematik: 4,
  'Fen Bilimleri': 4,
  'İnkılap / Sosyal': 1,
  'Din Kültürü': 1,
  İngilizce: 1,
};

export const STANDARD_LGS_VERBAL_MINUTES = 75;
export const STANDARD_LGS_NUMERICAL_MINUTES = 80;
export const STANDARD_LGS_TOTAL_MINUTES = 155;

export const ERROR_ROOT_CAUSES: ErrorRootCause[] = [
  'Bilgi Eksiği',
  'Okuma / Paragraf Hatası',
  'İşlem / Dikkat Hatası',
  'Yeni Nesil Yorum',
  'Süre Yetmedi',
];

export const PRESET_LESSONS_LEARNED: string[] = [
  'Soru kökünü sonuna kadar oku',
  'İşlemi zihinden değil kalemle yap',
  'İşaret ve birim kontrolü yap',
  'Zor soruda takılma, turlama yap',
  'Grafik, tablo ve metni eşleştir',
  'Olumsuz soru ifadesinin altını çiz',
  'Şıkları eleme yöntemiyle kontrol et',
  'Kavramı / formülü yazarak başla',
];

export function getStudyLogLessons(log: {
  lessonsLearned?: string[];
  lessonLearned?: string;
}): string[] {
  const list: string[] = [];
  if (Array.isArray(log.lessonsLearned)) {
    for (const item of log.lessonsLearned) {
      const cleaned = item.trim();
      if (cleaned && !list.includes(cleaned)) list.push(cleaned);
    }
  }
  if (log.lessonLearned && log.lessonLearned.trim()) {
    const cleaned = log.lessonLearned.trim();
    if (!list.includes(cleaned)) list.push(cleaned);
  }
  return list;
}

export const DAYS_OF_WEEK: DayOfWeekKey[] = [
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
  'Pazar',
];

export const DEFAULT_PACE_FALLBACK = 1.0;

export const DEFAULT_PACE_TARGETS: Record<Subject, number> = {
  Matematik: 2.0,
  'Fen Bilimleri': 1.5,
  'Paragraf/Mantık': 1.3,
  Türkçe: 1.2,
  'Sosyal Bilgiler / İnkılap': 1.0,
  'Din Kültürü': 1.0,
  İngilizce: 1.0,
  Almanca: 1.0,
  Diğer: 1.0,
};

export const DEFAULT_WEEKLY_MINUTES_GOAL = 480;
export const MIN_WEEKLY_MINUTES_GOAL = 180;
export const DEFAULT_CAPACITY_THRESHOLDS: CapacityThresholds = {
  rahatMaxMin: 50,
  dengeliMaxMin: 80,
};

export const DEFAULT_WEEKLY_FREE_TIME_TEMPLATE: WeeklyFreeTimeTemplate = {
  Pazartesi: 240,
  Salı: 240,
  Çarşamba: 240,
  Perşembe: 240,
  Cuma: 240,
  Cumartesi: 480,
  Pazar: 480,
};

export const DEFAULT_DENSITY_PERCENT_THRESHOLDS: DensityPercentThresholds = {
  relaxedMaxPct: 30,
  balancedMaxPct: 55,
  busyMaxPct: 75,
};

export const DAILY_FREE_TIME_TAGS: Array<{
  id: DailyFreeTimeTag;
  label: string;
  shortLabel: string;
}> = [
  { id: 'okul_gunu', label: 'Okul Günü', shortLabel: 'Okul Günü' },
  { id: 'okul_yok', label: 'Okul Yok / Tatil', shortLabel: 'Okul Yok' },
  { id: 'sinav_haftasi', label: 'Yazılı Haftası', shortLabel: 'Yazılı Haftası' },
  { id: 'etkinlik', label: 'Etkinlik', shortLabel: 'Etkinlik' },
  { id: 'mola', label: 'Mola', shortLabel: 'Mola' },
  { id: 'ozel', label: 'Özel', shortLabel: 'Özel' },
];

export function getDailyFreeTimeTagLabel(tag?: DailyFreeTimeTag, short = false): string {
  if (!tag) return '';
  const found = DAILY_FREE_TIME_TAGS.find((t) => t.id === tag);
  if (!found) return '';
  return short ? found.shortLabel : found.label;
}

export function getSubjectTargetPace(
  subject: Subject,
  paceTargets?: Partial<Record<Subject, number>>
): number {
  const custom = paceTargets?.[subject];
  if (typeof custom === 'number' && Number.isFinite(custom) && custom > 0) {
    return custom;
  }
  return DEFAULT_PACE_TARGETS[subject] ?? DEFAULT_PACE_FALLBACK;
}

export const DEFAULT_SEASONS: Season[] = [
  {
    id: 'season-1',
    name: 'Sezon 1 – Kış Etabı',
    subtitle: 'Alışkanlık & Hız Temeli',
    startDate: '2026-12-23',
    endDate: '2027-03-21',
  },
  {
    id: 'season-2',
    name: 'Sezon 2 – Bahar Etabı',
    subtitle: '7. Sınıf Kapanış & Paragraf',
    startDate: '2027-03-22',
    endDate: '2027-06-18',
  },
  {
    id: 'season-3',
    name: 'Sezon 3 – 2027 Yaz Etabı',
    subtitle: 'Köprü & 8. Sınıfa Hazırlık',
    startDate: '2027-06-19',
    endDate: '2027-09-05',
  },
  {
    id: 'season-4',
    name: 'Sezon 4 – 8. Sınıf 1. Dönem',
    subtitle: 'LGS Müfredat İnşası',
    startDate: '2027-09-06',
    endDate: '2028-01-21',
  },
  {
    id: 'season-5',
    name: 'Sezon 5 – 8. Sınıf 2. Dönem & Final Sprinti',
    subtitle: 'Deneme & Hız Ustalığı',
    startDate: '2028-01-22',
    endDate: '2028-06-11',
  },
];

const ISTANBUL_TZ = 'Europe/Istanbul';

const istanbulIsoFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ISTANBUL_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const turkishShortDateFormatter = new Intl.DateTimeFormat('tr-TR', {
  timeZone: ISTANBUL_TZ,
  day: '2-digit',
  month: 'short',
});

const turkishMediumDateFormatter = new Intl.DateTimeFormat('tr-TR', {
  timeZone: ISTANBUL_TZ,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const turkishLongDateFormatter = new Intl.DateTimeFormat('tr-TR', {
  timeZone: ISTANBUL_TZ,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const istanbulWeekdayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: ISTANBUL_TZ,
  weekday: 'short',
});

function parseIsoParts(iso: string): [number, number, number] | null {
  if (!iso || typeof iso !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return [y, m, d];
}

export function parseIstanbulNoon(iso: string): Date | null {
  const parts = parseIsoParts(iso);
  if (!parts) return null;
  const [y, m, d] = parts;
  const padded = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dt = new Date(`${padded}T12:00:00+03:00`);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function formatDateISO(date: Date): string {
  return istanbulIsoFormatter.format(date);
}

export function getTodayISO(): string {
  return istanbulIsoFormatter.format(new Date());
}

/**
 * Normalizes any date representation (YYYY-MM-DD, ISO timestamp with Z/offset,
 * DD.MM.YYYY, Date instance, epoch ms, or Firestore Timestamp) into an exact
 * `Europe/Istanbul` YYYY-MM-DD key without UTC day-shift drift.
 */
export function toIstanbulDateKey(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;

    // 1) Pure YYYY-MM-DD (already a calendar date — validate and preserve as-is)
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const parts = parseIsoParts(trimmed);
      if (!parts) return null;
      const [y, m, d] = parts;
      const check = new Date(Date.UTC(y, m - 1, d));
      if (
        check.getUTCFullYear() !== y ||
        check.getUTCMonth() + 1 !== m ||
        check.getUTCDate() !== d
      ) {
        return null;
      }
      return trimmed;
    }

    // 2) Turkish DD.MM.YYYY
    const trMatch = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(trimmed);
    if (trMatch) {
      const d = Number(trMatch[1]);
      const m = Number(trMatch[2]);
      const y = Number(trMatch[3]);
      if (m < 1 || m > 12 || d < 1 || d > 31) return null;
      const check = new Date(Date.UTC(y, m - 1, d));
      if (
        check.getUTCFullYear() !== y ||
        check.getUTCMonth() + 1 !== m ||
        check.getUTCDate() !== d
      ) {
        return null;
      }
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }

    // 3) ISO timestamp / full date-time string -> convert in Europe/Istanbul
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return istanbulIsoFormatter.format(parsed);
    }
    return null;
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return istanbulIsoFormatter.format(value);
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return null;
    return istanbulIsoFormatter.format(dt);
  }

  if (typeof value === 'object') {
    const maybeTs = value as {
      toDate?: () => unknown;
      seconds?: unknown;
      nanoseconds?: unknown;
    };
    if (typeof maybeTs.toDate === 'function') {
      try {
        const dt = maybeTs.toDate();
        if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
          return istanbulIsoFormatter.format(dt);
        }
      } catch {
        return null;
      }
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      const ns = typeof maybeTs.nanoseconds === 'number' && Number.isFinite(maybeTs.nanoseconds)
        ? maybeTs.nanoseconds
        : 0;
      const dt = new Date(maybeTs.seconds * 1000 + Math.floor(ns / 1_000_000));
      if (!Number.isNaN(dt.getTime())) {
        return istanbulIsoFormatter.format(dt);
      }
    }
  }

  return null;
}

export function addDaysISO(baseISO: string, offsetDays: number): string {
  const parts = parseIsoParts(baseISO);
  if (!parts) return getTodayISO();
  const [y, m, d] = parts;
  const utcMs = Date.UTC(y, m - 1, d + offsetDays);
  const dt = new Date(utcMs);
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function daysBetweenISO(fromISO: string, toISO: string): number {
  const fromParts = parseIsoParts(fromISO);
  const toParts = parseIsoParts(toISO);
  if (!fromParts || !toParts) return 0;
  const from = Date.UTC(fromParts[0], fromParts[1] - 1, fromParts[2]);
  const to = Date.UTC(toParts[0], toParts[1] - 1, toParts[2]);
  return Math.round((to - from) / (1000 * 60 * 60 * 24));
}

export function formatTurkishDate(iso: string): string {
  const dt = parseIstanbulNoon(iso);
  if (!dt) return iso || '';
  return turkishMediumDateFormatter.format(dt);
}

export function formatTurkishShortDate(iso: string): string {
  const dt = parseIstanbulNoon(iso);
  if (!dt) return iso || '';
  return turkishShortDateFormatter.format(dt);
}

export function formatTurkishLongDate(iso: string): string {
  const dt = parseIstanbulNoon(iso);
  if (!dt) return iso || '';
  return turkishLongDateFormatter.format(dt);
}

export function getDayOfWeekKey(iso: string): DayOfWeekKey {
  const dt = parseIstanbulNoon(iso);
  if (!dt) return 'Pazartesi';
  const shortDay = istanbulWeekdayFormatter.format(dt);
  const map: Record<string, DayOfWeekKey> = {
    Sun: 'Pazar',
    Mon: 'Pazartesi',
    Tue: 'Salı',
    Wed: 'Çarşamba',
    Thu: 'Perşembe',
    Fri: 'Cuma',
    Sat: 'Cumartesi',
  };
  return map[shortDay] ?? 'Pazartesi';
}

export function getDaysToLgs(lgsDateISO = '2028-06-11'): number {
  return Math.max(0, daysBetweenISO(getTodayISO(), lgsDateISO));
}

/**
 * Formats numbers using Turkish locale (comma as decimal separator, e.g., 1,68 / 76,33).
 */
export function formatTRNumber(value: number, decimals = 2): string {
  const safeValue = Number.isFinite(value) ? value : 0;
  const safeDecimals = Math.max(0, Math.min(6, Math.floor(decimals)));
  return new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: safeDecimals,
    maximumFractionDigits: safeDecimals,
  }).format(safeValue);
}

/**
 * Parses numeric input accepting both Turkish comma (",") and dot (".") decimal separators.
 * Returns NaN for empty or invalid strings so callers can handle validation cleanly.
 */
export function parseTRNumber(raw: string | number): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : Number.NaN;
  }
  const cleaned = String(raw || '').trim().replace(/\s+/g, '');
  if (!cleaned) return Number.NaN;

  // Handle inputs containing both "." and "," (e.g. "1.234,56" vs "1,234.56")
  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    normalized = cleaned.replace(',', '.');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export interface SeasonValidationWarning {
  seasonId: string;
  messages: string[];
}

export function validateSeasons(seasons: Season[]): SeasonValidationWarning[] {
  const warningMap = new Map<string, string[]>();
  const addWarning = (id: string, msg: string) => {
    const existing = warningMap.get(id) || [];
    if (!existing.includes(msg)) {
      existing.push(msg);
      warningMap.set(id, existing);
    }
  };

  for (const s of seasons) {
    if (s.startDate && s.endDate && s.startDate > s.endDate) {
      addWarning(s.id, 'Başlangıç tarihi bitiş tarihinden sonra olamaz.');
    }
  }

  for (let i = 0; i < seasons.length; i++) {
    for (let j = i + 1; j < seasons.length; j++) {
      const a = seasons[i];
      const b = seasons[j];
      if (!a.startDate || !a.endDate || !b.startDate || !b.endDate) continue;
      if (a.startDate > a.endDate || b.startDate > b.endDate) continue;
      const overlaps = a.startDate <= b.endDate && b.startDate <= a.endDate;
      if (overlaps) {
        addWarning(a.id, `"${b.name}" ile tarih aralığı çakışıyor.`);
        addWarning(b.id, `"${a.name}" ile tarih aralığı çakışıyor.`);
      }
    }
  }

  return Array.from(warningMap.entries()).map(([seasonId, messages]) => ({
    seasonId,
    messages,
  }));
}

export function getBackupReminderStatus(
  data: Pick<AppData, 'studyLogs' | 'readingLogs' | 'writtenExams' | 'mockExams' | 'lastBackupAt'>,
  todayISO = getTodayISO()
): { shouldRemind: boolean; daysSinceBackup: number | null } {
  const hasRealRecords =
    data.studyLogs.length > 0 ||
    data.readingLogs.length > 0 ||
    data.writtenExams.length > 0 ||
    data.mockExams.length > 0;

  if (!hasRealRecords) {
    return { shouldRemind: false, daysSinceBackup: null };
  }

  if (!data.lastBackupAt) {
    return { shouldRemind: true, daysSinceBackup: null };
  }

  const backupDateISO = data.lastBackupAt.includes('T')
    ? formatDateISO(new Date(data.lastBackupAt))
    : data.lastBackupAt.slice(0, 10);

  const daysSince = Math.max(0, daysBetweenISO(backupDateISO, todayISO));
  return {
    shouldRemind: daysSince >= 7,
    daysSinceBackup: daysSince,
  };
}

export function getActiveSeasonInfo(seasons: Season[], todayISO = getTodayISO()) {
  if (!seasons.length) {
    return null;
  }
  const active =
    seasons.find((s) => todayISO >= s.startDate && todayISO <= s.endDate) ||
    seasons.find((s) => todayISO < s.startDate) ||
    seasons[seasons.length - 1];

  const totalDays = Math.max(1, daysBetweenISO(active.startDate, active.endDate) + 1);
  const rawElapsed = daysBetweenISO(active.startDate, todayISO) + 1;
  const elapsedDays = Math.min(totalDays, Math.max(0, rawElapsed));
  const remainingDays = Math.max(0, daysBetweenISO(todayISO, active.endDate));
  const progressPct = Math.min(100, Math.max(0, Math.round((elapsedDays / totalDays) * 100)));

  return {
    season: active,
    totalDays,
    elapsedDays,
    remainingDays,
    progressPct,
  };
}

export type PaceBandStatus = 'target' | 'slow' | 'fast';

export interface PaceEvaluation {
  minPerQ: number;
  secPerQ: number;
  targetMinPerQ: number;
  status: PaceBandStatus;
  label: string;
}

export function evaluatePace(
  durationMinutes: number,
  totalQuestions: number,
  subject: Subject,
  paceTargets: Record<Subject, number> = DEFAULT_PACE_TARGETS
): PaceEvaluation | null {
  if (totalQuestions <= 0 || durationMinutes <= 0) return null;
  const minPerQ = durationMinutes / totalQuestions;
  const secPerQ = Math.round(minPerQ * 60);
  const target = getSubjectTargetPace(subject, paceTargets);

  if (minPerQ > target * 1.2) {
    return {
      minPerQ,
      secPerQ,
      targetMinPerQ: target,
      status: 'slow',
      label: 'Yavaş - Hızlanmalı',
    };
  }
  if (minPerQ < target * 0.7) {
    return {
      minPerQ,
      secPerQ,
      targetMinPerQ: target,
      status: 'fast',
      label: 'Çok Hızlı - Dikkat Kontrolü',
    };
  }
  return {
    minPerQ,
    secPerQ,
    targetMinPerQ: target,
    status: 'target',
    label: 'Hedef Hızda',
  };
}

export function calculateBranchNet(
  branch: MockBranchResult,
  applyThreeWrongPenalty = true
): number {
  const net = applyThreeWrongPenalty ? branch.correct - branch.wrong / 3 : branch.correct;
  return Math.round(net * 100) / 100;
}

/**
 * Resolves a branch's question count with backward compatibility:
 * - Uses explicit `questionCount` when present (including 0 for excluded branches).
 * - Falls back to standard LGS count (20/20/20/10/10/10) for legacy records without `questionCount`.
 */
export function getMockBranchQuestionCount(branch: MockBranchResult): number {
  if (
    typeof branch.questionCount === 'number' &&
    Number.isFinite(branch.questionCount) &&
    branch.questionCount >= 0
  ) {
    return Math.round(branch.questionCount);
  }
  const standardCap = STANDARD_LGS_BRANCH_QUESTIONS[branch.branch] ?? 10;
  const entered =
    Math.max(0, Number(branch.correct) || 0) +
    Math.max(0, Number(branch.wrong) || 0) +
    Math.max(0, Number(branch.blank) || 0);
  return Math.max(standardCap, entered);
}

/**
 * Resolves total question count for a mock exam:
 * - Uses explicit `totalQuestions` if positive, otherwise sums branch question counts.
 */
export function getMockExamTotalQuestions(exam: MockExam): number {
  if (
    typeof exam.totalQuestions === 'number' &&
    Number.isFinite(exam.totalQuestions) &&
    exam.totalQuestions > 0
  ) {
    return Math.round(exam.totalQuestions);
  }
  return exam.branches.reduce((sum, b) => sum + getMockBranchQuestionCount(b), 0);
}

/**
 * Resolves optional positive total duration for a mock exam (never returns 0; returns null if omitted).
 * Checks `durationMinutes` -> session sum (`verbalDurationMinutes + numericalDurationMinutes`) -> legacy `totalDurationMinutes`.
 */
export function getMockExamDurationMinutes(exam: MockExam): number | null {
  if (
    typeof exam.durationMinutes === 'number' &&
    Number.isFinite(exam.durationMinutes) &&
    exam.durationMinutes > 0
  ) {
    return Math.round(exam.durationMinutes);
  }
  const verbal =
    typeof exam.verbalDurationMinutes === 'number' &&
    Number.isFinite(exam.verbalDurationMinutes) &&
    exam.verbalDurationMinutes > 0
      ? Math.round(exam.verbalDurationMinutes)
      : 0;
  const numerical =
    typeof exam.numericalDurationMinutes === 'number' &&
    Number.isFinite(exam.numericalDurationMinutes) &&
    exam.numericalDurationMinutes > 0
      ? Math.round(exam.numericalDurationMinutes)
      : 0;
  if (verbal + numerical > 0) {
    return verbal + numerical;
  }
  if (
    typeof exam.totalDurationMinutes === 'number' &&
    Number.isFinite(exam.totalDurationMinutes) &&
    exam.totalDurationMinutes > 0
  ) {
    return Math.round(exam.totalDurationMinutes);
  }
  return null;
}

export const STANDARD_LGS_TOTAL_QUESTIONS = 90;

/**
 * Checks whether a branch list (and optional explicit total) matches the official 90-question
 * LGS branch distribution (Mat/Fen/Türkçe = 20, İnkılap-Sosyal/Din/İngilizce = 10).
 */
export function isStandardLgsBranchDistribution(
  branches: MockBranchResult[],
  explicitTotalQuestions?: number
): boolean {
  const map = new Map<MockBranch, MockBranchResult>();
  for (const row of branches) {
    map.set(row.branch, row);
  }
  let sum = 0;
  for (const branch of MOCK_BRANCHES) {
    const row = map.get(branch);
    if (!row) return false;
    const qCount = getMockBranchQuestionCount(row);
    if (qCount !== STANDARD_LGS_BRANCH_QUESTIONS[branch]) {
      return false;
    }
    sum += qCount;
  }
  if (sum !== STANDARD_LGS_TOTAL_QUESTIONS) return false;
  if (
    typeof explicitTotalQuestions === 'number' &&
    Number.isFinite(explicitTotalQuestions) &&
    explicitTotalQuestions > 0 &&
    Math.round(explicitTotalQuestions) !== STANDARD_LGS_TOTAL_QUESTIONS
  ) {
    return false;
  }
  return true;
}

/**
 * Backward-compatible classifier for MockExam:
 * - Uses explicit `exam.examType` if defined.
 * - For legacy records without `examType`, returns 'standard_lgs' iff total questions === 90
 *   AND every official LGS branch matches its standard question count (20/20/20/10/10/10);
 *   otherwise returns 'branch_custom'.
 */
export function getExamType(exam: MockExam): MockExamType {
  if (exam.examType === 'standard_lgs' || exam.examType === 'branch_custom') {
    return exam.examType;
  }
  const totalQ = getMockExamTotalQuestions(exam);
  if (
    totalQ === STANDARD_LGS_TOTAL_QUESTIONS &&
    isStandardLgsBranchDistribution(exam.branches, exam.totalQuestions)
  ) {
    return 'standard_lgs';
  }
  return 'branch_custom';
}

/**
 * User-facing Turkish label for MockExamType (internal enum remains 'branch_custom' for backward compatibility).
 */
export function getExamTypeLabel(examType?: MockExamType): string {
  return examType === 'branch_custom' ? 'AGİS / Özel' : 'Standart LGS';
}

/**
 * Backward-compatible task kind resolver for PlannerTask:
 * - Uses explicit `task.taskKind` if set.
 * - Legacy tasks with `sourceTestId` default to 'question_bank', otherwise 'standard'.
 */
export function getPlannerTaskKind(
  task: Pick<PlannerTask, 'taskKind' | 'sourceTestId'>
): PlannerTaskKind {
  if (
    task.taskKind === 'mock_exam' ||
    task.taskKind === 'question_bank' ||
    task.taskKind === 'standard'
  ) {
    return task.taskKind;
  }
  return task.sourceTestId ? 'question_bank' : 'standard';
}

export function isMockExamTask(
  task: Pick<PlannerTask, 'taskKind' | 'sourceTestId'>
): boolean {
  return getPlannerTaskKind(task) === 'mock_exam';
}

export function calculateMockSummary(exam: MockExam) {
  const applyPenalty = exam.applyThreeWrongPenalty ?? true;
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalBlank = 0;
  let totalNet = 0;
  let branchQuestionSum = 0;
  let activeBranchCount = 0;

  for (const b of exam.branches) {
    const qCount = getMockBranchQuestionCount(b);
    const entered =
      Math.max(0, Number(b.correct) || 0) +
      Math.max(0, Number(b.wrong) || 0) +
      Math.max(0, Number(b.blank) || 0);
    // Exclude 0-question branches with no entries from active calculations
    if (qCount === 0 && entered === 0) continue;
    activeBranchCount += 1;
    branchQuestionSum += qCount;
    totalCorrect += Math.max(0, Number(b.correct) || 0);
    totalWrong += Math.max(0, Number(b.wrong) || 0);
    totalBlank += Math.max(0, Number(b.blank) || 0);
    totalNet += applyPenalty ? b.correct - b.wrong / 3 : b.correct;
  }

  const totalQuestions =
    typeof exam.totalQuestions === 'number' &&
    Number.isFinite(exam.totalQuestions) &&
    exam.totalQuestions > 0
      ? Math.round(exam.totalQuestions)
      : branchQuestionSum;

  const enteredQuestions = totalCorrect + totalWrong + totalBlank;
  const answeredQuestions = totalCorrect + totalWrong;
  const roundedNet = Math.round(totalNet * 100) / 100;
  const successPct =
    totalQuestions > 0 ? Math.round((roundedNet / totalQuestions) * 1000) / 10 : null;

  const durationMinutes = getMockExamDurationMinutes(exam);
  const verbalDurationMinutes =
    typeof exam.verbalDurationMinutes === 'number' &&
    Number.isFinite(exam.verbalDurationMinutes) &&
    exam.verbalDurationMinutes > 0
      ? Math.round(exam.verbalDurationMinutes)
      : null;
  const numericalDurationMinutes =
    typeof exam.numericalDurationMinutes === 'number' &&
    Number.isFinite(exam.numericalDurationMinutes) &&
    exam.numericalDurationMinutes > 0
      ? Math.round(exam.numericalDurationMinutes)
      : null;

  const avgPaceMinPerQ =
    durationMinutes !== null && durationMinutes > 0 && totalQuestions > 0
      ? Math.round((durationMinutes / totalQuestions) * 100) / 100
      : null;

  return {
    totalCorrect,
    totalWrong,
    totalBlank,
    totalQuestions,
    branchQuestionSum,
    enteredQuestions,
    answeredQuestions,
    activeBranchCount,
    totalNet: roundedNet,
    successPct,
    durationMinutes,
    verbalDurationMinutes,
    numericalDurationMinutes,
    avgPaceMinPerQ,
    applyThreeWrongPenalty: applyPenalty,
  };
}

export interface ExamSubjectScoreContribution {
  branch: MockBranch;
  coefficient: number;
  maxQuestions: number;
  net: number;
  maxContribution: number;
  netContribution: number;
}

export interface ExamScoreResult {
  totalScore: number | null;
  rawScore: number | null;
  weightedNet: number;
  maxWeighted: number;
  totalQuestions: number;
  examType: MockExamType;
  isScaledPartial: boolean;
  subjectContributions: Partial<Record<MockBranch, ExamSubjectScoreContribution>>;
}

/**
 * Single shared 500-point LGS-compatible score calculator.
 * Uses MEB structural coefficients (Türkçe/Matematik/Fen: 4, İnkılap/Din/İngilizce: 1):
 *   rawScore = 200 + 300 * (Σ(net_i * k_i) / Σ(maxQuestions_i * k_i))
 *   totalScore = clamp(rawScore, 100, 500)
 * Dynamically works for both Standard LGS (90q), AGİS (54q), and partial/custom branch mocks
 * with full backward compatibility for legacy records without explicit questionCount.
 */
export function calculateExamScore(exam: MockExam): ExamScoreResult {
  const rawExamType = exam.examType as string | undefined;
  const resolvedType: MockExamType =
    rawExamType === 'standard' || rawExamType === 'standard_lgs'
      ? 'standard_lgs'
      : rawExamType === 'branch_custom'
        ? 'branch_custom'
        : getExamType(exam);

  const applyPenalty = exam.applyThreeWrongPenalty ?? true;

  const enteredSum = exam.branches.reduce(
    (sum, b) =>
      sum +
      Math.max(0, Number(b.correct) || 0) +
      Math.max(0, Number(b.wrong) || 0) +
      Math.max(0, Number(b.blank) || 0),
    0
  );

  const isLegacyAgis54 =
    resolvedType === 'branch_custom' &&
    (exam.totalQuestions === AGIS_DEFAULT_TOTAL_QUESTIONS ||
      (!exam.totalQuestions && enteredSum === AGIS_DEFAULT_TOTAL_QUESTIONS));

  const activeEntries: Array<{
    branch: MockBranch;
    coefficient: number;
    maxQuestions: number;
    net: number;
  }> = [];

  let weightedNet = 0;
  let maxWeighted = 0;
  let totalQuestions = 0;

  for (const b of exam.branches) {
    const correct = Math.max(0, Number(b.correct) || 0);
    const wrong = Math.max(0, Number(b.wrong) || 0);
    const blank = Math.max(0, Number(b.blank) || 0);
    const entered = correct + wrong + blank;

    let maxQuestions: number;
    if (
      typeof b.questionCount === 'number' &&
      Number.isFinite(b.questionCount) &&
      b.questionCount >= 0
    ) {
      maxQuestions = Math.round(b.questionCount);
    } else if (resolvedType === 'standard_lgs') {
      maxQuestions = STANDARD_LGS_BRANCH_QUESTIONS[b.branch] ?? 10;
    } else if (isLegacyAgis54) {
      maxQuestions = AGIS_DEFAULT_BRANCH_QUESTIONS[b.branch] ?? 6;
    } else {
      maxQuestions = entered;
    }

    if (maxQuestions <= 0) continue;

    const coefficient = LGS_BRANCH_COEFFICIENTS[b.branch] ?? 1;
    const net = applyPenalty ? correct - wrong / 3 : correct;

    weightedNet += net * coefficient;
    maxWeighted += maxQuestions * coefficient;
    totalQuestions += maxQuestions;

    activeEntries.push({
      branch: b.branch,
      coefficient,
      maxQuestions,
      net,
    });
  }

  if (maxWeighted <= 0) {
    return {
      totalScore: null,
      rawScore: null,
      weightedNet: 0,
      maxWeighted: 0,
      totalQuestions: 0,
      examType: resolvedType,
      isScaledPartial: false,
      subjectContributions: {},
    };
  }

  const rawScore = 200 + 300 * (weightedNet / maxWeighted);
  const clampedScore = Math.max(100, Math.min(500, rawScore));
  const totalScore = Math.round(clampedScore * 100) / 100;

  const subjectContributions: Partial<Record<MockBranch, ExamSubjectScoreContribution>> = {};
  for (const entry of activeEntries) {
    const maxContribution =
      Math.round(300 * ((entry.maxQuestions * entry.coefficient) / maxWeighted) * 100) / 100;
    const netContribution =
      Math.round(300 * ((entry.net * entry.coefficient) / maxWeighted) * 100) / 100;
    subjectContributions[entry.branch] = {
      branch: entry.branch,
      coefficient: entry.coefficient,
      maxQuestions: entry.maxQuestions,
      net: Math.round(entry.net * 100) / 100,
      maxContribution,
      netContribution,
    };
  }

  const isScaledPartial =
    resolvedType === 'branch_custom' && totalQuestions !== AGIS_DEFAULT_TOTAL_QUESTIONS;

  return {
    totalScore,
    rawScore: Math.round(rawScore * 100) / 100,
    weightedNet: Math.round(weightedNet * 100) / 100,
    maxWeighted,
    totalQuestions,
    examType: resolvedType,
    isScaledPartial,
    subjectContributions,
  };
}

export function getExamPrepProgress(exam: WrittenExam): number {
  if (!exam.steps.length) return 0;
  const done = exam.steps.filter((s) => s.completed).length;
  return Math.round((done / exam.steps.length) * 100);
}

export function getLastNDaysDates(n: number, endISO = getTodayISO()): string[] {
  const dates: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    dates.push(addDaysISO(endISO, -i));
  }
  return dates;
}

export const DAY_SHORT_LABELS: Record<DayOfWeekKey, string> = {
  Pazartesi: 'Pzt',
  Salı: 'Sal',
  Çarşamba: 'Çar',
  Perşembe: 'Per',
  Cuma: 'Cum',
  Cumartesi: 'Cmt',
  Pazar: 'Paz',
};

export interface CurrentWeekDayInfo {
  dateISO: string;
  dayKey: DayOfWeekKey;
  shortLabel: string;
  isToday: boolean;
}

/**
 * Extracts a strict YYYY-MM-DD date string from an ISO date or ISO timestamp string.
 */
export function extractISODatePart(value?: string): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match) return null;
  const dateISO = match[1];
  const d = new Date(`${dateISO}T12:00:00+03:00`);
  if (Number.isNaN(d.getTime())) return null;
  return dateISO;
}

/**
 * Returns the Monday YYYY-MM-DD (Europe/Istanbul) for the week containing `dateISO`.
 */
export function getWeekStartISO(dateISO: string): string {
  const safeISO = extractISODatePart(dateISO) || getTodayISO();
  const dayKey = getDayOfWeekKey(safeISO);
  const dayIndex = DAYS_OF_WEEK.indexOf(dayKey); // 0=Pazartesi ... 6=Pazar
  const offsetFromMonday = dayIndex >= 0 ? -dayIndex : 0;
  return addDaysISO(safeISO, offsetFromMonday);
}

/**
 * Returns the 7 days (Monday through Sunday) for the calendar week containing `anchorDateISO`.
 */
export function getWeekDaysForDate(
  anchorDateISO: string,
  todayISO = getTodayISO()
): CurrentWeekDayInfo[] {
  const mondayISO = getWeekStartISO(anchorDateISO);
  return DAYS_OF_WEEK.map((key, idx) => {
    const dateISO = addDaysISO(mondayISO, idx);
    return {
      dateISO,
      dayKey: key,
      shortLabel: DAY_SHORT_LABELS[key],
      isToday: dateISO === todayISO,
    };
  });
}

/**
 * Returns the 7 days (Monday through Sunday) of the current calendar week containing todayISO.
 */
export function getCurrentWeekDays(todayISO = getTodayISO()): CurrentWeekDayInfo[] {
  return getWeekDaysForDate(todayISO, todayISO);
}

/**
 * Formats a Turkish week range label cleanly, e.g.:
 * - Same month/year: "21 – 27 Ara 2026"
 * - Different month, same year: "28 Kas – 4 Ara 2026"
 * - Different year: "28 Ara 2026 – 3 Oca 2027"
 */
export function formatTurkishWeekRange(startISO: string, endISO: string): string {
  const startDate = new Date(`${startISO}T12:00:00+03:00`);
  const endDate = new Date(`${endISO}T12:00:00+03:00`);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return `${startISO} – ${endISO}`;
  }
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  const startMonth = new Intl.DateTimeFormat('tr-TR', {
    month: 'short',
    timeZone: ISTANBUL_TZ,
  }).format(startDate);
  const endMonth = new Intl.DateTimeFormat('tr-TR', {
    month: 'short',
    timeZone: ISTANBUL_TZ,
  }).format(endDate);

  if (sy === ey && sm === em) {
    return `${sd} – ${ed} ${endMonth} ${ey}`;
  }
  if (sy === ey) {
    return `${sd} ${startMonth} – ${ed} ${endMonth} ${ey}`;
  }
  return `${sd} ${startMonth} ${sy} – ${ed} ${endMonth} ${ey}`;
}

/**
 * Formats YYYY-MM as Turkish Month + Year, e.g. "2026-12" -> "Aralık 2026".
 */
export function formatTurkishMonthYear(yearMonth: string): string {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return yearMonth;
  const d = new Date(Date.UTC(y, m - 1, 15, 9, 0, 0));
  return new Intl.DateTimeFormat('tr-TR', {
    month: 'long',
    year: 'numeric',
    timeZone: ISTANBUL_TZ,
  }).format(d);
}

/**
 * Shifts a YYYY-MM string by deltaMonths (e.g. -1 or +1).
 */
export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) {
    return getTodayISO().slice(0, 7);
  }
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 1, 12, 0, 0));
  const ny = d.getUTCFullYear();
  const nm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${ny}-${nm}`;
}

export interface MonthCalendarCell {
  dateISO: string;
  dayOfMonth: number;
  dayKey: DayOfWeekKey;
  inCurrentMonth: boolean;
  isToday: boolean;
}

/**
 * Builds a Monday–Sunday 7-column calendar grid for a given YYYY-MM month.
 */
export function getMonthCalendarCells(
  yearMonth: string,
  todayISO = getTodayISO()
): MonthCalendarCell[] {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return [];

  const firstISO = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
  const lastDayOfMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lastISO = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(
    lastDayOfMonth
  ).padStart(2, '0')}`;

  const gridStartISO = getWeekStartISO(firstISO);
  const lastWeekStartISO = getWeekStartISO(lastISO);
  const gridEndISO = addDaysISO(lastWeekStartISO, 6);

  const cells: MonthCalendarCell[] = [];
  let cursor = gridStartISO;
  let guard = 0;
  while (cursor <= gridEndISO && guard < 42) {
    guard++;
    const dayOfMonth = Number(cursor.slice(8, 10));
    cells.push({
      dateISO: cursor,
      dayOfMonth,
      dayKey: getDayOfWeekKey(cursor),
      inCurrentMonth: cursor.slice(0, 7) === yearMonth,
      isToday: cursor === todayISO,
    });
    cursor = addDaysISO(cursor, 1);
  }
  return cells;
}

/**
 * Backward-compatible resolver for a PlannerTask's exact YYYY-MM-DD date (Europe/Istanbul).
 * 1) Uses explicit `assignedDate` or `scheduledDate` if present.
 * 2) Uses `weekStart` + `day` offset if `weekStart` is present.
 * 3) For legacy tasks without date fields: derives week from `completedAt` or `createdAt` if available,
 *    otherwise places into the active current week matching `task.day`.
 * Returns null for `'pool'` tasks.
 */
export function resolvePlannerTaskDateISO(
  task: Pick<
    PlannerTask,
    'day' | 'scheduledDate' | 'assignedDate' | 'weekStart' | 'completedAt' | 'createdAt'
  >,
  todayISO = getTodayISO()
): string | null {
  if (task.day === 'pool') return null;
  const explicit = extractISODatePart(task.assignedDate) || extractISODatePart(task.scheduledDate);
  if (explicit) return explicit;

  const dayIdx = DAYS_OF_WEEK.indexOf(task.day);
  const safeOffset = dayIdx >= 0 ? dayIdx : 0;

  const explicitWeekStart = extractISODatePart(task.weekStart);
  if (explicitWeekStart) {
    return addDaysISO(getWeekStartISO(explicitWeekStart), safeOffset);
  }

  const refDate = extractISODatePart(task.completedAt) || extractISODatePart(task.createdAt);
  if (refDate) {
    return addDaysISO(getWeekStartISO(refDate), safeOffset);
  }

  return addDaysISO(getWeekStartISO(todayISO), safeOffset);
}

/**
 * Resolves the Monday YYYY-MM-DD weekStart of a PlannerTask (null for `'pool'`).
 */
export function resolvePlannerTaskWeekStart(
  task: Pick<
    PlannerTask,
    'day' | 'scheduledDate' | 'assignedDate' | 'weekStart' | 'completedAt' | 'createdAt'
  >,
  todayISO = getTodayISO()
): string | null {
  const dateISO = resolvePlannerTaskDateISO(task, todayISO);
  return dateISO ? getWeekStartISO(dateISO) : null;
}

/**
 * Checks if a specific date is marked as a Rest / Recovery Day.
 * Priority: explicit `restDays` -> explicit `restDayExclusions` -> `weeklyRestDayKeys` template.
 */
export function isDateMarkedRest(
  data: Pick<AppData, 'restDays' | 'weeklyRestDayKeys' | 'restDayExclusions'>,
  dateISO: string,
  dayKey?: DayOfWeekKey,
  _currentWeekDateSet?: Set<string>
): boolean {
  if (data.restDays.includes(dateISO)) return true;
  if (data.restDayExclusions?.includes(dateISO)) return false;
  const resolvedDayKey = dayKey || getDayOfWeekKey(dateISO);
  if (resolvedDayKey && data.weeklyRestDayKeys.includes(resolvedDayKey)) {
    return true;
  }
  return false;
}

/**
 * Toggles a Rest / Recovery Day.
 * - For dates inside the current calendar week: preserves bidirectional sync across `restDays`
 *   and `weeklyRestDayKeys` so Dashboard and current-week Planner stay 100% aligned.
 * - For dates in past or future weeks: toggles date-specifically via `restDays` / `restDayExclusions`
 *   without mutating the global weekly template.
 */
export function toggleRestDayInAppData(
  prev: AppData,
  dateISO: string,
  dayKey: DayOfWeekKey,
  todayISO = getTodayISO()
): AppData {
  const currentWeekSet = new Set(getCurrentWeekDays(todayISO).map((d) => d.dateISO));
  const currentlyRest = isDateMarkedRest(prev, dateISO, dayKey, currentWeekSet);
  const existingExclusions = prev.restDayExclusions || [];

  if (currentWeekSet.has(dateISO)) {
    const nextRestDays = currentlyRest
      ? prev.restDays.filter((d) => d !== dateISO)
      : Array.from(new Set([...prev.restDays, dateISO]));

    const nextWeeklyKeys = currentlyRest
      ? prev.weeklyRestDayKeys.filter((k) => k !== dayKey)
      : Array.from(new Set([...prev.weeklyRestDayKeys, dayKey]));

    const nextExclusions = existingExclusions.filter((d) => d !== dateISO);

    return {
      ...prev,
      restDays: nextRestDays,
      weeklyRestDayKeys: nextWeeklyKeys,
      ...(nextExclusions.length > 0 ? { restDayExclusions: nextExclusions } : { restDayExclusions: undefined }),
    };
  }

  // Past or future week: date-specific override only
  if (currentlyRest) {
    const nextRestDays = prev.restDays.filter((d) => d !== dateISO);
    const needsExclusion = prev.weeklyRestDayKeys.includes(dayKey);
    const nextExclusions = needsExclusion
      ? Array.from(new Set([...existingExclusions, dateISO]))
      : existingExclusions.filter((d) => d !== dateISO);
    return {
      ...prev,
      restDays: nextRestDays,
      ...(nextExclusions.length > 0 ? { restDayExclusions: nextExclusions } : { restDayExclusions: undefined }),
    };
  }

  const nextRestDays = Array.from(new Set([...prev.restDays, dateISO]));
  const nextExclusions = existingExclusions.filter((d) => d !== dateISO);
  return {
    ...prev,
    restDays: nextRestDays,
    ...(nextExclusions.length > 0 ? { restDayExclusions: nextExclusions } : { restDayExclusions: undefined }),
  };
}

export function calculateWeeklyStreak(data: AppData, todayISO = getTodayISO()) {
  const weekDays = getCurrentWeekDays(todayISO);
  const currentWeekSet = new Set(weekDays.map((w) => w.dateISO));
  const studyDates = new Set(data.studyLogs.map((l) => l.date));
  const readingDates = new Set(data.readingLogs.map((r) => r.date));

  const days = weekDays.map((w) => {
    const hasActivity = studyDates.has(w.dateISO) || readingDates.has(w.dateISO);
    const isRest = isDateMarkedRest(data, w.dateISO, w.dayKey, currentWeekSet);
    return {
      date: w.dateISO,
      dayKey: w.dayKey,
      dayShort: w.shortLabel,
      isToday: w.isToday,
      hasActivity,
      isRest,
      status: isRest
        ? ('rest' as const)
        : hasActivity
        ? ('active' as const)
        : ('empty' as const),
    };
  });

  // Compute uninterrupted streak backwards from today (if today has nothing yet, start from yesterday)
  const isStreakProtectedDate = (iso: string) => {
    if (studyDates.has(iso) || readingDates.has(iso)) return true;
    const dk = getDayOfWeekKey(iso);
    return isDateMarkedRest(data, iso, dk, currentWeekSet);
  };

  let streakCount = 0;
  const cursorOffset = isStreakProtectedDate(todayISO) ? 0 : -1;

  for (let i = 0; i < 60; i++) {
    const d = addDaysISO(todayISO, cursorOffset - i);
    if (isStreakProtectedDate(d)) {
      streakCount++;
    } else {
      break;
    }
  }

  return { days, streakCount };
}

export function buildAnonymizedCoachContext(data: AppData) {
  const todayISO = getTodayISO();
  const last14Start = addDaysISO(todayISO, -13);

  const recentStudies = data.studyLogs.filter((l) => l.date >= last14Start);
  const recentReadings = data.readingLogs.filter((r) => r.date >= last14Start);

  const totalStudyMinutes14d = recentStudies.reduce((acc, s) => acc + s.durationMinutes, 0);
  const totalQuestions14d = recentStudies.reduce((acc, s) => acc + s.totalQuestions, 0);
  const totalCorrect14d = recentStudies.reduce((acc, s) => acc + s.correct, 0);
  const totalWrong14d = recentStudies.reduce((acc, s) => acc + s.wrong, 0);
  const totalPages14d = recentReadings.reduce((acc, r) => acc + r.pages, 0);

  const subjectMap: Record<
    string,
    {
      minutes: number;
      paceMinutes: number;
      questions: number;
      correct: number;
      wrong: number;
      topics: Set<string>;
    }
  > = {};

  const errorCauseCounts: Record<string, number> = {};
  const lessonCounts: Record<string, number> = {};

  for (const log of recentStudies) {
    if (!subjectMap[log.subject]) {
      subjectMap[log.subject] = {
        minutes: 0,
        paceMinutes: 0,
        questions: 0,
        correct: 0,
        wrong: 0,
        topics: new Set(),
      };
    }
    subjectMap[log.subject].minutes += log.durationMinutes;
    if (isPaceEligibleStudyLog(log)) {
      subjectMap[log.subject].paceMinutes += log.durationMinutes;
      subjectMap[log.subject].questions += log.totalQuestions;
      subjectMap[log.subject].correct += log.correct;
      subjectMap[log.subject].wrong += log.wrong;
    }
    if (log.topic) subjectMap[log.subject].topics.add(log.topic);

    for (const c of log.errorCauses) {
      errorCauseCounts[c] = (errorCauseCounts[c] || 0) + 1;
    }
    for (const lesson of getStudyLogLessons(log)) {
      lessonCounts[lesson] = (lessonCounts[lesson] || 0) + 1;
    }
  }

  for (const exam of data.mockExams) {
    for (const [cause, cnt] of Object.entries(exam.errorCauseCounts || {})) {
      if (cnt && cnt > 0) {
        errorCauseCounts[cause] = (errorCauseCounts[cause] || 0) + cnt;
      }
    }
  }

  const subjectBreakdown = Object.entries(subjectMap).map(([subject, stats]) => ({
    subject,
    minutes: stats.minutes,
    questions: stats.questions,
    accuracyPct: stats.questions > 0 ? Math.round((stats.correct / stats.questions) * 100) : null,
    avgMinPerQ:
      stats.questions > 0 && stats.paceMinutes > 0
        ? Math.round((stats.paceMinutes / stats.questions) * 100) / 100
        : null,
    targetMinPerQ: getSubjectTargetPace(subject as Subject, data.settings.paceTargets),
    recentTopics: Array.from(stats.topics).slice(0, 5),
  }));

  const upcomingExams = data.writtenExams
    .filter((e) => e.actualGrade === null || e.actualGrade === undefined)
    .filter((e) => daysBetweenISO(todayISO, e.date) >= -1)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => {
      const tiered = computeTieredExamPriority(e, data.mockExams, todayISO);
      return {
        id: e.id,
        subject: e.subject,
        examName: e.examName,
        date: e.date,
        daysRemaining: tiered.daysLeft,
        priority: tiered.level,
        savedPriority: e.priority,
        topics: e.topics,
        prepCompletionPct: tiered.prepPct,
      };
    });

  const recentMocks = [...data.mockExams]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3)
    .map((m) => {
      const summary = calculateMockSummary(m);
      const applyPenalty = m.applyThreeWrongPenalty ?? true;
      const resolvedType = getExamType(m);
      return {
        name: m.name,
        date: m.date,
        examType: resolvedType,
        examTypeLabel: getExamTypeLabel(resolvedType),
        totalNet: summary.totalNet,
        totalQuestions: summary.totalQuestions,
        successPct: summary.successPct,
        durationMinutes: summary.durationMinutes,
        ...(summary.verbalDurationMinutes !== null
          ? { verbalDurationMinutes: summary.verbalDurationMinutes }
          : {}),
        ...(summary.numericalDurationMinutes !== null
          ? { numericalDurationMinutes: summary.numericalDurationMinutes }
          : {}),
        applyThreeWrongPenalty: applyPenalty,
        avgPaceMinPerQ: summary.avgPaceMinPerQ,
        branches: m.branches
          .filter((b) => getMockBranchQuestionCount(b) > 0 || b.correct + b.wrong + b.blank > 0)
          .map((b) => ({
            branch: b.branch,
            questionCount: getMockBranchQuestionCount(b),
            net: calculateBranchNet(b, applyPenalty),
            correct: b.correct,
            wrong: b.wrong,
            blank: b.blank,
            ...(typeof b.durationMinutes === 'number' && b.durationMinutes > 0
              ? { durationMinutes: b.durationMinutes }
              : {}),
          })),
      };
    });

  const recentEnergies = Object.values(data.dailyCheckIns)
    .filter((c) => c.date >= last14Start)
    .map((c) => ({ date: c.date, energyLevel: c.energyLevel }));

  const activeSeason = getActiveSeasonInfo(data.settings.seasons, todayISO);

  const topLessonsLearned = Object.entries(lessonCounts)
    .map(([lesson, count]) => ({ lesson, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return {
    todayDate: todayISO,
    gradeLevel: '7. Sınıf (LGS 2028 Hedefli)',
    daysToLgs: getDaysToLgs(data.settings.lgsDate),
    activeSeason: activeSeason
      ? {
          name: activeSeason.season.name,
          subtitle: activeSeason.season.subtitle,
          progressPct: activeSeason.progressPct,
        }
      : null,
    last14DaysSummary: {
      totalStudyMinutes: totalStudyMinutes14d,
      totalQuestions: totalQuestions14d,
      totalCorrect: totalCorrect14d,
      totalWrong: totalWrong14d,
      readingPages: totalPages14d,
    },
    subjectBreakdown,
    errorCauseFrequency: errorCauseCounts,
    topLessonsLearned,
    upcomingWrittenExams: upcomingExams,
    recentMockExams: recentMocks,
    selectedWeeklyRestDays: data.weeklyRestDayKeys,
    recentEnergyLevels: recentEnergies,
  };
}

export const SAYISAL_SUBJECTS: Subject[] = ['Matematik', 'Fen Bilimleri'];
export const SOZEL_SUBJECTS: Subject[] = [
  'Türkçe',
  'Sosyal Bilgiler / İnkılap',
  'Din Kültürü',
  'İngilizce',
];

export interface SubjectBreakdownRow {
  subject: Subject;
  totalMinutes: number;
  paceMinutes: number;
  totalQuestions: number;
  paceQuestions: number;
  correct: number;
  wrong: number;
  avgPace: number | null;
  targetPace: number;
  paceEval: PaceEvaluation | null;
  accuracyPct: number | null;
}

export interface SubjectGroupSummary {
  label: string;
  subjectsLabel: string;
  totalMinutes: number;
  paceMinutes: number;
  totalQuestions: number;
  paceQuestions: number;
  avgPace: number | null;
  weightedTargetPace: number | null;
  paceStatus: PaceBandStatus | null;
}

export interface SubjectBreakdownResult {
  sayisal: SubjectGroupSummary;
  sozel: SubjectGroupSummary;
  rows: SubjectBreakdownRow[];
  totalMinutes: number;
  totalQuestions: number;
}

function mapMockBranchToSubject(branch: MockBranch): Subject {
  if (branch === 'İnkılap / Sosyal') return 'Sosyal Bilgiler / İnkılap';
  return branch;
}

/**
 * Computes Sayısal (Matematik + Fen), Sözel (Türkçe + Sosyal/İnkılap + Din + İngilizce),
 * and per-subject duration, solved question volume, average dk/soru, and target pace status.
 * Non-question logs (e.g. Yazılı Hazırlık, Konu Tekrarı, or Almanca with 0 questions)
 * contribute to totalMinutes ONLY and never distort dk/soru pace or trigger slow warnings.
 */
export function calculateSubjectBreakdown(
  studyLogs: StudyLog[],
  mockExams: MockExam[],
  paceTargets: Record<Subject, number> = DEFAULT_PACE_TARGETS,
  options?: {
    startISO?: string;
    endISO?: string;
    includeMocks?: boolean;
  }
): SubjectBreakdownResult {
  const startISO = options?.startISO;
  const endISO = options?.endISO;
  const includeMocks = options?.includeMocks ?? false;

  const map = new Map<
    Subject,
    {
      totalMinutes: number;
      paceMinutes: number;
      totalQuestions: number;
      paceQuestions: number;
      correct: number;
      wrong: number;
    }
  >();

  const ensure = (subject: Subject) => {
    let entry = map.get(subject);
    if (!entry) {
      entry = {
        totalMinutes: 0,
        paceMinutes: 0,
        totalQuestions: 0,
        paceQuestions: 0,
        correct: 0,
        wrong: 0,
      };
      map.set(subject, entry);
    }
    return entry;
  };

  for (const log of studyLogs) {
    if (startISO && log.date < startISO) continue;
    if (endISO && log.date > endISO) continue;
    const entry = ensure(log.subject);
    entry.totalMinutes += Math.max(0, Number(log.durationMinutes) || 0);
    if (isPaceEligibleStudyLog(log)) {
      entry.paceMinutes += log.durationMinutes;
      entry.totalQuestions += log.totalQuestions;
      entry.paceQuestions += log.totalQuestions;
      entry.correct += log.correct;
      entry.wrong += log.wrong;
    } else if (log.totalQuestions > 0) {
      entry.totalQuestions += log.totalQuestions;
    }
  }

  if (includeMocks) {
    for (const exam of mockExams) {
      if (startISO && exam.date < startISO) continue;
      if (endISO && exam.date > endISO) continue;
      for (const b of exam.branches) {
        const declaredQ = getMockBranchQuestionCount(b);
        const enteredQ = b.correct + b.wrong + b.blank;
        if (declaredQ === 0 && enteredQ === 0) continue;
        const qCount = enteredQ > 0 ? enteredQ : declaredQ;
        const mins =
          typeof b.durationMinutes === 'number' && Number.isFinite(b.durationMinutes) && b.durationMinutes > 0
            ? b.durationMinutes
            : 0;
        if (enteredQ <= 0 && mins <= 0) continue;
        const subj = mapMockBranchToSubject(b.branch);
        const entry = ensure(subj);
        if (mins > 0) entry.totalMinutes += mins;
        if (enteredQ > 0) entry.totalQuestions += enteredQ;
        // Only use explicit per-branch duration for subject pace (never artificially split total exam duration)
        if (qCount > 0 && mins > 0) {
          entry.paceMinutes += mins;
          entry.paceQuestions += qCount;
          entry.correct += b.correct;
          entry.wrong += b.wrong;
        }
      }
    }
  }

  const rows: SubjectBreakdownRow[] = [];
  for (const subject of SUBJECTS) {
    const entry = map.get(subject);
    if (!entry || (entry.totalMinutes <= 0 && entry.totalQuestions <= 0)) continue;
    const targetPace = getSubjectTargetPace(subject, paceTargets);
    const paceEval =
      entry.paceQuestions > 0 && entry.paceMinutes > 0
        ? evaluatePace(entry.paceMinutes, entry.paceQuestions, subject, paceTargets)
        : null;
    rows.push({
      subject,
      totalMinutes: entry.totalMinutes,
      paceMinutes: entry.paceMinutes,
      totalQuestions: entry.totalQuestions,
      paceQuestions: entry.paceQuestions,
      correct: entry.correct,
      wrong: entry.wrong,
      avgPace: paceEval ? Math.round(paceEval.minPerQ * 100) / 100 : null,
      targetPace,
      paceEval,
      accuracyPct:
        entry.paceQuestions > 0 ? Math.round((entry.correct / entry.paceQuestions) * 100) : null,
    });
  }

  rows.sort((a, b) => b.totalMinutes - a.totalMinutes || b.totalQuestions - a.totalQuestions);

  const buildGroup = (
    label: string,
    subjectsLabel: string,
    groupSubjects: Subject[]
  ): SubjectGroupSummary => {
    let totalMinutes = 0;
    let paceMinutes = 0;
    let totalQuestions = 0;
    let paceQuestions = 0;
    let weightedTargetSum = 0;

    for (const s of groupSubjects) {
      const entry = map.get(s);
      if (!entry) continue;
      totalMinutes += entry.totalMinutes;
      paceMinutes += entry.paceMinutes;
      totalQuestions += entry.totalQuestions;
      paceQuestions += entry.paceQuestions;
      if (entry.paceQuestions > 0) {
        weightedTargetSum +=
          entry.paceQuestions * getSubjectTargetPace(s, paceTargets);
      }
    }

    const avgPace =
      paceQuestions > 0 && paceMinutes > 0
        ? Math.round((paceMinutes / paceQuestions) * 100) / 100
        : null;
    const weightedTargetPace =
      paceQuestions > 0 ? Math.round((weightedTargetSum / paceQuestions) * 100) / 100 : null;

    let paceStatus: PaceBandStatus | null = null;
    if (avgPace !== null && weightedTargetPace !== null && weightedTargetPace > 0) {
      if (avgPace > weightedTargetPace * 1.2) paceStatus = 'slow';
      else if (avgPace < weightedTargetPace * 0.7) paceStatus = 'fast';
      else paceStatus = 'target';
    }

    return {
      label,
      subjectsLabel,
      totalMinutes,
      paceMinutes,
      totalQuestions,
      paceQuestions,
      avgPace,
      weightedTargetPace,
      paceStatus,
    };
  };

  return {
    sayisal: buildGroup('Sayısal', 'Matematik + Fen Bilimleri', SAYISAL_SUBJECTS),
    sozel: buildGroup(
      'Sözel',
      'Türkçe + Sosyal/İnkılap + Din + İngilizce',
      SOZEL_SUBJECTS
    ),
    rows,
    totalMinutes: rows.reduce((sum, r) => sum + r.totalMinutes, 0),
    totalQuestions: rows.reduce((sum, r) => sum + r.totalQuestions, 0),
  };
}

/**
 * Creates a lightweight WrongReview record at stage 1 (+3 days in Europe/Istanbul).
 */
export function createWrongReviewRecord(params: {
  lesson: Subject;
  topic: string;
  rootCause: ErrorRootCause;
  note?: string;
  addedDate?: string;
  sourceTestId?: string;
}): WrongReview {
  const added = params.addedDate || getTodayISO();
  return {
    id: `wr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    lesson: params.lesson,
    topic: params.topic.trim(),
    rootCause: params.rootCause,
    ...(params.note && params.note.trim() ? { note: params.note.trim() } : {}),
    ...(params.sourceTestId ? { sourceTestId: params.sourceTestId } : {}),
    addedDate: added,
    nextReviewDate: addDaysISO(added, 3),
    stage: 1,
  };
}

/**
 * Advances a WrongReview record:
 * stage 1 (+3g) -> stage 2 (+7g from today)
 * stage 2 (+7g) -> 'done' (Tamamlandı)
 */
export function advanceWrongReviewRecord(
  review: WrongReview,
  todayISO = getTodayISO()
): WrongReview {
  if (review.stage === 1) {
    return {
      ...review,
      stage: 2,
      nextReviewDate: addDaysISO(todayISO, 7),
    };
  }
  return {
    ...review,
    stage: 'done',
  };
}

const TURKISH_MONTH_NAMES = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

/**
 * Converts YYYY-MM into inclusive Istanbul ISO start/end dates and Turkish month label.
 */
export function getMonthDateRange(yearMonth: string): {
  startISO: string;
  endISO: string;
  label: string;
} {
  const match = /^(\d{4})-(\d{2})$/.exec((yearMonth || '').trim());
  if (!match) {
    const today = getTodayISO();
    return getMonthDateRange(today.slice(0, 7));
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  const monthLabel = TURKISH_MONTH_NAMES[m - 1] || mm;
  return {
    startISO: `${y}-${mm}-01`,
    endISO: `${y}-${mm}-${dd}`,
    label: `${monthLabel} ${y}`,
  };
}

export const TASK_BREAK_MINUTES = 10;

/**
 * Computes inter-task transition break minutes for a day's active planned tasks:
 * 0 or 1 task -> 0 dk; N >= 2 tasks -> (N - 1) * 10 dk.
 * Applies ONLY to Weekly Plan planned load/capacity — NEVER to actual study logs or pace stats.
 */
export function computeInterTaskBreakMinutes(activeTaskCount: number): number {
  const safeCount = Math.max(0, Math.floor(Number(activeTaskCount) || 0));
  return safeCount > 1 ? (safeCount - 1) * TASK_BREAK_MINUTES : 0;
}

/**
 * Formats minutes in readable Turkish form: e.g. 45 -> "45 dk", 90 -> "1 sa 30 dk", 120 -> "2 sa".
 */
export function formatMinutesReadable(minutes: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(minutes) ? minutes : 0));
  if (safe < 60) return `${safe} dk`;
  const hours = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem > 0 ? `${hours} sa ${rem} dk` : `${hours} sa`;
}

export type DayCapacityLevel = 'rahat' | 'dengeli' | 'yogun';

export type DensityLevel =
  | 'rest'
  | 'rest_load'
  | 'empty'
  | 'relaxed'
  | 'balanced'
  | 'busy'
  | 'very_busy'
  | 'exceeded';

export interface DensityEvaluation {
  utilizationPct: number | null;
  densityLevel: DensityLevel;
  densityLabel: string;
  feedbackText: string;
  remainingFreeMinutes: number;
  thresholds: DensityPercentThresholds;
}

export interface DayFreeTimeResolution {
  freeTimeMinutes: number;
  isOverride: boolean;
  isRestDay: boolean;
  overrideTag?: DailyFreeTimeTag;
  overrideNote?: string;
}

export interface DayLoadTestMeta {
  book: QuestionBankBook;
  unitName: string;
  test: QuestionBankTest;
}

export interface DayLoadSummary {
  dateISO: string;
  dayKey: DayOfWeekKey;
  activeTaskCount: number; // Total active items for the day (completed + pending, deduplicated)
  activeItemCount: number; // Alias of activeTaskCount (completedItemCount + pendingItemCount)
  completedItemCount: number; // Completed tasks + solved QB tests + independent study/reading/mock logs
  pendingItemCount: number; // Uncompleted planned items (plannerTaskCount + qbTestCount)
  plannerTaskCount: number; // Non-QB uncompleted planner tasks
  plannerMinutes: number; // Non-QB uncompleted planner tasks minutes (zero double-counting)
  untimedPlannerTaskCount: number; // Manual non-QB uncompleted tasks with no/0 estimatedMinutes
  qbTestCount: number; // Assigned Question Bank tests (pending: s === 'assigned' | 'in_progress')
  qbQuestionCount: number; // Pending QB test questions
  qbEstMinutes: number; // Pending QB test estimated minutes
  completedMinutes: number; // Actual (or fallback estimated) minutes completed on this day
  pendingMinutes: number; // Estimated minutes of uncompleted planned tasks on this day
  completedQuestions: number; // Questions completed on this day (tasks + solved QB + independent logs/mocks)
  pendingQuestions: number; // Questions in pending planned items on this day
  totalQuestions: number; // completedQuestions + pendingQuestions
  studyMinutes: number; // Pure study/work duration (completedMinutes + pendingMinutes, excluding breaks)
  breakMinutes: number; // Inter-task breaks: activeItemCount > 1 ? (activeItemCount - 1) * 10 : 0
  totalPlannedMinutes: number; // completedMinutes + pendingMinutes + breakMinutes
  totalMinutes: number; // Backward-compatible alias equal to totalPlannedMinutes
  completedPctOfFree: number; // Completed segment width (0–100) for two-segment progress bar
  pendingPctOfFree: number; // Pending segment width (0–100, completedPctOfFree + pendingPctOfFree <= 100)
  isRest: boolean; // Mola (Hafif Gün) flag — does not hide actual load
  capacityLevel: DayCapacityLevel;
  capacityLabel: 'Rahat' | 'Dengeli' | 'Yoğun';
  dailyTargetMinutes: number;
  thresholds: CapacityThresholds;
  // Dynamic free-time & percentage density fields (planning-only; NEVER added to actual study stats)
  freeTimeMinutes: number;
  remainingFreeMinutes: number;
  isOverride: boolean;
  overrideTag?: DailyFreeTimeTag;
  overrideNote?: string;
  utilizationPct: number | null;
  densityLevel: DensityLevel;
  densityLabel: string;
  feedbackText: string;
  densityThresholds: DensityPercentThresholds;
}

export function getEffectiveWeeklyFreeTimeTemplate(
  data?: Pick<AppData, 'weeklyFreeTimeTemplate'>
): WeeklyFreeTimeTemplate {
  const raw = data?.weeklyFreeTimeTemplate;
  const result = { ...DEFAULT_WEEKLY_FREE_TIME_TEMPLATE };
  if (!raw || typeof raw !== 'object') return result;
  for (const day of DAYS_OF_WEEK) {
    const val = raw[day];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 840) {
      result[day] = Math.round(val);
    }
  }
  return result;
}

export function validateDensityPercentThresholds(
  raw: Partial<DensityPercentThresholds>
): { ok: true; value: DensityPercentThresholds } | { ok: false; error: string } {
  const r = Number(raw.relaxedMaxPct);
  const b = Number(raw.balancedMaxPct);
  const y = Number(raw.busyMaxPct);
  if (!Number.isFinite(r) || !Number.isFinite(b) || !Number.isFinite(y)) {
    return { ok: false, error: 'Lütfen tüm yüzdesel eşikler için geçerli tam sayı girin.' };
  }
  const relaxedMaxPct = Math.round(r);
  const balancedMaxPct = Math.round(b);
  const busyMaxPct = Math.round(y);
  if (relaxedMaxPct <= 0) {
    return { ok: false, error: 'Rahat üst sınırı %0’dan büyük olmalıdır.' };
  }
  if (relaxedMaxPct >= balancedMaxPct) {
    return { ok: false, error: 'Rahat üst sınırı, Dengeli üst sınırından küçük olmalıdır.' };
  }
  if (balancedMaxPct >= busyMaxPct) {
    return { ok: false, error: 'Dengeli üst sınırı, Yoğun üst sınırından küçük olmalıdır.' };
  }
  if (busyMaxPct > 100) {
    return { ok: false, error: 'Yoğun üst sınırı en fazla %100 olabilir.' };
  }
  return { ok: true, value: { relaxedMaxPct, balancedMaxPct, busyMaxPct } };
}

export function getEffectiveDensityPercentThresholds(
  data?: Pick<AppData, 'densityPercentThresholds'>
): DensityPercentThresholds {
  const raw = data?.densityPercentThresholds;
  if (!raw) return { ...DEFAULT_DENSITY_PERCENT_THRESHOLDS };
  const check = validateDensityPercentThresholds(raw);
  return check.ok ? check.value : { ...DEFAULT_DENSITY_PERCENT_THRESHOLDS };
}

/**
 * Resolves effective daily free time (in minutes) for any YYYY-MM-DD date:
 * 1) Explicit `dailyFreeTimeOverrides[dateISO]` wins.
 * 2) Otherwise, if marked as Rest / Recovery Day -> 0 dk (`isRestDay = true`).
 * 3) Otherwise -> `weeklyFreeTimeTemplate[dayKey]`.
 */
export function resolveDayFreeTime(
  data: Pick<
    AppData,
    'weeklyFreeTimeTemplate' | 'dailyFreeTimeOverrides' | 'restDays' | 'weeklyRestDayKeys' | 'restDayExclusions'
  >,
  dateISO: string,
  dayKey?: DayOfWeekKey,
  currentWeekDateSet?: Set<string>
): DayFreeTimeResolution {
  const resolvedDayKey = dayKey || getDayOfWeekKey(dateISO);
  const override = data.dailyFreeTimeOverrides?.[dateISO];
  if (
    override &&
    typeof override.minutes === 'number' &&
    Number.isFinite(override.minutes) &&
    override.minutes >= 0
  ) {
    const mins = Math.min(840, Math.max(0, Math.round(override.minutes)));
    return {
      freeTimeMinutes: mins,
      isOverride: true,
      isRestDay: mins === 0 || override.tag === 'mola',
      ...(override.tag ? { overrideTag: override.tag } : {}),
      ...(override.note && override.note.trim() ? { overrideNote: override.note.trim() } : {}),
    };
  }

  const isRest = isDateMarkedRest(data, dateISO, resolvedDayKey, currentWeekDateSet);
  if (isRest) {
    return {
      freeTimeMinutes: 0,
      isOverride: false,
      isRestDay: true,
    };
  }

  const template = getEffectiveWeeklyFreeTimeTemplate(data);
  return {
    freeTimeMinutes: template[resolvedDayKey],
    isOverride: false,
    isRestDay: template[resolvedDayKey] === 0,
  };
}

export function formatDensityPct(utilizationPct: number | null): string {
  if (utilizationPct === null) return 'Mola';
  if (Number.isInteger(utilizationPct)) {
    return `%${formatTRNumber(utilizationPct, 0)}`;
  }
  return `%${formatTRNumber(utilizationPct, 1)}`;
}

/**
 * Single-source percentage density evaluator for any planned load against free time.
 */
export function evaluateDayDensity(
  totalPlannedMinutes: number,
  freeTimeMinutes: number,
  thresholdsInput?: DensityPercentThresholds
): DensityEvaluation {
  const thresholds = thresholdsInput
    ? validateDensityPercentThresholds(thresholdsInput).ok
      ? thresholdsInput
      : { ...DEFAULT_DENSITY_PERCENT_THRESHOLDS }
    : { ...DEFAULT_DENSITY_PERCENT_THRESHOLDS };

  const safePlanned = Math.max(0, Math.round(Number.isFinite(totalPlannedMinutes) ? totalPlannedMinutes : 0));
  const safeFree = Math.max(0, Math.round(Number.isFinite(freeTimeMinutes) ? freeTimeMinutes : 0));
  const remainingFreeMinutes = safeFree - safePlanned;

  if (safeFree === 0) {
    if (safePlanned === 0) {
      return {
        utilizationPct: 0,
        densityLevel: 'rest',
        densityLabel: 'Mola / Dinlenme',
        feedbackText: 'Bugün dinlenme günü olarak ayrılmış.',
        remainingFreeMinutes: 0,
        thresholds,
      };
    }
    return {
      utilizationPct: null,
      densityLevel: 'rest_load',
      densityLabel: 'Mola Gününde Yük',
      feedbackText: `0 dk serbest zaman (Mola) olan güne ${safePlanned} dk görev atanmış; başka güne veya havuza taşıyabilirsiniz.`,
      remainingFreeMinutes,
      thresholds,
    };
  }

  const rawPct = (safePlanned / safeFree) * 100;
  const utilizationPct =
    safePlanned === 0
      ? 0
      : rawPct < 1
        ? Math.max(0.1, Math.round(rawPct * 10) / 10)
        : Math.round(rawPct);

  if (safePlanned === 0) {
    return {
      utilizationPct: 0,
      densityLevel: 'empty',
      densityLabel: 'Boş',
      feedbackText: `Planlı görev yok · ${formatMinutesReadable(safeFree)} serbest zaman mevcut.`,
      remainingFreeMinutes: safeFree,
      thresholds,
    };
  }

  if (rawPct <= thresholds.relaxedMaxPct) {
    return {
      utilizationPct,
      densityLevel: 'relaxed',
      densityLabel: 'Rahat',
      feedbackText: `Hafif tempo · ${formatMinutesReadable(remainingFreeMinutes)} dinlenme/boş zaman kalıyor.`,
      remainingFreeMinutes,
      thresholds,
    };
  }

  if (rawPct <= thresholds.balancedMaxPct) {
    return {
      utilizationPct,
      densityLevel: 'balanced',
      densityLabel: 'Dengeli',
      feedbackText: `İdeal denge · ${formatMinutesReadable(remainingFreeMinutes)} serbest zaman kalıyor.`,
      remainingFreeMinutes,
      thresholds,
    };
  }

  if (rawPct <= thresholds.busyMaxPct) {
    return {
      utilizationPct,
      densityLevel: 'busy',
      densityLabel: 'Yoğun',
      feedbackText: `Sıkışık gün · Sadece ${formatMinutesReadable(remainingFreeMinutes)} boş zaman kalıyor; ek görev önerilmez.`,
      remainingFreeMinutes,
      thresholds,
    };
  }

  if (rawPct <= 100) {
    return {
      utilizationPct,
      densityLevel: 'very_busy',
      densityLabel: 'Çok Yoğun',
      feedbackText: 'Dinlenme payı kritik · Bir görevi başka güne veya havuza kaydırmayı düşünün.',
      remainingFreeMinutes,
      thresholds,
    };
  }

  const overflowMin = Math.max(1, safePlanned - safeFree);
  return {
    utilizationPct,
    densityLevel: 'exceeded',
    densityLabel: 'Serbest Zaman Aşıldı',
    feedbackText: `Tanımlanan serbest zaman ${overflowMin} dk aşıldı · Görev azaltın veya serbest zamanı artırın.`,
    remainingFreeMinutes,
    thresholds,
  };
}

export function isDarkThemeId(theme?: ThemeId): boolean {
  if (theme === 'deep-space' || theme === 'cyber-night') return true;
  if (theme === 'custom' && typeof document !== 'undefined') {
    return document.documentElement.getAttribute('data-theme-mode') === 'dark';
  }
  return false;
}

export function getDensityVisualStyle(
  level: DensityLevel,
  theme?: ThemeId
): { bg: string; text: string; border: string; bar: string } {
  const dark = isDarkThemeId(theme);
  switch (level) {
    case 'empty':
      return {
        bg: 'var(--bg-surface-muted)',
        text: 'var(--text-secondary)',
        border: 'var(--border-subtle)',
        bar: 'var(--border-strong)',
      };
    case 'rest':
      return {
        bg: 'var(--info-soft)',
        text: 'var(--info)',
        border: 'var(--info)',
        bar: 'var(--info)',
      };
    case 'relaxed':
      return {
        bg: 'var(--success-soft)',
        text: 'var(--success)',
        border: 'var(--success)',
        bar: 'var(--success)',
      };
    case 'balanced':
      return {
        bg: 'var(--accent-soft)',
        text: 'var(--accent-text)',
        border: 'var(--accent)',
        bar: 'var(--accent)',
      };
    case 'busy':
      return {
        bg: 'var(--warning-soft)',
        text: 'var(--warning)',
        border: 'var(--warning)',
        bar: 'var(--warning)',
      };
    case 'very_busy':
      return {
        bg: dark ? 'rgba(249, 115, 22, 0.18)' : '#fff7ed',
        text: dark ? '#fdba74' : '#c2410c',
        border: dark ? '#fb923c' : '#ea580c',
        bar: dark ? '#fb923c' : '#ea580c',
      };
    case 'exceeded':
    case 'rest_load':
      return {
        bg: dark ? 'rgba(244, 63, 94, 0.2)' : '#fff1f2',
        text: dark ? '#fda4af' : '#be123c',
        border: dark ? '#fb7185' : '#e11d48',
        bar: dark ? '#fb7185' : '#e11d48',
      };
  }
}

export function setDailyFreeTimeOverrideInAppData(
  prev: AppData,
  dateISO: string,
  payload: { minutes: number; tag?: DailyFreeTimeTag; note?: string }
): AppData {
  const safeMinutes = Math.min(840, Math.max(0, Math.round(Number(payload.minutes) || 0)));
  const cleanNote = (payload.note || '').trim().slice(0, 100);
  const tag = payload.tag;

  const dayKey = getDayOfWeekKey(dateISO);
  const template = getEffectiveWeeklyFreeTimeTemplate(prev);
  const isRest = isDateMarkedRest(prev, dateISO, dayKey);
  const baselineMinutes = isRest ? 0 : template[dayKey];

  const existing = { ...(prev.dailyFreeTimeOverrides || {}) };
  // Keep Firestore doc compact: if identical to baseline with no tag & no note, remove override key
  if (safeMinutes === baselineMinutes && !tag && !cleanNote) {
    delete existing[dateISO];
    return {
      ...prev,
      dailyFreeTimeOverrides: existing,
    };
  }

  const entry: DailyFreeTimeOverride = {
    minutes: safeMinutes,
    ...(tag ? { tag } : {}),
    ...(cleanNote ? { note: cleanNote } : {}),
    updatedAt: new Date().toISOString(),
  };
  existing[dateISO] = entry;
  return {
    ...prev,
    dailyFreeTimeOverrides: existing,
  };
}

export function clearDailyFreeTimeOverrideInAppData(
  prev: AppData,
  dateISO: string
): AppData {
  const existing = { ...(prev.dailyFreeTimeOverrides || {}) };
  delete existing[dateISO];
  return {
    ...prev,
    dailyFreeTimeOverrides: existing,
  };
}

export function applyWeekFreeTimeOverrideInAppData(
  prev: AppData,
  weekDateISOs: string[],
  payload: { minutes: number; tag?: DailyFreeTimeTag; note?: string }
): AppData {
  let next = prev;
  for (const dateISO of weekDateISOs) {
    next = setDailyFreeTimeOverrideInAppData(next, dateISO, payload);
  }
  return next;
}

export interface WeekDensitySummary {
  totalPlannedMinutes: number;
  totalStudyMinutes: number;
  totalBreakMinutes: number;
  totalFreeMinutes: number;
  remainingFreeMinutes: number;
  utilizationPct: number | null;
  densityLevel: DensityLevel;
  densityLabel: string;
  busiestDay: DayLoadSummary | null;
  lightestDay: DayLoadSummary | null;
}

export function computeWeekDensitySummary(
  loads: DayLoadSummary[],
  thresholds: DensityPercentThresholds
): WeekDensitySummary {
  let totalPlannedMinutes = 0;
  let totalStudyMinutes = 0;
  let totalBreakMinutes = 0;
  let totalFreeMinutes = 0;

  let busiestDay: DayLoadSummary | null = null;
  let lightestDay: DayLoadSummary | null = null;

  for (const l of loads) {
    totalPlannedMinutes += l.totalPlannedMinutes;
    totalStudyMinutes += l.studyMinutes;
    totalBreakMinutes += l.breakMinutes;
    totalFreeMinutes += l.freeTimeMinutes;

    if (l.totalPlannedMinutes > 0) {
      if (!busiestDay) {
        busiestDay = l;
      } else {
        const curScore = l.utilizationPct === null ? 9999 : l.utilizationPct;
        const bestScore = busiestDay.utilizationPct === null ? 9999 : busiestDay.utilizationPct;
        if (
          curScore > bestScore ||
          (curScore === bestScore && l.totalPlannedMinutes > busiestDay.totalPlannedMinutes)
        ) {
          busiestDay = l;
        }
      }
    }

    if (l.freeTimeMinutes > 0) {
      if (
        !lightestDay ||
        l.remainingFreeMinutes > lightestDay.remainingFreeMinutes
      ) {
        lightestDay = l;
      }
    }
  }

  const evalRes = evaluateDayDensity(totalPlannedMinutes, totalFreeMinutes, thresholds);
  return {
    totalPlannedMinutes: Math.round(totalPlannedMinutes),
    totalStudyMinutes: Math.round(totalStudyMinutes),
    totalBreakMinutes: Math.round(totalBreakMinutes),
    totalFreeMinutes: Math.round(totalFreeMinutes),
    remainingFreeMinutes: evalRes.remainingFreeMinutes,
    utilizationPct: evalRes.utilizationPct,
    densityLevel: evalRes.densityLevel,
    densityLabel: evalRes.densityLabel,
    busiestDay,
    lightestDay,
  };
}

/**
 * Resolves the weekly study minutes goal consistently (default 480 dk, min 180 dk).
 */
export function getWeeklyGoalMinutes(
  settings?: Pick<AppSettings, 'weeklyGoals'>
): number {
  const raw = Number(settings?.weeklyGoals?.totalMinutes);
  const valid = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_WEEKLY_MINUTES_GOAL;
  return Math.max(MIN_WEEKLY_MINUTES_GOAL, Math.round(valid));
}

/**
 * Single-source daily reference target: ALWAYS divides weekly goal by 7 (no weekday/weekend split).
 * Default: 480 / 7 -> 69 dk (min floor 30 dk).
 */
export function getDailyTargetMinutes(
  settings?: Pick<AppSettings, 'weeklyGoals'>
): number {
  const weeklyGoalMin = getWeeklyGoalMinutes(settings);
  return Math.max(30, Math.round(weeklyGoalMin / 7));
}

/**
 * Validates and returns effective daily capacity thresholds (defaults: rahatMaxMin = 50, dengeliMaxMin = 80).
 */
export function getEffectiveCapacityThresholds(
  settings?: Pick<AppSettings, 'capacityThresholds'>
): CapacityThresholds {
  const raw = settings?.capacityThresholds;
  if (
    raw &&
    typeof raw.rahatMaxMin === 'number' &&
    typeof raw.dengeliMaxMin === 'number' &&
    Number.isFinite(raw.rahatMaxMin) &&
    Number.isFinite(raw.dengeliMaxMin)
  ) {
    const rahatMaxMin = Math.round(raw.rahatMaxMin);
    const dengeliMaxMin = Math.round(raw.dengeliMaxMin);
    if (rahatMaxMin >= 10 && rahatMaxMin < dengeliMaxMin) {
      return { rahatMaxMin, dengeliMaxMin };
    }
  }
  return { ...DEFAULT_CAPACITY_THRESHOLDS };
}

/**
 * Suggests capacity thresholds directly from dailyTargetMin (÷7):
 * rahatMaxMin = round(dailyTargetMin * 0.75), dengeliMaxMin = round(dailyTargetMin * 1.15).
 */
export function getSuggestedCapacityThresholds(
  dailyTargetMin: number
): CapacityThresholds {
  const safeDaily = Math.max(30, Math.round(dailyTargetMin || 69));
  const rahatMaxMin = Math.max(10, Math.round(safeDaily * 0.75));
  const dengeliMaxMin = Math.max(rahatMaxMin + 1, Math.round(safeDaily * 1.15));
  return { rahatMaxMin, dengeliMaxMin };
}

/**
 * Single-source classification for daily load minutes:
 * 0 <= totalMin <= rahatMaxMin -> 'rahat' ('Rahat')
 * rahatMaxMin < totalMin <= dengeliMaxMin -> 'dengeli' ('Dengeli')
 * totalMin > dengeliMaxMin -> 'yogun' ('Yoğun')
 */
export function getDayCapacityLevel(
  totalMinutes: number,
  settings?: Pick<AppSettings, 'capacityThresholds'>
): {
  level: DayCapacityLevel;
  label: 'Rahat' | 'Dengeli' | 'Yoğun';
  thresholds: CapacityThresholds;
} {
  const thresholds = getEffectiveCapacityThresholds(settings);
  const safeMin = Math.max(0, Number.isFinite(totalMinutes) ? totalMinutes : 0);
  if (safeMin <= thresholds.rahatMaxMin) {
    return { level: 'rahat', label: 'Rahat', thresholds };
  }
  if (safeMin <= thresholds.dengeliMaxMin) {
    return { level: 'dengeli', label: 'Dengeli', thresholds };
  }
  return { level: 'yogun', label: 'Yoğun', thresholds };
}

function resolveMockExamDurationMinutes(exam: MockExam): number {
  if (typeof exam.durationMinutes === 'number' && Number.isFinite(exam.durationMinutes) && exam.durationMinutes > 0) {
    return Math.round(exam.durationMinutes);
  }
  if (
    typeof exam.totalDurationMinutes === 'number' &&
    Number.isFinite(exam.totalDurationMinutes) &&
    exam.totalDurationMinutes > 0
  ) {
    return Math.round(exam.totalDurationMinutes);
  }
  const sessionSum =
    (typeof exam.verbalDurationMinutes === 'number' && exam.verbalDurationMinutes > 0
      ? exam.verbalDurationMinutes
      : 0) +
    (typeof exam.numericalDurationMinutes === 'number' && exam.numericalDurationMinutes > 0
      ? exam.numericalDurationMinutes
      : 0);
  if (sessionSum > 0) return Math.round(sessionSum);

  const branchSum = (exam.branches || []).reduce(
    (sum, b) =>
      sum +
      (typeof b.durationMinutes === 'number' && Number.isFinite(b.durationMinutes) && b.durationMinutes > 0
        ? b.durationMinutes
        : 0),
    0
  );
  return branchSum > 0 ? Math.round(branchSum) : 0;
}

/**
 * Single-source daily load summary used by Target Day Picker, Weekly/Daily/Monthly Planner,
 * Dashboard, Smart Reschedule, and AI Planner.
 * - Counts BOTH pending planned tasks AND completed tasks/tests/independent studies on `dateISO`
 *   so completing work never drops a day back to 0 dk / %0 Boş.
 * - Strictly deduplicates across `plannerTasks`, `questionBankProgress` (`sourceTestId`),
 *   `studyLogs` (`sourceTaskId` / `sourceTestId`), `readingLogs`, and `mockExams` (`linkedExamId`).
 * - Excludes `'solved_legacy'` ("Önceden Çözüldü") bulk marks completely.
 * - Never double-counts tasks assigned to Day A and completed on Day B (counted ONLY on Day B).
 */
export function getDayLoadSummary(
  data: AppData,
  dateISO: string,
  options?: {
    currentWeekDateSet?: Set<string>;
    testLookup?: Map<string, DayLoadTestMeta>;
    archivedSet?: Set<string>;
    excludeTestId?: string;
    todayISO?: string;
  }
): DayLoadSummary {
  const targetISO = toIstanbulDateKey(dateISO) || dateISO;
  const todayISO = toIstanbulDateKey(options?.todayISO) || getTodayISO();
  const currentWeekDateSet =
    options?.currentWeekDateSet ||
    new Set(getCurrentWeekDays(todayISO).map((d) => d.dateISO));
  const archivedSet = options?.archivedSet || new Set(data.archivedBookIds || []);
  const testLookup = options?.testLookup;
  const excludeTestId = options?.excludeTestId;

  const dayKey = getDayOfWeekKey(targetISO);
  const progressMap = data.questionBankProgress || {};

  // Fast lookups for linked studyLogs & mockExams (zero double-counting)
  const studyLogs = data.studyLogs || [];
  const studyLogByTaskIdOnDay = new Map<string, StudyLog>();
  const studyLogByTestIdOnDay = new Map<string, StudyLog>();
  const studyLogByTaskIdAny = new Map<string, StudyLog>();
  const studyLogByTestIdAny = new Map<string, StudyLog>();

  for (const log of studyLogs) {
    const logDateKey = toIstanbulDateKey(log.date);
    if (log.sourceTaskId) {
      if (!studyLogByTaskIdAny.has(log.sourceTaskId)) {
        studyLogByTaskIdAny.set(log.sourceTaskId, log);
      }
      if (logDateKey === targetISO) {
        studyLogByTaskIdOnDay.set(log.sourceTaskId, log);
      }
    }
    if (log.sourceTestId) {
      if (!studyLogByTestIdAny.has(log.sourceTestId)) {
        studyLogByTestIdAny.set(log.sourceTestId, log);
      }
      if (logDateKey === targetISO) {
        studyLogByTestIdOnDay.set(log.sourceTestId, log);
      }
    }
  }

  const mockExamById = new Map<string, MockExam>();
  for (const exam of data.mockExams || []) {
    mockExamById.set(exam.id, exam);
  }

  // Deduplication sets for targetISO
  const countedTaskIds = new Set<string>();
  const countedSourceTestIds = new Set<string>();
  const countedMockExamIds = new Set<string>();

  // ---------------------------------------------------------------------------
  // A) PENDING PLANNED ITEMS (uncompleted tests & tasks assigned to targetISO)
  // ---------------------------------------------------------------------------
  let qbTestCount = 0;
  let qbQuestionCount = 0;
  let qbEstMinutes = 0;
  let plannerTaskCount = 0;
  let plannerMinutes = 0;
  let untimedPlannerTaskCount = 0;
  let pendingQuestions = 0;

  // A1) Assigned / in-progress Question Bank tests for targetISO
  for (const [testId, entry] of Object.entries(progressMap)) {
    if (testId === excludeTestId) continue;
    if (entry.s !== 'assigned' && entry.s !== 'in_progress') continue;
    if (toIstanbulDateKey(entry.at) !== targetISO) continue;

    const meta = testLookup?.get(testId);
    if (meta) {
      if (archivedSet.has(meta.book.id)) continue;
      countedSourceTestIds.add(testId);
      qbTestCount += 1;
      qbQuestionCount += meta.test.questionCount;
      pendingQuestions += meta.test.questionCount;
      const pace = getSubjectTargetPace(meta.book.lesson, data.settings.paceTargets);
      qbEstMinutes += Math.max(0, meta.test.questionCount * pace);
    } else {
      // Fallback if catalog hasn't loaded this book yet: read linked uncompleted planner task once
      const linkedTask = data.plannerTasks.find(
        (t) => t.sourceTestId === testId && !t.completed
      );
      if (linkedTask) {
        countedSourceTestIds.add(testId);
        countedTaskIds.add(linkedTask.id);
        qbTestCount += 1;
        const q = linkedTask.targetQuestions || 0;
        qbQuestionCount += q;
        pendingQuestions += q;
        const pace = getSubjectTargetPace(linkedTask.subject, data.settings.paceTargets);
        qbEstMinutes +=
          typeof linkedTask.estimatedMinutes === 'number' && linkedTask.estimatedMinutes > 0
            ? linkedTask.estimatedMinutes
            : Math.max(0, q * pace);
      }
    }
  }

  // A2) Uncompleted non-pool planner tasks for targetISO (strictly skipping counted sourceTestIds)
  for (const task of data.plannerTasks) {
    if (task.completed) continue;
    if (task.day === 'pool') continue;
    if (task.sourceTestId && task.sourceTestId === excludeTestId) continue;
    if (countedTaskIds.has(task.id)) continue;
    if (task.sourceTestId && countedSourceTestIds.has(task.sourceTestId)) {
      countedTaskIds.add(task.id);
      continue; // CRITICAL: never double-count linked QB task
    }

    const resolvedDate = toIstanbulDateKey(resolvePlannerTaskDateISO(task, todayISO));
    if (resolvedDate !== targetISO) continue;

    countedTaskIds.add(task.id);
    if (task.sourceTestId) countedSourceTestIds.add(task.sourceTestId);
    if (task.linkedExamId) countedMockExamIds.add(task.linkedExamId);

    plannerTaskCount += 1;
    const q = Math.max(0, Number(task.targetQuestions) || 0);
    pendingQuestions += q;
    const mins = Math.max(0, Number(task.estimatedMinutes) || 0);
    if (mins > 0) {
      plannerMinutes += mins;
    } else if (q > 0 && task.sourceTestId) {
      const pace = getSubjectTargetPace(task.subject, data.settings.paceTargets);
      plannerMinutes += Math.max(0, q * pace);
    } else if (!task.sourceTestId) {
      // Manual non-QB task without estimatedMinutes: do NOT invent minutes; flag for visibility
      untimedPlannerTaskCount += 1;
    }
  }

  const pendingItemCount = plannerTaskCount + qbTestCount;
  const pendingMinutes = plannerMinutes + qbEstMinutes;

  // ---------------------------------------------------------------------------
  // B) COMPLETED ITEMS ON targetISO (tasks + solved QB tests, zero double-count)
  // ---------------------------------------------------------------------------
  let completedMinutes = 0;
  let completedQuestions = 0;
  let completedItemCount = 0;

  // B1) Completed planner tasks (including tasks taken from pool or assigned to another day and completed on targetISO)
  for (const task of data.plannerTasks) {
    if (!task.completed) continue;
    if (task.sourceTestId && task.sourceTestId === excludeTestId) continue;
    if (countedTaskIds.has(task.id)) continue;

    const completedDateKey = toIstanbulDateKey(task.completedAt);
    let matchesTargetDay = false;
    if (completedDateKey) {
      // If completedAt exists, count ONLY on the actual completion day (never twice on original assigned day)
      matchesTargetDay = completedDateKey === targetISO;
    } else if (task.day !== 'pool') {
      // Legacy completed task without completedAt -> fall back to its assigned/scheduled date
      const fallbackDate = toIstanbulDateKey(resolvePlannerTaskDateISO(task, todayISO));
      matchesTargetDay = fallbackDate === targetISO;
    }

    if (!matchesTargetDay) continue;

    // Exclude if linked to a solved_legacy test
    if (task.sourceTestId) {
      const linkedEntry = progressMap[task.sourceTestId];
      if (linkedEntry?.s === 'solved_legacy') continue;
    }

    countedTaskIds.add(task.id);
    if (task.sourceTestId) countedSourceTestIds.add(task.sourceTestId);
    if (task.linkedExamId) countedMockExamIds.add(task.linkedExamId);

    const linkedLog =
      studyLogByTaskIdOnDay.get(task.id) ||
      (task.sourceTestId ? studyLogByTestIdOnDay.get(task.sourceTestId) : undefined) ||
      studyLogByTaskIdAny.get(task.id) ||
      (task.sourceTestId ? studyLogByTestIdAny.get(task.sourceTestId) : undefined);
    const linkedQbEntry = task.sourceTestId ? progressMap[task.sourceTestId] : undefined;
    const linkedQbMeta = task.sourceTestId ? testLookup?.get(task.sourceTestId) : undefined;
    const linkedMock = task.linkedExamId ? mockExamById.get(task.linkedExamId) : undefined;

    // Resolve actual completed duration first, then fallback to estimatedMinutes / questionCount * pace
    let dur = 0;
    if (typeof task.completedDurationMinutes === 'number' && task.completedDurationMinutes > 0) {
      dur = task.completedDurationMinutes;
    } else if (linkedLog && Number(linkedLog.durationMinutes) > 0) {
      dur = Number(linkedLog.durationMinutes);
    } else if (linkedQbEntry && typeof linkedQbEntry.dur === 'number' && linkedQbEntry.dur > 0) {
      dur = linkedQbEntry.dur;
    } else if (linkedMock && resolveMockExamDurationMinutes(linkedMock) > 0) {
      dur = resolveMockExamDurationMinutes(linkedMock);
    } else if (typeof task.estimatedMinutes === 'number' && task.estimatedMinutes > 0) {
      dur = task.estimatedMinutes;
    } else {
      const estQ =
        linkedQbMeta?.test.questionCount ||
        (typeof task.targetQuestions === 'number' ? task.targetQuestions : 0);
      if (estQ > 0) {
        const pace = getSubjectTargetPace(
          linkedQbMeta?.book.lesson || task.subject,
          data.settings.paceTargets
        );
        dur = Math.max(0, estQ * pace);
      }
    }

    // Resolve completed question count
    const recordedScoreQ =
      (typeof task.completedCorrect === 'number' ? Math.max(0, task.completedCorrect) : 0) +
      (typeof task.completedWrong === 'number' ? Math.max(0, task.completedWrong) : 0) +
      (typeof task.completedBlank === 'number' ? Math.max(0, task.completedBlank) : 0);
    const qbScoreQ = linkedQbEntry
      ? (typeof linkedQbEntry.c === 'number' ? Math.max(0, linkedQbEntry.c) : 0) +
        (typeof linkedQbEntry.w === 'number' ? Math.max(0, linkedQbEntry.w) : 0) +
        (typeof linkedQbEntry.b === 'number' ? Math.max(0, linkedQbEntry.b) : 0)
      : 0;
    const mockQ = linkedMock ? calculateMockSummary(linkedMock).totalQuestions : 0;

    const resolvedQ =
      recordedScoreQ > 0
        ? recordedScoreQ
        : linkedLog && Number(linkedLog.totalQuestions) > 0
          ? Number(linkedLog.totalQuestions)
          : mockQ > 0
            ? mockQ
            : linkedQbMeta?.test.questionCount ||
              (qbScoreQ > 0 ? qbScoreQ : Math.max(0, Number(task.targetQuestions) || 0));

    completedMinutes += Math.max(0, dur);
    completedQuestions += Math.max(0, resolvedQ);
    completedItemCount += 1;
  }

  // B2) Question Bank tests solved on targetISO WITHOUT an already-counted linked planner task
  // Strictly excludes 'solved_legacy' ("Önceden Çözüldü") bulk marks!
  for (const [testId, entry] of Object.entries(progressMap)) {
    if (testId === excludeTestId) continue;
    if (countedSourceTestIds.has(testId)) continue;
    if (entry.s !== 'solved' && entry.s !== 'review_needed') continue;
    if (toIstanbulDateKey(entry.cd) !== targetISO) continue;

    const meta = testLookup?.get(testId);
    if (meta && archivedSet.has(meta.book.id)) continue;

    countedSourceTestIds.add(testId);

    const linkedLog = studyLogByTestIdOnDay.get(testId) || studyLogByTestIdAny.get(testId);
    const entryScoreQ =
      (typeof entry.c === 'number' ? Math.max(0, entry.c) : 0) +
      (typeof entry.w === 'number' ? Math.max(0, entry.w) : 0) +
      (typeof entry.b === 'number' ? Math.max(0, entry.b) : 0);
    const q =
      meta?.test.questionCount ||
      (linkedLog && Number(linkedLog.totalQuestions) > 0 ? Number(linkedLog.totalQuestions) : entryScoreQ);

    let dur = 0;
    if (typeof entry.dur === 'number' && entry.dur > 0) {
      dur = entry.dur;
    } else if (linkedLog && Number(linkedLog.durationMinutes) > 0) {
      dur = Number(linkedLog.durationMinutes);
    } else if (q > 0) {
      const lesson = meta?.book.lesson || linkedLog?.subject || 'Diğer';
      const pace = getSubjectTargetPace(lesson, data.settings.paceTargets);
      dur = Math.max(0, q * pace);
    }

    completedMinutes += Math.max(0, dur);
    completedQuestions += Math.max(0, q);
    completedItemCount += 1;
  }

  // ---------------------------------------------------------------------------
  // C) INDEPENDENT / OFF-PLAN STUDIES ON targetISO (zero double-counting!)
  // ---------------------------------------------------------------------------
  // C1) Independent studyLogs (skip any already linked to counted tasks/tests)
  for (const log of studyLogs) {
    if (toIstanbulDateKey(log.date) !== targetISO) continue;
    if (log.sourceTaskId && countedTaskIds.has(log.sourceTaskId)) continue;
    if (log.sourceTestId && countedSourceTestIds.has(log.sourceTestId)) continue;
    if (log.sourceTestId && log.sourceTestId === excludeTestId) continue;

    const dur = Math.max(0, Number(log.durationMinutes) || 0);
    const q = Math.max(0, Number(log.totalQuestions) || 0);
    if (dur <= 0 && q <= 0) continue;

    if (log.sourceTaskId) countedTaskIds.add(log.sourceTaskId);
    if (log.sourceTestId) countedSourceTestIds.add(log.sourceTestId);

    completedMinutes += dur;
    completedQuestions += q;
    completedItemCount += 1;
  }

  // C2) Independent readingLogs on targetISO
  for (const rlog of data.readingLogs || []) {
    if (toIstanbulDateKey(rlog.date) !== targetISO) continue;
    const dur = Math.max(0, Number(rlog.durationMinutes) || 0);
    if (dur <= 0) continue;
    completedMinutes += dur;
    completedItemCount += 1;
  }

  // C3) Independent mockExams on targetISO (skip any already linked to a counted planner task)
  for (const exam of data.mockExams || []) {
    if (toIstanbulDateKey(exam.date) !== targetISO) continue;
    if (countedMockExamIds.has(exam.id)) continue;

    const dur = resolveMockExamDurationMinutes(exam);
    const mockSummary = calculateMockSummary(exam);
    if (dur <= 0 && mockSummary.totalQuestions <= 0) continue;

    countedMockExamIds.add(exam.id);
    completedMinutes += dur;
    completedQuestions += Math.max(0, mockSummary.totalQuestions);
    completedItemCount += 1;
  }

  // ---------------------------------------------------------------------------
  // D) TOTALS, 10-MIN INTER-TASK BREAKS, DENSITY & TWO-SEGMENT BAR SHARES
  // ---------------------------------------------------------------------------
  const activeItemCount = completedItemCount + pendingItemCount;
  const activeTaskCount = activeItemCount;
  const studyMinutes = completedMinutes + pendingMinutes;
  const breakMinutes = computeInterTaskBreakMinutes(activeItemCount);
  const totalPlannedMinutes = studyMinutes + breakMinutes;
  const totalMinutes = totalPlannedMinutes;
  const totalQuestions = completedQuestions + pendingQuestions;

  const dailyTargetMinutes = getDailyTargetMinutes(data.settings);
  const { level: capacityLevel, label: capacityLabel, thresholds } = getDayCapacityLevel(
    totalPlannedMinutes,
    data.settings
  );

  // Dynamic daily free-time & percentage density evaluation (planning-only)
  const freeTimeInfo = resolveDayFreeTime(data, targetISO, dayKey, currentWeekDateSet);
  const densityThresholds = getEffectiveDensityPercentThresholds(data);
  const densityEval = evaluateDayDensity(
    totalPlannedMinutes,
    freeTimeInfo.freeTimeMinutes,
    densityThresholds
  );

  // Two-segment progress bar widths (completed in green + pending in accent/warning, <= 100%)
  let completedPctOfFree = 0;
  let pendingPctOfFree = 0;
  const totalBarPct =
    freeTimeInfo.freeTimeMinutes === 0
      ? totalPlannedMinutes > 0
        ? 100
        : 0
      : Math.min(
          100,
          Math.max(
            0,
            Math.round((totalPlannedMinutes / freeTimeInfo.freeTimeMinutes) * 100)
          )
        );

  if (totalBarPct > 0) {
    if (pendingMinutes <= 0 && completedMinutes > 0) {
      completedPctOfFree = totalBarPct;
      pendingPctOfFree = 0;
    } else if (completedMinutes <= 0 && pendingMinutes > 0) {
      completedPctOfFree = 0;
      pendingPctOfFree = totalBarPct;
    } else if (studyMinutes > 0) {
      const share = Math.round((completedMinutes / studyMinutes) * totalBarPct);
      completedPctOfFree = Math.min(totalBarPct, Math.max(1, share));
      pendingPctOfFree = Math.max(0, totalBarPct - completedPctOfFree);
    } else {
      pendingPctOfFree = totalBarPct;
    }
  }

  return {
    dateISO: targetISO,
    dayKey,
    activeTaskCount,
    activeItemCount,
    completedItemCount,
    pendingItemCount,
    plannerTaskCount,
    plannerMinutes,
    untimedPlannerTaskCount,
    qbTestCount,
    qbQuestionCount,
    qbEstMinutes,
    completedMinutes,
    pendingMinutes,
    completedQuestions,
    pendingQuestions,
    totalQuestions,
    studyMinutes,
    breakMinutes,
    totalPlannedMinutes,
    totalMinutes,
    completedPctOfFree,
    pendingPctOfFree,
    isRest: freeTimeInfo.isRestDay,
    capacityLevel,
    capacityLabel,
    dailyTargetMinutes,
    thresholds,
    freeTimeMinutes: freeTimeInfo.freeTimeMinutes,
    remainingFreeMinutes: densityEval.remainingFreeMinutes,
    isOverride: freeTimeInfo.isOverride,
    ...(freeTimeInfo.overrideTag ? { overrideTag: freeTimeInfo.overrideTag } : {}),
    ...(freeTimeInfo.overrideNote ? { overrideNote: freeTimeInfo.overrideNote } : {}),
    utilizationPct: densityEval.utilizationPct,
    densityLevel: densityEval.densityLevel,
    densityLabel: densityEval.densityLabel,
    feedbackText: densityEval.feedbackText,
    densityThresholds,
  };
}

export interface TieredExamPriorityResult {
  level: TieredExamPriority;
  rank: 0 | 1 | 2 | 3; // 0=Normal, 1=Orta, 2=Yüksek, 3=Kritik
  daysLeft: number;
  prepPct: number;
  incompleteSteps: number;
  totalSteps: number;
  mockBranchAvgPct: number | null;
  reason: string;
  badgeStyle: { bg: string; text: string; border: string };
}

const TIERED_PRIORITY_STYLES: Record<
  TieredExamPriority,
  { bg: string; text: string; border: string }
> = {
  Kritik: {
    bg: 'rgba(220, 38, 38, 0.14)',
    text: '#dc2626',
    border: 'rgba(220, 38, 38, 0.34)',
  },
  Yüksek: {
    bg: 'rgba(234, 88, 12, 0.14)',
    text: '#ea580c',
    border: 'rgba(234, 88, 12, 0.32)',
  },
  Orta: {
    bg: 'rgba(37, 99, 235, 0.13)',
    text: '#2563eb',
    border: 'rgba(37, 99, 235, 0.28)',
  },
  Normal: {
    bg: 'rgba(100, 116, 139, 0.13)',
    text: '#64748b',
    border: 'rgba(100, 116, 139, 0.28)',
  },
};

function mapSubjectToMockBranch(subject: Subject): MockBranch | null {
  if (subject === 'Sosyal Bilgiler / İnkılap') return 'İnkılap / Sosyal';
  if (
    subject === 'Türkçe' ||
    subject === 'Matematik' ||
    subject === 'Fen Bilimleri' ||
    subject === 'Din Kültürü' ||
    subject === 'İngilizce'
  ) {
    return subject;
  }
  return null;
}

/**
 * Computes tiered written exam priority (Kritik / Yüksek / Orta / Normal)
 * using remaining days, incomplete preparation step ratio, and recent related mock branch performance.
 */
export function computeTieredExamPriority(
  exam: WrittenExam,
  mockExams: MockExam[] = [],
  todayISO = getTodayISO()
): TieredExamPriorityResult {
  const daysLeft = daysBetweenISO(todayISO, exam.date);
  const totalSteps = exam.steps.length;
  const completedSteps = exam.steps.filter((s) => s.completed).length;
  const incompleteSteps = totalSteps - completedSteps;
  const prepPct = getExamPrepProgress(exam);

  // 1) Base rank strictly from remaining days
  let rank: number;
  if (daysLeft <= 3) rank = 3; // Kritik
  else if (daysLeft <= 7) rank = 2; // Yüksek
  else if (daysLeft <= 14) rank = 1; // Orta
  else rank = 0; // Normal

  // 2) Related recent mock branch performance (last 3 mocks containing this branch)
  let mockBranchAvgPct: number | null = null;
  const mockBranch = mapSubjectToMockBranch(exam.subject);
  if (mockBranch && mockExams.length > 0) {
    const recentSorted = [...mockExams].sort((a, b) => b.date.localeCompare(a.date));
    const branchPcts: number[] = [];
    for (const m of recentSorted) {
      if (branchPcts.length >= 3) break;
      const b = m.branches.find((row) => row.branch === mockBranch);
      if (!b) continue;
      const qCount = getMockBranchQuestionCount(b);
      const entered = b.correct + b.wrong + b.blank;
      if (qCount === 0 && entered === 0) continue;
      const denom = qCount > 0 ? qCount : entered;
      const net = calculateBranchNet(b, m.applyThreeWrongPenalty ?? true);
      if (denom > 0) {
        branchPcts.push((net / denom) * 100);
      }
    }
    if (branchPcts.length > 0) {
      mockBranchAvgPct =
        Math.round((branchPcts.reduce((a, b) => a + b, 0) / branchPcts.length) * 10) / 10;
    }
  }

  const reasons: string[] = [];
  if (daysLeft <= 0) reasons.push('Bugün / geçti');
  else reasons.push(`${daysLeft} gün kaldı`);

  // 3) Escalate by at most 1 when prep is behind or related mock branch is weak within 14 days
  let escalated = false;
  if (daysLeft <= 10 && prepPct < 40 && (totalSteps === 0 || incompleteSteps > 0)) {
    rank = Math.min(3, rank + 1);
    escalated = true;
    reasons.push(totalSteps === 0 ? 'hazırlık adımı yok' : `hazırlık %${prepPct}`);
  } else if (totalSteps > 0) {
    reasons.push(`hazırlık %${prepPct}`);
  }

  if (!escalated && daysLeft <= 14 && mockBranchAvgPct !== null && mockBranchAvgPct < 60) {
    rank = Math.min(3, rank + 1);
    reasons.push(`son deneme ort. %${formatTRNumber(mockBranchAvgPct, 0)}`);
  }

  // Soften slight over-escalation if exam is > 3 days away and prep is almost complete (>= 85%)
  if (daysLeft >= 4 && totalSteps > 0 && prepPct >= 85 && rank > 1) {
    rank = Math.max(1, rank - 1);
  }

  const clampedRank = Math.max(0, Math.min(3, rank)) as 0 | 1 | 2 | 3;
  const levels: TieredExamPriority[] = ['Normal', 'Orta', 'Yüksek', 'Kritik'];
  const level = levels[clampedRank];

  return {
    level,
    rank: clampedRank,
    daysLeft,
    prepPct,
    incompleteSteps,
    totalSteps,
    mockBranchAvgPct,
    reason: reasons.join(' · '),
    badgeStyle: TIERED_PRIORITY_STYLES[level],
  };
}

/**
 * Shared backward-compatible comparator for displaying PlannerTasks within a day or pool.
 * Rule:
 *   1) Uncompleted (!completed) tasks always appear above completed tasks.
 *   2) Among uncompleted tasks, explicit numeric `sortOrder` ascending takes precedence.
 *   3) Legacy tasks without `sortOrder` fall back to original array order (preserving prior layout).
 */
export function comparePlannerTasksForDisplay(
  a: PlannerTask,
  b: PlannerTask,
  indexMap?: Map<string, number>
): number {
  const doneDiff = Number(a.completed) - Number(b.completed);
  if (doneDiff !== 0) return doneDiff;

  if (!a.completed && !b.completed) {
    const aHas = typeof a.sortOrder === 'number' && Number.isFinite(a.sortOrder);
    const bHas = typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder);
    if (aHas && bHas && a.sortOrder !== b.sortOrder) {
      return (a.sortOrder as number) - (b.sortOrder as number);
    }
    if (aHas !== bHas) {
      return aHas ? -1 : 1;
    }
  }

  if (indexMap) {
    const ia = indexMap.get(a.id) ?? 0;
    const ib = indexMap.get(b.id) ?? 0;
    if (ia !== ib) return ia - ib;
  }
  return 0;
}

export function moveIdInOrderedList(
  ids: string[],
  draggedId: string,
  targetId: string,
  position: 'before' | 'after'
): string[] {
  if (!draggedId || !targetId || draggedId === targetId) return ids;
  const fromIdx = ids.indexOf(draggedId);
  const targetIdx = ids.indexOf(targetId);
  if (fromIdx === -1 || targetIdx === -1) return ids;

  const without = ids.filter((id) => id !== draggedId);
  const nextTargetIdx = without.indexOf(targetId);
  if (nextTargetIdx === -1) return ids;

  const insertAt = position === 'before' ? nextTargetIdx : nextTargetIdx + 1;
  const next = [...without];
  next.splice(insertAt, 0, draggedId);
  return next;
}

export function stepIdInOrderedList(
  ids: string[],
  taskId: string,
  direction: 'up' | 'down'
): string[] {
  const idx = ids.indexOf(taskId);
  if (idx === -1) return ids;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= ids.length) return ids;
  const next = [...ids];
  const temp = next[idx];
  next[idx] = next[swapIdx];
  next[swapIdx] = temp;
  return next;
}

/**
 * Pure updater that assigns clean integer sortOrder (0, 1, 2, ...) to the specified
 * pending task IDs within a single day or pool. Completed tasks, other days,
 * sourceTestId, linkedExamId, and day load calculations remain completely untouched.
 */
export function reorderPendingTaskIdsInAppData(
  prev: AppData,
  orderedPendingTaskIds: string[]
): AppData {
  if (orderedPendingTaskIds.length === 0) return prev;
  const orderMap = new Map<string, number>();
  orderedPendingTaskIds.forEach((id, idx) => {
    orderMap.set(id, idx);
  });

  let changed = false;
  const nowIso = new Date().toISOString();
  const nextTasks = prev.plannerTasks.map((task) => {
    if (task.completed) return task;
    const nextOrder = orderMap.get(task.id);
    if (nextOrder === undefined) return task;
    if (task.sortOrder === nextOrder) return task;
    changed = true;
    return {
      ...task,
      sortOrder: nextOrder,
      updatedAt: nowIso,
    };
  });

  if (!changed) return prev;
  return {
    ...prev,
    plannerTasks: nextTasks,
  };
}




