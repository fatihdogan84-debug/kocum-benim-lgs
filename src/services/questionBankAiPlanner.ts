import {
  AppData,
  QuestionBankBook,
  QuestionBankLevel,
  Subject,
} from '../types';
import {
  addDaysISO,
  DAY_SHORT_LABELS,
  DayCapacityLevel,
  DayLoadSummary,
  daysBetweenISO,
  DensityEvaluation,
  evaluateDayDensity,
  getCurrentWeekDays,
  getDayCapacityLevel,
  getDayLoadSummary,
  getEffectiveCapacityThresholds,
  getTodayISO,
} from '../utils/calculations';
import {
  estimateTestMinutesExact,
  QuestionBankTestMeta,
  syncAssignTestsInAppData,
} from './questionBankSync';

export type AiTargetIntensity = 'rahat' | 'dengeli';
export type AiRestDayPolicy = 'skip' | 'max1_light';
export type AiWindowMode = 'rolling7' | 'currentWeek' | 'custom';

export interface QuestionBankAiCandidate {
  testId: string;
  ders: Subject;
  kitap: string;
  unite: string;
  test: string;
  soruSayisi: number;
  estMin: number;
  durum: 'unsolved' | 'review_needed';
  seviye: QuestionBankLevel;
}

export interface QuestionBankAiDayPromptItem {
  date: string;
  gunAdi: string;
  isRestDay: boolean;
  currentMinutes: number;
  untimedTaskCount: number;
  currentLevel: 'Rahat' | 'Dengeli' | 'Yoğun';
  targetCeilingMin: number;
  // Strictly numerical planning capacity fields (NEVER personal notes)
  freeTimeMinutes: number;
  remainingFreeMinutes: number;
  utilizationPct: number | null;
}

export interface QuestionBankAiDraftItem {
  testId: string;
  date: string;
  reason: string;
  selected: boolean;
}

export interface QuestionBankAiDraft {
  createdAt: string;
  windowDates: string[];
  targetIntensity: AiTargetIntensity;
  restDayPolicy: AiRestDayPolicy;
  maxNewTestsPerDay: number;
  summary: string;
  warnings: string[];
  rejectedCount: number;
  items: QuestionBankAiDraftItem[];
}

export interface SimulatedDraftDayLoad {
  dateISO: string;
  dayKey: DayLoadSummary['dayKey'];
  shortLabel: string;
  isToday: boolean;
  beforeLoad: DayLoadSummary;
  addedTestCount: number;
  addedQuestions: number;
  addedMinutes: number;
  afterMinutes: number;
  afterLevel: DayCapacityLevel;
  afterLabel: 'Rahat' | 'Dengeli' | 'Yoğun';
  afterPctOfDailyTarget: number;
  afterDensity: DensityEvaluation;
  exceedsDengeli: boolean;
  hasRestDayAdditions: boolean;
}

const QB_AI_DRAFT_STORAGE_KEY = 'kocum_benim_qb_ai_draft_v1';
const MAX_AI_CANDIDATES = 30;

function truncateLabel(value: string, maxLen = 28): string {
  const cleaned = (value || '').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Returns the 7 consecutive ISO dates for the selected window (Europe/Istanbul).
 */
export function buildSevenDayWindowDates(
  mode: AiWindowMode,
  customStartDateISO?: string,
  todayISO = getTodayISO()
): string[] {
  if (mode === 'currentWeek') {
    return getCurrentWeekDays(todayISO).map((d) => d.dateISO);
  }
  const base =
    mode === 'custom' && customStartDateISO && /^\d{4}-\d{2}-\d{2}$/.test(customStartDateISO)
      ? customStartDateISO
      : todayISO;
  return Array.from({ length: 7 }, (_, idx) => addDaysISO(base, idx));
}

/**
 * Lists distinct subjects that have at least one non-archived unsolved/review_needed test.
 */
export function getAvailableCandidateSubjects(
  books: QuestionBankBook[],
  data: AppData,
  archivedSet: Set<string>
): Subject[] {
  const progressMap = data.questionBankProgress || {};
  const found = new Set<Subject>();

  for (const book of books) {
    if (archivedSet.has(book.id)) continue;
    for (const unit of book.units) {
      for (const test of unit.tests) {
        const status = progressMap[test.id]?.s || 'unsolved';
        if (status === 'unsolved' || status === 'review_needed') {
          found.add(book.lesson);
          break;
        }
      }
      if (found.has(book.lesson)) break;
    }
  }
  return Array.from(found);
}

/**
 * Builds a narrow, hallucination-safe candidate pool (max 30 tests):
 * - Non-archived books only
 * - ONLY status === 'unsolved' or 'review_needed' (excludes assigned, solved, solved_legacy, in_progress)
 * - Priority to 'review_needed' first, then round-robin across books in unit/test order
 *   so no single book fills all 30 slots.
 */
export function buildQuestionBankAiCandidates(params: {
  books: QuestionBankBook[];
  data: AppData;
  archivedSet: Set<string>;
  selectedSubjects: Subject[];
  gradeFilter: 7 | 8 | 'ALL';
  levelFilter: QuestionBankLevel | 'ALL';
  maxCandidates?: number;
}): {
  candidates: QuestionBankAiCandidate[];
  totalEligibleCount: number;
} {
  const {
    books,
    data,
    archivedSet,
    selectedSubjects,
    gradeFilter,
    levelFilter,
    maxCandidates = MAX_AI_CANDIDATES,
  } = params;

  const progressMap = data.questionBankProgress || {};
  const subjectSet = new Set<Subject>(selectedSubjects);

  const reviewQueuesByBook: QuestionBankAiCandidate[][] = [];
  const unsolvedQueuesByBook: QuestionBankAiCandidate[][] = [];
  let totalEligibleCount = 0;

  for (const book of books) {
    if (archivedSet.has(book.id)) continue;
    if (subjectSet.size > 0 && !subjectSet.has(book.lesson)) continue;
    if (gradeFilter !== 'ALL' && book.grade !== gradeFilter) continue;
    if (levelFilter !== 'ALL' && book.level !== levelFilter) continue;

    const bookReview: QuestionBankAiCandidate[] = [];
    const bookUnsolved: QuestionBankAiCandidate[] = [];

    for (const unit of book.units) {
      for (const test of unit.tests) {
        const status = progressMap[test.id]?.s || 'unsolved';
        if (status !== 'unsolved' && status !== 'review_needed') continue;

        const estMin =
          Math.round(
            estimateTestMinutesExact(
              book.lesson,
              test.questionCount,
              data.settings.paceTargets
            ) * 10
          ) / 10;

        const candidate: QuestionBankAiCandidate = {
          testId: test.id,
          ders: book.lesson,
          kitap: truncateLabel(book.name, 28),
          unite: truncateLabel(unit.name, 28),
          test: truncateLabel(test.name, 28),
          soruSayisi: test.questionCount,
          estMin,
          durum: status,
          seviye: book.level,
        };

        totalEligibleCount += 1;
        if (status === 'review_needed') {
          bookReview.push(candidate);
        } else {
          bookUnsolved.push(candidate);
        }
      }
    }

    if (bookReview.length > 0) reviewQueuesByBook.push(bookReview);
    if (bookUnsolved.length > 0) unsolvedQueuesByBook.push(bookUnsolved);
  }

  const picked: QuestionBankAiCandidate[] = [];
  const pickedIds = new Set<string>();

  const drainRoundRobin = (queues: QuestionBankAiCandidate[][]) => {
    const pointers = queues.map(() => 0);
    let madeProgress = true;
    while (picked.length < maxCandidates && madeProgress) {
      madeProgress = false;
      for (let i = 0; i < queues.length && picked.length < maxCandidates; i++) {
        const ptr = pointers[i];
        if (ptr < queues[i].length) {
          const item = queues[i][ptr];
          pointers[i] = ptr + 1;
          madeProgress = true;
          if (!pickedIds.has(item.testId)) {
            pickedIds.add(item.testId);
            picked.push(item);
          }
        }
      }
    }
  };

  // 1) Prioritize 'review_needed' round-robin across books
  drainRoundRobin(reviewQueuesByBook);
  // 2) Fill remaining slots with front-of-unit 'unsolved' tests round-robin across books
  drainRoundRobin(unsolvedQueuesByBook);

  return { candidates: picked, totalEligibleCount };
}

/**
 * Builds compact 7-day capacity summary for the AI prompt using single-source `getDayLoadSummary`.
 */
export function buildAiSevenDayPromptSummary(params: {
  data: AppData;
  windowDates: string[];
  targetIntensity: AiTargetIntensity;
  testLookup: Map<string, QuestionBankTestMeta>;
  archivedSet: Set<string>;
  todayISO?: string;
}): QuestionBankAiDayPromptItem[] {
  const { data, windowDates, targetIntensity, testLookup, archivedSet } = params;
  const todayISO = params.todayISO || getTodayISO();
  const currentWeekDateSet = new Set(getCurrentWeekDays(todayISO).map((d) => d.dateISO));
  const thresholds = getEffectiveCapacityThresholds(data.settings);
  const targetCeilingMin =
    targetIntensity === 'rahat' ? thresholds.rahatMaxMin : thresholds.dengeliMaxMin;

  return windowDates.map((dateISO) => {
    const load = getDayLoadSummary(data, dateISO, {
      currentWeekDateSet,
      testLookup,
      archivedSet,
      todayISO,
    });
    const pctCapRatio =
      targetIntensity === 'rahat'
        ? load.densityThresholds.relaxedMaxPct / 100
        : load.densityThresholds.balancedMaxPct / 100;
    const freeBasedCeiling =
      load.freeTimeMinutes > 0
        ? Math.max(15, Math.round(load.freeTimeMinutes * pctCapRatio))
        : 0;
    const effectiveCeiling =
      load.freeTimeMinutes > 0 ? Math.min(freeBasedCeiling, Math.max(targetCeilingMin, freeBasedCeiling)) : 0;

    return {
      date: dateISO,
      gunAdi: load.dayKey,
      isRestDay: load.isRest,
      currentMinutes: Math.round(load.totalMinutes * 10) / 10,
      untimedTaskCount: load.untimedPlannerTaskCount,
      currentLevel: load.capacityLabel,
      targetCeilingMin: effectiveCeiling,
      freeTimeMinutes: load.freeTimeMinutes,
      remainingFreeMinutes: load.remainingFreeMinutes,
      utilizationPct: load.utilizationPct,
    };
  });
}

/**
 * Builds strictly anonymized, compact coaching context (zero PII: no names, schools, notes, chats).
 */
export function buildAiCompactAnonymousContext(
  data: AppData,
  todayISO = getTodayISO()
): {
  recentErrorCausesBySubject: Record<string, Record<string, number>>;
  upcomingExams14d: Array<{ ders: string; kalanGun: number }>;
  openWrongReviewsBySubject: Record<string, number>;
} {
  // 1) Recent 30-day error causes grouped by subject
  const recentErrorCausesBySubject: Record<string, Record<string, number>> = {};
  for (const log of data.studyLogs) {
    const ageDays = daysBetweenISO(log.date, todayISO);
    if (ageDays < 0 || ageDays > 30) continue;
    if (!Array.isArray(log.errorCauses) || log.errorCauses.length === 0) continue;
    if (!recentErrorCausesBySubject[log.subject]) {
      recentErrorCausesBySubject[log.subject] = {};
    }
    for (const cause of log.errorCauses) {
      recentErrorCausesBySubject[log.subject][cause] =
        (recentErrorCausesBySubject[log.subject][cause] || 0) + 1;
    }
  }

  // 2) Upcoming school exams within next 14 days (ONLY subject + days remaining)
  const upcomingExams14d = data.writtenExams
    .filter((e) => e.actualGrade === null || e.actualGrade === undefined)
    .map((e) => ({
      ders: e.subject,
      kalanGun: daysBetweenISO(todayISO, e.date),
    }))
    .filter((e) => e.kalanGun >= 0 && e.kalanGun <= 14)
    .sort((a, b) => a.kalanGun - b.kalanGun);

  // 3) Open wrong review count per subject
  const openWrongReviewsBySubject: Record<string, number> = {};
  for (const review of data.wrongReviews || []) {
    if (review.stage === 'done') continue;
    openWrongReviewsBySubject[review.lesson] =
      (openWrongReviewsBySubject[review.lesson] || 0) + 1;
  }

  return {
    recentErrorCausesBySubject,
    upcomingExams14d,
    openWrongReviewsBySubject,
  };
}

/**
 * Strictly validates Gemini's raw JSON output on the client side:
 * - Drops any testId not present in the sent candidate list
 * - Deduplicates repeated testIds (keeps first valid occurrence)
 * - Drops any date outside the selected 7-day window
 * - Drops any test whose live status is no longer 'unsolved' or 'review_needed'
 */
export function validateAiDistributionResponse(params: {
  raw: {
    summary: string;
    warnings: string[];
    assignments: Array<{ testId: string; date: string; reason: string }>;
  };
  candidates: QuestionBankAiCandidate[];
  windowDates: string[];
  data: AppData;
  targetIntensity: AiTargetIntensity;
  restDayPolicy: AiRestDayPolicy;
  maxNewTestsPerDay: number;
}): QuestionBankAiDraft {
  const {
    raw,
    candidates,
    windowDates,
    data,
    targetIntensity,
    restDayPolicy,
    maxNewTestsPerDay,
  } = params;

  const candidateIdSet = new Set(candidates.map((c) => c.testId));
  const allowedDateSet = new Set(windowDates);
  const progressMap = data.questionBankProgress || {};

  const seenTestIds = new Set<string>();
  const validItems: QuestionBankAiDraftItem[] = [];
  let rejectedCount = 0;

  for (const item of raw.assignments || []) {
    const testId = (item.testId || '').trim();
    const date = (item.date || '').trim();

    if (!testId || !candidateIdSet.has(testId)) {
      rejectedCount += 1;
      continue;
    }
    if (seenTestIds.has(testId)) {
      rejectedCount += 1;
      continue;
    }
    if (!date || !allowedDateSet.has(date)) {
      rejectedCount += 1;
      continue;
    }
    const liveStatus = progressMap[testId]?.s || 'unsolved';
    if (liveStatus !== 'unsolved' && liveStatus !== 'review_needed') {
      rejectedCount += 1;
      continue;
    }

    seenTestIds.add(testId);
    validItems.push({
      testId,
      date,
      reason: (item.reason || '').trim() || 'Haftalık denge ve konu sırasına göre önerildi.',
      selected: true,
    });
  }

  return {
    createdAt: new Date().toISOString(),
    windowDates: [...windowDates],
    targetIntensity,
    restDayPolicy,
    maxNewTestsPerDay,
    summary: raw.summary || '',
    warnings: Array.isArray(raw.warnings) ? raw.warnings : [],
    rejectedCount,
    items: validItems,
  };
}

/**
 * Recomputes 7-day Before -> After loads strictly on the client using shared `getDayLoadSummary`
 * and `getDayCapacityLevel`. Never trusts AI-computed durations or totals.
 */
export function simulateDraftSevenDayLoads(params: {
  data: AppData;
  windowDates: string[];
  draftItems: QuestionBankAiDraftItem[];
  testLookup: Map<string, QuestionBankTestMeta>;
  archivedSet: Set<string>;
  todayISO?: string;
}): SimulatedDraftDayLoad[] {
  const { data, windowDates, draftItems, testLookup, archivedSet } = params;
  const todayISO = params.todayISO || getTodayISO();
  const currentWeekDateSet = new Set(getCurrentWeekDays(todayISO).map((d) => d.dateISO));

  // Pre-group selected draft items by date
  const selectedByDate = new Map<string, QuestionBankTestMeta[]>();
  for (const item of draftItems) {
    if (!item.selected) continue;
    const meta = testLookup.get(item.testId);
    if (!meta || archivedSet.has(meta.book.id)) continue;
    const list = selectedByDate.get(item.date) || [];
    list.push(meta);
    selectedByDate.set(item.date, list);
  }

  return windowDates.map((dateISO) => {
    const beforeLoad = getDayLoadSummary(data, dateISO, {
      currentWeekDateSet,
      testLookup,
      archivedSet,
      todayISO,
    });
    const addedMetas = selectedByDate.get(dateISO) || [];
    const addedTestCount = addedMetas.length;
    const addedQuestions = addedMetas.reduce((s, m) => s + m.test.questionCount, 0);
    const addedMinutes = addedMetas.reduce(
      (s, m) =>
        s +
        estimateTestMinutesExact(
          m.book.lesson,
          m.test.questionCount,
          data.settings.paceTargets
        ),
      0
    );

    const projectedTaskCount = beforeLoad.activeTaskCount + addedTestCount;
    const projectedBreakMinutes =
      projectedTaskCount > 1 ? (projectedTaskCount - 1) * 10 : 0;
    const afterMinutes =
      beforeLoad.studyMinutes + addedMinutes + projectedBreakMinutes;
    const afterCap = getDayCapacityLevel(afterMinutes, data.settings);
    const afterPctOfDailyTarget =
      beforeLoad.dailyTargetMinutes > 0
        ? Math.round((afterMinutes / beforeLoad.dailyTargetMinutes) * 100)
        : 0;
    const afterDensity = evaluateDayDensity(
      afterMinutes,
      beforeLoad.freeTimeMinutes,
      beforeLoad.densityThresholds
    );

    return {
      dateISO,
      dayKey: beforeLoad.dayKey,
      shortLabel: DAY_SHORT_LABELS[beforeLoad.dayKey],
      isToday: dateISO === todayISO,
      beforeLoad,
      addedTestCount,
      addedQuestions,
      addedMinutes,
      afterMinutes,
      afterLevel: afterCap.level,
      afterLabel: afterCap.label,
      afterPctOfDailyTarget,
      afterDensity,
      exceedsDengeli:
        afterDensity.densityLevel === 'busy' ||
        afterDensity.densityLevel === 'very_busy' ||
        afterDensity.densityLevel === 'exceeded' ||
        afterDensity.densityLevel === 'rest_load',
      hasRestDayAdditions: beforeLoad.isRest && addedTestCount > 0,
    };
  });
}

/**
 * Atomically commits all selected draft assignments in a single AppData mutation
 * (which triggers one atomic Firestore runTransaction with _rev + sanitizeForFirestore
 * and Phase B's single-source `sourceTestId` PlannerTask sync).
 */
export function syncAssignBatchByDateInAppData(
  prev: AppData,
  assignments: Array<{ meta: QuestionBankTestMeta; dateISO: string }>
): AppData {
  if (assignments.length === 0) return prev;
  const byDate = new Map<string, QuestionBankTestMeta[]>();
  for (const item of assignments) {
    const list = byDate.get(item.dateISO) || [];
    list.push(item.meta);
    byDate.set(item.dateISO, list);
  }
  let next = prev;
  for (const [dateISO, metas] of byDate.entries()) {
    next = syncAssignTestsInAppData(next, metas, dateISO);
  }
  return next;
}

/**
 * Local-only draft persistence (NEVER written to Firestore).
 */
export function saveQbAiDraftLocal(draft: QuestionBankAiDraft | null): void {
  try {
    if (!draft) {
      window.localStorage.removeItem(QB_AI_DRAFT_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(QB_AI_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function loadQbAiDraftLocal(): QuestionBankAiDraft | null {
  try {
    const raw = window.localStorage.getItem(QB_AI_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<QuestionBankAiDraft>;
    if (
      !parsed ||
      !Array.isArray(parsed.windowDates) ||
      parsed.windowDates.length !== 7 ||
      !Array.isArray(parsed.items)
    ) {
      return null;
    }
    return {
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
      windowDates: parsed.windowDates.filter((d): d is string => typeof d === 'string'),
      targetIntensity: parsed.targetIntensity === 'rahat' ? 'rahat' : 'dengeli',
      restDayPolicy: parsed.restDayPolicy === 'max1_light' ? 'max1_light' : 'skip',
      maxNewTestsPerDay:
        typeof parsed.maxNewTestsPerDay === 'number' &&
        parsed.maxNewTestsPerDay >= 1 &&
        parsed.maxNewTestsPerDay <= 4
          ? parsed.maxNewTestsPerDay
          : 2,
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      warnings: Array.isArray(parsed.warnings)
        ? parsed.warnings.filter((w): w is string => typeof w === 'string')
        : [],
      rejectedCount: typeof parsed.rejectedCount === 'number' ? parsed.rejectedCount : 0,
      items: parsed.items
        .filter(
          (it): it is QuestionBankAiDraftItem =>
            Boolean(it && typeof it.testId === 'string' && typeof it.date === 'string')
        )
        .map((it) => ({
          testId: it.testId,
          date: it.date,
          reason: typeof it.reason === 'string' ? it.reason : '',
          selected: it.selected !== false,
        })),
    };
  } catch {
    return null;
  }
}

export function clearQbAiDraftLocal(): void {
  saveQbAiDraftLocal(null);
}

/**
 * Filters a restored localStorage draft against the live catalog & progress map
 * so tests already assigned/solved or removed since draft creation are excluded cleanly.
 */
export function reconcileDraftWithLiveData(
  draft: QuestionBankAiDraft,
  data: AppData,
  testLookup: Map<string, QuestionBankTestMeta>,
  archivedSet: Set<string>
): QuestionBankAiDraft | null {
  const progressMap = data.questionBankProgress || {};
  const allowedDates = new Set(draft.windowDates);
  const seen = new Set<string>();

  const liveItems = draft.items.filter((item) => {
    if (seen.has(item.testId)) return false;
    if (!allowedDates.has(item.date)) return false;
    const meta = testLookup.get(item.testId);
    if (!meta || archivedSet.has(meta.book.id)) return false;
    const status = progressMap[item.testId]?.s || 'unsolved';
    if (status !== 'unsolved' && status !== 'review_needed') return false;
    seen.add(item.testId);
    return true;
  });

  if (liveItems.length === 0 && draft.items.length > 0) {
    return null;
  }

  return {
    ...draft,
    items: liveItems,
  };
}
