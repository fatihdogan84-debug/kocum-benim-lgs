import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookMarked,
  BookOpen,
  Calendar,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardCheck,
  Clock,
  Coffee,
  Compass,
  Download,
  Edit3,
  Flame,
  Gauge,
  Layers,
  Lightbulb,
  MessageSquarePlus,
  Play,
  Plus,
  Quote,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppData,
  CoachObservation,
  DailyFocusItem,
  DayOfWeekKey,
  MockExamTaskPrefill,
  MotivationQuote,
  NavTab,
  PlannerTask,
  QuestionBankBook,
  QuestionBankProgressEntry,
} from '../types';
import {
  addDaysISO,
  advanceWrongReviewRecord,
  calculateMockSummary,
  calculateWeeklyStreak,
  daysBetweenISO,
  formatDensityPct,
  formatMinutesReadable,
  formatTRNumber,
  formatTurkishDate,
  formatTurkishShortDate,
  getActiveSeasonInfo,
  getBackupReminderStatus,
  getDailyFreeTimeTagLabel,
  getDayLoadSummary,
  getDayOfWeekKey,
  getDensityVisualStyle,
  getExamPrepProgress,
  getExamTypeLabel,
  getSubjectTargetPace,
  getTodayISO,
  isMockExamTask,
  isPaceEligibleStudyLog,
  resolvePlannerTaskDateISO,
  toggleRestDayInAppData,
} from '../utils/calculations';
import { getSubjectIdentity } from '../utils/subjectStyles';
import { getDailyQuoteIndex, MOTIVATION_QUOTES } from '../data/motivationQuotes';
import { aiService } from '../services/aiService';
import { SubjectBreakdownCard } from './SubjectBreakdownCard';
import { WrongReviewItemRow } from './WrongReviewQuickModal';
import {
  applyBookMetaOverrides,
  loadCachedCatalog,
  loadHybridCatalog,
  QB_CATALOG_UPDATED_EVENT,
} from '../services/questionBankService';
import {
  buildTestLookup,
  QuestionBankTestMeta,
  syncCompleteTaskWithResultInAppData,
  syncSolveTestInAppData,
} from '../services/questionBankSync';
import { QuestionBankSolveModal } from './QuestionBankSolveModal';
import {
  StudentTaskDetailModal,
  StudentTaskDetailTarget,
} from './StudentTaskDetailModal';
import {
  TaskCompletionContext,
  TaskCompletionModal,
  TaskCompletionPayload,
} from './TaskCompletionModal';
import { getAvatarOption, PersonalizationPrefs } from '../utils/personalization';

interface DashboardViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  onNavigate: (tab: NavTab) => void;
  onQuickExport: () => void;
  onOpenPeriodSummary?: () => void;
  isCloudMode?: boolean;
  onOpenAssignedQuestionBanks?: () => void;
  onOpenWrittenExam?: (examId: string) => void;
  onOpenMockExams?: (examId?: string) => void;
  onOpenMockExamEntry?: (prefill: Omit<MockExamTaskPrefill, 'nonce'>) => void;
  onOpenReadingArchive?: () => void;
  onCelebrate?: (message: string, subtitle?: string) => void;
  personalization?: PersonalizationPrefs;
  onStartTaskTimer?: (ctx: TaskCompletionContext) => void;
  onCompleteTaskDirect?: (payload: TaskCompletionPayload) => void;
}

const ENERGY_LABELS: Record<number, string> = {
  1: 'Çok Yorgun',
  2: 'Düşük',
  3: 'Dengeli',
  4: 'Odaklı',
  5: 'Zinde',
};

const OBSERVATION_CATEGORIES: CoachObservation['category'][] = [
  'Hız & Strateji',
  'Yazılı Hazırlık',
  'Motivasyon & Denge',
  'Hata Analizi',
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  data,
  onUpdateData,
  onNavigate,
  onQuickExport,
  onOpenPeriodSummary,
  isCloudMode = false,
  onOpenAssignedQuestionBanks,
  onOpenWrittenExam,
  onOpenMockExams,
  onOpenMockExamEntry,
  onOpenReadingArchive,
  onCelebrate,
  personalization,
  onStartTaskTimer,
  onCompleteTaskDirect,
}) => {
  const todayISO = getTodayISO();
  const isCoach = data.role === 'coach';
  const completedBooksCount = (data.completedBooks || []).length;
  const openReadingArchive = () => {
    if (onOpenReadingArchive) {
      onOpenReadingArchive();
    } else {
      onNavigate('study-log');
    }
  };

  const [qbCatalogBooks, setQbCatalogBooks] = useState<QuestionBankBook[]>(() =>
    loadCachedCatalog()
  );
  const [solveTarget, setSolveTarget] = useState<QuestionBankTestMeta | null>(null);
  const [studentDetailTarget, setStudentDetailTarget] =
    useState<StudentTaskDetailTarget | null>(null);
  const [manualCompleteContext, setManualCompleteContext] =
    useState<TaskCompletionContext | null>(null);
  const [showStudentAnalytics, setShowStudentAnalytics] = useState(false);

  useEffect(() => {
    let active = true;
    loadHybridCatalog(isCloudMode)
      .then((res) => {
        if (active) setQbCatalogBooks(res.books);
      })
      .catch(() => {
        // Keep cached catalog gracefully
      });
    return () => {
      active = false;
    };
  }, [isCloudMode]);

  useEffect(() => {
    const handleCatalogUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ books?: QuestionBankBook[] }>).detail;
      if (Array.isArray(detail?.books)) {
        setQbCatalogBooks(detail.books);
      }
    };
    window.addEventListener(QB_CATALOG_UPDATED_EVENT, handleCatalogUpdate);
    return () => window.removeEventListener(QB_CATALOG_UPDATED_EVENT, handleCatalogUpdate);
  }, []);

  const effectiveQbBooks = useMemo(
    () => qbCatalogBooks.map((b) => applyBookMetaOverrides(b, data.bookMetaOverrides)),
    [qbCatalogBooks, data.bookMetaOverrides]
  );

  const testLookup = useMemo(() => buildTestLookup(effectiveQbBooks), [effectiveQbBooks]);
  const archivedSet = useMemo(
    () => new Set(data.archivedBookIds || []),
    [data.archivedBookIds]
  );
  const mockExamById = useMemo(
    () => new Map(data.mockExams.map((m) => [m.id, m])),
    [data.mockExams]
  );

  const todayLoad = useMemo(
    () =>
      getDayLoadSummary(data, todayISO, {
        testLookup,
        archivedSet,
        todayISO,
      }),
    [data, todayISO, testLookup, archivedSet]
  );

  const todayAssignedQb = useMemo(() => {
    const progress = data.questionBankProgress || {};
    const lookup = testLookup;
    let testCount = 0;
    let remainingQuestions = 0;
    const assignedItems: Array<{
      testId: string;
      meta: QuestionBankTestMeta;
      estimatedMinutes: number;
    }> = [];

    for (const [testId, entry] of Object.entries(progress)) {
      if (entry.s !== 'assigned' || entry.at !== todayISO) continue;
      const meta = lookup.get(testId);
      if (meta) {
        if (archivedSet.has(meta.book.id)) continue;
        testCount += 1;
        remainingQuestions += meta.test.questionCount;
        const pace = getSubjectTargetPace(meta.book.lesson, data.settings.paceTargets);
        assignedItems.push({
          testId,
          meta,
          estimatedMinutes: Math.max(5, Math.round(meta.test.questionCount * pace)),
        });
      } else {
        const linkedTask = data.plannerTasks.find(
          (t) => t.sourceTestId === testId && !t.completed
        );
        const qCount = linkedTask?.targetQuestions || 10;
        const subj = linkedTask?.subject || 'Matematik';
        const pace = getSubjectTargetPace(subj, data.settings.paceTargets);
        testCount += 1;
        remainingQuestions += linkedTask?.targetQuestions || 0;
        assignedItems.push({
          testId,
          meta: {
            book: {
              id: 'linked-book',
              name: subj,
              lesson: subj,
              grade: 7,
              level: 'Orta',
              units: [],
              updatedAt: new Date().toISOString(),
            },
            unitName: '',
            test: {
              id: testId,
              name: linkedTask?.title || 'Atanan Test',
              questionCount: Math.max(1, qCount),
            },
          },
          estimatedMinutes: linkedTask?.estimatedMinutes || Math.max(5, Math.round(qCount * pace)),
        });
      }
    }
    return { testCount, remainingQuestions, assignedItems };
  }, [
    data.questionBankProgress,
    archivedSet,
    data.plannerTasks,
    data.settings.paceTargets,
    testLookup,
    todayISO,
  ]);

  const [showAllSeasons, setShowAllSeasons] = useState(false);
  const [newFocusText, setNewFocusText] = useState('');
  const [editingVision, setEditingVision] = useState(false);
  const [visionSchoolsInput, setVisionSchoolsInput] = useState(
    data.settings.visionBoard.targetSchools.join(', ')
  );
  const [visionNoteInput, setVisionNoteInput] = useState(
    data.settings.visionBoard.visionNote
  );
  const [visionPercentileInput, setVisionPercentileInput] = useState(
    data.settings.visionBoard.targetPercentile || '%0,5'
  );

  // Coach observation form state
  const [obsCategory, setObsCategory] =
    useState<CoachObservation['category']>('Hız & Strateji');
  const [obsNote, setObsNote] = useState('');

  // 5-second Undo toast for quick deletions in Coach mode
  const [undoToast, setUndoToast] = useState<{
    message: string;
    onUndo: () => void;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const triggerUndoToast = (message: string, onUndo: () => void) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoToast({ message, onUndo });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
      undoTimerRef.current = null;
    }, 5000);
  };

  // Daily Motivation Quote state (deterministic per date, with shuffle & optional AI)
  const [quoteIdx, setQuoteIdx] = useState<number>(() => getDailyQuoteIndex(todayISO));
  const [aiQuote, setAiQuote] = useState<MotivationQuote | null>(null);
  const [aiQuoteLoading, setAiQuoteLoading] = useState(false);
  const [aiQuoteError, setAiQuoteError] = useState<string | null>(null);

  const currentQuote: MotivationQuote = aiQuote ?? MOTIVATION_QUOTES[quoteIdx];

  const handleShuffleQuote = () => {
    setAiQuote(null);
    setAiQuoteError(null);
    setQuoteIdx((prev) => {
      if (MOTIVATION_QUOTES.length <= 1) return 0;
      let next = Math.floor(Math.random() * MOTIVATION_QUOTES.length);
      if (next === prev) next = (prev + 1) % MOTIVATION_QUOTES.length;
      return next;
    });
  };

  const handleRequestAiQuote = async () => {
    setAiQuoteLoading(true);
    setAiQuoteError(null);
    try {
      const res = await aiService.generateMotivationQuote([currentQuote.author]);
      if (res.text && res.author) {
        setAiQuote({
          id: `ai-q-${Date.now()}`,
          text: res.text,
          author: res.author,
        });
      }
    } catch (err) {
      setAiQuoteError(
        err instanceof Error ? err.message : 'Yeni söz alınırken bir hata oluştu.'
      );
    } finally {
      setAiQuoteLoading(false);
    }
  };

  const seasonInfo = useMemo(
    () => getActiveSeasonInfo(data.settings.seasons, todayISO),
    [data.settings.seasons, todayISO]
  );

  const backupStatus = useMemo(
    () => getBackupReminderStatus(data, todayISO),
    [
      data.studyLogs.length,
      data.readingLogs.length,
      data.writtenExams.length,
      data.mockExams.length,
      data.lastBackupAt,
      todayISO,
    ]
  );

  const todayCheckIn = data.dailyCheckIns[todayISO] ?? {
    date: todayISO,
    energyLevel: 3,
    focusItems: [],
  };

  const todayDayKey = useMemo(() => getDayOfWeekKey(todayISO), [todayISO]);

  const streakInfo = useMemo(
    () => calculateWeeklyStreak(data, todayISO),
    [data, todayISO]
  );

  const todayIsRestDay =
    streakInfo.days.find((d) => d.isToday)?.isRest ??
    (data.restDays.includes(todayISO) || data.weeklyRestDayKeys.includes(todayDayKey));

  const weeklyRhythmStats = useMemo(() => {
    const studiedDaysCount = streakInfo.days.filter((d) => d.hasActivity).length;
    const restDaysCount = streakInfo.days.filter((d) => d.isRest).length;
    const plannedStudyDaysCount = Math.max(0, 7 - restDaysCount);
    const totalTasks = data.plannerTasks.length;
    const completedTasks = data.plannerTasks.filter((t) => t.completed).length;
    const planCompletionPct =
      totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
    return {
      studiedDaysCount,
      restDaysCount,
      plannedStudyDaysCount,
      totalTasks,
      completedTasks,
      planCompletionPct,
    };
  }, [streakInfo.days, data.plannerTasks]);

  // Weekly metrics (last 7 days)
  const weeklyMetrics = useMemo(() => {
    const startISO = addDaysISO(todayISO, -6);
    const weekStudies = data.studyLogs.filter((l) => l.date >= startISO);
    const weekReadings = data.readingLogs.filter((r) => r.date >= startISO);

    const totalMinutes = weekStudies.reduce((sum, s) => sum + s.durationMinutes, 0);
    const timedLogs = weekStudies.filter((s) => isPaceEligibleStudyLog(s));
    const timedMinutes = timedLogs.reduce((sum, s) => sum + s.durationMinutes, 0);
    const timedQuestions = timedLogs.reduce((sum, s) => sum + s.totalQuestions, 0);
    const avgPace = timedQuestions > 0 ? timedMinutes / timedQuestions : null;

    const totalPages = weekReadings.reduce((sum, r) => sum + r.pages, 0);

    const causeMap: Record<string, number> = {};
    for (const log of weekStudies) {
      for (const c of log.errorCauses) {
        causeMap[c] = (causeMap[c] || 0) + 1;
      }
    }
    const topCauseEntry = Object.entries(causeMap).sort((a, b) => b[1] - a[1])[0];

    return {
      totalMinutes,
      totalQuestions: weekStudies.reduce((sum, s) => sum + s.totalQuestions, 0),
      avgPace,
      totalPages,
      topCause: topCauseEntry ? topCauseEntry[0] : 'Henüz hata kaydı yok',
      topCauseCount: topCauseEntry ? topCauseEntry[1] : 0,
    };
  }, [data.studyLogs, data.readingLogs, todayISO]);

  // Upcoming written exams within 14 days + fallback next closest exam beyond 14 days (Europe/Istanbul)
  const { upcomingExams14d, nextUpcomingExamBeyond14d } = useMemo(() => {
    const allUpcoming = data.writtenExams
      .filter((e) => e.actualGrade === null || e.actualGrade === undefined)
      .map((e) => ({
        exam: e,
        daysLeft: daysBetweenISO(todayISO, e.date),
        progress: getExamPrepProgress(e),
      }))
      .filter((item) => item.daysLeft >= 0)
      .sort((a, b) => a.daysLeft - b.daysLeft);

    const within14 = allUpcoming.filter((item) => item.daysLeft <= 14);
    const nextBeyond =
      within14.length === 0 ? allUpcoming.find((item) => item.daysLeft > 14) || null : null;

    return {
      upcomingExams14d: within14,
      nextUpcomingExamBeyond14d: nextBeyond,
    };
  }, [data.writtenExams, todayISO]);

  // Due or overdue wrong-review items (Europe/Istanbul)
  const dueWrongReviews = useMemo(() => {
    return (data.wrongReviews || [])
      .filter((r) => r.stage !== 'done' && r.nextReviewDate <= todayISO)
      .sort((a, b) => a.nextReviewDate.localeCompare(b.nextReviewDate));
  }, [data.wrongReviews, todayISO]);

  const handleAdvanceWrongReview = (id: string) => {
    onUpdateData((prev) => ({
      ...prev,
      wrongReviews: (prev.wrongReviews || []).map((r) =>
        r.id === id ? advanceWrongReviewRecord(r, todayISO) : r
      ),
    }));
  };

  const handleDeleteWrongReview = (id: string) => {
    const removed = (data.wrongReviews || []).find((r) => r.id === id);
    const removedIdx = (data.wrongReviews || []).findIndex((r) => r.id === id);
    onUpdateData((prev) => ({
      ...prev,
      wrongReviews: (prev.wrongReviews || []).filter((r) => r.id !== id),
    }));
    if (removed) {
      triggerUndoToast('Yanlış tekrar kaydı silindi.', () => {
        onUpdateData((prev) => {
          if ((prev.wrongReviews || []).some((r) => r.id === removed.id)) return prev;
          const next = [...(prev.wrongReviews || [])];
          const insertAt = Math.min(Math.max(0, removedIdx), next.length);
          next.splice(insertAt, 0, removed);
          return { ...prev, wrongReviews: next };
        });
      });
    }
  };

  const handleSetEnergy = (level: number) => {
    onUpdateData((prev) => ({
      ...prev,
      dailyCheckIns: {
        ...prev.dailyCheckIns,
        [todayISO]: {
          ...(prev.dailyCheckIns[todayISO] ?? { date: todayISO, focusItems: [] }),
          energyLevel: level,
        },
      },
    }));
  };

  const handleToggleFocus = (id: string) => {
    const target = todayCheckIn.focusItems.find((f) => f.id === id);
    const willComplete = target ? !target.completed : false;
    onUpdateData((prev) => {
      const current = prev.dailyCheckIns[todayISO] ?? {
        date: todayISO,
        energyLevel: 3,
        focusItems: [],
      };
      return {
        ...prev,
        dailyCheckIns: {
          ...prev.dailyCheckIns,
          [todayISO]: {
            ...current,
            focusItems: current.focusItems.map((f) =>
              f.id === id ? { ...f, completed: !f.completed } : f
            ),
          },
        },
      };
    });
    if (willComplete && target) {
      const remaining = todayCheckIn.focusItems.filter((f) => f.id !== id && !f.completed).length;
      if (remaining === 0 && todayCheckIn.focusItems.length > 0) {
        onCelebrate?.('Günün tüm ana odakları tamamlandı!', 'Süper disiplin — kendine küçük bir mola verebilirsin.');
      } else {
        onCelebrate?.('Harika! Odak maddesi tamamlandı.', target.text);
      }
    }
  };

  // Student "Bugün" daily items (deduplicating QB tasks already rendered as rich test cards,
  // and surfacing today's scheduled Mock Exam tasks first)
  const todayPlanSummary = useMemo(() => {
    const assignedTestIds = new Set(todayAssignedQb.assignedItems.map((i) => i.testId));
    const filteredTodayTasks = data.plannerTasks.filter((task) => {
      if (task.day === 'pool') return false;
      const resolvedISO = resolvePlannerTaskDateISO(task, todayISO);
      if (resolvedISO !== todayISO) return false;
      if (task.sourceTestId && assignedTestIds.has(task.sourceTestId)) return false;
      return true;
    });

    const todayMockTasks = filteredTodayTasks
      .filter((t) => isMockExamTask(t))
      .sort((a, b) => Number(a.completed) - Number(b.completed));
    const todayRegularTasks = filteredTodayTasks
      .filter((t) => !isMockExamTask(t))
      .sort((a, b) => Number(a.completed) - Number(b.completed));
    const todayTasks = [...todayMockTasks, ...todayRegularTasks];

    const pendingTasks = todayTasks.filter((t) => !t.completed);
    const completedTasks = todayTasks.filter((t) => t.completed);

    // Count QB tests solved today for completion progress
    const solvedTodayQbCount = Object.values(data.questionBankProgress || {}).filter(
      (entry) => entry.s === 'solved' && entry.at === todayISO
    ).length;

    const remainingCount = pendingTasks.length + todayAssignedQb.assignedItems.length;
    const completedCount = completedTasks.length + solvedTodayQbCount;
    const totalCount = remainingCount + completedCount;

    const todayReadingPages = data.readingLogs
      .filter((r) => r.date === todayISO)
      .reduce((sum, r) => sum + r.pages, 0);
    const dailyReadingTarget = Math.max(
      10,
      Math.round((data.settings.weeklyGoals.readingPages || 140) / 7)
    );
    const readingPct = Math.min(100, Math.round((todayReadingPages / dailyReadingTarget) * 100));

    return {
      todayTasks,
      todayMockTasks,
      todayRegularTasks,
      pendingTasks,
      completedTasks,
      remainingCount,
      completedCount,
      totalCount,
      todayReadingPages,
      dailyReadingTarget,
      readingPct,
    };
  }, [
    data.plannerTasks,
    data.questionBankProgress,
    data.readingLogs,
    data.settings.weeklyGoals.readingPages,
    todayAssignedQb.assignedItems,
    todayISO,
  ]);

  const openStudentQbDetail = (item: {
    testId: string;
    meta: QuestionBankTestMeta;
    estimatedMinutes: number;
  }) => {
    const linkedTask = data.plannerTasks.find((t) => t.sourceTestId === item.testId);
    setStudentDetailTarget({
      taskId: linkedTask?.id,
      title: item.meta.test.name,
      subject: item.meta.book.lesson,
      completed: false,
      sourceTestId: item.testId,
      questionCount: item.meta.test.questionCount,
      estimatedMinutes: linkedTask?.estimatedMinutes || item.estimatedMinutes,
      assignedDayLabel: `Bugün (${formatTurkishShortDate(todayISO)})`,
      assignedDateISO: todayISO,
      bookName: item.meta.book.name,
      unitName: item.meta.unitName,
      testName: item.meta.test.name,
      testMeta: item.meta,
    });
  };

  const openStudentPlannerTaskDetail = (task: PlannerTask) => {
    const mockTask = isMockExamTask(task);
    const linkedMock =
      mockTask && task.linkedExamId ? mockExamById.get(task.linkedExamId) : undefined;
    const linkedMockSummary = linkedMock ? calculateMockSummary(linkedMock) : null;
    const resolvedDateISO = resolvePlannerTaskDateISO(task, todayISO) || todayISO;

    const meta = task.sourceTestId ? testLookup.get(task.sourceTestId) || null : null;
    const progressEntry = task.sourceTestId
      ? data.questionBankProgress?.[task.sourceTestId]
      : undefined;
    const matchedLog = data.studyLogs.find(
      (l) =>
        (task.sourceTestId && l.sourceTestId === task.sourceTestId) ||
        l.sourceTaskId === task.id
    );

    setStudentDetailTarget({
      taskId: task.id,
      title: task.title,
      subject: task.subject,
      completed: task.completed,
      sourceTestId: task.sourceTestId,
      taskKind: mockTask ? 'mock_exam' : task.taskKind,
      examType: mockTask ? task.examType || 'standard_lgs' : undefined,
      linkedExamId: mockTask ? task.linkedExamId : undefined,
      assignedDateISO: resolvedDateISO,
      questionCount:
        linkedMockSummary?.totalQuestions ?? meta?.test.questionCount ?? task.targetQuestions,
      estimatedMinutes: task.estimatedMinutes,
      assignedDayLabel: `Bugün (${formatTurkishShortDate(todayISO)})`,
      isWrittenExamPrep: task.isWrittenExamPrep,
      note: task.note,
      bookName: meta?.book.name,
      unitName: meta?.unitName,
      testName: meta?.test.name,
      testMeta: meta,
      completedDurationMinutes:
        task.completedDurationMinutes ??
        linkedMock?.durationMinutes ??
        (typeof progressEntry?.dur === 'number' && progressEntry.dur > 0
          ? Math.round(progressEntry.dur)
          : undefined) ??
        (matchedLog && matchedLog.durationMinutes > 0 ? matchedLog.durationMinutes : undefined),
      completedCorrect:
        task.completedCorrect ??
        linkedMockSummary?.totalCorrect ??
        (typeof progressEntry?.c === 'number' ? progressEntry.c : undefined) ??
        (matchedLog && matchedLog.totalQuestions > 0 ? matchedLog.correct : undefined),
      completedWrong:
        task.completedWrong ??
        linkedMockSummary?.totalWrong ??
        (typeof progressEntry?.w === 'number' ? progressEntry.w : undefined) ??
        (matchedLog && matchedLog.totalQuestions > 0 ? matchedLog.wrong : undefined),
      completedBlank:
        task.completedBlank ??
        linkedMockSummary?.totalBlank ??
        (typeof progressEntry?.b === 'number' ? progressEntry.b : undefined) ??
        (matchedLog && matchedLog.totalQuestions > 0 ? matchedLog.blank : undefined),
      completedAt: task.completedAt || linkedMock?.date || progressEntry?.cd || matchedLog?.date,
      linkedMockNet: linkedMockSummary?.totalNet,
      linkedMockSuccessPct: linkedMockSummary?.successPct,
      linkedMockDurationMinutes: linkedMock?.durationMinutes,
      linkedMockTotalQuestions: linkedMockSummary?.totalQuestions,
    });
  };

  const toCompletionContext = (target: StudentTaskDetailTarget): TaskCompletionContext => ({
    taskId: target.taskId,
    taskTitle: target.title,
    subject: target.subject,
    sourceTestId: target.sourceTestId,
    taskKind: target.taskKind,
    examType: target.examType,
    assignedDateISO: target.assignedDateISO,
    note: target.note,
    questionCount: target.questionCount,
    estimatedMinutes: target.estimatedMinutes,
    assignedDay: target.assignedDayLabel,
    isWrittenExamPrep: target.isWrittenExamPrep,
    bookName: target.bookName,
    unitName: target.unitName,
    testName: target.testName,
    testMeta: target.testMeta,
  });

  const handleConfirmDashboardSolve = (testId: string, entry: QuestionBankProgressEntry) => {
    const meta = solveTarget;
    if (!meta || meta.test.id !== testId) return;
    onUpdateData((prev) => syncSolveTestInAppData(prev, meta, entry));
    setSolveTarget(null);
    const remainingAfter = todayPlanSummary.remainingCount - 1;
    if (remainingAfter <= 0 && todayPlanSummary.totalCount > 0) {
      onCelebrate?.('Bugünün tüm test ve görevleri bitti!', `${meta.test.name} kaydedildi.`);
    } else {
      onCelebrate?.('Test tamamlandı!', `${meta.book.lesson} · ${meta.test.name}`);
    }
  };

  const handleAddFocus = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFocusText.trim();
    if (!trimmed) return;
    onUpdateData((prev) => {
      const current = prev.dailyCheckIns[todayISO] ?? {
        date: todayISO,
        energyLevel: 3,
        focusItems: [],
      };
      return {
        ...prev,
        dailyCheckIns: {
          ...prev.dailyCheckIns,
          [todayISO]: {
            ...current,
            focusItems: [
              ...current.focusItems,
              { id: `fi-${Date.now()}`, text: trimmed, completed: false },
            ],
          },
        },
      };
    });
    setNewFocusText('');
  };

  const handleRemoveFocus = (id: string) => {
    const removedItem: DailyFocusItem | undefined = todayCheckIn.focusItems.find(
      (f) => f.id === id
    );
    const removedIdx = todayCheckIn.focusItems.findIndex((f) => f.id === id);

    onUpdateData((prev) => {
      const current = prev.dailyCheckIns[todayISO];
      if (!current) return prev;
      return {
        ...prev,
        dailyCheckIns: {
          ...prev.dailyCheckIns,
          [todayISO]: {
            ...current,
            focusItems: current.focusItems.filter((f) => f.id !== id),
          },
        },
      };
    });

    if (removedItem) {
      triggerUndoToast('Günlük odak maddesi silindi.', () => {
        onUpdateData((prev) => {
          const current = prev.dailyCheckIns[todayISO] ?? {
            date: todayISO,
            energyLevel: 3,
            focusItems: [],
          };
          if (current.focusItems.some((f) => f.id === removedItem.id)) return prev;
          const nextItems = [...current.focusItems];
          const insertAt = Math.min(Math.max(0, removedIdx), nextItems.length);
          nextItems.splice(insertAt, 0, removedItem);
          return {
            ...prev,
            dailyCheckIns: {
              ...prev.dailyCheckIns,
              [todayISO]: {
                ...current,
                focusItems: nextItems,
              },
            },
          };
        });
      });
    }
  };

  const handleToggleDayRest = (dateISO: string, dayKey: DayOfWeekKey) => {
    onUpdateData((prev) => toggleRestDayInAppData(prev, dateISO, dayKey));
  };

  const handleToggleTodayRestDay = () => {
    onUpdateData((prev) => toggleRestDayInAppData(prev, todayISO, todayDayKey));
  };

  const handleSaveVision = (e: React.FormEvent) => {
    e.preventDefault();
    const schools = visionSchoolsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const rawPct = visionPercentileInput.trim();
    const normalizedPct = rawPct
      ? rawPct.startsWith('%')
        ? rawPct
        : `%${rawPct}`
      : '%0,5';
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        visionBoard: {
          targetSchools: schools.length ? schools : prev.settings.visionBoard.targetSchools,
          visionNote: visionNoteInput.trim(),
          targetPercentile: normalizedPct,
        },
      },
    }));
    setEditingVision(false);
  };

  const handleAddObservation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!obsNote.trim()) return;
    onUpdateData((prev) => ({
      ...prev,
      coachObservations: [
        {
          id: `co-${Date.now()}`,
          date: todayISO,
          category: obsCategory,
          note: obsNote.trim(),
        },
        ...prev.coachObservations,
      ],
    }));
    setObsNote('');
  };

  const handleDeleteObservation = (id: string) => {
    const removedObs = data.coachObservations.find((o) => o.id === id);
    const removedIdx = data.coachObservations.findIndex((o) => o.id === id);
    onUpdateData((prev) => ({
      ...prev,
      coachObservations: prev.coachObservations.filter((o) => o.id !== id),
    }));
    if (removedObs) {
      triggerUndoToast('Koç gözlem notu silindi.', () => {
        onUpdateData((prev) => {
          if (prev.coachObservations.some((o) => o.id === removedObs.id)) return prev;
          const next = [...prev.coachObservations];
          const insertAt = Math.min(Math.max(0, removedIdx), next.length);
          next.splice(insertAt, 0, removedObs);
          return {
            ...prev,
            coachObservations: next,
          };
        });
      });
    }
  };

  const targetPercentile = data.settings.visionBoard.targetPercentile || '%0,5';
  const cardOrder = data.settings.dashboardCardOrder ?? 'motivation-first';

  const weeklyKpiAndSeasonSection = (
    <div className="space-y-6">
      {/* 4-Column Weekly KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-surface border border-subtle rounded-xl p-5">
          <div className="text-sm text-muted">Son 7 Gün Çalışma</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold font-mono tabular-nums text-primary">
              {weeklyMetrics.totalMinutes}
            </span>
            <span className="text-base text-secondary">dk</span>
          </div>
          <div className="mt-1.5 text-sm text-muted font-mono tabular-nums">
            {weeklyMetrics.totalQuestions} soru · Hedef {data.settings.weeklyGoals.totalMinutes} dk
          </div>
        </div>

        <div className="bg-surface border border-subtle rounded-xl p-5">
          <div className="text-sm text-muted">Ortalama Soru Hızı</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold font-mono tabular-nums text-primary">
              {weeklyMetrics.avgPace !== null ? formatTRNumber(weeklyMetrics.avgPace, 2) : '—'}
            </span>
            <span className="text-base text-secondary">dk / soru</span>
          </div>
          <div className="mt-1.5 text-sm text-muted font-mono tabular-nums">
            {weeklyMetrics.avgPace !== null
              ? `~${Math.round(weeklyMetrics.avgPace * 60)} sn / soru`
              : 'Süreli soru kaydı bekleniyor'}
          </div>
        </div>

        <div className="bg-surface border border-subtle rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm text-muted">Haftalık Okuma</div>
            <button
              type="button"
              onClick={openReadingArchive}
              className="text-xs font-semibold font-mono tabular-nums text-accent hover:underline whitespace-nowrap"
              title="Bitirilen kitaplar arşivini aç"
            >
              Biten: {completedBooksCount} kitap
            </button>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold font-mono tabular-nums text-primary">
              {weeklyMetrics.totalPages}
            </span>
            <span className="text-base text-secondary">sayfa</span>
          </div>
          <div className="mt-1.5 text-sm text-muted font-mono tabular-nums">
            Haftalık hedef: {data.settings.weeklyGoals.readingPages} sayfa
          </div>
        </div>

        <div className="bg-surface border border-subtle rounded-xl p-5">
          <div className="text-sm text-muted">Öncelikli Hata Kök Nedeni</div>
          <div className="mt-2 text-lg font-semibold text-primary truncate">
            {weeklyMetrics.topCause}
          </div>
          <div className="mt-1.5 text-sm text-muted">
            {weeklyMetrics.topCauseCount > 0
              ? `Son 7 günde ${weeklyMetrics.topCauseCount} kayıtta işaretlendi`
              : 'Yanlış analizi eklendikçe burada görünür'}
          </div>
        </div>
      </div>

      {/* Active Season Progress Card (Focal Anchor) */}
      {seasonInfo && (
        <section className="bg-surface border border-subtle rounded-xl p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="text-sm text-muted">
                Aktif Yol Haritası Etabı · {formatTurkishDate(seasonInfo.season.startDate)} –{' '}
                {formatTurkishDate(seasonInfo.season.endDate)}
              </div>
              <h2 className="text-2xl font-bold text-primary mt-1">
                {seasonInfo.season.name}{' '}
                <span className="font-normal text-secondary">
                  ({seasonInfo.season.subtitle})
                </span>
              </h2>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <div className="text-right">
                <div className="text-xl font-bold font-mono tabular-nums text-accent">
                  %{seasonInfo.progressPct}
                </div>
                <div className="text-sm text-muted font-mono tabular-nums">
                  {seasonInfo.remainingDays} gün kaldı
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAllSeasons((v) => !v)}
                className="px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover transition-colors whitespace-nowrap shrink-0"
              >
                {showAllSeasons ? 'Yol Haritasını Gizle' : '5 Sezonu Gör'}
              </button>
            </div>
          </div>

          <div className="mt-4 h-2.5 w-full rounded-full bg-surface-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${seasonInfo.progressPct}%` }}
            />
          </div>

          {showAllSeasons && (
            <div className="mt-5 pt-5 border-t border-subtle grid grid-cols-1 md:grid-cols-5 gap-3">
              {data.settings.seasons.map((s) => {
                const isCurrent = s.id === seasonInfo.season.id;
                const isPast = todayISO > s.endDate;
                return (
                  <div
                    key={s.id}
                    className={`p-3 rounded-lg border ${
                      isCurrent
                        ? 'border-accent bg-accent-soft'
                        : 'border-subtle bg-surface-muted/40'
                    }`}
                  >
                    <div className="text-xs text-muted font-mono tabular-nums">
                      {formatTurkishShortDate(s.startDate)} – {formatTurkishShortDate(s.endDate)}
                    </div>
                    <div className="text-base font-semibold text-primary mt-1">{s.name}</div>
                    <div className="text-sm text-secondary mt-0.5">{s.subtitle}</div>
                    <div className="text-sm mt-2 font-medium text-accent">
                      {isCurrent ? 'Aktif Etap' : isPast ? 'Tamamlandı' : 'Planlandı'}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );

  const avatarOption = personalization ? getAvatarOption(personalization.avatarId) : null;
  const AvatarIcon = avatarOption?.icon ?? null;
  const studentNickname = personalization?.nickname?.trim() || '';

  return (
    <div className="space-y-6 min-w-0">
      {/* Role contextual welcome & primary quick action */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 min-w-0">
        <div className="flex items-start gap-3 min-w-0">
          {!isCoach && avatarOption && AvatarIcon && (
            <span
              className="w-11 h-11 rounded-xl inline-flex items-center justify-center shrink-0 mt-1 border border-subtle"
              style={{ backgroundColor: avatarOption.bg, color: avatarOption.color }}
              title={studentNickname || avatarOption.label}
              aria-hidden="true"
            >
              <AvatarIcon className="w-5 h-5" />
            </span>
          )}
          <div className="min-w-0">
            <p className="text-sm text-muted">
              {formatTurkishDate(todayISO)} ·{' '}
              {isCoach
                ? 'Ebeveyn / Koç Değerlendirme Paneli'
                : studentNickname
                ? `Merhaba ${studentNickname} · Öğrenci Günlük Odak Paneli`
                : 'Öğrenci Günlük Odak Paneli'}
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
              {isCoach
                ? 'Strateji, Hız ve İstikrar Özeti'
                : 'Bugün Seni Bekleyenler'}
            </h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {onOpenPeriodSummary && isCoach && (
            <button
              type="button"
              onClick={onOpenPeriodSummary}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] text-sm sm:text-base font-medium rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarRange className="w-4 h-4 text-accent" />
              Dönem Özeti
            </button>
          )}
          {isCoach ? (
            <>
              <button
                type="button"
                onClick={onQuickExport}
                className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] text-sm sm:text-base font-medium rounded-lg border border-subtle bg-surface text-secondary hover:bg-surface-hover transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                JSON Yedek Al
              </button>
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] text-sm sm:text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap shrink-0"
              >
                Programı Düzenle
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('study-log')}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] text-sm sm:text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Hızlı Çalışma Kaydı
            </button>
          )}
        </div>
      </div>

      {/* Subtle Backup Reminder (Coach/Parent mode only) */}
      {isCoach && backupStatus.shouldRemind && (
        <div className="px-4 py-2.5 rounded-xl bg-surface border border-subtle flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-secondary">
            {backupStatus.daysSinceBackup === null
              ? 'Son yedek: Henüz alınmadı — kayıtlarını korumak için tek tıkla JSON yedeği alabilirsin.'
              : `Son yedek: ${backupStatus.daysSinceBackup} gün önce — yeni kayıtların için güncel yedek alabilirsin.`}
          </span>
          <button
            type="button"
            onClick={onQuickExport}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-accent bg-accent-soft text-accent text-xs sm:text-sm font-semibold hover:opacity-90 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Yedek Al
          </button>
        </div>
      )}

      {/* Today's Free-Time & Percentage Density Strip (Visible in BOTH Student & Coach modes; read-only in Student mode) */}
      {(() => {
        const todayStyle = getDensityVisualStyle(todayLoad.densityLevel, data.settings.theme);
        const completedMinRounded = Math.round(todayLoad.completedMinutes);
        const pendingMinRounded = Math.round(todayLoad.pendingMinutes);
        const todayTagLabel = todayLoad.overrideTag
          ? getDailyFreeTimeTagLabel(todayLoad.overrideTag, false)
          : '';
        return (
          <section
            className="rounded-xl border p-4 space-y-2.5"
            style={{
              backgroundColor: todayStyle.bg,
              borderColor: todayStyle.border,
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs sm:text-sm font-bold font-mono tabular-nums"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: todayStyle.border,
                    color: todayStyle.text,
                  }}
                >
                  <Gauge className="w-4 h-4 shrink-0" />
                  <span>Bugün: {formatDensityPct(todayLoad.utilizationPct)}</span>
                  <span>·</span>
                  <span className="font-sans">{todayLoad.densityLabel}</span>
                </span>
                {todayLoad.isOverride && todayTagLabel && (
                  <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-surface text-accent border border-subtle">
                    {todayTagLabel}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-mono tabular-nums">
                <span className="text-primary font-semibold">
                  Doluluk: {Math.round(todayLoad.totalPlannedMinutes)} dk /{' '}
                  {todayLoad.freeTimeMinutes === 0
                    ? '0 dk (Mola)'
                    : formatMinutesReadable(todayLoad.freeTimeMinutes)}
                </span>
                {isCoach && (
                  <button
                    type="button"
                    onClick={() => onNavigate('planner')}
                    className="font-sans text-xs font-semibold text-accent hover:underline whitespace-nowrap"
                  >
                    Planda Düzenle →
                  </button>
                )}
              </div>
            </div>

            {/* Two-segment progress bar: completed (green) + pending (density accent) */}
            <div className="flex h-2 w-full rounded-full bg-surface/85 overflow-hidden border border-subtle">
              {todayLoad.completedPctOfFree > 0 && (
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${todayLoad.completedPctOfFree}%`,
                    backgroundColor: 'var(--success)',
                  }}
                />
              )}
              {todayLoad.pendingPctOfFree > 0 && (
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${todayLoad.pendingPctOfFree}%`,
                    backgroundColor: todayStyle.bar,
                  }}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="font-medium" style={{ color: todayStyle.text }}>
                {todayLoad.feedbackText}
              </span>
              {(completedMinRounded > 0 || pendingMinRounded > 0 || todayLoad.breakMinutes > 0) && (
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-secondary">
                  {completedMinRounded > 0 && (
                    <span className="font-semibold" style={{ color: 'var(--success)' }}>
                      ✓ {completedMinRounded} dk bitti
                    </span>
                  )}
                  {pendingMinRounded > 0 && (
                    <span>
                      {completedMinRounded > 0 ? '+ ' : ''}
                      {pendingMinRounded} dk bekliyor
                    </span>
                  )}
                  {todayLoad.breakMinutes > 0 && (
                    <span className="text-muted">(+{todayLoad.breakMinutes} dk ara)</span>
                  )}
                </span>
              )}
            </div>
          </section>
        );
      })()}

      {/* STUDENT MODE TOP HERO: "Bugün Seni Bekleyenler" + "Günün Okuma Hedefi" */}
      {!isCoach && (
        <div className="space-y-4">
          <section className="bg-surface border border-subtle rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-accent shrink-0" />
                  <h2 className="text-xl font-bold text-primary">Bugünün Görev &amp; Test Akışı</h2>
                </div>
                <p className="text-sm text-muted mt-0.5">
                  {todayPlanSummary.remainingCount > 0
                    ? `Bugün için seni bekleyen ${todayPlanSummary.remainingCount} adım var — adım adım bitir!`
                    : todayPlanSummary.completedCount > 0
                    ? 'Bugünün tüm görev ve testlerini tamamladın — harika iş!'
                    : 'Bugün için atanmış görev veya test görünmüyor.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {todayLoad.totalPlannedMinutes > 0 && (
                  <div
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-muted text-secondary font-mono tabular-nums text-xs sm:text-sm font-semibold"
                    title={
                      todayLoad.breakMinutes > 0
                        ? `${Math.round(todayLoad.studyMinutes)} dk çalışma + ${todayLoad.breakMinutes} dk ara`
                        : `${Math.round(todayLoad.totalPlannedMinutes)} dk planlı çalışma`
                    }
                  >
                    <Clock className="w-3.5 h-3.5 text-accent shrink-0" />
                    <span>{Math.round(todayLoad.totalPlannedMinutes)} dk</span>
                    {todayLoad.breakMinutes > 0 && (
                      <span className="text-[11px] text-muted hidden sm:inline">
                        ({Math.round(todayLoad.studyMinutes)} + {todayLoad.breakMinutes} ara)
                      </span>
                    )}
                  </div>
                )}
                {todayPlanSummary.totalCount > 0 && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-accent-soft text-accent font-mono tabular-nums text-sm font-bold shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {todayPlanSummary.completedCount}/{todayPlanSummary.totalCount} tamamlandı
                    </span>
                  </div>
                )}
              </div>
            </div>

            {todayAssignedQb.assignedItems.length === 0 && todayPlanSummary.todayTasks.length === 0 ? (
              <div className="py-7 px-4 rounded-xl border border-dashed border-subtle bg-canvas text-center space-y-3">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <div className="text-base font-bold text-primary">
                    Bugün için planlı görev veya atanan test yok
                  </div>
                  <p className="text-sm text-secondary">
                    İstersen Haftalık Planına göz atabilir, Soru Bankalarından bir test seçebilir ya da serbest çalışma kaydı girebilirsin.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('planner')}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-subtle bg-surface text-sm font-semibold text-primary hover:bg-surface-hover transition-colors"
                  >
                    Haftalık Plana Bak
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenAssignedQuestionBanks
                        ? onOpenAssignedQuestionBanks()
                        : onNavigate('question-banks')
                    }
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold transition-colors"
                  >
                    Soru Bankalarına Git
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Today's Scheduled Mock Exam Tasks (Always Surfaced First) */}
                {todayPlanSummary.todayMockTasks.map((task) => {
                  const linkedMock = task.linkedExamId
                    ? mockExamById.get(task.linkedExamId)
                    : undefined;
                  const linkedMockSummary = linkedMock
                    ? calculateMockSummary(linkedMock)
                    : null;
                  return (
                    <div
                      key={`today-mock-${task.id}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => openStudentPlannerTaskDetail(task)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openStudentPlannerTaskDetail(task);
                        }
                      }}
                      className={`rounded-xl border bg-canvas p-4 flex flex-col justify-between gap-3 transition-all cursor-pointer hover:border-strong ${
                        task.completed ? 'opacity-80 border-subtle' : 'border-subtle'
                      }`}
                      style={{
                        borderLeftWidth: '4px',
                        borderLeftColor: 'var(--info)',
                      }}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border"
                              style={{
                                backgroundColor: 'var(--info-soft)',
                                color: 'var(--info)',
                                borderColor: 'var(--info)',
                              }}
                            >
                              <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>Deneme Sınavı</span>
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border border-subtle bg-surface text-secondary">
                              {getExamTypeLabel(task.examType)}
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-muted">
                            {task.targetQuestions ? <span>{task.targetQuestions} soru</span> : null}
                            {task.targetQuestions && task.estimatedMinutes ? <span>·</span> : null}
                            {task.estimatedMinutes ? (
                              <>
                                <Clock className="w-3.5 h-3.5" />
                                <span>{task.estimatedMinutes} dk</span>
                              </>
                            ) : null}
                          </span>
                        </div>

                        <div
                          className={`text-base font-bold leading-snug break-words ${
                            task.completed ? 'line-through text-muted' : 'text-primary'
                          }`}
                        >
                          {task.title}
                        </div>

                        {task.completed && linkedMockSummary ? (
                          <div
                            className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono tabular-nums font-semibold"
                            style={{
                              backgroundColor: 'var(--success-soft)',
                              color: 'var(--success)',
                            }}
                          >
                            <span>Tamamlandı</span>
                            <span>·</span>
                            <span>{formatTRNumber(linkedMockSummary.totalNet, 2)} Net</span>
                            <span>·</span>
                            <span>%{linkedMockSummary.successPct}</span>
                          </div>
                        ) : task.note?.trim() ? (
                          <p className="text-xs text-secondary line-clamp-2 break-words">
                            Not: {task.note}
                          </p>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openStudentPlannerTaskDetail(task);
                        }}
                        className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
                          task.completed
                            ? 'border-subtle bg-surface text-secondary hover:bg-surface-hover'
                            : 'bg-accent hover:bg-accent-hover text-accent-fg border-accent'
                        }`}
                      >
                        {task.completed ? (
                          <>
                            <BarChart3 className="w-4 h-4 shrink-0" />
                            <span>Tamamlandı · Analizde Gör</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4 shrink-0" />
                            <span>Sınavı Başlat</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}

                {/* Assigned Question Bank tests for today */}
                {todayAssignedQb.assignedItems.map((item) => {
                  const { testId, meta, estimatedMinutes } = item;
                  const subj = getSubjectIdentity(meta.book.lesson);
                  const SubjIcon = subj.icon;
                  return (
                    <div
                      key={`today-qb-${testId}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => openStudentQbDetail(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openStudentQbDetail(item);
                        }
                      }}
                      className="rounded-xl border border-subtle bg-canvas p-4 flex flex-col justify-between gap-3 transition-colors cursor-pointer hover:border-strong"
                      style={{ borderLeftWidth: '4px', borderLeftColor: subj.accent }}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border"
                            style={{
                              backgroundColor: subj.bg,
                              color: subj.text,
                              borderColor: subj.border,
                            }}
                          >
                            <SubjIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{meta.book.lesson}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-muted">
                            <Clock className="w-3.5 h-3.5" />
                            ~{estimatedMinutes} dk · {meta.test.questionCount} soru
                          </span>
                        </div>
                        <div className="text-base font-bold text-primary leading-snug">
                          {meta.test.name}
                        </div>
                        <div className="text-xs text-muted truncate">
                          {meta.book.name}
                          {meta.unitName ? ` · ${meta.unitName}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openStudentQbDetail(item);
                        }}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold transition-colors"
                      >
                        <Play className="w-4 h-4 shrink-0" />
                        <span>Görevi Başlat</span>
                      </button>
                    </div>
                  );
                })}

                {/* Today's Regular Planner tasks */}
                {todayPlanSummary.todayRegularTasks.map((task) => {
                  const subj = getSubjectIdentity(task.subject);
                  const SubjIcon = subj.icon;
                  return (
                    <div
                      key={`today-pt-${task.id}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => openStudentPlannerTaskDetail(task)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openStudentPlannerTaskDetail(task);
                        }
                      }}
                      className={`rounded-xl border border-subtle bg-canvas p-4 flex flex-col justify-between gap-3 transition-all cursor-pointer hover:border-strong ${
                        task.completed ? 'opacity-75' : ''
                      }`}
                      style={{ borderLeftWidth: '4px', borderLeftColor: subj.accent }}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border"
                            style={{
                              backgroundColor: subj.bg,
                              color: subj.text,
                              borderColor: subj.border,
                            }}
                          >
                            <SubjIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{task.subject}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-muted">
                            {task.estimatedMinutes ? (
                              <>
                                <Clock className="w-3.5 h-3.5" />
                                <span>{task.estimatedMinutes} dk</span>
                              </>
                            ) : null}
                            {task.targetQuestions ? (
                              <span>· {task.targetQuestions} soru</span>
                            ) : null}
                          </span>
                        </div>
                        <div
                          className={`text-base font-bold leading-snug ${
                            task.completed ? 'line-through text-muted' : 'text-primary'
                          }`}
                        >
                          {task.title}
                        </div>
                        {task.isWrittenExamPrep && (
                          <div className="text-xs font-semibold" style={{ color: 'var(--warning)' }}>
                            Yazılı Hazırlık Görevi
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openStudentPlannerTaskDetail(task);
                        }}
                        className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
                          task.completed
                            ? 'border-subtle bg-surface text-secondary hover:bg-surface-hover'
                            : 'border-accent bg-accent-soft text-accent hover:bg-accent hover:text-accent-fg'
                        }`}
                      >
                        {task.completed ? (
                          <>
                            <Check className="w-4 h-4 shrink-0" />
                            <span>Tamamlandı · Özet</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4 shrink-0" />
                            <span>Görevi Başlat</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Daily Reading Goal Compact Card */}
          <section className="bg-surface border border-subtle rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-primary">Günün Okuma Hedefi</h3>
                  <span className="text-sm font-mono tabular-nums font-bold text-accent">
                    {todayPlanSummary.todayReadingPages} / {todayPlanSummary.dailyReadingTarget} sayfa
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${todayPlanSummary.readingPct}%`,
                      backgroundColor:
                        todayPlanSummary.readingPct >= 100 ? 'var(--success)' : 'var(--accent)',
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted">
                    {todayPlanSummary.readingPct >= 100
                      ? 'Bugünün okuma hedefine ulaştın — zihnin paragraf hızına hazır!'
                      : `Günlük hedefe ${Math.max(
                          0,
                          todayPlanSummary.dailyReadingTarget - todayPlanSummary.todayReadingPages
                        )} sayfa kaldı.`}
                  </p>
                  <button
                    type="button"
                    onClick={openReadingArchive}
                    className="text-xs font-semibold font-mono tabular-nums text-accent hover:underline whitespace-nowrap"
                    title="Bitirilen kitaplar arşivini aç"
                  >
                    Biten: {completedBooksCount} kitap →
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={openReadingArchive}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-subtle bg-canvas text-sm font-semibold text-primary hover:bg-surface-hover transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 text-accent" />
              <span>Okuma Ekle</span>
            </button>
          </section>
        </div>
      )}

      {/* COACH MODE: Weekly KPI Strip & Active Season directly visible */}
      {isCoach && weeklyKpiAndSeasonSection}

      {/* Main 2-Column Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Today's 3 Main Focuses + Energy Check-in */}
          <section className="bg-surface border border-subtle rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-primary">Bugünün 3 Ana Odağı</h3>
                <p className="text-sm text-muted mt-0.5">
                  Çok iş değil, günün en kritik 3 adımını netleştirmek sürdürülebilir başarı getirir.
                </p>
              </div>
              <div className="text-sm font-mono tabular-nums text-muted shrink-0">
                {todayCheckIn.focusItems.filter((f) => f.completed).length}/
                {todayCheckIn.focusItems.length} tamamlandı
              </div>
            </div>

            <div className="mt-4 divide-y divide-[var(--border-subtle)]">
              {todayCheckIn.focusItems.length === 0 ? (
                <p className="py-3 text-base text-muted">
                  Bugün için henüz odak maddesi eklenmedi. Aşağıdan en fazla 3 ana hedef ekleyin.
                </p>
              ) : (
                todayCheckIn.focusItems.map((item) => (
                  <div
                    key={item.id}
                    className="py-3 flex items-center justify-between gap-3 group"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleFocus(item.id)}
                      className="flex items-center gap-3 text-left flex-1 min-w-0"
                    >
                      {item.completed ? (
                        <CheckCircle2
                          className="w-5 h-5 shrink-0"
                          style={{ color: 'var(--success)' }}
                        />
                      ) : (
                        <Circle className="w-5 h-5 shrink-0 text-muted" />
                      )}
                      <span
                        className={`text-base ${
                          item.completed ? 'line-through text-muted' : 'text-primary'
                        }`}
                      >
                        {item.text}
                      </span>
                    </button>
                    {isCoach && (
                      <button
                        type="button"
                        onClick={() => handleRemoveFocus(item.id)}
                        aria-label="Odak maddesini sil"
                        className="p-1.5 rounded-md text-muted hover:text-primary hover:bg-surface-hover transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {todayCheckIn.focusItems.length < 5 && (
              <form onSubmit={handleAddFocus} className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={newFocusText}
                  onChange={(e) => setNewFocusText(e.target.value)}
                  placeholder="Yeni günlük odak ekle (Örn: Matematik 15 soru hız kontrolü)..."
                  className="flex-1 min-w-0 px-3.5 py-2.5 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap shrink-0"
                >
                  Ekle
                </button>
              </form>
            )}

            {/* Energy / Mood 1-5 Selector */}
            <div className="mt-6 pt-5 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-base font-semibold text-primary">
                  Günlük Enerji ve Zihin Modu
                </div>
                <div className="text-sm text-muted mt-0.5">
                  Seçili mod:{' '}
                  <span className="font-medium text-secondary">
                    {todayCheckIn.energyLevel}/5 · {ENERGY_LABELS[todayCheckIn.energyLevel]}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((lvl) => {
                  const active = todayCheckIn.energyLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => handleSetEnergy(lvl)}
                      title={ENERGY_LABELS[lvl]}
                      className={`w-10 h-10 rounded-lg text-base font-mono font-semibold tabular-nums border transition-colors ${
                        active
                          ? 'bg-accent text-accent-fg border-accent'
                          : 'bg-canvas text-secondary border-subtle hover:bg-surface-hover'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Compact Single-Line Question Bank Today Assigned Indicator */}
            <div className="mt-5 pt-4 border-t border-subtle">
              <button
                type="button"
                onClick={() =>
                  onOpenAssignedQuestionBanks
                    ? onOpenAssignedQuestionBanks()
                    : onNavigate('question-banks')
                }
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-subtle bg-canvas hover:bg-surface-hover transition-colors flex flex-wrap items-center justify-between gap-2 text-left"
              >
                <div className="flex items-center gap-2 min-w-0 text-sm">
                  <BookMarked className="w-4 h-4 text-accent shrink-0" />
                  <span className="font-medium text-primary">
                    Bugün Atanan Test:{' '}
                    <strong className="font-mono tabular-nums text-accent">
                      {todayAssignedQb.testCount}
                    </strong>{' '}
                    · Kalan{' '}
                    <strong className="font-mono tabular-nums text-primary">
                      {todayAssignedQb.remainingQuestions}
                    </strong>{' '}
                    soru
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-accent whitespace-nowrap shrink-0">
                  <span>Bana Atananlar</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            </div>
          </section>

          {/* Compact "Bugün Tekrar Bekleyenler" Card (Shown whenever due/overdue wrong reviews exist) */}
          {dueWrongReviews.length > 0 && (
            <section className="bg-surface border border-subtle rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-accent shrink-0" />
                    <h3 className="text-lg font-bold text-primary">
                      Bugün Tekrar Bekleyenler
                    </h3>
                  </div>
                  <p className="text-sm text-muted mt-0.5">
                    Aralıklı tekrar takviminde bugün vadesi gelen veya geciken yanlış sorular
                  </p>
                </div>
                <span
                  className="px-2.5 py-1 rounded-md text-xs font-mono font-semibold shrink-0"
                  style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                >
                  {dueWrongReviews.length} kayıt
                </span>
              </div>

              <div className="divide-y divide-[var(--border-subtle)] border-t border-subtle pt-2">
                {dueWrongReviews.map((review) => (
                  <WrongReviewItemRow
                    key={review.id}
                    review={review}
                    todayISO={todayISO}
                    isCoach={isCoach}
                    onAdvance={handleAdvanceWrongReview}
                    onDelete={handleDeleteWrongReview}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Upcoming Written Exams Mini Card (Next 14 Days + Urgency Badges + Next Exam Fallback) */}
          <section className="bg-surface border border-subtle rounded-xl p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-primary">
                  Yaklaşan Okul Yazılıları (14 Gün)
                </h3>
                <p className="text-sm text-muted mt-0.5">
                  Sabit hedef 100 · Türkiye saati (Europe/Istanbul) geri sayımı ve hazırlık oranı
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('written-exams')}
                className="text-sm font-medium text-accent hover:underline whitespace-nowrap shrink-0"
              >
                Tüm Yazılılar
              </button>
            </div>

            {upcomingExams14d.length === 0 ? (
              <div className="mt-4 pt-4 border-t border-subtle space-y-3">
                {nextUpcomingExamBeyond14d ? (
                  <div className="p-3.5 rounded-xl bg-canvas border border-subtle flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-xs font-medium text-muted">En yakın yazılı:</span>
                      {(() => {
                        const subj = getSubjectIdentity(nextUpcomingExamBeyond14d.exam.subject);
                        const SubjIcon = subj.icon;
                        return (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border"
                            style={{
                              backgroundColor: subj.bg,
                              color: subj.text,
                              borderColor: subj.border,
                            }}
                          >
                            <SubjIcon className="w-3 h-3 shrink-0" />
                            <span>{nextUpcomingExamBeyond14d.exam.subject}</span>
                          </span>
                        );
                      })()}
                      <span className="font-semibold text-primary truncate">
                        {nextUpcomingExamBeyond14d.exam.examName}
                      </span>
                      {Boolean(nextUpcomingExamBeyond14d.exam.strategyNote?.trim()) && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenWrittenExam
                              ? onOpenWrittenExam(nextUpcomingExamBeyond14d.exam.id)
                              : onNavigate('written-exams')
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold hover:opacity-85 transition-opacity whitespace-nowrap"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent-text)',
                          }}
                        >
                          <Lightbulb className="w-3 h-3 shrink-0" />
                          Taktik notu var
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-xs shrink-0">
                      <span className="text-muted">
                        {formatTurkishDate(nextUpcomingExamBeyond14d.exam.date)}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded font-semibold"
                        style={{ backgroundColor: 'var(--info-soft)', color: 'var(--info)' }}
                      >
                        {nextUpcomingExamBeyond14d.daysLeft} gün kaldı
                      </span>
                      <span className="text-secondary font-semibold">
                        Hedef 100 · %{nextUpcomingExamBeyond14d.progress}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="py-5 text-center space-y-2.5">
                    <div className="mx-auto w-10 h-10 rounded-xl bg-surface-muted text-muted flex items-center justify-center">
                      <Calendar className="w-5 h-5" />
                    </div>
                    <p className="text-sm sm:text-base text-secondary">
                      Önümüzdeki 14 gün içinde kayıtlı okul yazılısı görünmüyor — kafan rahat!
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('written-exams')}
                      className="px-4 py-2 min-h-[40px] text-sm font-semibold rounded-lg border border-subtle text-primary hover:bg-surface-hover transition-colors"
                    >
                      Yazılı Takvimine Ekle
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 divide-y divide-[var(--border-subtle)]">
                {upcomingExams14d.map(({ exam, daysLeft, progress }) => {
                  const subjBadge = getSubjectIdentity(exam.subject);
                  const SubjIcon = subjBadge.icon;
                  const hasStrategyNote = Boolean(exam.strategyNote?.trim());
                  const urgencyStyle: React.CSSProperties =
                    daysLeft === 0
                      ? { backgroundColor: 'rgba(220, 38, 38, 0.14)', color: '#dc2626' }
                      : daysLeft <= 3
                      ? { backgroundColor: 'rgba(234, 88, 12, 0.14)', color: '#ea580c' }
                      : daysLeft <= 7
                      ? { backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }
                      : { backgroundColor: 'var(--info-soft)', color: 'var(--info)' };
                  const urgencyText =
                    daysLeft === 0 ? 'Bugün!' : `${daysLeft} gün kaldı`;

                  return (
                    <div key={exam.id} className="py-4 first:pt-2 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border"
                              style={{
                                backgroundColor: subjBadge.bg,
                                color: subjBadge.text,
                                borderColor: subjBadge.border,
                              }}
                            >
                              <SubjIcon className="w-3 h-3 shrink-0" />
                              <span>{exam.subject}</span>
                            </span>
                            <span className="text-base font-semibold text-primary">
                              {exam.examName}
                            </span>
                            {hasStrategyNote && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenWrittenExam
                                    ? onOpenWrittenExam(exam.id)
                                    : onNavigate('written-exams')
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold hover:opacity-85 transition-opacity whitespace-nowrap"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-text)',
                                }}
                              >
                                <Lightbulb className="w-3 h-3 shrink-0" />
                                Taktik notu var
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-muted mt-1.5 font-mono tabular-nums">
                            <span>{formatTurkishDate(exam.date)}</span>
                            <span
                              style={urgencyStyle}
                              className="px-2 py-0.5 rounded-md font-sans font-semibold text-xs"
                            >
                              {urgencyText}
                            </span>
                            <span className="font-sans text-secondary font-medium">
                              Hedef: 100
                            </span>
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-base font-semibold text-primary">%{progress}</div>
                          <div className="text-xs text-muted">hazırlık</div>
                        </div>
                      </div>
                      <div className="mt-2.5 h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-accent transition-all"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Compact Subject Pace & Volume Breakdown (Directly visible in Coach Mode; inside collapsible in Student Mode) */}
          {isCoach && (
            <SubjectBreakdownCard
              data={data}
              defaultRange="7d"
              compact
              title="Ders Bazlı Hız & Hacim Kırılımı"
            />
          )}

          {/* Coach Observation Notes (Prominent in Coach Mode, Readable in Student Mode) */}
          {(isCoach || data.coachObservations.length > 0) && (
            <section className="bg-surface border border-subtle rounded-xl p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-primary">
                    {isCoach ? 'Koç Gözlem Notları' : 'Ebeveyn / Koç Notları'}
                  </h3>
                  <p className="text-sm text-muted mt-0.5">
                    Haftalık tempo, hız ve denge üzerine yapıcı gözlemler
                  </p>
                </div>
                <MessageSquarePlus className="w-5 h-5 text-muted shrink-0" />
              </div>

              {isCoach && (
                <form onSubmit={handleAddObservation} className="mt-4 space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {OBSERVATION_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setObsCategory(cat)}
                        className={`px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors ${
                          obsCategory === cat
                            ? 'bg-accent-soft text-accent border-accent'
                            : 'bg-canvas text-secondary border-subtle hover:bg-surface-hover'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={obsNote}
                      onChange={(e) => setObsNote(e.target.value)}
                      placeholder="Haftalık koç gözlemi veya strateji notu yazın..."
                      className="flex-1 min-w-0 px-3.5 py-2.5 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2.5 text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap shrink-0"
                    >
                      Not Ekle
                    </button>
                  </div>
                </form>
              )}

              <div className="mt-4 divide-y divide-[var(--border-subtle)]">
                {data.coachObservations.length === 0 ? (
                  <p className="py-3 text-base text-muted">
                    Henüz gözlem notu eklenmemiş.
                  </p>
                ) : (
                  data.coachObservations.slice(0, 5).map((obs) => (
                    <div key={obs.id} className="py-3.5 first:pt-2 last:pb-0 flex gap-3 justify-between">
                      <div className="min-w-0">
                        <div className="text-sm text-muted">
                          {obs.category} · <span className="font-mono tabular-nums">{formatTurkishDate(obs.date)}</span>
                        </div>
                        <p className="text-base text-primary mt-1 leading-relaxed">{obs.note}</p>
                      </div>
                      {isCoach && (
                        <button
                          type="button"
                          onClick={() => handleDeleteObservation(obs.id)}
                          aria-label="Notu sil"
                          className="p-1.5 self-start rounded-md text-muted hover:text-primary hover:bg-surface-hover shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right Column (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Enriched Weekly Rhythm & Rest Plan Card (Two separated layers: manual mode + automatic log badge) */}
          <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-primary">
                  Haftalık Ritim &amp; Dinlenme Planı
                </h3>
                <p className="text-sm text-muted mt-0.5">
                  Haftalık Planlayıcı ile çift yönlü senkron çalışır
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="flex items-center justify-end gap-1.5 font-mono tabular-nums text-accent font-bold text-lg">
                  <Flame className="w-5 h-5" />
                  <span>Seri: {streakInfo.streakCount} gün</span>
                </div>
                <div className="text-xs font-mono tabular-nums text-muted mt-0.5">
                  Bu hafta kayıt: {weeklyRhythmStats.studiedDaysCount} gün
                </div>
              </div>
            </div>

            {/* 7 Clickable Current Week Day Tiles (Pzt - Paz) — Bugün sits cleanly above today's box, labels never truncate */}
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {streakInfo.days.map((d) => {
                const isRest = d.isRest;
                const hasActivity = d.hasActivity;
                return (
                  <div key={d.date} className="flex flex-col items-center min-w-0">
                    {/* Separate legible top indicator row so Bugün is always clearly above the box */}
                    <div className="h-5 mb-1 flex items-center justify-center">
                      {d.isToday ? (
                        <span className="text-[11px] sm:text-xs font-bold text-accent leading-none whitespace-nowrap">
                          Bugün
                        </span>
                      ) : (
                        <span className="sr-only">{d.dayShort}</span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleDayRest(d.date, d.dayKey)}
                      aria-pressed={isRest}
                      title={`${d.dayKey} (${formatTurkishShortDate(d.date)}) · ${
                        isRest
                          ? 'Mola (Hafif Gün) — Çalışma gününe çevirmek için tıkla'
                          : 'Aktif (Çalışma Günü) — Mola (Hafif Gün) yapmak için tıkla'
                      }${hasActivity ? ' · Bu güne ait çalışma kaydı var' : ''}`}
                      className={`relative w-full flex flex-col items-center justify-between py-2.5 px-0.5 rounded-xl border transition-all group focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                        d.isToday
                          ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                          : ''
                      } ${
                        isRest
                          ? 'border-transparent'
                          : 'bg-canvas border-subtle hover:border-strong'
                      }`}
                      style={
                        isRest
                          ? {
                              backgroundColor: 'var(--warning-soft)',
                              borderColor: 'var(--warning)',
                            }
                          : undefined
                      }
                    >
                      {/* Independent Automatic Study Log Check Badge (Top-Right Corner) */}
                      {hasActivity && (
                        <span
                          title="Bu güne ait çalışma kaydı var"
                          aria-label="Bu güne ait çalışma kaydı var"
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full flex items-center justify-center shadow-xs"
                          style={{
                            backgroundColor: 'var(--success)',
                            color: '#ffffff',
                          }}
                        >
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}

                      {/* Day Short Name */}
                      <span
                        className={`text-xs font-semibold leading-none whitespace-nowrap ${
                          d.isToday
                            ? 'text-accent'
                            : isRest
                            ? ''
                            : 'text-secondary group-hover:text-primary'
                        }`}
                        style={isRest && !d.isToday ? { color: 'var(--warning)' } : undefined}
                      >
                        {d.dayShort}
                      </span>

                      {/* Primary Manual Mode Icon (Never overwritten by automatic log badge) */}
                      <div
                        className={`my-2 w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                          isRest ? '' : 'bg-accent-soft text-accent'
                        }`}
                        style={
                          isRest
                            ? {
                                color: 'var(--warning)',
                              }
                            : undefined
                        }
                      >
                        {isRest ? (
                          <Coffee className="w-4 h-4" />
                        ) : (
                          <BookOpen className="w-4 h-4" />
                        )}
                      </div>

                      {/* Crisp, Non-Truncating Mode Label */}
                      <span
                        className={`text-[11px] sm:text-xs leading-none whitespace-nowrap ${
                          isRest ? 'font-semibold' : 'font-medium text-muted'
                        }`}
                        style={isRest ? { color: 'var(--warning)' } : undefined}
                      >
                        {isRest ? 'Mola' : 'Aktif'}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Complete 3-Symbol Legend + Usage Hint */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span>Aktif (Çalışma)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Coffee
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: 'var(--warning)' }}
                  />
                  <span>Mola (Hafif Gün)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-3.5 h-3.5 rounded-full inline-flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--success)', color: '#ffffff' }}
                  >
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                  <span>Kayıt Girildi</span>
                </span>
              </div>
              <p className="text-xs text-muted">
                Aktif / Mola geçişi için herhangi bir güne tıkla.
              </p>
            </div>

            {/* 1. Weekly Balance Bar */}
            <div className="pt-4 border-t border-subtle space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-primary">Haftalık Denge Çubuğu</span>
                <span className="font-mono tabular-nums text-secondary">
                  Plan: %{weeklyRhythmStats.planCompletionPct} ({weeklyRhythmStats.completedTasks}/
                  {weeklyRhythmStats.totalTasks} görev)
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-surface-muted overflow-hidden flex">
                <div
                  className="h-full bg-accent transition-all"
                  title={`${weeklyRhythmStats.plannedStudyDaysCount} planlı çalışma günü`}
                  style={{
                    width: `${Math.round((weeklyRhythmStats.plannedStudyDaysCount / 7) * 100)}%`,
                  }}
                />
                <div
                  className="h-full transition-all"
                  title={`${weeklyRhythmStats.restDaysCount} dinlenme günü`}
                  style={{
                    width: `${Math.round((weeklyRhythmStats.restDaysCount / 7) * 100)}%`,
                    backgroundColor: 'var(--warning)',
                  }}
                />
              </div>
              <div className="text-sm text-muted font-mono tabular-nums">
                Bu hafta kayıt: {weeklyRhythmStats.studiedDaysCount} gün ·{' '}
                {weeklyRhythmStats.restDaysCount} dinlenme günü ·{' '}
                {weeklyRhythmStats.plannedStudyDaysCount} planlı çalışma günü
              </div>
              {weeklyRhythmStats.restDaysCount === 0 && (
                <div
                  className="mt-2 px-3 py-2 rounded-lg border text-xs flex items-start gap-2 leading-relaxed"
                  style={{
                    backgroundColor: 'var(--warning-soft)',
                    color: 'var(--warning)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Bu hafta hiç dinlenme günü seçilmedi. Sürdürülebilir tempo için en az 1 mola günü planlaman önerilir.
                  </span>
                </div>
              )}
            </div>

            {/* 2. Streak Protection Info */}
            <div className="pt-4 border-t border-subtle flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm text-secondary">
                <ShieldCheck className="w-4 h-4 text-accent shrink-0" />
                <span>Dinlenme günü seçildiğinde seri korunur</span>
              </div>
              <span className="text-sm font-mono tabular-nums font-semibold text-primary shrink-0">
                Seri: {streakInfo.streakCount} gün
              </span>
            </div>

            {/* 3. Today's Quick Mode Summary & Synchronized Action Button */}
            <div className="pt-4 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-sm text-secondary leading-relaxed">
                {todayIsRestDay
                  ? 'Bugün planlı toparlanma günü — zihnini dinlendir'
                  : 'Bugün aktif çalışma günü'}
              </div>
              <button
                type="button"
                onClick={handleToggleTodayRestDay}
                className={`px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  todayIsRestDay
                    ? 'bg-accent text-accent-fg border-accent hover:bg-accent-hover'
                    : 'border-subtle bg-canvas text-primary hover:bg-surface-hover'
                }`}
              >
                {todayIsRestDay
                  ? 'Bugünü Çalışma Gününe Çevir'
                  : 'Bugünü Dinlenme Günü Yap'}
              </button>
            </div>
          </section>

          {/* Ordered Daily Motivation & Target School Vision Cards (Default: Motivation first, configurable in Settings) */}
          {(() => {
            const motivationCard = (
              <section
                key="motivation-card"
                className="bg-surface border border-subtle rounded-xl p-6 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Quote className="w-4 h-4 text-accent shrink-0" />
                    <h3 className="text-base font-bold text-primary">Günün Motivasyonu</h3>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleShuffleQuote}
                      title="Başka Söz Göster"
                      className="inline-flex min-h-[36px] items-center gap-1 px-2.5 py-1.5 text-sm font-medium rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Başka Söz</span>
                    </button>
                    <button
                      type="button"
                      disabled={aiQuoteLoading}
                      onClick={handleRequestAiQuote}
                      title="YZ'den Yeni Söz İste"
                      className="inline-flex min-h-[36px] items-center gap-1 px-2.5 py-1.5 text-sm font-medium rounded-lg border border-accent bg-accent-soft text-accent hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{aiQuoteLoading ? '...' : "YZ'den İste"}</span>
                    </button>
                  </div>
                </div>

                <blockquote className="text-base sm:text-lg text-primary leading-relaxed font-medium">
                  “{currentQuote.text}”
                </blockquote>

                <div className="flex items-center justify-between gap-2 pt-1 text-sm">
                  <span className="font-semibold text-accent">— {currentQuote.author}</span>
                  <span className="text-muted">
                    {aiQuote ? 'YZ Önerisi' : 'Günün Seçkisi'}
                  </span>
                </div>

                {aiQuoteError && (
                  <p className="text-sm" style={{ color: 'var(--warning)' }}>
                    {aiQuoteError}
                  </p>
                )}
              </section>
            );

            const visionCard = (
              <section
                key="vision-card"
                className="bg-surface border border-subtle rounded-xl p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm text-muted">
                      LGS 2028 Vizyon Hedefi · {targetPercentile} Dilim
                    </div>
                    <h3 className="text-lg font-bold text-primary mt-0.5">
                      Hedef Okul Vizyon Kartı
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setVisionSchoolsInput(data.settings.visionBoard.targetSchools.join(', '));
                      setVisionNoteInput(data.settings.visionBoard.visionNote);
                      setVisionPercentileInput(targetPercentile);
                      setEditingVision((v) => !v);
                    }}
                    aria-label="Vizyon kartını düzenle"
                    className="p-2 rounded-lg text-muted hover:text-primary hover:bg-surface-hover transition-colors"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>

                {editingVision ? (
                  <form onSubmit={handleSaveVision} className="mt-4 space-y-3">
                    <div>
                      <label className="block text-sm font-medium text-secondary mb-1">
                        Hedef Yüzdelik Dilim (Örn: %0,5 veya %1)
                      </label>
                      <input
                        type="text"
                        value={visionPercentileInput}
                        onChange={(e) => setVisionPercentileInput(e.target.value)}
                        placeholder="%0,5"
                        className="w-full px-3 py-2 text-base font-mono rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-secondary mb-1">
                        Hedef Liseler (virgülle ayırın)
                      </label>
                      <input
                        type="text"
                        value={visionSchoolsInput}
                        onChange={(e) => setVisionSchoolsInput(e.target.value)}
                        className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-secondary mb-1">
                        Motivasyon ve Strateji Notu
                      </label>
                      <textarea
                        rows={3}
                        value={visionNoteInput}
                        onChange={(e) => setVisionNoteInput(e.target.value)}
                        className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingVision(false)}
                        className="px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 text-sm font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
                      >
                        Kaydet
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-4 space-y-4">
                    <ol className="space-y-2">
                      {data.settings.visionBoard.targetSchools.map((school, idx) => (
                        <li
                          key={`${school}-${idx}`}
                          className="flex items-center gap-3 text-base text-primary"
                        >
                          <span className="font-mono tabular-nums text-sm font-semibold text-accent w-6">
                            0{idx + 1}.
                          </span>
                          <span className="font-medium">{school}</span>
                        </li>
                      ))}
                    </ol>
                    <p className="pt-3 border-t border-subtle text-base text-secondary leading-relaxed">
                      {data.settings.visionBoard.visionNote}
                    </p>
                  </div>
                )}
              </section>
            );

            return cardOrder === 'vision-first'
              ? [visionCard, motivationCard]
              : [motivationCard, visionCard];
          })()}

          {/* Quick Navigation Shortcuts tailored by role */}
          <section className="bg-surface border border-subtle rounded-xl p-5">
            <h3 className="text-base font-bold text-primary mb-3">Hızlı Erişim</h3>
            <div className="divide-y divide-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => onNavigate('arsenal')}
                className="w-full py-2.5 flex items-center justify-between text-left hover:text-accent transition-colors"
              >
                <span className="flex items-center gap-2.5 text-base text-secondary">
                  <Layers className="w-4 h-4 text-accent shrink-0" />
                  LGS Cephaneliği · Günün 2 Kartı &amp; Yoklama
                </span>
                <ArrowRight className="w-4 h-4 text-muted shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('study-log')}
                className="w-full py-2.5 flex items-center justify-between text-left hover:text-accent transition-colors"
              >
                <span className="flex items-center gap-2.5 text-base text-secondary">
                  <Gauge className="w-4 h-4 text-accent shrink-0" />
                  Kronometre &amp; Hız Odaklı Kayıt Gir
                </span>
                <ArrowRight className="w-4 h-4 text-muted shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('mock-exams')}
                className="w-full py-2.5 flex items-center justify-between text-left hover:text-accent transition-colors"
              >
                <span className="flex items-center gap-2.5 text-base text-secondary">
                  <Target className="w-4 h-4 text-accent shrink-0" />
                  Deneme Net &amp; Hata Kök Nedeni Grafikleri
                </span>
                <ArrowRight className="w-4 h-4 text-muted shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ai-coach')}
                className="w-full py-2.5 flex items-center justify-between text-left hover:text-accent transition-colors"
              >
                <span className="flex items-center gap-2.5 text-base text-secondary">
                  <Compass className="w-4 h-4 text-accent shrink-0" />
                  Gemini YZ Koç ile Haftalık Rapor Al
                </span>
                <ArrowRight className="w-4 h-4 text-muted shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('written-exams')}
                className="w-full py-2.5 flex items-center justify-between text-left hover:text-accent transition-colors"
              >
                <span className="flex items-center gap-2.5 text-base text-secondary">
                  <Calendar className="w-4 h-4 text-accent shrink-0" />
                  Okul Yazılı Programını Yönet
                </span>
                <ArrowRight className="w-4 h-4 text-muted shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('study-log')}
                className="w-full pt-2.5 flex items-center justify-between text-left hover:text-accent transition-colors"
              >
                <span className="flex items-center gap-2.5 text-base text-secondary">
                  <BookOpen className="w-4 h-4 text-accent shrink-0" />
                  Günlük Okuma Rutini Ekle
                </span>
                <ArrowRight className="w-4 h-4 text-muted shrink-0" />
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* STUDENT MODE COLLAPSIBLE: Heavy Weekly Analytics, Season Roadmap & Subject Breakdown */}
      {!isCoach && (
        <section className="bg-surface border border-subtle rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowStudentAnalytics((v) => !v)}
            className="w-full min-h-[52px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-surface-hover transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <BarChart3 className="w-5 h-5 text-accent shrink-0" />
              <div className="min-w-0">
                <div className="text-base font-bold text-primary">
                  İstatistiklerim &amp; Sezon Detayı
                </div>
                <div className="text-xs text-muted truncate">
                  Son 7 gün: {weeklyMetrics.totalMinutes} dk · {weeklyMetrics.totalQuestions} soru ·{' '}
                  {seasonInfo ? `${seasonInfo.season.name} (%${seasonInfo.progressPct})` : 'Sezon özeti'}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-accent whitespace-nowrap shrink-0">
              <span>{showStudentAnalytics ? 'Gizle' : 'Detayları Gör'}</span>
              {showStudentAnalytics ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </span>
          </button>

          {showStudentAnalytics && (
            <div className="p-4 sm:p-6 pt-2 border-t border-subtle space-y-6 bg-canvas/40">
              {weeklyKpiAndSeasonSection}
              <SubjectBreakdownCard
                data={data}
                defaultRange="7d"
                compact
                title="Ders Bazlı Hız & Hacim Kırılımı"
              />
            </div>
          )}
        </section>
      )}

      {/* Direct Question Bank Solve Modal (fallback) */}
      <QuestionBankSolveModal
        isOpen={Boolean(solveTarget)}
        book={solveTarget?.book || null}
        unitName={solveTarget?.unitName || ''}
        test={solveTarget?.test || null}
        existingEntry={
          solveTarget ? data.questionBankProgress?.[solveTarget.test.id] : undefined
        }
        onClose={() => setSolveTarget(null)}
        onConfirm={handleConfirmDashboardSolve}
      />

      {/* Shared Student Task Detail Pop-up (Görevi Başlat / Sınavı Başlat -> Focus Timer, or Direct Result Entry) */}
      <StudentTaskDetailModal
        isOpen={Boolean(studentDetailTarget)}
        target={studentDetailTarget}
        onClose={() => setStudentDetailTarget(null)}
        onStartTaskWithTimer={(target) => {
          setStudentDetailTarget(null);
          onStartTaskTimer?.(toCompletionContext(target));
        }}
        onManualCompleteTask={(target) => {
          setStudentDetailTarget(null);
          setManualCompleteContext(toCompletionContext(target));
        }}
        onOpenMockExamEntry={(target) => {
          setStudentDetailTarget(null);
          onOpenMockExamEntry?.({
            taskId: target.taskId,
            name: target.title,
            date: target.assignedDateISO || todayISO,
            examType: target.examType || 'standard_lgs',
            plannedQuestions: target.questionCount,
            durationMinutes: target.estimatedMinutes,
            note: target.note,
          });
        }}
        onViewMockExamAnalysis={(examId) => {
          setStudentDetailTarget(null);
          onOpenMockExams?.(examId);
        }}
      />

      {/* Student Manual Completion Modal (Mandatory D/Y entry) */}
      <TaskCompletionModal
        isOpen={Boolean(manualCompleteContext)}
        context={manualCompleteContext}
        fromTimer={false}
        onCancel={() => setManualCompleteContext(null)}
        onConfirm={(payload) => {
          setManualCompleteContext(null);
          if (onCompleteTaskDirect) {
            onCompleteTaskDirect(payload);
          } else {
            onUpdateData((prev) =>
              syncCompleteTaskWithResultInAppData(prev, {
                taskId: payload.context.taskId,
                sourceTestId: payload.context.sourceTestId,
                taskTitle: payload.context.taskTitle,
                subject: payload.context.subject,
                questionCount: payload.context.questionCount,
                durationMinutes: payload.durationMinutes,
                correct: payload.correct,
                wrong: payload.wrong,
                blank: payload.blank,
                isNonQuestion: payload.isNonQuestion,
                isWrittenExamPrep: payload.context.isWrittenExamPrep,
                testMeta: payload.context.testMeta,
              })
            );
            onCelebrate?.('Görev tamamlandı!', payload.context.taskTitle);
          }
        }}
      />

      {/* 5-Second Undo Floating Toast for Coach Quick Deletions */}
      {undoToast && (
        <div
          role="status"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 right-4 sm:right-6 z-40 max-w-sm bg-surface border border-accent rounded-xl shadow-lg px-4 py-3 flex items-center justify-between gap-3"
        >
          <span className="text-sm font-medium text-primary">{undoToast.message}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
                undoToast.onUndo();
                setUndoToast(null);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Geri Al
            </button>
            <button
              type="button"
              onClick={() => setUndoToast(null)}
              aria-label="Kapat"
              className="p-1.5 rounded-md text-muted hover:text-primary"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
