import {
  AppData,
  DayOfWeekKey,
  ErrorRootCause,
  MockBranch,
  MockBranchResult,
  MockExam,
  Season,
  Subject,
  WrittenExam,
} from '../types';

export const SUBJECTS: Subject[] = [
  'Matematik',
  'Türkçe',
  'Fen Bilimleri',
  'Sosyal Bilgiler / İnkılap',
  'Din Kültürü',
  'İngilizce',
  'Paragraf/Mantık',
  'Diğer',
];

export const MOCK_BRANCHES: MockBranch[] = [
  'Türkçe',
  'Matematik',
  'Fen Bilimleri',
  'İnkılap / Sosyal',
  'Din Kültürü',
  'İngilizce',
];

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

export const DEFAULT_PACE_TARGETS: Record<Subject, number> = {
  Matematik: 2.0,
  'Fen Bilimleri': 1.5,
  Türkçe: 1.2,
  'Sosyal Bilgiler / İnkılap': 1.0,
  'Din Kültürü': 1.0,
  İngilizce: 1.0,
  'Paragraf/Mantık': 1.3,
  Diğer: 1.0,
};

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

export function formatDateISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayISO(): string {
  return formatDateISO(new Date());
}

export function addDaysISO(baseISO: string, offsetDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + offsetDays);
  return formatDateISO(dt);
}

export function daysBetweenISO(fromISO: string, toISO: string): number {
  const [fy, fm, fd] = fromISO.split('-').map(Number);
  const [ty, tm, td] = toISO.split('-').map(Number);
  const from = Date.UTC(fy, fm - 1, fd);
  const to = Date.UTC(ty, tm - 1, td);
  return Math.round((to - from) / (1000 * 60 * 60 * 24));
}

export function formatTurkishDate(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTurkishShortDate(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'short',
  });
}

export function getDayOfWeekKey(iso: string): DayOfWeekKey {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const jsDay = dt.getDay(); // 0=Sun, 1=Mon...
  const map: DayOfWeekKey[] = [
    'Pazar',
    'Pazartesi',
    'Salı',
    'Çarşamba',
    'Perşembe',
    'Cuma',
    'Cumartesi',
  ];
  return map[jsDay];
}

export function getDaysToLgs(lgsDateISO = '2028-06-11'): number {
  return Math.max(0, daysBetweenISO(getTodayISO(), lgsDateISO));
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
  const target = paceTargets[subject] ?? 1.2;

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

export function calculateBranchNet(branch: MockBranchResult): number {
  const net = branch.correct - branch.wrong / 3;
  return Math.round(net * 100) / 100;
}

export function calculateMockSummary(exam: MockExam) {
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalBlank = 0;
  let totalNet = 0;
  for (const b of exam.branches) {
    totalCorrect += b.correct;
    totalWrong += b.wrong;
    totalBlank += b.blank;
    totalNet += b.correct - b.wrong / 3;
  }
  const totalQuestions = totalCorrect + totalWrong + totalBlank;
  const avgPaceMinPerQ =
    totalQuestions > 0 && exam.totalDurationMinutes > 0
      ? Math.round((exam.totalDurationMinutes / totalQuestions) * 100) / 100
      : 0;
  return {
    totalCorrect,
    totalWrong,
    totalBlank,
    totalQuestions,
    totalNet: Math.round(totalNet * 100) / 100,
    avgPaceMinPerQ,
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
 * Returns the 7 days (Monday through Sunday) of the current calendar week containing todayISO.
 */
export function getCurrentWeekDays(todayISO = getTodayISO()): CurrentWeekDayInfo[] {
  const [y, m, d] = todayISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const jsDay = dt.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offsetFromMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const mondayISO = addDaysISO(todayISO, offsetFromMonday);

  return DAYS_OF_WEEK.map((dayKey, idx) => {
    const dateISO = addDaysISO(mondayISO, idx);
    return {
      dateISO,
      dayKey,
      shortLabel: DAY_SHORT_LABELS[dayKey],
      isToday: dateISO === todayISO,
    };
  });
}

/**
 * Checks if a specific day in the current week (or any date) is marked as a Rest / Recovery Day.
 */
export function isDateMarkedRest(
  data: Pick<AppData, 'restDays' | 'weeklyRestDayKeys'>,
  dateISO: string,
  dayKey?: DayOfWeekKey,
  currentWeekDateSet?: Set<string>
): boolean {
  if (data.restDays.includes(dateISO)) return true;
  if (dayKey && currentWeekDateSet?.has(dateISO) && data.weeklyRestDayKeys.includes(dayKey)) {
    return true;
  }
  return false;
}

/**
 * Bidirectionally toggles a Rest / Recovery Day across both `restDays` (ISO date)
 * and `weeklyRestDayKeys` (day-of-week key) so Dashboard and Weekly Planner stay 100% in sync.
 */
export function toggleRestDayInAppData(
  prev: AppData,
  dateISO: string,
  dayKey: DayOfWeekKey
): AppData {
  const currentlyRest =
    prev.restDays.includes(dateISO) || prev.weeklyRestDayKeys.includes(dayKey);

  const nextRestDays = currentlyRest
    ? prev.restDays.filter((d) => d !== dateISO)
    : Array.from(new Set([...prev.restDays, dateISO]));

  const nextWeeklyKeys = currentlyRest
    ? prev.weeklyRestDayKeys.filter((k) => k !== dayKey)
    : Array.from(new Set([...prev.weeklyRestDayKeys, dayKey]));

  return {
    ...prev,
    restDays: nextRestDays,
    weeklyRestDayKeys: nextWeeklyKeys,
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
    { minutes: number; questions: number; correct: number; wrong: number; topics: Set<string> }
  > = {};

  const errorCauseCounts: Record<string, number> = {};
  const lessonCounts: Record<string, number> = {};

  for (const log of recentStudies) {
    if (!subjectMap[log.subject]) {
      subjectMap[log.subject] = { minutes: 0, questions: 0, correct: 0, wrong: 0, topics: new Set() };
    }
    subjectMap[log.subject].minutes += log.durationMinutes;
    subjectMap[log.subject].questions += log.totalQuestions;
    subjectMap[log.subject].correct += log.correct;
    subjectMap[log.subject].wrong += log.wrong;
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
      stats.questions > 0 ? Math.round((stats.minutes / stats.questions) * 100) / 100 : null,
    targetMinPerQ: data.settings.paceTargets[subject as Subject] ?? 1.2,
    recentTopics: Array.from(stats.topics).slice(0, 5),
  }));

  const upcomingExams = data.writtenExams
    .filter((e) => e.actualGrade === null || e.actualGrade === undefined)
    .filter((e) => daysBetweenISO(todayISO, e.date) >= -1)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({
      id: e.id,
      subject: e.subject,
      examName: e.examName,
      date: e.date,
      daysRemaining: daysBetweenISO(todayISO, e.date),
      priority: e.priority,
      topics: e.topics,
      prepCompletionPct: getExamPrepProgress(e),
    }));

  const recentMocks = [...data.mockExams]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3)
    .map((m) => {
      const summary = calculateMockSummary(m);
      return {
        name: m.name,
        date: m.date,
        totalNet: summary.totalNet,
        avgPaceMinPerQ: summary.avgPaceMinPerQ,
        branches: m.branches.map((b) => ({
          branch: b.branch,
          net: calculateBranchNet(b),
          wrong: b.wrong,
          blank: b.blank,
          durationMinutes: b.durationMinutes,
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
