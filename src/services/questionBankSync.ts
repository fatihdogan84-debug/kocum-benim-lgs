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
  DEFAULT_PACE_TARGETS,
  ERROR_ROOT_CAUSES,
  formatTurkishShortDate,
  getCurrentWeekDays,
  getDayOfWeekKey,
  getTodayISO,
  isDateMarkedRest,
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

export function estimateTestMinutesExact(
  lesson: Subject,
  questionCount: number,
  paceTargets: Record<Subject, number> = DEFAULT_PACE_TARGETS
): number {
  const pace = paceTargets[lesson] ?? DEFAULT_PACE_TARGETS[lesson] ?? 1.2;
  return Math.max(0, questionCount * pace);
}

export interface DailyLoadBreakdown {
  plannerTaskCount: number; // Non-QB (or unlinked) planner tasks
  plannerMinutes: number; // Non-QB planner tasks minutes (zero double-counting)
  qbTestCount: number;
  qbQuestionCount: number;
  qbEstMinutes: number;
  totalMinutes: number;
  isRest: boolean;
}

/**
 * Computes daily load for `dateISO` WITHOUT double-counting Question Bank tests
 * that exist both in `questionBankProgress` and as linked `plannerTasks` (`sourceTestId`).
 */
export function computeDailyLoadForDate(
  data: AppData,
  dateISO: string,
  currentWeekDateSet: Set<string>,
  testLookup: Map<string, QuestionBankTestMeta>,
  archivedSet: Set<string>,
  excludeTestId?: string
): DailyLoadBreakdown {
  const dayKey = getDayOfWeekKey(dateISO);
  const isRest = isDateMarkedRest(data, dateISO, dayKey, currentWeekDateSet);
  const isInCurrentWeek = currentWeekDateSet.has(dateISO);
  const progressMap = data.questionBankProgress || {};

  // 1) Collect assigned Question Bank tests for dateISO
  const countedSourceTestIds = new Set<string>();
  let qbTestCount = 0;
  let qbQuestionCount = 0;
  let qbEstMinutes = 0;

  for (const [testId, entry] of Object.entries(progressMap)) {
    if (testId === excludeTestId) continue;
    if (entry.s !== 'assigned' || entry.at !== dateISO) continue;
    const meta = testLookup.get(testId);
    if (meta) {
      if (archivedSet.has(meta.book.id)) continue;
      countedSourceTestIds.add(testId);
      qbTestCount += 1;
      qbQuestionCount += meta.test.questionCount;
      qbEstMinutes += estimateTestMinutesExact(
        meta.book.lesson,
        meta.test.questionCount,
        data.settings.paceTargets
      );
    } else {
      // Fallback if catalog hasn't loaded this book yet: check linked planner task once
      const linkedTask = data.plannerTasks.find(
        (t) => t.sourceTestId === testId && !t.completed
      );
      if (linkedTask) {
        countedSourceTestIds.add(testId);
        qbTestCount += 1;
        const q = linkedTask.targetQuestions || 0;
        qbQuestionCount += q;
        qbEstMinutes +=
          linkedTask.estimatedMinutes ??
          estimateTestMinutesExact(linkedTask.subject, q, data.settings.paceTargets);
      }
    }
  }

  // 2) Collect planner tasks for dateISO, SKIPPING any task whose sourceTestId is already counted
  let plannerTaskCount = 0;
  let plannerMinutes = 0;

  for (const task of data.plannerTasks) {
    if (task.completed) continue;
    if (task.sourceTestId && task.sourceTestId === excludeTestId) continue;
    if (task.sourceTestId && countedSourceTestIds.has(task.sourceTestId)) {
      continue; // CRITICAL: never double-count linked QB task
    }

    const matchesDate = task.scheduledDate
      ? task.scheduledDate === dateISO
      : isInCurrentWeek && task.day === dayKey;

    if (!matchesDate) continue;

    // If a linked QB task has a scheduledDate matching dateISO but wasn't in progressMap
    // (rare transient state), still only count it once as a planner task.
    plannerTaskCount += 1;
    plannerMinutes += Math.max(0, Number(task.estimatedMinutes) || 0);
  }

  return {
    plannerTaskCount,
    plannerMinutes,
    qbTestCount,
    qbQuestionCount,
    qbEstMinutes,
    totalMinutes: plannerMinutes + qbEstMinutes,
    isRest,
  };
}

/**
 * Finds the best non-rest day within the next 14 days after `fromDateISO` (or today if overdue),
 * preferring the earliest non-rest day under the daily target load with lowest density.
 */
export function findBestNextAvailableDate(
  data: AppData,
  fromDateISO: string,
  testLookup: Map<string, QuestionBankTestMeta>,
  archivedSet: Set<string>,
  excludeTestId?: string,
  todayISO = getTodayISO()
): { dateISO: string; dayKey: DayOfWeekKey; formattedLabel: string; totalMinutes: number } {
  const baseISO = fromDateISO && fromDateISO >= todayISO ? fromDateISO : todayISO;
  const currentWeekDateSet = new Set(getCurrentWeekDays(todayISO).map((d) => d.dateISO));

  const weeklyGoalMin = Math.max(180, Number(data.settings.weeklyGoals.totalMinutes) || 420);
  const dailyTargetMin = Math.max(45, Math.round(weeklyGoalMin / 6));

  const candidates: Array<{
    dateISO: string;
    dayKey: DayOfWeekKey;
    totalMinutes: number;
    isRest: boolean;
  }> = [];

  for (let offset = 1; offset <= 14; offset++) {
    const dateISO = addDaysISO(baseISO, offset);
    const dayKey = getDayOfWeekKey(dateISO);
    const load = computeDailyLoadForDate(
      data,
      dateISO,
      currentWeekDateSet,
      testLookup,
      archivedSet,
      excludeTestId
    );
    candidates.push({
      dateISO,
      dayKey,
      totalMinutes: load.totalMinutes,
      isRest: load.isRest,
    });
  }

  const nonRest = candidates.filter((c) => !c.isRest);
  const pool = nonRest.length > 0 ? nonRest : candidates;

  const minLoad = Math.min(...pool.map((c) => c.totalMinutes));
  const underTarget = pool.filter((c) => c.totalMinutes < dailyTargetMin);

  let chosen = pool[0];
  if (underTarget.length > 0) {
    // Prefer the earliest non-rest day under target that is near the lowest load (within 15 min)
    const minUnderTarget = Math.min(...underTarget.map((c) => c.totalMinutes));
    chosen =
      underTarget.find((c) => c.totalMinutes <= minUnderTarget + 15) ||
      underTarget.reduce((best, cur) =>
        cur.totalMinutes < best.totalMinutes ? cur : best
      );
  } else {
    // All days are at or above target: pick the earliest day with minimum load
    chosen = pool.find((c) => c.totalMinutes === minLoad) || pool[0];
  }

  return {
    dateISO: chosen.dateISO,
    dayKey: chosen.dayKey,
    formattedLabel: `${formatTurkishShortDate(chosen.dateISO)} ${chosen.dayKey}`,
    totalMinutes: chosen.totalMinutes,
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
  targetDateISO: string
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

    const estMin = Math.max(
      1,
      Math.round(
        estimateTestMinutesExact(book.lesson, test.questionCount, prev.settings.paceTargets)
      )
    );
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
        estimatedMinutes: estMin,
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
