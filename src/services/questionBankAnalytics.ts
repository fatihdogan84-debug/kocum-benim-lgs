import {
  AppData,
  QuestionBankBook,
  QuestionBankLevel,
  QuestionBankProgressEntry,
  StudyLog,
  Subject,
} from '../types';

export interface BookSolveTimeMetrics {
  bookId: string;
  bookName: string;
  lesson: Subject;
  grade: 7 | 8;
  level: QuestionBankLevel;
  isArchived: boolean;
  /** Total tests defined in the book catalog */
  totalTests: number;
  /** Overall solved tests in the book (includes legacy & untimed for true book completion) */
  bookSolvedTests: number;
  /** Overall book completion percentage (0..100) */
  progressPct: number;
  /** Unsolved questions still remaining in this book */
  remainingQuestions: number;
  /** Solved tests inside the active report period (excludes legacy when date-filtered; includes untimed) */
  solvedTestsInScope: number;
  /** Timed solved tests (dur > 0, never solved_legacy) inside the active report scope */
  timedTests: number;
  /** Total timed solve minutes (actual study time only — NEVER includes 10-min inter-task breaks) */
  totalDurationMinutes: number;
  /** Total question count across timed tests only */
  timedQuestions: number;
  /** Average minutes per timed test (null if timedTests === 0) */
  avgMinutesPerTest: number | null;
  /** Average minutes per question across timed tests (null if timedQuestions === 0) */
  avgMinPerQuestion: number | null;
  /** Number of solved tests in scope that have D/Y score data */
  scoredTests: number;
  totalCorrect: number;
  totalWrong: number;
  totalBlank: number;
  totalScoredQuestions: number;
  /** Accuracy percentage across scored tests (null if no scored tests) */
  accuracyPct: number | null;
  /** Total net across scored tests (3 wrong = 1 right) */
  totalNet: number | null;
  /** Average net per scored test */
  avgNet: number | null;
  /** Estimated remaining minutes = remainingQuestions * avgMinPerQuestion (null if no timed data or 0 remaining) */
  estimatedRemainingMinutes: number | null;
}

export interface QuestionBankTimeAnalysisResult {
  books: BookSolveTimeMetrics[];
  timedBookCount: number;
  totalTimedTests: number;
  totalSolvedInScope: number;
  totalDurationMinutes: number;
  overallAvgMinPerQuestion: number | null;
  fastestBook: BookSolveTimeMetrics | null;
  mostTimeSpentBook: BookSolveTimeMetrics | null;
}

export interface QuestionBankTimeAnalysisOptions {
  books: QuestionBankBook[];
  questionBankProgress?: Record<string, QuestionBankProgressEntry>;
  studyLogs: StudyLog[];
  archivedBookIds?: string[];
  /** Optional inclusive date filter (YYYY-MM-DD). Omit both for All-Time analysis. */
  startISO?: string;
  endISO?: string;
  includeArchived?: boolean;
}

/**
 * Extracts book prefix before `-U` (e.g. "mat7-hiz-U1-T1" -> "mat7-hiz") as a fallback
 * when a testId exists in progress/studyLogs for a book not currently in catalog.
 */
function extractBookCodeFromTestId(testId: string): string {
  const idx = testId.indexOf('-U');
  if (idx > 0) return testId.slice(0, idx);
  return testId;
}

/**
 * Single-source, zero-double-counting Question Bank solve-time analysis.
 *
 * Guarantees:
 * - Never double-counts a `sourceTestId` that exists in both `questionBankProgress` and `studyLogs`.
 * - Strictly excludes `solved_legacy` ("Hızlı Kurulum: Önceden Çözüldü") and untimed (`dur <= 0`)
 *   tests from average test duration (`dk/test`) and speed (`dk/soru`) calculations.
 * - Never includes 10-minute inter-task transition breaks.
 */
export function computeQuestionBankTimeAnalysis(
  options: QuestionBankTimeAnalysisOptions
): QuestionBankTimeAnalysisResult {
  const {
    books,
    questionBankProgress = {},
    studyLogs,
    archivedBookIds = [],
    startISO,
    endISO,
    includeArchived = true,
  } = options;

  const archivedSet = new Set(archivedBookIds);
  const hasDateFilter = Boolean(startISO || endISO);
  const inDateRange = (iso?: string): boolean => {
    if (!hasDateFilter) return true;
    if (!iso) return false;
    if (startISO && iso < startISO) return false;
    if (endISO && iso > endISO) return false;
    return true;
  };

  // Index studyLogs by sourceTestId (single source lookup, preferring first positive-duration log)
  const studyLogByTestId = new Map<string, StudyLog>();
  for (const log of studyLogs) {
    if (!log.sourceTestId) continue;
    const existing = studyLogByTestId.get(log.sourceTestId);
    if (!existing) {
      studyLogByTestId.set(log.sourceTestId, log);
    } else if (existing.durationMinutes <= 0 && log.durationMinutes > 0) {
      studyLogByTestId.set(log.sourceTestId, log);
    }
  }

  const processedTestIds = new Set<string>();
  const bookMetricsList: BookSolveTimeMetrics[] = [];

  for (const book of books) {
    const isArchived = archivedSet.has(book.id);
    if (!includeArchived && isArchived) continue;

    let totalTests = 0;
    let bookSolvedTests = 0;
    let remainingQuestions = 0;

    let solvedTestsInScope = 0;
    let timedTests = 0;
    let totalDurationMinutes = 0;
    let timedQuestions = 0;

    let scoredTests = 0;
    let totalCorrect = 0;
    let totalWrong = 0;
    let totalBlank = 0;
    let totalScoredQuestions = 0;
    let netSum = 0;

    for (const unit of book.units) {
      for (const test of unit.tests) {
        totalTests += 1;
        processedTestIds.add(test.id);

        const entry = questionBankProgress[test.id];
        const linkedLog = studyLogByTestId.get(test.id);

        const status = entry?.s || (linkedLog ? 'solved' : 'unsolved');
        const isLegacy = status === 'solved_legacy';
        const isSolved = status === 'solved' || status === 'review_needed' || isLegacy;

        if (isSolved) {
          bookSolvedTests += 1;
        } else {
          remainingQuestions += Math.max(0, test.questionCount);
        }

        if (!isSolved) continue;

        // Legacy ("Önceden Çözüldü") has no completed date/duration:
        // counts in book completion (`bookSolvedTests`), included in All-Time solved count,
        // NEVER counted in timed duration or speed averages.
        if (isLegacy) {
          if (!hasDateFilter) {
            solvedTestsInScope += 1;
          }
          continue;
        }

        const effectiveDate = entry?.cd || linkedLog?.date;
        if (!inDateRange(effectiveDate)) continue;

        solvedTestsInScope += 1;

        // Single-source duration (NEVER add entry.dur + linkedLog.durationMinutes)
        const entryDur =
          typeof entry?.dur === 'number' && Number.isFinite(entry.dur) && entry.dur > 0
            ? entry.dur
            : 0;
        const logDur =
          typeof linkedLog?.durationMinutes === 'number' &&
          Number.isFinite(linkedLog.durationMinutes) &&
          linkedLog.durationMinutes > 0
            ? linkedLog.durationMinutes
            : 0;
        const effectiveDur = entryDur > 0 ? entryDur : logDur;

        if (effectiveDur > 0) {
          timedTests += 1;
          totalDurationMinutes += effectiveDur;
          const qForPace =
            test.questionCount > 0
              ? test.questionCount
              : Math.max(0, linkedLog?.totalQuestions || 0);
          timedQuestions += qForPace;
        }

        // Single-source D/Y/B score
        const entryHasScore =
          typeof entry?.c === 'number' || typeof entry?.w === 'number';
        const logHasScore =
          Boolean(linkedLog) &&
          (linkedLog!.correct > 0 || linkedLog!.wrong > 0 || linkedLog!.blank > 0);

        if (entryHasScore || logHasScore) {
          const c = entryHasScore
            ? Math.max(0, Math.round(entry?.c ?? 0))
            : Math.max(0, Math.round(linkedLog?.correct ?? 0));
          const w = entryHasScore
            ? Math.max(0, Math.round(entry?.w ?? 0))
            : Math.max(0, Math.round(linkedLog?.wrong ?? 0));
          const b = entryHasScore
            ? Math.max(
                0,
                Math.round(
                  typeof entry?.b === 'number'
                    ? entry.b
                    : Math.max(0, test.questionCount - (c + w))
                )
              )
            : Math.max(0, Math.round(linkedLog?.blank ?? 0));
          const denom = test.questionCount > 0 ? test.questionCount : c + w + b;
          if (denom > 0) {
            scoredTests += 1;
            totalCorrect += c;
            totalWrong += w;
            totalBlank += b;
            totalScoredQuestions += denom;
            netSum += c - w / 3;
          }
        }
      }
    }

    const progressPct =
      totalTests > 0 ? Math.round((bookSolvedTests / totalTests) * 100) : 0;
    const avgMinutesPerTest =
      timedTests > 0 ? Math.round((totalDurationMinutes / timedTests) * 10) / 10 : null;
    const avgMinPerQuestion =
      timedTests > 0 && timedQuestions > 0 && totalDurationMinutes > 0
        ? Math.round((totalDurationMinutes / timedQuestions) * 100) / 100
        : null;
    const accuracyPct =
      scoredTests > 0 && totalScoredQuestions > 0
        ? Math.round((totalCorrect / totalScoredQuestions) * 1000) / 10
        : null;
    const totalNet = scoredTests > 0 ? Math.round(netSum * 100) / 100 : null;
    const avgNet =
      scoredTests > 0 ? Math.round((netSum / scoredTests) * 100) / 100 : null;
    const estimatedRemainingMinutes =
      remainingQuestions > 0 && avgMinPerQuestion !== null && avgMinPerQuestion > 0
        ? Math.round(remainingQuestions * avgMinPerQuestion)
        : null;

    bookMetricsList.push({
      bookId: book.id,
      bookName: book.name,
      lesson: book.lesson,
      grade: book.grade,
      level: book.level,
      isArchived,
      totalTests,
      bookSolvedTests,
      progressPct,
      remainingQuestions,
      solvedTestsInScope,
      timedTests,
      totalDurationMinutes: Math.round(totalDurationMinutes * 10) / 10,
      timedQuestions,
      avgMinutesPerTest,
      avgMinPerQuestion,
      scoredTests,
      totalCorrect,
      totalWrong,
      totalBlank,
      totalScoredQuestions,
      accuracyPct,
      totalNet,
      avgNet,
      estimatedRemainingMinutes,
    });
  }

  // Fallback for orphan sourceTestId records whose book was removed or not yet loaded in catalog
  const orphanByCode = new Map<
    string,
    {
      bookName: string;
      lesson: Subject;
      solvedInScope: number;
      timedTests: number;
      totalDurationMinutes: number;
      timedQuestions: number;
      scoredTests: number;
      totalCorrect: number;
      totalWrong: number;
      totalBlank: number;
      totalScoredQuestions: number;
      netSum: number;
    }
  >();

  const orphanTestIds = new Set<string>([
    ...Object.keys(questionBankProgress),
    ...Array.from(studyLogByTestId.keys()),
  ]);

  for (const testId of orphanTestIds) {
    if (processedTestIds.has(testId)) continue;
    const entry = questionBankProgress[testId];
    const linkedLog = studyLogByTestId.get(testId);
    const status = entry?.s || (linkedLog ? 'solved' : 'unsolved');
    if (status !== 'solved' && status !== 'review_needed') continue;
    const effectiveDate = entry?.cd || linkedLog?.date;
    if (!inDateRange(effectiveDate)) continue;

    const entryDur =
      typeof entry?.dur === 'number' && Number.isFinite(entry.dur) && entry.dur > 0
        ? entry.dur
        : 0;
    const logDur =
      typeof linkedLog?.durationMinutes === 'number' &&
      Number.isFinite(linkedLog.durationMinutes) &&
      linkedLog.durationMinutes > 0
        ? linkedLog.durationMinutes
        : 0;
    const effectiveDur = entryDur > 0 ? entryDur : logDur;
    if (effectiveDur <= 0 && !linkedLog) continue;

    const code = extractBookCodeFromTestId(testId);
    const derivedName = linkedLog?.topic
      ? linkedLog.topic.split('·')[0].trim() || code
      : code;
    const derivedLesson: Subject = linkedLog?.subject || 'Diğer';

    let bucket = orphanByCode.get(code);
    if (!bucket) {
      bucket = {
        bookName: derivedName,
        lesson: derivedLesson,
        solvedInScope: 0,
        timedTests: 0,
        totalDurationMinutes: 0,
        timedQuestions: 0,
        scoredTests: 0,
        totalCorrect: 0,
        totalWrong: 0,
        totalBlank: 0,
        totalScoredQuestions: 0,
        netSum: 0,
      };
      orphanByCode.set(code, bucket);
    }

    bucket.solvedInScope += 1;
    if (effectiveDur > 0) {
      bucket.timedTests += 1;
      bucket.totalDurationMinutes += effectiveDur;
      bucket.timedQuestions += Math.max(0, linkedLog?.totalQuestions || 0);
    }

    const entryHasScore = typeof entry?.c === 'number' || typeof entry?.w === 'number';
    const logHasScore =
      Boolean(linkedLog) &&
      (linkedLog!.correct > 0 || linkedLog!.wrong > 0 || linkedLog!.blank > 0);
    if (entryHasScore || logHasScore) {
      const c = entryHasScore
        ? Math.max(0, Math.round(entry?.c ?? 0))
        : Math.max(0, Math.round(linkedLog?.correct ?? 0));
      const w = entryHasScore
        ? Math.max(0, Math.round(entry?.w ?? 0))
        : Math.max(0, Math.round(linkedLog?.wrong ?? 0));
      const b = entryHasScore
        ? Math.max(0, Math.round(entry?.b ?? 0))
        : Math.max(0, Math.round(linkedLog?.blank ?? 0));
      const denom = Math.max(linkedLog?.totalQuestions || 0, c + w + b);
      if (denom > 0) {
        bucket.scoredTests += 1;
        bucket.totalCorrect += c;
        bucket.totalWrong += w;
        bucket.totalBlank += b;
        bucket.totalScoredQuestions += denom;
        bucket.netSum += c - w / 3;
      }
    }
  }

  for (const [code, bucket] of orphanByCode.entries()) {
    const avgMinutesPerTest =
      bucket.timedTests > 0
        ? Math.round((bucket.totalDurationMinutes / bucket.timedTests) * 10) / 10
        : null;
    const avgMinPerQuestion =
      bucket.timedTests > 0 &&
      bucket.timedQuestions > 0 &&
      bucket.totalDurationMinutes > 0
        ? Math.round((bucket.totalDurationMinutes / bucket.timedQuestions) * 100) / 100
        : null;
    const accuracyPct =
      bucket.scoredTests > 0 && bucket.totalScoredQuestions > 0
        ? Math.round((bucket.totalCorrect / bucket.totalScoredQuestions) * 1000) / 10
        : null;

    bookMetricsList.push({
      bookId: code,
      bookName: bucket.bookName,
      lesson: bucket.lesson,
      grade: 7,
      level: 'Orta',
      isArchived: false,
      totalTests: bucket.solvedInScope,
      bookSolvedTests: bucket.solvedInScope,
      progressPct: 100,
      remainingQuestions: 0,
      solvedTestsInScope: bucket.solvedInScope,
      timedTests: bucket.timedTests,
      totalDurationMinutes: Math.round(bucket.totalDurationMinutes * 10) / 10,
      timedQuestions: bucket.timedQuestions,
      avgMinutesPerTest,
      avgMinPerQuestion,
      scoredTests: bucket.scoredTests,
      totalCorrect: bucket.totalCorrect,
      totalWrong: bucket.totalWrong,
      totalBlank: bucket.totalBlank,
      totalScoredQuestions: bucket.totalScoredQuestions,
      accuracyPct,
      totalNet: bucket.scoredTests > 0 ? Math.round(bucket.netSum * 100) / 100 : null,
      avgNet:
        bucket.scoredTests > 0
          ? Math.round((bucket.netSum / bucket.scoredTests) * 100) / 100
          : null,
      estimatedRemainingMinutes: null,
    });
  }

  const timedBooks = bookMetricsList.filter((b) => b.timedTests > 0);
  const totalTimedTests = timedBooks.reduce((s, b) => s + b.timedTests, 0);
  const totalSolvedInScope = bookMetricsList.reduce((s, b) => s + b.solvedTestsInScope, 0);
  const totalDurationMinutes =
    Math.round(timedBooks.reduce((s, b) => s + b.totalDurationMinutes, 0) * 10) / 10;
  const totalTimedQuestions = timedBooks.reduce((s, b) => s + b.timedQuestions, 0);
  const overallAvgMinPerQuestion =
    totalTimedQuestions > 0 && totalDurationMinutes > 0
      ? Math.round((totalDurationMinutes / totalTimedQuestions) * 100) / 100
      : null;

  const booksWithPace = timedBooks.filter((b) => b.avgMinPerQuestion !== null);
  const fastestBook =
    booksWithPace.length > 0
      ? booksWithPace.reduce((best, cur) =>
          (cur.avgMinPerQuestion ?? Infinity) < (best.avgMinPerQuestion ?? Infinity)
            ? cur
            : best
        )
      : null;

  const mostTimeSpentBook =
    timedBooks.length > 0
      ? timedBooks.reduce((best, cur) =>
          cur.totalDurationMinutes > best.totalDurationMinutes ? cur : best
        )
      : null;

  return {
    books: bookMetricsList,
    timedBookCount: timedBooks.length,
    totalTimedTests,
    totalSolvedInScope,
    totalDurationMinutes,
    overallAvgMinPerQuestion,
    fastestBook,
    mostTimeSpentBook,
  };
}

/**
 * Convenience lookup map keyed by bookId for displaying single-line time badges on Question Bank cards.
 */
export function buildBookTimeMetricsMap(
  data: Pick<AppData, 'questionBankProgress' | 'studyLogs' | 'archivedBookIds'>,
  books: QuestionBankBook[]
): Map<string, BookSolveTimeMetrics> {
  const analysis = computeQuestionBankTimeAnalysis({
    books,
    questionBankProgress: data.questionBankProgress,
    studyLogs: data.studyLogs,
    archivedBookIds: data.archivedBookIds,
    includeArchived: true,
  });
  const map = new Map<string, BookSolveTimeMetrics>();
  for (const row of analysis.books) {
    map.set(row.bookId, row);
  }
  return map;
}
