import {
  AppData,
  DayOfWeekKey,
  ErrorRootCause,
  PlannerTask,
  QuestionBankBook,
  QuestionBankProgressEntry,
  QuestionBankTest,
  StudyLog,
  Subject,
} from '../types';
import {
  addDaysISO,
  createWrongReviewRecord,
  DayLoadSummary,
  DEFAULT_PACE_TARGETS,
  ERROR_ROOT_CAUSES,
  formatTurkishShortDate,
  getCurrentWeekDays,
  getDailyTargetMinutes,
  getDayLoadSummary,
  getDayOfWeekKey,
  getSubjectTargetPace,
  getTodayISO,
} from '../utils/calculations';

export interface QuestionBankTestMeta {
  book: QuestionBankBook;
  unitName: string;
  test: QuestionBankTest;
}

export function buildTestLookup(
  books: QuestionBankBook[]
): Map<string, QuestionBankTestMeta> {
  const map = new Map<string, QuestionBankTestMeta>();
  for (const book of books) {
    for (const unit of book.units) {
      for (const test of unit.tests) {
        map.set(test.id, { book, unitName: unit.name, test });
      }
    }
  }
  return map;
}

export function buildShortBookLabel(book: QuestionBankBook): string {
  const cleaned = book.name.trim();
  if (cleaned.length <= 28) return cleaned;
  return `${cleaned.slice(0, 26).trim()}…`;
}

export function buildLinkedPlannerTitle(
  book: QuestionBankBook,
  test: QuestionBankTest
): string {
  const shortBook = buildShortBookLabel(book);
  return `${book.lesson} · ${shortBook} · ${test.name} (${test.questionCount} soru)`;
}

/**
 * Produces a concise, readable 2-line-friendly label for the 7-day Planner Board cards
 * by abbreviating repetitive book/publisher/grade phrases and "Test N" -> "TN",
 * while callers retain full `task.title` in the native `title` hover attribute.
 */
export function buildCompactPlannerCardTitle(
  task: Pick<PlannerTask, 'title' | 'subject' | 'sourceTestId'>,
  meta?: QuestionBankTestMeta | null
): string {
  const shortenBookName = (raw: string): string => {
    let s = raw
      .replace(/\b\d+\.\s*Sınıf\b/gi, '')
      .replace(/\bLGS\b/gi, '')
      .replace(/\bSoru\s*Bankası\b/gi, 'SB')
      .replace(/\bYeni\s*Nesil\b/gi, '')
      .replace(/\bYayınları\b/gi, '')
      .replace(/\bYayıncılık\b/gi, '')
      .replace(/\bAkademi\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (!s) s = raw.trim();
    if (s.length > 22) s = `${s.slice(0, 20).trim()}…`;
    return s;
  };

  const shortenTestName = (raw: string): string => {
    const cleaned = raw
      .replace(/\bTest\s*[-:#]?\s*(\d+)\b/gi, 'T$1')
      .replace(/\bKazanım\s*Testi\s*(\d+)\b/gi, 'KT$1')
      .replace(/\bÜnite\s*Değerlendirme\s*Testi\s*(\d*)\b/gi, (_, n: string) =>
        n ? `ÜDT${n}` : 'ÜDT'
      )
      .replace(/\s{2,}/g, ' ')
      .trim();
    return cleaned.length > 22 ? `${cleaned.slice(0, 20).trim()}…` : cleaned;
  };

  if (meta) {
    const shortBook = shortenBookName(meta.book.name);
    const shortTest = shortenTestName(meta.test.name);
    return `${shortBook} · ${shortTest}`;
  }

  // Fallback for tasks without loaded catalog metadata
  let fallback = task.title
    .replace(/\(\d+\s*soru\)\s*$/i, '')
    .trim();
  if (fallback.startsWith(`${task.subject} · `)) {
    fallback = fallback.slice(`${task.subject} · `.length).trim();
  }
  fallback = fallback.replace(/\bTest\s*[-:#]?\s*(\d+)\b/gi, 'T$1').trim();
  return fallback || task.title;
}

export function estimateTestMinutesExact(
  lesson: Subject,
  questionCount: number,
  paceTargets: Record<Subject, number> = DEFAULT_PACE_TARGETS
): number {
  const pace = getSubjectTargetPace(lesson, paceTargets);
  return Math.max(0, questionCount * pace);
}

export type DailyLoadBreakdown = DayLoadSummary;

/**
 * Computes daily load for `dateISO` via the single-source `getDayLoadSummary` helper
 * WITHOUT double-counting Question Bank tests linked to `plannerTasks` (`sourceTestId`).
 */
export function computeDailyLoadForDate(
  data: AppData,
  dateISO: string,
  currentWeekDateSet: Set<string>,
  testLookup: Map<string, QuestionBankTestMeta>,
  archivedSet: Set<string>,
  excludeTestId?: string
): DailyLoadBreakdown {
  return getDayLoadSummary(data, dateISO, {
    currentWeekDateSet,
    testLookup,
    archivedSet,
    excludeTestId,
  });
}

function pickEarliestNearLowest(
  list: DayLoadSummary[],
  toleranceMin = 15
): DayLoadSummary {
  const minVal = Math.min(...list.map((c) => c.totalMinutes));
  return (
    list.find((c) => c.totalMinutes <= minVal + toleranceMin) ||
    list.reduce((best, cur) =>
      cur.totalMinutes < best.totalMinutes ? cur : best
    )
  );
}

/**
 * Finds the best available day within the next 14 days after `fromDateISO` (or today if overdue):
 * 1) Checks normal (non-rest) days first: prefers days under `dailyTargetMin` that do NOT exceed
 *    the `Dengeli` threshold (earliest within +15 dk of lowest load).
 * 2) Falls back to normal days under `dailyTargetMin`, then normal days not in `Yoğun`.
 * 3) Only if ALL normal days are `Yoğun` / full does it include Mola (Hafif Gün) days and pick
 *    the earliest day with the lowest load (flagged via `isRest: true`).
 */
export function findBestNextAvailableDate(
  data: AppData,
  fromDateISO: string,
  testLookup: Map<string, QuestionBankTestMeta>,
  archivedSet: Set<string>,
  excludeTestId?: string,
  todayISO = getTodayISO()
): {
  dateISO: string;
  dayKey: DayOfWeekKey;
  formattedLabel: string;
  totalMinutes: number;
  isRest: boolean;
} {
  const baseISO = fromDateISO && fromDateISO >= todayISO ? fromDateISO : todayISO;
  const currentWeekDateSet = new Set(getCurrentWeekDays(todayISO).map((d) => d.dateISO));
  const dailyTargetMin = getDailyTargetMinutes(data.settings);

  const candidates: DayLoadSummary[] = [];

  for (let offset = 1; offset <= 14; offset++) {
    const dateISO = addDaysISO(baseISO, offset);
    const load = getDayLoadSummary(data, dateISO, {
      currentWeekDateSet,
      testLookup,
      archivedSet,
      excludeTestId,
      todayISO,
    });
    candidates.push(load);
  }

  const normalDays = candidates.filter((c) => !c.isRest);
  const idealNormal = normalDays.filter(
    (c) => c.totalMinutes < dailyTargetMin && c.capacityLevel !== 'yogun'
  );
  const underTargetNormal = normalDays.filter(
    (c) => c.totalMinutes < dailyTargetMin
  );
  const nonHeavyNormal = normalDays.filter((c) => c.capacityLevel !== 'yogun');

  let chosen: DayLoadSummary;
  if (idealNormal.length > 0) {
    chosen = pickEarliestNearLowest(idealNormal, 15);
  } else if (underTargetNormal.length > 0) {
    chosen = pickEarliestNearLowest(underTargetNormal, 15);
  } else if (nonHeavyNormal.length > 0) {
    chosen = pickEarliestNearLowest(nonHeavyNormal, 15);
  } else {
    // All normal days are Yoğun / full: include Mola (Hafif Gün) days and choose earliest lowest load
    const minLoad = Math.min(...candidates.map((c) => c.totalMinutes));
    chosen = candidates.find((c) => c.totalMinutes === minLoad) || candidates[0];
  }

  return {
    dateISO: chosen.dateISO,
    dayKey: chosen.dayKey,
    formattedLabel: `${formatTurkishShortDate(chosen.dateISO)} ${chosen.dayKey}`,
    totalMinutes: chosen.totalMinutes,
    isRest: chosen.isRest,
  };
}

/**
 * Assigns one or more Question Bank tests to `targetDateISO`, creating/updating
 * exactly one linked PlannerTask per test (never duplicating) and removing any
 * prior linked StudyLog if reverting a solved test back to assigned.
 */
export function syncAssignTestsInAppData(
  prev: AppData,
  items: QuestionBankTestMeta[],
  targetDateISO: string,
  customDurationByTestId?: Record<string, number>
): AppData {
  if (items.length === 0) return prev;
  const now = Date.now();
  const targetDayKey = getDayOfWeekKey(targetDateISO);
  const nextProgress: Record<string, QuestionBankProgressEntry> = {
    ...(prev.questionBankProgress || {}),
  };

  const assignedIds = new Set<string>();
  let nextTasks = [...prev.plannerTasks];

  items.forEach(({ book, test }, idx) => {
    assignedIds.add(test.id);
    const existingEntry = nextProgress[test.id];
    nextProgress[test.id] = {
      s: 'assigned',
      at: targetDateISO,
      ...(existingEntry?.rc ? { rc: existingEntry.rc } : {}),
      u: now,
    };

    const overrideDur = customDurationByTestId?.[test.id];
    const autoEstMin = Math.max(
      1,
      Math.round(
        estimateTestMinutesExact(book.lesson, test.questionCount, prev.settings.paceTargets)
      )
    );
    const estMin =
      typeof overrideDur === 'number' && Number.isFinite(overrideDur) && overrideDur > 0
        ? Math.round(overrideDur)
        : autoEstMin;
    const title = buildLinkedPlannerTitle(book, test);

    const matchingIndices: number[] = [];
    nextTasks.forEach((t, i) => {
      if (t.sourceTestId === test.id) matchingIndices.push(i);
    });

    if (matchingIndices.length > 0) {
      const firstIdx = matchingIndices[0];
      const existingTask = nextTasks[firstIdx];
      nextTasks[firstIdx] = {
        ...existingTask,
        title,
        subject: book.lesson,
        day: targetDayKey,
        scheduledDate: targetDateISO,
        estimatedMinutes:
          typeof overrideDur === 'number' && Number.isFinite(overrideDur) && overrideDur > 0
            ? Math.round(overrideDur)
            : existingTask.estimatedMinutes && existingTask.estimatedMinutes > 0
              ? existingTask.estimatedMinutes
              : estMin,
        targetQuestions: test.questionCount,
        completed: false,
      };
      // Deduplicate any accidental extra linked tasks for the same sourceTestId
      if (matchingIndices.length > 1) {
        const keepId = existingTask.id;
        nextTasks = nextTasks.filter(
          (t) => t.sourceTestId !== test.id || t.id === keepId
        );
      }
    } else {
      const newTask: PlannerTask = {
        id: `pt-qb-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        subject: book.lesson,
        day: targetDayKey,
        scheduledDate: targetDateISO,
        estimatedMinutes: estMin,
        targetQuestions: test.questionCount,
        completed: false,
        sourceTestId: test.id,
        createdBy: 'coach',
      };
      nextTasks.push(newTask);
    }
  });

  // If any assigned test previously had a StudyLog (reverted from solved -> assigned), remove it
  // (`applyLocalMutationMeta` will automatically add its ID to `_deletedIds`).
  const nextStudyLogs = prev.studyLogs.filter(
    (log) => !log.sourceTestId || !assignedIds.has(log.sourceTestId)
  );

  return {
    ...prev,
    questionBankProgress: nextProgress,
    plannerTasks: nextTasks,
    studyLogs: nextStudyLogs,
  };
}

/**
 * Reschedules an assigned test (by `testId`) to `targetDateISO`, updating BOTH
 * `questionBankProgress[testId].at` and the linked `PlannerTask` atomically.
 */
export function syncRescheduleAssignedTestInAppData(
  prev: AppData,
  testId: string,
  targetDateISO: string,
  meta?: QuestionBankTestMeta
): AppData {
  if (meta) {
    return syncAssignTestsInAppData(prev, [meta], targetDateISO);
  }
  const now = Date.now();
  const targetDayKey = getDayOfWeekKey(targetDateISO);
  const existingEntry = prev.questionBankProgress?.[testId];

  const nextProgress: Record<string, QuestionBankProgressEntry> = {
    ...(prev.questionBankProgress || {}),
    [testId]: {
      ...(existingEntry || { s: 'assigned', u: now }),
      s: 'assigned',
      at: targetDateISO,
      u: now,
    },
  };

  const nextTasks = prev.plannerTasks.map((t) =>
    t.sourceTestId === testId
      ? { ...t, day: targetDayKey, scheduledDate: targetDateISO, completed: false }
      : t
  );

  return {
    ...prev,
    questionBankProgress: nextProgress,
    plannerTasks: nextTasks,
  };
}

/**
 * Sets tests to `'unsolved'` or `'solved_legacy'` (NEVER deletes progress keys),
 * and cleanly removes linked PlannerTasks & StudyLogs (`applyLocalMutationMeta`
 * automatically records removed IDs into `_deletedIds`).
 */
export function syncClearOrLegacyTestsInAppData(
  prev: AppData,
  testIds: string[],
  targetStatus: 'unsolved' | 'solved_legacy'
): AppData {
  if (testIds.length === 0) return prev;
  const now = Date.now();
  const idSet = new Set(testIds);
  const nextProgress: Record<string, QuestionBankProgressEntry> = {
    ...(prev.questionBankProgress || {}),
  };

  for (const id of testIds) {
    nextProgress[id] = { s: targetStatus, u: now };
  }

  const nextTasks = prev.plannerTasks.filter(
    (t) => !t.sourceTestId || !idSet.has(t.sourceTestId)
  );
  const nextStudyLogs = prev.studyLogs.filter(
    (l) => !l.sourceTestId || !idSet.has(l.sourceTestId)
  );

  return {
    ...prev,
    questionBankProgress: nextProgress,
    plannerTasks: nextTasks,
    studyLogs: nextStudyLogs,
  };
}

/**
 * Marks a Question Bank test as `'solved'` or `'review_needed'`, syncing:
 * 1) `questionBankProgress[test.id]`
 * 2) Exactly ONE `StudyLog` with `sourceTestId === test.id` (never for `'solved_legacy'`)
 * 3) Marks any linked `PlannerTask` as `completed: true`
 */
export function syncSolveTestInAppData(
  prev: AppData,
  meta: QuestionBankTestMeta,
  entry: QuestionBankProgressEntry
): AppData {
  const { book, unitName, test } = meta;
  const now = Date.now();
  const nowISO = new Date().toISOString();
  const completedDate = entry.cd || getTodayISO();

  const stampedEntry: QuestionBankProgressEntry = {
    ...entry,
    cd: completedDate,
    u: now,
  };

  const nextProgress: Record<string, QuestionBankProgressEntry> = {
    ...(prev.questionBankProgress || {}),
    [test.id]: stampedEntry,
  };

  // Update linked PlannerTask to completed: true if present
  const nextTasks = prev.plannerTasks.map((t) =>
    t.sourceTestId === test.id ? { ...t, completed: true } : t
  );

  // Guard: never create StudyLog for solved_legacy
  if (stampedEntry.s === 'solved_legacy') {
    return {
      ...prev,
      questionBankProgress: nextProgress,
      plannerTasks: prev.plannerTasks.filter((t) => t.sourceTestId !== test.id),
      studyLogs: prev.studyLogs.filter((l) => l.sourceTestId !== test.id),
    };
  }

  const durationMinutes =
    typeof stampedEntry.dur === 'number' && stampedEntry.dur > 0
      ? Math.max(1, Math.round(stampedEntry.dur))
      : 0; // 0 => counted in question volume & progress, EXCLUDED from dk/soru pace

  const hasScore =
    typeof stampedEntry.c === 'number' ||
    typeof stampedEntry.w === 'number' ||
    typeof stampedEntry.b === 'number';

  const correct = hasScore ? Math.max(0, Math.round(stampedEntry.c ?? 0)) : 0;
  const wrong = hasScore ? Math.max(0, Math.round(stampedEntry.w ?? 0)) : 0;
  const blank = hasScore ? Math.max(0, Math.round(stampedEntry.b ?? 0)) : 0;

  const errorCauses: ErrorRootCause[] =
    stampedEntry.m && ERROR_ROOT_CAUSES.includes(stampedEntry.m as ErrorRootCause)
      ? [stampedEntry.m as ErrorRootCause]
      : [];

  const topic = unitName
    ? `${book.name} · ${unitName} · ${test.name}`
    : `${book.name} · ${test.name}`;

  let nextStudyLogs = [...prev.studyLogs];
  const existingIdx = nextStudyLogs.findIndex((l) => l.sourceTestId === test.id);

  if (existingIdx !== -1) {
    const existingLog = nextStudyLogs[existingIdx];
    nextStudyLogs[existingIdx] = {
      ...existingLog,
      date: completedDate,
      studyType: 'Test / Soru Çözümü',
      subject: book.lesson,
      topic,
      durationMinutes,
      totalQuestions: test.questionCount,
      correct,
      wrong,
      blank,
      errorCauses,
      note: stampedEntry.note,
      sourceTestId: test.id,
    };
    // Deduplicate if somehow more than one StudyLog shared sourceTestId
    const keepId = existingLog.id;
    nextStudyLogs = nextStudyLogs.filter(
      (l) => l.sourceTestId !== test.id || l.id === keepId
    );
  } else {
    const newLog: StudyLog = {
      id: `sl-qb-${now}-${Math.random().toString(36).slice(2, 6)}`,
      date: completedDate,
      studyType: 'Test / Soru Çözümü',
      subject: book.lesson,
      topic,
      durationMinutes,
      totalQuestions: test.questionCount,
      correct,
      wrong,
      blank,
      errorCauses,
      lessonsLearned: [],
      ...(stampedEntry.note ? { note: stampedEntry.note } : {}),
      sourceTestId: test.id,
      createdBy: prev.role,
      createdAt: nowISO,
    };
    nextStudyLogs = [newLog, ...nextStudyLogs];
  }

  return {
    ...prev,
    questionBankProgress: nextProgress,
    plannerTasks: nextTasks,
    studyLogs: nextStudyLogs,
  };
}

/**
 * Adds a WrongReview record linked via `sourceTestId` if an open review doesn't already exist.
 */
export function addWrongReviewForTestInAppData(
  prev: AppData,
  meta: QuestionBankTestMeta,
  entry?: QuestionBankProgressEntry
): { nextData: AppData; added: boolean } {
  const existingOpen = (prev.wrongReviews || []).some(
    (r) => r.sourceTestId === meta.test.id && r.stage !== 'done'
  );
  if (existingOpen) {
    return { nextData: prev, added: false };
  }

  const rootCause: ErrorRootCause =
    entry?.m && ERROR_ROOT_CAUSES.includes(entry.m as ErrorRootCause)
      ? (entry.m as ErrorRootCause)
      : 'İşlem / Dikkat Hatası';

  const noteParts: string[] = [];
  if (entry?.w && entry.w > 0) {
    noteParts.push(`${entry.w} yanlış`);
  }
  if (entry?.note && entry.note.trim()) {
    noteParts.push(entry.note.trim());
  }

  const record = createWrongReviewRecord({
    lesson: meta.book.lesson,
    topic: `${meta.book.name} · ${meta.unitName} · ${meta.test.name}`,
    rootCause,
    note: noteParts.length > 0 ? noteParts.join(' · ') : undefined,
    sourceTestId: meta.test.id,
  });

  return {
    nextData: {
      ...prev,
      wrongReviews: [record, ...(prev.wrongReviews || [])],
    },
    added: true,
  };
}
