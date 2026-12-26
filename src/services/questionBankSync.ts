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
  getWeekStartISO,
  resolvePlannerTaskDateISO,
  toIstanbulDateKey,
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
      const targetWeekStart = getWeekStartISO(targetDateISO);
      nextTasks[firstIdx] = {
        ...existingTask,
        title,
        subject: book.lesson,
        day: targetDayKey,
        scheduledDate: targetDateISO,
        assignedDate: targetDateISO,
        weekStart: targetWeekStart,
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
      const targetWeekStart = getWeekStartISO(targetDateISO);
      const newTask: PlannerTask = {
        id: `pt-qb-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        subject: book.lesson,
        day: targetDayKey,
        scheduledDate: targetDateISO,
        assignedDate: targetDateISO,
        weekStart: targetWeekStart,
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

  const targetWeekStart = getWeekStartISO(targetDateISO);
  const nextTasks = prev.plannerTasks.map((t) =>
    t.sourceTestId === testId
      ? {
          ...t,
          day: targetDayKey,
          scheduledDate: targetDateISO,
          assignedDate: targetDateISO,
          weekStart: targetWeekStart,
          completed: false,
        }
      : t
  );

  return {
    ...prev,
    questionBankProgress: nextProgress,
    plannerTasks: nextTasks,
  };
}

/**
 * Adds one or more Question Bank tests to the dateless Task Pool (`day: 'pool'`),
 * matching the exact pool structure of Free tasks (NO `scheduledDate`, `assignedDate`, `weekStart`,
 * and NO `at` field on `questionBankProgress[testId]`). Never creates duplicate linked tasks.
 */
export function syncAssignTestsToPoolInAppData(
  prev: AppData,
  items: QuestionBankTestMeta[],
  customDurationByTestId?: Record<string, number>
): AppData {
  if (items.length === 0) return prev;
  const now = Date.now();
  const nextProgress: Record<string, QuestionBankProgressEntry> = {
    ...(prev.questionBankProgress || {}),
  };

  const pooledIds = new Set<string>();
  let nextTasks = [...prev.plannerTasks];

  items.forEach(({ book, test }, idx) => {
    pooledIds.add(test.id);
    const existingEntry = nextProgress[test.id];
    nextProgress[test.id] = {
      s: 'assigned',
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
      const {
        scheduledDate: _sd,
        assignedDate: _ad,
        weekStart: _ws,
        ...restTask
      } = existingTask;
      nextTasks[firstIdx] = {
        ...restTask,
        title,
        subject: book.lesson,
        day: 'pool',
        taskKind: 'question_bank',
        estimatedMinutes:
          typeof overrideDur === 'number' && Number.isFinite(overrideDur) && overrideDur > 0
            ? Math.round(overrideDur)
            : existingTask.estimatedMinutes && existingTask.estimatedMinutes > 0
              ? existingTask.estimatedMinutes
              : estMin,
        targetQuestions: test.questionCount,
        completed: false,
      };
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
        day: 'pool',
        taskKind: 'question_bank',
        estimatedMinutes: estMin,
        targetQuestions: test.questionCount,
        completed: false,
        sourceTestId: test.id,
        createdBy: 'coach',
      };
      nextTasks.push(newTask);
    }
  });

  const nextStudyLogs = prev.studyLogs.filter(
    (log) => !log.sourceTestId || !pooledIds.has(log.sourceTestId)
  );

  return {
    ...prev,
    questionBankProgress: nextProgress,
    plannerTasks: nextTasks,
    studyLogs: nextStudyLogs,
  };
}

/**
 * Moves an uncompleted Question Bank test (by `testId`) from a calendar date into the dateless
 * Task Pool (`day: 'pool'`), stripping `at` from `questionBankProgress[testId]` and clearing
 * `scheduledDate` / `assignedDate` / `weekStart` from the linked `PlannerTask` atomically.
 */
export function syncMoveAssignedTestToPoolInAppData(
  prev: AppData,
  testId: string
): AppData {
  const now = Date.now();
  const existingEntry = prev.questionBankProgress?.[testId];
  const nextProgress: Record<string, QuestionBankProgressEntry> = {
    ...(prev.questionBankProgress || {}),
    [testId]: {
      s: 'assigned',
      ...(existingEntry?.rc ? { rc: existingEntry.rc } : {}),
      u: now,
    },
  };

  const nextTasks = prev.plannerTasks.map((t) => {
    if (t.sourceTestId !== testId || t.completed) return t;
    const {
      scheduledDate: _sd,
      assignedDate: _ad,
      weekStart: _ws,
      ...restTask
    } = t;
    return {
      ...restTask,
      day: 'pool' as const,
      taskKind: 'question_bank' as const,
      completed: false,
    };
  });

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
  const completedDate = toIstanbulDateKey(entry.cd) || getTodayISO();

  const stampedEntry: QuestionBankProgressEntry = {
    ...entry,
    cd: completedDate,
    u: now,
  };

  const nextProgress: Record<string, QuestionBankProgressEntry> = {
    ...(prev.questionBankProgress || {}),
    [test.id]: stampedEntry,
  };

  // Update linked PlannerTask to completed: true + optional summary if present
  const nextTasks = prev.plannerTasks.map((t) =>
    t.sourceTestId === test.id
      ? {
          ...t,
          completed: true,
          completedAt: completedDate,
          ...(typeof stampedEntry.dur === 'number' && stampedEntry.dur > 0
            ? { completedDurationMinutes: Math.round(stampedEntry.dur) }
            : {}),
          ...(typeof stampedEntry.c === 'number'
            ? { completedCorrect: Math.max(0, Math.round(stampedEntry.c)) }
            : {}),
          ...(typeof stampedEntry.w === 'number'
            ? { completedWrong: Math.max(0, Math.round(stampedEntry.w)) }
            : {}),
          ...(typeof stampedEntry.b === 'number'
            ? { completedBlank: Math.max(0, Math.round(stampedEntry.b)) }
            : {}),
        }
      : t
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

/**
 * Removes a task ONLY from the Weekly Plan (`plannerTasks`), NEVER touching the `soruBankalari` catalog.
 * - If the task is uncompleted and linked to `sourceTestId`, clears its plan assignment so the test
 *   becomes `'unsolved'` (unassigned) again in Question Banks.
 * - If the task is already completed (or its QB entry is solved/review_needed/solved_legacy),
 *   strictly preserves its solved status, score, duration, and all `studyLogs` history while only
 *   detaching the plan assignment date (`at`).
 */
export function syncRemovePlannerTaskFromPlanInAppData(
  prev: AppData,
  taskId: string
): AppData {
  const targetTask = prev.plannerTasks.find((t) => t.id === taskId);
  if (!targetTask) return prev;

  const nextTasks = prev.plannerTasks.filter((t) => t.id !== taskId);
  if (!targetTask.sourceTestId) {
    return {
      ...prev,
      plannerTasks: nextTasks,
    };
  }

  const testId = targetTask.sourceTestId;
  const existingEntry = prev.questionBankProgress?.[testId];
  const now = Date.now();
  const nextProgress: Record<string, QuestionBankProgressEntry> = {
    ...(prev.questionBankProgress || {}),
  };

  const isSolvedProgress =
    existingEntry?.s === 'solved' ||
    existingEntry?.s === 'review_needed' ||
    existingEntry?.s === 'solved_legacy';

  if (targetTask.completed || isSolvedProgress) {
    if (existingEntry) {
      const { at: _removedAt, ...rest } = existingEntry;
      nextProgress[testId] = {
        ...rest,
        u: now,
      };
    }
    return {
      ...prev,
      questionBankProgress: nextProgress,
      plannerTasks: nextTasks,
      // studyLogs are strictly preserved!
    };
  }

  // Uncompleted linked test: clear plan assignment back to 'unsolved' without deleting catalog definition
  nextProgress[testId] = {
    s: 'unsolved',
    ...(existingEntry?.rc ? { rc: existingEntry.rc } : {}),
    u: now,
  };

  return {
    ...prev,
    questionBankProgress: nextProgress,
    plannerTasks: nextTasks,
  };
}

/**
 * Atomically restores a task previously removed from the Weekly Plan (Undo action),
 * reinstating both the PlannerTask and its prior `questionBankProgress` entry if linked.
 */
export function syncRestoreRemovedPlannerTaskInAppData(
  prev: AppData,
  snapshot: {
    task: PlannerTask;
    previousIndex: number;
    previousProgressEntry?: QuestionBankProgressEntry;
  }
): AppData {
  const { task, previousIndex, previousProgressEntry } = snapshot;
  if (prev.plannerTasks.some((t) => t.id === task.id)) {
    return prev;
  }

  const nextTasks = [...prev.plannerTasks];
  const insertAt = Math.min(Math.max(0, previousIndex), nextTasks.length);
  nextTasks.splice(insertAt, 0, task);

  if (!task.sourceTestId) {
    return {
      ...prev,
      plannerTasks: nextTasks,
    };
  }

  const now = Date.now();
  const nextProgress: Record<string, QuestionBankProgressEntry> = {
    ...(prev.questionBankProgress || {}),
  };

  if (previousProgressEntry) {
    nextProgress[task.sourceTestId] = {
      ...previousProgressEntry,
      u: now,
    };
  } else if (!task.completed) {
    nextProgress[task.sourceTestId] = {
      s: 'assigned',
      ...(task.day !== 'pool' ? { at: task.scheduledDate || getTodayISO() } : {}),
      u: now,
    };
  }

  return {
    ...prev,
    questionBankProgress: nextProgress,
    plannerTasks: nextTasks,
  };
}

export interface CompleteTaskWithResultParams {
  taskId?: string;
  sourceTestId?: string;
  taskTitle: string;
  subject: Subject;
  questionCount?: number;
  durationMinutes: number;
  correct?: number;
  wrong?: number;
  blank?: number;
  isNonQuestion?: boolean;
  isWrittenExamPrep?: boolean;
  testMeta?: QuestionBankTestMeta | null;
  completedDate?: string;
}

/**
 * Atomically completes a Planner task (or assigned Question Bank test) from the Focus Timer
 * or Student completion flow inside a single AppData mutation (single `_rev + runTransaction`):
 * 1) Marks PlannerTask completed + stamps duration & D/Y/B summary.
 * 2) Syncs `questionBankProgress[sourceTestId]` when linked.
 * 3) Upserts EXACTLY ONE `StudyLog` (via `sourceTestId` or `sourceTaskId`) with zero double-counting.
 */
export function syncCompleteTaskWithResultInAppData(
  prev: AppData,
  params: CompleteTaskWithResultParams
): AppData {
  const completedDate = toIstanbulDateKey(params.completedDate) || getTodayISO();
  const safeDuration = Math.max(1, Math.round(params.durationMinutes));
  const now = Date.now();
  const nowISO = new Date().toISOString();

  // Case 1: Linked Question Bank test -> route through single-source syncSolveTestInAppData
  if (params.sourceTestId) {
    const testId = params.sourceTestId;
    const existingEntry = prev.questionBankProgress?.[testId];
    const matchedTask = params.taskId
      ? prev.plannerTasks.find((t) => t.id === params.taskId)
      : prev.plannerTasks.find((t) => t.sourceTestId === testId);

    const effectiveQuestionCount = Math.max(
      1,
      params.testMeta?.test.questionCount ||
        params.questionCount ||
        matchedTask?.targetQuestions ||
        Math.max(1, (params.correct || 0) + (params.wrong || 0) + (params.blank || 0))
    );

    const safeCorrect = Math.max(0, Math.round(params.correct ?? 0));
    const safeWrong = Math.max(0, Math.round(params.wrong ?? 0));
    const safeBlank = Math.max(
      0,
      typeof params.blank === 'number'
        ? Math.round(params.blank)
        : Math.max(0, effectiveQuestionCount - (safeCorrect + safeWrong))
    );

    const meta: QuestionBankTestMeta = params.testMeta || {
      book: {
        id: testId.includes('-U') ? testId.slice(0, testId.indexOf('-U')) : 'linked-book',
        name: params.subject,
        lesson: params.subject,
        grade: 7,
        level: 'Orta',
        units: [],
        updatedAt: nowISO,
      },
      unitName: '',
      test: {
        id: testId,
        name: params.taskTitle,
        questionCount: effectiveQuestionCount,
      },
    };

    const entry: QuestionBankProgressEntry = {
      s: 'solved',
      cd: completedDate,
      dur: safeDuration,
      c: safeCorrect,
      w: safeWrong,
      b: safeBlank,
      ...(existingEntry?.at ? { at: existingEntry.at } : {}),
      ...(existingEntry?.rc ? { rc: existingEntry.rc } : {}),
      u: now,
    };

    const solvedState = syncSolveTestInAppData(prev, meta, entry);
    // Ensure specific taskId is also marked completed even if task lacked sourceTestId link
    if (params.taskId) {
      return {
        ...solvedState,
        plannerTasks: solvedState.plannerTasks.map((t) =>
          t.id === params.taskId
            ? {
                ...t,
                completed: true,
                completedAt: completedDate,
                completedDurationMinutes: safeDuration,
                completedCorrect: safeCorrect,
                completedWrong: safeWrong,
                completedBlank: safeBlank,
              }
            : t
        ),
      };
    }
    return solvedState;
  }

  // Case 2: Free PlannerTask (not linked to a Question Bank test)
  const matchedTask = params.taskId
    ? prev.plannerTasks.find((t) => t.id === params.taskId)
    : undefined;
  const isNonQuestion = Boolean(params.isNonQuestion);
  const safeCorrect = isNonQuestion ? 0 : Math.max(0, Math.round(params.correct ?? 0));
  const safeWrong = isNonQuestion ? 0 : Math.max(0, Math.round(params.wrong ?? 0));
  const declaredQ = Math.max(0, Math.round(params.questionCount ?? matchedTask?.targetQuestions ?? 0));
  const safeBlank = isNonQuestion
    ? 0
    : Math.max(
        0,
        typeof params.blank === 'number'
          ? Math.round(params.blank)
          : declaredQ > 0
            ? Math.max(0, declaredQ - (safeCorrect + safeWrong))
            : 0
      );
  const totalQuestions = isNonQuestion
    ? 0
    : Math.max(declaredQ, safeCorrect + safeWrong + safeBlank);

  const studyType = isNonQuestion
    ? params.isWrittenExamPrep || matchedTask?.isWrittenExamPrep
      ? 'Yazılı Hazırlık / Açık Uçlu'
      : 'Konu Tekrarı'
    : 'Test / Soru Çözümü';

  const nextTasks = params.taskId
    ? prev.plannerTasks.map((t) => {
        if (t.id !== params.taskId) return t;
        const resolvedDate = resolvePlannerTaskDateISO(t, completedDate);
        return {
          ...t,
          ...(resolvedDate
            ? {
                scheduledDate: t.scheduledDate || resolvedDate,
                assignedDate: t.assignedDate || resolvedDate,
                weekStart: t.weekStart || getWeekStartISO(resolvedDate),
              }
            : {}),
          completed: true,
          completedAt: completedDate,
          completedDurationMinutes: safeDuration,
          ...(isNonQuestion
            ? {}
            : {
                completedCorrect: safeCorrect,
                completedWrong: safeWrong,
                completedBlank: safeBlank,
              }),
        };
      })
    : prev.plannerTasks;

  // Upsert EXACTLY ONE StudyLog via sourceTaskId (zero double-counting)
  let nextStudyLogs = [...prev.studyLogs];
  const existingLogIdx = params.taskId
    ? nextStudyLogs.findIndex((l) => l.sourceTaskId === params.taskId)
    : -1;

  if (existingLogIdx !== -1) {
    const existingLog = nextStudyLogs[existingLogIdx];
    nextStudyLogs[existingLogIdx] = {
      ...existingLog,
      date: completedDate,
      studyType,
      subject: params.subject,
      topic: params.taskTitle,
      durationMinutes: safeDuration,
      totalQuestions,
      correct: safeCorrect,
      wrong: safeWrong,
      blank: safeBlank,
      sourceTaskId: params.taskId,
    };
  } else {
    const newLog: StudyLog = {
      id: `sl-pt-${now}-${Math.random().toString(36).slice(2, 6)}`,
      date: completedDate,
      studyType,
      subject: params.subject,
      topic: params.taskTitle,
      durationMinutes: safeDuration,
      totalQuestions,
      correct: safeCorrect,
      wrong: safeWrong,
      blank: safeBlank,
      errorCauses: [],
      lessonsLearned: [],
      ...(params.taskId ? { sourceTaskId: params.taskId } : {}),
      createdBy: prev.role,
      createdAt: nowISO,
    };
    nextStudyLogs = [newLog, ...nextStudyLogs];
  }

  return {
    ...prev,
    plannerTasks: nextTasks,
    studyLogs: nextStudyLogs,
  };
}

export interface CatalogReplaceCleanupOptions {
  resetProgress: boolean;
  removeBrokenTasks: boolean;
}

/**
 * Applies selected cleanup options inside ONE atomic AppData update after Mode 2
 * (Full Replace) swaps the `soruBankalari` catalog:
 * - `resetProgress === true`: clears `questionBankProgress` completely;
 *   `resetProgress === false`: preserves ONLY entries whose `testId` matches an ID in `newBooks`.
 * - `removeBrokenTasks === true`: removes uncompleted `plannerTasks` referencing removed `sourceTestId`s
 *   (and records their IDs in `_deletedIds` so Firestore conflict merge never resurrects them);
 *   `removeBrokenTasks === false`: strips broken `sourceTestId` so the task becomes a clean free task.
 * - Cleans stale `archivedBookIds` and `bookMetaOverrides` for removed books.
 * - NEVER touches `mockExams`, `writtenExams`, `completedBooks`, `arsenalCards`, `studyLogs`, or `readingLogs`.
 */
export function cleanupAppDataAfterCatalogReplace(
  prev: AppData,
  newBooks: QuestionBankBook[],
  options: CatalogReplaceCleanupOptions
): AppData {
  const newBookIdSet = new Set<string>();
  const newTestIdSet = new Set<string>();

  for (const book of newBooks) {
    newBookIdSet.add(book.id);
    for (const unit of book.units) {
      for (const test of unit.tests) {
        newTestIdSet.add(test.id);
      }
    }
  }

  // 1) Question bank progress
  let nextProgress: Record<string, QuestionBankProgressEntry> = {};
  if (!options.resetProgress) {
    for (const [testId, entry] of Object.entries(prev.questionBankProgress || {})) {
      if (newTestIdSet.has(testId)) {
        nextProgress[testId] = entry;
      }
    }
  }

  // 2) Linked PlannerTasks (Plan + Pool)
  const removedTaskIds: string[] = [];
  const nextTasks: PlannerTask[] = [];

  for (const task of prev.plannerTasks || []) {
    if (!task.sourceTestId || newTestIdSet.has(task.sourceTestId)) {
      nextTasks.push(task);
      continue;
    }

    if (!task.completed) {
      if (options.removeBrokenTasks) {
        removedTaskIds.push(task.id);
        continue;
      }
      // Detach broken sourceTestId cleanly -> standard free task with zero broken references
      const { sourceTestId: _removedRef, ...restTask } = task;
      nextTasks.push({
        ...restTask,
        ...(restTask.taskKind === 'question_bank' ? { taskKind: 'standard' as const } : {}),
      });
    } else {
      // Preserve completed task history, stripping dangling sourceTestId reference
      const { sourceTestId: _removedRef, ...restTask } = task;
      nextTasks.push(restTask);
    }
  }

  // 3) Prune stale book-level metadata for books removed from the catalog
  const nextArchivedBookIds = (prev.archivedBookIds || []).filter((id) =>
    newBookIdSet.has(id)
  );
  const nextBookMetaOverrides: NonNullable<AppData['bookMetaOverrides']> = {};
  for (const [bookId, meta] of Object.entries(prev.bookMetaOverrides || {})) {
    if (newBookIdSet.has(bookId)) {
      nextBookMetaOverrides[bookId] = meta;
    }
  }

  // 4) Record removed task IDs in `_deletedIds` so Firestore conflict merge won't resurrect them
  const nextDeletedIds =
    removedTaskIds.length > 0
      ? Array.from(new Set([...(prev._deletedIds || []), ...removedTaskIds]))
      : prev._deletedIds;

  return {
    ...prev,
    questionBankProgress: nextProgress,
    plannerTasks: nextTasks,
    archivedBookIds: nextArchivedBookIds,
    bookMetaOverrides: nextBookMetaOverrides,
    ...(nextDeletedIds ? { _deletedIds: nextDeletedIds } : {}),
  };
}


