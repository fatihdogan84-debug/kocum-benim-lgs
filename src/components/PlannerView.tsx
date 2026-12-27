import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  BookMarked,
  BookOpenCheck,
  Calendar,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Clock,
  Coffee,
  Edit3,
  GripVertical,
  Inbox,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AppData,
  DailyFreeTimeTag,
  DayOfWeekKey,
  MockExamTaskPrefill,
  MockExamType,
  PlannerTask,
  QuestionBankBook,
  QuestionBankProgressEntry,
  Subject,
} from '../types';
import {
  addDaysISO,
  applyWeekFreeTimeOverrideInAppData,
  calculateMockSummary,
  clearDailyFreeTimeOverrideInAppData,
  comparePlannerTasksForDisplay,
  computeInterTaskBreakMinutes,
  computeWeekDensitySummary,
  DAY_SHORT_LABELS,
  DAYS_OF_WEEK,
  evaluateDayDensity,
  formatDensityPct,
  formatMinutesReadable,
  formatTRNumber,
  formatTurkishMonthYear,
  formatTurkishShortDate,
  formatTurkishWeekRange,
  getCurrentWeekDays,
  getDailyFreeTimeTagLabel,
  getDayCapacityLevel,
  getDayLoadSummary,
  getDayOfWeekKey,
  getDensityVisualStyle,
  getEffectiveDensityPercentThresholds,
  getExamTypeLabel,
  getMonthCalendarCells,
  getTodayISO,
  getWeekDaysForDate,
  getWeekStartISO,
  isDateMarkedRest,
  isMockExamTask,
  moveIdInOrderedList,
  reorderPendingTaskIdsInAppData,
  resolvePlannerTaskDateISO,
  setDailyFreeTimeOverrideInAppData,
  shiftYearMonth,
  stepIdInOrderedList,
  TASK_BREAK_MINUTES,
  toggleRestDayInAppData,
} from '../utils/calculations';
import { getSubjectIdentity } from '../utils/subjectStyles';
import { PlannerDesktopViewMode } from '../utils/personalization';
import {
  applyBookMetaOverrides,
  loadCachedCatalog,
  loadHybridCatalog,
  QB_CATALOG_UPDATED_EVENT,
} from '../services/questionBankService';
import {
  buildCompactPlannerCardTitle,
  buildTestLookup,
  findBestNextAvailableDate,
  QuestionBankTestMeta,
  syncAssignTestsInAppData,
  syncAssignTestsToPoolInAppData,
  syncCompleteTaskWithResultInAppData,
  syncMoveAssignedTestToPoolInAppData,
  syncRemovePlannerTaskFromPlanInAppData,
  syncRescheduleAssignedTestInAppData,
  syncRestoreRemovedPlannerTaskInAppData,
  syncSolveTestInAppData,
} from '../services/questionBankSync';
import { QuestionBankSolveModal } from './QuestionBankSolveModal';
import { PlannerTaskModal } from './PlannerTaskModal';
import { DayFreeTimeModal } from './DayFreeTimeModal';
import {
  StudentTaskDetailModal,
  StudentTaskDetailTarget,
} from './StudentTaskDetailModal';
import {
  TaskCompletionContext,
  TaskCompletionModal,
  TaskCompletionPayload,
} from './TaskCompletionModal';

interface PlannerViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  onOpenPeriodSummary?: () => void;
  isCloudMode?: boolean;
  onCelebrate?: (message: string, subtitle?: string) => void;
  desktopViewPreference?: PlannerDesktopViewMode;
  onChangeDesktopViewPreference?: (mode: PlannerDesktopViewMode) => void;
  onOpenWrittenExam?: (examId: string) => void;
  onOpenMockExams?: (examId?: string) => void;
  onOpenMockExamEntry?: (prefill: Omit<MockExamTaskPrefill, 'nonce'>) => void;
  onStartTaskTimer?: (ctx: TaskCompletionContext) => void;
  onCompleteTaskDirect?: (payload: TaskCompletionPayload) => void;
}

interface MoveUndoRecord {
  taskId: string;
  sourceTestId?: string;
  fromDay: DayOfWeekKey | 'pool';
  fromScheduledDate?: string;
  toDay: DayOfWeekKey | 'pool';
  message: string;
  warning?: string;
}

interface RemoveUndoRecord {
  task: PlannerTask;
  previousIndex: number;
  previousProgressEntry?: QuestionBankProgressEntry;
  message: string;
}

function getCapacityBarColor(level: 'rahat' | 'dengeli' | 'yogun'): string {
  if (level === 'rahat') return 'var(--success)';
  if (level === 'dengeli') return 'var(--info)';
  return 'var(--warning)';
}

type PlannerViewMode = PlannerDesktopViewMode | 'month';

export const PlannerView: React.FC<PlannerViewProps> = ({
  data,
  onUpdateData,
  onOpenPeriodSummary,
  isCloudMode = false,
  onCelebrate,
  desktopViewPreference = 'board',
  onChangeDesktopViewPreference,
  onOpenWrittenExam,
  onOpenMockExams,
  onOpenMockExamEntry,
  onStartTaskTimer,
  onCompleteTaskDirect,
}) => {
  const isCoach = data.role === 'coach';
  const todayISO = getTodayISO();
  const currentWeekStartISO = useMemo(() => getWeekStartISO(todayISO), [todayISO]);
  const currentWeekDays = useMemo(() => getCurrentWeekDays(todayISO), [todayISO]);
  const currentWeekDateSet = useMemo(
    () => new Set(currentWeekDays.map((d) => d.dateISO)),
    [currentWeekDays]
  );

  // Active viewed week (Monday YYYY-MM-DD) & active month (YYYY-MM)
  const [activeWeekStartISO, setActiveWeekStartISO] = useState<string>(
    () => getWeekStartISO(todayISO)
  );
  const [activeMonthYM, setActiveMonthYM] = useState<string>(() => todayISO.slice(0, 7));

  const displayedWeekDays = useMemo(
    () => getWeekDaysForDate(activeWeekStartISO, todayISO),
    [activeWeekStartISO, todayISO]
  );
  const displayedWeekDateSet = useMemo(
    () => new Set(displayedWeekDays.map((d) => d.dateISO)),
    [displayedWeekDays]
  );
  const activeWeekEndISO = displayedWeekDays[6].dateISO;
  const activeWeekRangeLabel = useMemo(
    () => formatTurkishWeekRange(activeWeekStartISO, activeWeekEndISO),
    [activeWeekStartISO, activeWeekEndISO]
  );
  const isCurrentWeek = activeWeekStartISO === currentWeekStartISO;
  const isPastWeek = activeWeekEndISO < todayISO;
  const isFutureWeek = activeWeekStartISO > todayISO;
  // Student can browse past/future weeks read-only; Coach can add/edit/move in any week
  const canAddInActiveWeek = isCoach || isCurrentWeek;

  // View mode: desktop >= 1024px defaults to saved desktopViewPreference ('board'), < 1024px defaults to 'daily'
  const [viewMode, setViewMode] = useState<PlannerViewMode>(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      return desktopViewPreference;
    }
    return 'daily';
  });

  const handleChangeViewMode = (next: PlannerViewMode) => {
    setViewMode(next);
    if (next === 'month') {
      setActiveMonthYM(activeWeekStartISO.slice(0, 7));
    } else if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      onChangeDesktopViewPreference?.(next);
    }
  };

  const [selectedDay, setSelectedDay] = useState<DayOfWeekKey>(() =>
    getDayOfWeekKey(todayISO)
  );

  const jumpToDate = (dateISO: string, options?: { openWeekView?: boolean }) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return;
    setActiveWeekStartISO(getWeekStartISO(dateISO));
    setSelectedDay(getDayOfWeekKey(dateISO));
    setActiveMonthYM(dateISO.slice(0, 7));
    if (options?.openWeekView) {
      const targetMode: PlannerDesktopViewMode =
        typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'board' : 'daily';
      handleChangeViewMode(targetMode);
    }
  };
  const [plannerNotice, setPlannerNotice] = useState<string | null>(null);
  const [moveUndo, setMoveUndo] = useState<MoveUndoRecord | null>(null);
  const [removeUndo, setRemoveUndo] = useState<RemoveUndoRecord | null>(null);
  const [pendingCompletedRemoveTask, setPendingCompletedRemoveTask] =
    useState<PlannerTask | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const removeUndoTimerRef = useRef<number | null>(null);

  // Modal state (Add or Coach Detail/Edit/Move)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'add' | 'detail'>('add');
  const [modalInitialDay, setModalInitialDay] = useState<DayOfWeekKey | 'pool'>(() =>
    getDayOfWeekKey(todayISO)
  );
  const [modalInitialTab, setModalInitialTab] = useState<'free' | 'qb' | 'mock'>('free');
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);

  // Coach-only date-specific free-time override modal state
  const [editingFreeTimeDateISO, setEditingFreeTimeDateISO] = useState<string | null>(null);

  // Student-only Task Detail Pop-up & manual D/Y completion modal state
  const [studentDetailTaskId, setStudentDetailTaskId] = useState<string | null>(null);
  const [manualCompleteContext, setManualCompleteContext] =
    useState<TaskCompletionContext | null>(null);

  // HTML5 Drag & Drop state (intra-day reorder allowed for Student & Coach; cross-day & pool strictly Coach-only)
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [draggingFromGroup, setDraggingFromGroup] = useState<DayOfWeekKey | 'pool' | null>(null);
  const [dragOverDay, setDragOverDay] = useState<DayOfWeekKey | 'pool' | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    group: DayOfWeekKey | 'pool';
    targetTaskId: string;
    position: 'before' | 'after';
  } | null>(null);

  // Cached + hybrid Question Bank catalog for linked tasks & picker
  const [rawCatalogBooks, setRawCatalogBooks] = useState<QuestionBankBook[]>(() =>
    loadCachedCatalog()
  );
  const [solveTarget, setSolveTarget] = useState<QuestionBankTestMeta | null>(null);

  useEffect(() => {
    let active = true;
    loadHybridCatalog(isCloudMode)
      .then((res) => {
        if (active) setRawCatalogBooks(res.books);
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
        setRawCatalogBooks(detail.books);
      }
    };
    window.addEventListener(QB_CATALOG_UPDATED_EVENT, handleCatalogUpdate);
    return () => window.removeEventListener(QB_CATALOG_UPDATED_EVENT, handleCatalogUpdate);
  }, []);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      if (removeUndoTimerRef.current !== null) {
        window.clearTimeout(removeUndoTimerRef.current);
      }
    };
  }, []);

  // Reset drag & coach-only confirm state if Coach locks PIN mid-session
  useEffect(() => {
    if (!isCoach) {
      setDraggingTaskId(null);
      setDraggingFromGroup(null);
      setDragOverDay(null);
      setDropIndicator(null);
      setPendingCompletedRemoveTask(null);
      setEditingFreeTimeDateISO(null);
    }
  }, [isCoach]);

  const catalogBooks = useMemo(
    () => rawCatalogBooks.map((b) => applyBookMetaOverrides(b, data.bookMetaOverrides)),
    [rawCatalogBooks, data.bookMetaOverrides]
  );
  const testLookup = useMemo(() => buildTestLookup(catalogBooks), [catalogBooks]);
  const archivedSet = useMemo(
    () => new Set(data.archivedBookIds || []),
    [data.archivedBookIds]
  );

  const mockExamById = useMemo(
    () => new Map(data.mockExams.map((m) => [m.id, m])),
    [data.mockExams]
  );

  const linkedMockExamIds = useMemo(() => {
    const set = new Set<string>();
    for (const task of data.plannerTasks) {
      if (isMockExamTask(task) && task.linkedExamId) {
        set.add(task.linkedExamId);
      }
    }
    return set;
  }, [data.plannerTasks]);

  const detailTask = useMemo(
    () => (detailTaskId ? data.plannerTasks.find((t) => t.id === detailTaskId) || null : null),
    [detailTaskId, data.plannerTasks]
  );

  const buildStudentTaskDetailTarget = (task: PlannerTask): StudentTaskDetailTarget => {
    const mockTask = isMockExamTask(task);
    const linkedMock =
      mockTask && task.linkedExamId ? mockExamById.get(task.linkedExamId) : undefined;
    const linkedMockSummary = linkedMock ? calculateMockSummary(linkedMock) : null;
    const resolvedDateISO = resolvePlannerTaskDateISO(task, todayISO) || undefined;

    const meta = task.sourceTestId ? testLookup.get(task.sourceTestId) || null : null;
    const progressEntry = task.sourceTestId
      ? data.questionBankProgress?.[task.sourceTestId]
      : undefined;
    const matchedLog = data.studyLogs.find(
      (l) =>
        (task.sourceTestId && l.sourceTestId === task.sourceTestId) ||
        l.sourceTaskId === task.id
    );

    const assignedDayLabel =
      task.day === 'pool'
        ? 'Görev Havuzu'
        : resolvedDateISO
          ? `${task.day} (${formatTurkishShortDate(resolvedDateISO)})`
          : task.day;

    const completedDurationMinutes =
      task.completedDurationMinutes ??
      linkedMock?.durationMinutes ??
      (typeof progressEntry?.dur === 'number' && progressEntry.dur > 0
        ? Math.round(progressEntry.dur)
        : undefined) ??
      (matchedLog && matchedLog.durationMinutes > 0 ? matchedLog.durationMinutes : undefined);

    const completedCorrect =
      task.completedCorrect ??
      linkedMockSummary?.totalCorrect ??
      (typeof progressEntry?.c === 'number' ? progressEntry.c : undefined) ??
      (matchedLog && matchedLog.totalQuestions > 0 ? matchedLog.correct : undefined);

    const completedWrong =
      task.completedWrong ??
      linkedMockSummary?.totalWrong ??
      (typeof progressEntry?.w === 'number' ? progressEntry.w : undefined) ??
      (matchedLog && matchedLog.totalQuestions > 0 ? matchedLog.wrong : undefined);

    const completedBlank =
      task.completedBlank ??
      linkedMockSummary?.totalBlank ??
      (typeof progressEntry?.b === 'number' ? progressEntry.b : undefined) ??
      (matchedLog && matchedLog.totalQuestions > 0 ? matchedLog.blank : undefined);

    return {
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
      assignedDayLabel,
      isWrittenExamPrep: task.isWrittenExamPrep,
      note: task.note,
      bookName: meta?.book.name,
      unitName: meta?.unitName,
      testName: meta?.test.name,
      testMeta: meta,
      completedDurationMinutes,
      completedCorrect,
      completedWrong,
      completedBlank,
      completedAt: task.completedAt || linkedMock?.date || progressEntry?.cd || matchedLog?.date,
      linkedMockNet: linkedMockSummary?.totalNet,
      linkedMockSuccessPct: linkedMockSummary?.successPct,
      linkedMockDurationMinutes: linkedMock?.durationMinutes,
      linkedMockTotalQuestions: linkedMockSummary?.totalQuestions,
    };
  };

  const studentDetailTarget = useMemo<StudentTaskDetailTarget | null>(() => {
    if (!studentDetailTaskId) return null;
    const task = data.plannerTasks.find((t) => t.id === studentDetailTaskId);
    if (!task) return null;
    return buildStudentTaskDetailTarget(task);
  }, [
    studentDetailTaskId,
    data.plannerTasks,
    data.questionBankProgress,
    data.studyLogs,
    testLookup,
    mockExamById,
    todayISO,
  ]);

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

  const showNotice = (msg: string, durationMs = 4200) => {
    setPlannerNotice(msg);
    window.setTimeout(() => {
      setPlannerNotice((curr) => (curr === msg ? null : curr));
    }, durationMs);
  };

  const showMoveUndoToast = (record: MoveUndoRecord) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setRemoveUndo(null);
    setMoveUndo(record);
    undoTimerRef.current = window.setTimeout(() => {
      setMoveUndo(null);
      undoTimerRef.current = null;
    }, 5500);
  };

  const showRemoveUndoToast = (record: RemoveUndoRecord) => {
    if (removeUndoTimerRef.current !== null) {
      window.clearTimeout(removeUndoTimerRef.current);
    }
    setMoveUndo(null);
    setRemoveUndo(record);
    removeUndoTimerRef.current = window.setTimeout(() => {
      setRemoveUndo(null);
      removeUndoTimerRef.current = null;
    }, 5500);
  };

  // Compute weekly actuals (last 7 days) vs weekly goals
  const weeklyProgress = useMemo(() => {
    const startISO = addDaysISO(todayISO, -6);
    const weekStudies = data.studyLogs.filter((l) => l.date >= startISO);
    const weekReadings = data.readingLogs.filter((r) => r.date >= startISO);

    const totalMinutes = weekStudies.reduce((a, b) => a + b.durationMinutes, 0);
    const totalQuestions = weekStudies.reduce((a, b) => a + b.totalQuestions, 0);
    const totalPages = weekReadings.reduce((a, b) => a + b.pages, 0);

    const bySubject: Record<string, { minutes: number; questions: number }> = {};
    for (const log of weekStudies) {
      if (!bySubject[log.subject]) {
        bySubject[log.subject] = { minutes: 0, questions: 0 };
      }
      bySubject[log.subject].minutes += log.durationMinutes;
      bySubject[log.subject].questions += log.totalQuestions;
    }

    return { totalMinutes, totalQuestions, totalPages, bySubject };
  }, [data.studyLogs, data.readingLogs, todayISO]);

  // Unified daily load summaries for all 7 days of the VIEWED week (shared single-source math)
  const weekLoadByDay = useMemo(() => {
    const map: Record<DayOfWeekKey, ReturnType<typeof getDayLoadSummary>> = {} as Record<
      DayOfWeekKey,
      ReturnType<typeof getDayLoadSummary>
    >;
    for (const wd of displayedWeekDays) {
      map[wd.dayKey] = getDayLoadSummary(data, wd.dateISO, {
        currentWeekDateSet,
        testLookup,
        archivedSet,
        todayISO,
      });
    }
    return map;
  }, [data, displayedWeekDays, currentWeekDateSet, testLookup, archivedSet, todayISO]);

  // Weekly percentage density balance summary (for the VIEWED week — works for past/current/future weeks)
  const weekDensitySummary = useMemo(() => {
    const loads = displayedWeekDays
      .map((wd) => weekLoadByDay[wd.dayKey])
      .filter(Boolean);
    return computeWeekDensitySummary(loads, getEffectiveDensityPercentThresholds(data));
  }, [displayedWeekDays, weekLoadByDay, data]);

  // Active target load & week dates for Coach-only DayFreeTimeModal (works from board, daily, and month views)
  const editingFreeTimeDayLoad = useMemo(() => {
    if (!editingFreeTimeDateISO) return null;
    return getDayLoadSummary(data, editingFreeTimeDateISO, {
      currentWeekDateSet,
      testLookup,
      archivedSet,
      todayISO,
    });
  }, [editingFreeTimeDateISO, data, currentWeekDateSet, testLookup, archivedSet, todayISO]);

  const editingFreeTimeWeekISOs = useMemo(() => {
    if (!editingFreeTimeDateISO) return [];
    return getWeekDaysForDate(editingFreeTimeDateISO, todayISO).map((d) => d.dateISO);
  }, [editingFreeTimeDateISO, todayISO]);

  const handleSaveSingleDayFreeTime = (
    dateISO: string,
    payload: { minutes: number; tag?: DailyFreeTimeTag; note?: string }
  ) => {
    if (!isCoach) return;
    onUpdateData((prev) => setDailyFreeTimeOverrideInAppData(prev, dateISO, payload));
    showNotice(
      `${formatTurkishShortDate(dateISO)} ${DAY_SHORT_LABELS[getDayOfWeekKey(dateISO)]} serbest zamanı ${
        payload.minutes === 0 ? 'Mola (0 dk)' : formatMinutesReadable(payload.minutes)
      } olarak güncellendi.`
    );
  };

  const handleApplyWeekFreeTime = (
    weekDateISOs: string[],
    payload: { minutes: number; tag?: DailyFreeTimeTag; note?: string }
  ) => {
    if (!isCoach || weekDateISOs.length === 0) return;
    onUpdateData((prev) => applyWeekFreeTimeOverrideInAppData(prev, weekDateISOs, payload));
    showNotice(
      `Haftanın tüm günlerinin (${formatTurkishShortDate(weekDateISOs[0])} – ${formatTurkishShortDate(
        weekDateISOs[weekDateISOs.length - 1]
      )}) serbest zamanı ${
        payload.minutes === 0 ? 'Mola (0 dk)' : formatMinutesReadable(payload.minutes)
      } olarak ayarlandı.`
    );
  };

  const handleResetDayFreeTimeToTemplate = (dateISO: string) => {
    if (!isCoach) return;
    onUpdateData((prev) => clearDailyFreeTimeOverrideInAppData(prev, dateISO));
    showNotice(
      `${formatTurkishShortDate(dateISO)} ${DAY_SHORT_LABELS[getDayOfWeekKey(dateISO)]} özel ayarı kaldırıldı, haftalık şablona dönüldü.`
    );
  };

  // Written exams & UNLINKED Mock exams indexed by dateISO inside the VIEWED week
  // (Double-badge protection: mock exams already linked to a scheduled PlannerTask are NOT shown again here)
  const examsByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        written: typeof data.writtenExams;
        mocks: typeof data.mockExams;
      }
    >();
    for (const wd of displayedWeekDays) {
      map.set(wd.dateISO, { written: [], mocks: [] });
    }
    for (const exam of data.writtenExams) {
      const bucket = map.get(exam.date);
      if (bucket) bucket.written.push(exam);
    }
    for (const mock of data.mockExams) {
      if (linkedMockExamIds.has(mock.id)) continue;
      const bucket = map.get(mock.date);
      if (bucket) bucket.mocks.push(mock);
    }
    return map;
  }, [data.writtenExams, data.mockExams, displayedWeekDays, linkedMockExamIds]);

  // Tasks grouped by VIEWED week days (using legacy-safe date resolver), pool, and other-week tasks
  const {
    tasksByDay,
    poolTasks,
    otherWeekTasks,
    displayedWeekTotalCount,
    displayedWeekCompletedCount,
    unplannedStudyLogs,
    weekMockExams,
  } = useMemo(() => {
    const byDay: Record<DayOfWeekKey, PlannerTask[]> = {
      Pazartesi: [],
      Salı: [],
      Çarşamba: [],
      Perşembe: [],
      Cuma: [],
      Cumartesi: [],
      Pazar: [],
    };
    const pool: PlannerTask[] = [];
    const otherWeek: Array<{ task: PlannerTask; resolvedDateISO: string }> = [];
    const linkedTaskIdsInWeek = new Set<string>();
    const linkedTestIdsInWeek = new Set<string>();
    let weekTotal = 0;
    let weekDone = 0;

    for (const task of data.plannerTasks) {
      if (task.day === 'pool') {
        pool.push(task);
        continue;
      }
      const resolvedISO = resolvePlannerTaskDateISO(task, todayISO);
      if (resolvedISO && displayedWeekDateSet.has(resolvedISO)) {
        const dk = getDayOfWeekKey(resolvedISO);
        byDay[dk].push(task);
        weekTotal++;
        if (task.completed) weekDone++;
        linkedTaskIdsInWeek.add(task.id);
        if (task.sourceTestId) linkedTestIdsInWeek.add(task.sourceTestId);
      } else if (resolvedISO) {
        otherWeek.push({ task, resolvedDateISO: resolvedISO });
      }
    }

    // Sort tasks inside each day & pool: uncompleted ordered by sortOrder ascending (legacy fallback preserves mock-first / array order), completed below
    const indexMap = new Map<string, number>();
    data.plannerTasks.forEach((t, idx) => indexMap.set(t.id, idx));

    for (const d of DAYS_OF_WEEK) {
      byDay[d].sort((a, b) => {
        const aHas = !a.completed && typeof a.sortOrder === 'number' && Number.isFinite(a.sortOrder);
        const bHas = !b.completed && typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder);
        if (aHas || bHas) {
          return comparePlannerTasksForDisplay(a, b, indexMap);
        }
        const doneDiff = Number(a.completed) - Number(b.completed);
        if (doneDiff !== 0) return doneDiff;
        const mockDiff = Number(isMockExamTask(b)) - Number(isMockExamTask(a));
        if (mockDiff !== 0) return mockDiff;
        return (indexMap.get(a.id) ?? 0) - (indexMap.get(b.id) ?? 0);
      });
    }
    pool.sort((a, b) => comparePlannerTasksForDisplay(a, b, indexMap));
    otherWeek.sort((a, b) => a.resolvedDateISO.localeCompare(b.resolvedDateISO));

    // Unplanned / extra study logs recorded in the viewed week (zero double-counting with planned tasks)
    const extraLogs = data.studyLogs
      .filter((log) => {
        if (log.date < activeWeekStartISO || log.date > activeWeekEndISO) return false;
        if (log.sourceTaskId && linkedTaskIdsInWeek.has(log.sourceTaskId)) return false;
        if (log.sourceTestId && linkedTestIdsInWeek.has(log.sourceTestId)) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    // Unplanned / unlinked mock exams in the viewed week (zero double-counting with scheduled mock exam tasks)
    const mocksInWeek = data.mockExams
      .filter(
        (m) =>
          m.date >= activeWeekStartISO &&
          m.date <= activeWeekEndISO &&
          !linkedMockExamIds.has(m.id)
      )
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      tasksByDay: byDay,
      poolTasks: pool,
      otherWeekTasks: otherWeek,
      displayedWeekTotalCount: weekTotal,
      displayedWeekCompletedCount: weekDone,
      unplannedStudyLogs: extraLogs,
      weekMockExams: mocksInWeek,
    };
  }, [
    data.plannerTasks,
    data.studyLogs,
    data.mockExams,
    displayedWeekDateSet,
    activeWeekStartISO,
    activeWeekEndISO,
    todayISO,
    linkedMockExamIds,
  ]);

  // Monthly calendar cells & per-date summary counts (for Aylık Takvim view)
  const monthCells = useMemo(
    () => getMonthCalendarCells(activeMonthYM, todayISO),
    [activeMonthYM, todayISO]
  );

  const monthStatsByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        totalTasks: number;
        completedTasks: number;
        writtenCount: number;
        mockCount: number;
        isRest: boolean;
        load: ReturnType<typeof getDayLoadSummary>;
      }
    >();
    if (monthCells.length === 0) return map;

    const minISO = monthCells[0].dateISO;
    const maxISO = monthCells[monthCells.length - 1].dateISO;

    for (const cell of monthCells) {
      const cellLoad = getDayLoadSummary(data, cell.dateISO, {
        currentWeekDateSet,
        testLookup,
        archivedSet,
        todayISO,
      });
      map.set(cell.dateISO, {
        totalTasks: 0,
        completedTasks: 0,
        writtenCount: 0,
        mockCount: 0,
        isRest: cellLoad.isRest,
        load: cellLoad,
      });
    }

    for (const task of data.plannerTasks) {
      if (task.day === 'pool') continue;
      const iso = resolvePlannerTaskDateISO(task, todayISO);
      if (!iso || iso < minISO || iso > maxISO) continue;
      const bucket = map.get(iso);
      if (bucket) {
        bucket.totalTasks += 1;
        if (task.completed) bucket.completedTasks += 1;
        if (isMockExamTask(task)) bucket.mockCount += 1;
      }
    }

    for (const exam of data.writtenExams) {
      const bucket = map.get(exam.date);
      if (bucket) bucket.writtenCount += 1;
    }

    for (const mock of data.mockExams) {
      if (linkedMockExamIds.has(mock.id)) continue;
      const bucket = map.get(mock.date);
      if (bucket) bucket.mockCount += 1;
    }

    return map;
  }, [
    monthCells,
    data,
    currentWeekDateSet,
    testLookup,
    archivedSet,
    todayISO,
    linkedMockExamIds,
  ]);

  const activeDayTasks = tasksByDay[selectedDay] || [];

  const openAddModal = (day: DayOfWeekKey | 'pool', tab: 'free' | 'qb' | 'mock' = 'free') => {
    if (!isCoach && day === 'pool') return;
    setModalMode('add');
    setModalInitialDay(day);
    setModalInitialTab(isCoach ? tab : 'free');
    setDetailTaskId(null);
    setModalOpen(true);
  };

  const openDetailModal = (task: PlannerTask) => {
    if (!isCoach) {
      setStudentDetailTaskId(task.id);
      return;
    }
    setModalMode('detail');
    setDetailTaskId(task.id);
    setModalOpen(true);
  };

  const handleAddFreeTask = (payload: {
    title: string;
    subject: Subject;
    day: DayOfWeekKey | 'pool';
    estimatedMinutes?: number;
    targetQuestions?: number;
    isWrittenExamPrep: boolean;
  }) => {
    if (!isCoach && payload.day === 'pool') return;
    const matchedWeekDay =
      payload.day !== 'pool'
        ? displayedWeekDays.find((d) => d.dayKey === payload.day)
        : undefined;
    const targetDateISO = matchedWeekDay?.dateISO;
    const newTask: PlannerTask = {
      id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: payload.title,
      subject: payload.subject,
      day: payload.day,
      ...(targetDateISO
        ? {
            scheduledDate: targetDateISO,
            assignedDate: targetDateISO,
            weekStart: getWeekStartISO(targetDateISO),
          }
        : {}),
      ...(typeof payload.estimatedMinutes === 'number'
        ? { estimatedMinutes: payload.estimatedMinutes }
        : {}),
      ...(typeof payload.targetQuestions === 'number'
        ? { targetQuestions: payload.targetQuestions }
        : {}),
      completed: false,
      isWrittenExamPrep: payload.isWrittenExamPrep,
      createdAt: todayISO,
      createdBy: data.role,
    };

    onUpdateData((prev) => ({
      ...prev,
      plannerTasks: [...prev.plannerTasks, newTask],
    }));

    if (payload.day !== 'pool') {
      setSelectedDay(payload.day);
    } else {
      showNotice(`"${payload.title}" görev havuzuna tarihsiz eklendi.`);
    }
  };

  // Single atomic _rev + runTransaction batch assignment of Question Bank tests to a date
  const handleAddQuestionBankTests = (
    items: QuestionBankTestMeta[],
    targetDateISO: string,
    customDurationByTestId: Record<string, number>
  ) => {
    if (!isCoach || items.length === 0) return;
    const targetDayKey = getDayOfWeekKey(targetDateISO);
    onUpdateData((prev) =>
      syncAssignTestsInAppData(prev, items, targetDateISO, customDurationByTestId)
    );
    setSelectedDay(targetDayKey);
    showNotice(
      items.length === 1
        ? `"${items[0].test.name}" ${targetDayKey} gününe eklendi ve Soru Bankaları ile bağlandı.`
        : `${items.length} soru bankası testi ${targetDayKey} gününe atomik olarak eklendi.`
    );
  };

  // Coach-only atomic addition of Question Bank tests to the dateless task pool
  const handleAddQuestionBankTestsToPool = (
    items: QuestionBankTestMeta[],
    customDurationByTestId: Record<string, number>
  ) => {
    if (!isCoach || items.length === 0) return;
    onUpdateData((prev) =>
      syncAssignTestsToPoolInAppData(prev, items, customDurationByTestId)
    );
    showNotice(
      items.length === 1
        ? `"${items[0].test.name}" görev havuzuna tarihsiz eklendi ve Soru Bankaları ile bağlandı.`
        : `${items.length} soru bankası testi görev havuzuna tarihsiz eklendi.`
    );
  };

  // Coach-only scheduling of a Mock Exam task (Standard LGS or AGİS / Özel) — dated or dateless pool
  const handleAddMockExamTask = (payload: {
    name: string;
    examType: MockExamType;
    assignedDate?: string;
    targetQuestions?: number;
    estimatedMinutes?: number;
    note?: string;
  }) => {
    if (!isCoach) return;
    const trimmedDate = payload.assignedDate?.trim() || '';
    const isPool = !trimmedDate;
    const targetDayKey: DayOfWeekKey | 'pool' = isPool
      ? 'pool'
      : getDayOfWeekKey(trimmedDate);
    const newTask: PlannerTask = {
      id: `pt-mock-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: payload.name,
      subject: 'Diğer',
      day: targetDayKey,
      ...(!isPool
        ? {
            scheduledDate: trimmedDate,
            assignedDate: trimmedDate,
            weekStart: getWeekStartISO(trimmedDate),
          }
        : {}),
      ...(typeof payload.targetQuestions === 'number'
        ? { targetQuestions: payload.targetQuestions }
        : {}),
      ...(typeof payload.estimatedMinutes === 'number'
        ? { estimatedMinutes: payload.estimatedMinutes }
        : {}),
      completed: false,
      taskKind: 'mock_exam',
      examType: payload.examType,
      ...(payload.note ? { note: payload.note } : {}),
      createdAt: todayISO,
      createdBy: 'coach',
    };

    onUpdateData((prev) => ({
      ...prev,
      plannerTasks: [...prev.plannerTasks, newTask],
    }));

    if (isPool) {
      showNotice(
        `"${payload.name}" (${getExamTypeLabel(
          payload.examType
        )}) görev havuzuna tarihsiz eklendi.`
      );
    } else {
      jumpToDate(trimmedDate);
      showNotice(
        `"${payload.name}" (${getExamTypeLabel(payload.examType)}) ${formatTurkishShortDate(
          trimmedDate
        )} tarihine deneme sınavı olarak planlandı.`
      );
    }
  };

  // Single-click "Bu güne taşı" inside Question Bank picker
  const handleMoveAssignedTestToDate = (
    meta: QuestionBankTestMeta,
    targetDateISO: string
  ) => {
    if (!isCoach) return;
    const targetDayKey = getDayOfWeekKey(targetDateISO);
    onUpdateData((prev) =>
      syncRescheduleAssignedTestInAppData(prev, meta.test.id, targetDateISO, meta)
    );
    showNotice(`"${meta.test.name}" ${targetDayKey} gününe taşındı.`);
  };

  // Single-click "Havuza Al" inside Question Bank picker
  const handleMoveAssignedTestToPool = (meta: QuestionBankTestMeta) => {
    if (!isCoach) return;
    onUpdateData((prev) => syncMoveAssignedTestToPoolInAppData(prev, meta.test.id));
    showNotice(`"${meta.test.name}" görev havuzuna tarihsiz alındı.`);
  };

  const handleUpdateTaskDetails = (
    taskId: string,
    patch: {
      title?: string;
      subject?: Subject;
      estimatedMinutes?: number;
      targetQuestions?: number;
      isWrittenExamPrep?: boolean;
      examType?: MockExamType;
      note?: string;
    }
  ) => {
    onUpdateData((prev) => ({
      ...prev,
      plannerTasks: prev.plannerTasks.map((t) => {
        if (t.id !== taskId) return t;
        if (t.sourceTestId) {
          return {
            ...t,
            estimatedMinutes:
              typeof patch.estimatedMinutes === 'number' && patch.estimatedMinutes > 0
                ? patch.estimatedMinutes
                : t.estimatedMinutes,
          };
        }
        if (isMockExamTask(t)) {
          return {
            ...t,
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.examType !== undefined ? { examType: patch.examType } : {}),
            estimatedMinutes: patch.estimatedMinutes,
            targetQuestions: patch.targetQuestions,
            note: patch.note,
          };
        }
        return {
          ...t,
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.subject !== undefined ? { subject: patch.subject } : {}),
          estimatedMinutes: patch.estimatedMinutes,
          targetQuestions: patch.targetQuestions,
          isWrittenExamPrep: patch.isWrittenExamPrep,
        };
      }),
    }));
  };

  const resolveTaskTestMeta = (task: PlannerTask): QuestionBankTestMeta | null => {
    if (!task.sourceTestId) return null;
    const found = testLookup.get(task.sourceTestId);
    if (found) return found;
    return {
      book: {
        id: 'linked-book',
        name: task.subject,
        lesson: task.subject,
        grade: 7,
        level: 'Orta',
        units: [],
        updatedAt: new Date().toISOString(),
      },
      unitName: '',
      test: {
        id: task.sourceTestId,
        name: task.title,
        questionCount: Math.max(1, task.targetQuestions || 10),
      },
    };
  };

  const handleToggleTask = (id: string) => {
    const task = data.plannerTasks.find((t) => t.id === id);
    if (!task) return;

    // Student mode: never silently mark complete without D/Y entry; open Student Task Detail Pop-up
    if (!isCoach) {
      setStudentDetailTaskId(task.id);
      return;
    }

    // Scheduled Mock Exam task: route uncompleted to pre-filled Deneme Ekle; completed opens detail/analysis
    if (isMockExamTask(task)) {
      if (!task.completed && onOpenMockExamEntry) {
        onOpenMockExamEntry({
          taskId: task.id,
          name: task.title,
          date: resolvePlannerTaskDateISO(task, todayISO) || todayISO,
          examType: task.examType || 'standard_lgs',
          plannedQuestions: task.targetQuestions,
          durationMinutes: task.estimatedMinutes,
          note: task.note,
        });
        return;
      }
      openDetailModal(task);
      return;
    }

    if (task.sourceTestId) {
      const meta = resolveTaskTestMeta(task);
      if (!task.completed && meta) {
        setSolveTarget(meta);
        return;
      }
      if (task.completed) {
        if (task.day === 'pool') {
          onUpdateData((prev) =>
            syncMoveAssignedTestToPoolInAppData(prev, task.sourceTestId!)
          );
          return;
        }
        const targetISO =
          task.scheduledDate ||
          data.questionBankProgress?.[task.sourceTestId]?.at ||
          todayISO;
        onUpdateData((prev) =>
          syncRescheduleAssignedTestInAppData(
            prev,
            task.sourceTestId!,
            targetISO,
            testLookup.get(task.sourceTestId!)
          )
        );
        return;
      }
    }

    const willComplete = !task.completed;
    const resolvedDate = resolvePlannerTaskDateISO(task, todayISO);
    onUpdateData((prev) => ({
      ...prev,
      plannerTasks: prev.plannerTasks.map((t) =>
        t.id === id
          ? {
              ...t,
              ...(resolvedDate
                ? {
                    scheduledDate: t.scheduledDate || resolvedDate,
                    assignedDate: t.assignedDate || resolvedDate,
                    weekStart: t.weekStart || getWeekStartISO(resolvedDate),
                  }
                : {}),
              completed: !t.completed,
              completedAt: !t.completed ? todayISO : undefined,
            }
          : t
      ),
    }));
    if (willComplete) {
      const sameDayRemaining = data.plannerTasks.filter(
        (t) =>
          t.id !== task.id &&
          !t.completed &&
          resolvePlannerTaskDateISO(t, todayISO) === resolvedDate
      ).length;
      if (sameDayRemaining === 0 && task.day !== 'pool') {
        onCelebrate?.(`${task.day} gününün tüm görevleri tamamlandı!`, 'Müthiş bir istikrar!');
      } else {
        onCelebrate?.('Görev tamamlandı!', `${task.subject} · ${task.title}`);
      }
    }
  };

  const handleConfirmLinkedSolve = (testId: string, entry: QuestionBankProgressEntry) => {
    const meta = solveTarget;
    if (!meta || meta.test.id !== testId) return;
    onUpdateData((prev) => syncSolveTestInAppData(prev, meta, entry));
    showNotice(`"${meta.test.name}" çözüldü olarak kaydedildi ve çalışma geçmişine işlendi.`);
    onCelebrate?.('Test çözüldü ve kayda işlendi!', `${meta.book.lesson} · ${meta.test.name}`);
  };

  /**
   * Coach-only atomic task move (supports both drag-drop and "Taşı -> Gün").
   * Updates task day + linked sourceTestId progress atomically via functional updater,
   * skips no-op same-day drops, blocks completed tasks, warns on Mola/Yoğun, and provides Undo.
   */
  const handleMoveTaskDay = (
    id: string,
    nextDay: DayOfWeekKey | 'pool',
    options?: { skipUndoToast?: boolean; explicitDateISO?: string; insertOrderedIds?: string[] }
  ) => {
    if (!isCoach) return;

    const currentTask = data.plannerTasks.find((t) => t.id === id);
    if (!currentTask) return;

    if (currentTask.completed) {
      showNotice('Tamamlanan görevler taşınamaz.');
      return;
    }

    const matchedTarget =
      nextDay !== 'pool' ? displayedWeekDays.find((w) => w.dayKey === nextDay) : undefined;
    const targetISO =
      nextDay === 'pool'
        ? undefined
        : options?.explicitDateISO || (matchedTarget ? matchedTarget.dateISO : todayISO);
    const resolvedCurrentISO = resolvePlannerTaskDateISO(currentTask, todayISO);

    // No-op guard: same day & same exact date -> zero unnecessary writes
    if (
      currentTask.day === nextDay &&
      (nextDay === 'pool' || (resolvedCurrentISO && resolvedCurrentISO === targetISO))
    ) {
      return;
    }

    const fromDay = currentTask.day;
    const fromScheduledDate =
      resolvedCurrentISO ||
      (currentTask.sourceTestId
        ? data.questionBankProgress?.[currentTask.sourceTestId]?.at
        : undefined);

    // Non-blocking percentage density & Mola advisory for the destination day (including 10-min transition break)
    let moveWarning: string | undefined;
    if (nextDay !== 'pool' && targetISO) {
      const destLoad = getDayLoadSummary(data, targetISO, {
        currentWeekDateSet,
        testLookup,
        archivedSet,
        excludeTestId: currentTask.sourceTestId,
        todayISO,
      });
      const projectedStudy =
        destLoad.studyMinutes + Math.max(0, currentTask.estimatedMinutes || 0);
      const projectedBreak = computeInterTaskBreakMinutes(destLoad.activeTaskCount + 1);
      const projectedMinutes = Math.round(projectedStudy + projectedBreak);
      const projectedDensity = evaluateDayDensity(
        projectedMinutes,
        destLoad.freeTimeMinutes,
        destLoad.densityThresholds
      );
      const beforeStr = `${formatDensityPct(destLoad.utilizationPct)} ${destLoad.densityLabel}`;
      const afterStr = `${formatDensityPct(projectedDensity.utilizationPct)} ${projectedDensity.densityLabel}`;
      if (destLoad.freeTimeMinutes === 0 || destLoad.isRest) {
        moveWarning = `${nextDay} (${formatTurkishShortDate(targetISO)}) Mola günü (0 dk serbest zaman) → ${afterStr}.`;
      } else if (
        projectedDensity.densityLevel === 'busy' ||
        projectedDensity.densityLevel === 'very_busy' ||
        projectedDensity.densityLevel === 'exceeded'
      ) {
        const remSuffix =
          projectedDensity.remainingFreeMinutes >= 0
            ? `Kalan: ${formatMinutesReadable(projectedDensity.remainingFreeMinutes)}`
            : `${Math.abs(projectedDensity.remainingFreeMinutes)} dk aşım`;
        moveWarning = `${nextDay}: ${beforeStr} → ${afterStr} (${remSuffix})`;
      } else {
        const projectedCap = getDayCapacityLevel(projectedMinutes, data.settings);
        if (projectedCap.level === 'yogun') {
          moveWarning = `${nextDay}: ${beforeStr} → ${afterStr} (Kalan: ${formatMinutesReadable(projectedDensity.remainingFreeMinutes)})`;
        }
      }
    }

    // Functional update reads fresh `prev` so rapid consecutive drags never overwrite state
    onUpdateData((prev) => {
      const freshTask = prev.plannerTasks.find((t) => t.id === id);
      if (!freshTask || freshTask.completed) return prev;

      let movedData: AppData;
      if (nextDay === 'pool' && freshTask.sourceTestId) {
        movedData = syncMoveAssignedTestToPoolInAppData(prev, freshTask.sourceTestId);
      } else if (freshTask.sourceTestId && targetISO) {
        movedData = syncRescheduleAssignedTestInAppData(
          prev,
          freshTask.sourceTestId,
          targetISO,
          testLookup.get(freshTask.sourceTestId)
        );
      } else {
        movedData = {
          ...prev,
          plannerTasks: prev.plannerTasks.map((t) => {
            if (t.id !== id) return t;
            if (nextDay === 'pool') {
              const {
                scheduledDate: _sd,
                assignedDate: _ad,
                weekStart: _ws,
                sortOrder: _so,
                ...rest
              } = t;
              return {
                ...rest,
                day: 'pool',
              };
            }
            const { sortOrder: _so, ...rest } = t;
            return {
              ...rest,
              day: nextDay,
              scheduledDate: targetISO,
              assignedDate: targetISO,
              weekStart: targetISO ? getWeekStartISO(targetISO) : undefined,
            };
          }),
        };
      }

      if (options?.insertOrderedIds && options.insertOrderedIds.length > 0) {
        return reorderPendingTaskIdsInAppData(movedData, options.insertOrderedIds);
      }

      // Append moved task cleanly at end of destination pending list if destination already uses sortOrder
      const destPendingIds = (
        nextDay === 'pool'
          ? movedData.plannerTasks.filter((t) => !t.completed && t.day === 'pool')
          : movedData.plannerTasks.filter(
              (t) =>
                !t.completed &&
                t.day !== 'pool' &&
                resolvePlannerTaskDateISO(t, todayISO) === targetISO
            )
      )
        .filter((t) => t.id !== id)
        .sort((a, b) => comparePlannerTasksForDisplay(a, b))
        .map((t) => t.id);

      if (destPendingIds.length > 0) {
        return reorderPendingTaskIdsInAppData(movedData, [...destPendingIds, id]);
      }

      return movedData;
    });

    if (!options?.skipUndoToast) {
      const fromLabel =
        fromDay === 'pool'
          ? 'Havuz'
          : fromScheduledDate
            ? `${DAY_SHORT_LABELS[fromDay]} ${formatTurkishShortDate(fromScheduledDate)}`
            : fromDay;
      const toLabel =
        nextDay === 'pool'
          ? 'Havuz'
          : targetISO
            ? `${DAY_SHORT_LABELS[nextDay]} ${formatTurkishShortDate(targetISO)}`
            : nextDay;
      showMoveUndoToast({
        taskId: id,
        sourceTestId: currentTask.sourceTestId,
        fromDay,
        fromScheduledDate,
        toDay: nextDay,
        message: `${fromLabel} → ${toLabel} taşındı`,
        warning: moveWarning,
      });
    }
  };

  const handleMoveTaskToDate = (taskId: string, targetDateISO: string) => {
    if (!isCoach || !/^\d{4}-\d{2}-\d{2}$/.test(targetDateISO)) return;
    handleMoveTaskDay(taskId, getDayOfWeekKey(targetDateISO), {
      explicitDateISO: targetDateISO,
    });
  };

  const handleUndoLastMove = () => {
    if (!isCoach || !moveUndo) return;
    const undo = moveUndo;
    setMoveUndo(null);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }

    const fallbackISO =
      undo.fromDay !== 'pool'
        ? displayedWeekDays.find((d) => d.dayKey === undo.fromDay)?.dateISO || todayISO
        : undefined;
    const restoreISO = undo.fromScheduledDate || fallbackISO;

    onUpdateData((prev) => {
      const freshTask = prev.plannerTasks.find((t) => t.id === undo.taskId);
      if (!freshTask || freshTask.completed) return prev;

      if (undo.fromDay === 'pool' && freshTask.sourceTestId) {
        return syncMoveAssignedTestToPoolInAppData(prev, freshTask.sourceTestId);
      }

      if (freshTask.sourceTestId && restoreISO) {
        return syncRescheduleAssignedTestInAppData(
          prev,
          freshTask.sourceTestId,
          restoreISO,
          testLookup.get(freshTask.sourceTestId)
        );
      }

      return {
        ...prev,
        plannerTasks: prev.plannerTasks.map((t) => {
          if (t.id !== undo.taskId) return t;
          if (undo.fromDay === 'pool') {
            const {
              scheduledDate: _sd,
              assignedDate: _ad,
              weekStart: _ws,
              ...rest
            } = t;
            return {
              ...rest,
              day: 'pool',
            };
          }
          return {
            ...t,
            day: undo.fromDay,
            scheduledDate: restoreISO,
            assignedDate: restoreISO,
            weekStart: restoreISO ? getWeekStartISO(restoreISO) : undefined,
          };
        }),
      };
    });
    showNotice('Taşıma işlemi geri alındı.');
  };

  const handleSmartRescheduleTask = (task: PlannerTask) => {
    if (!isCoach || !task.sourceTestId) return;
    const fromISO =
      task.scheduledDate ||
      data.questionBankProgress?.[task.sourceTestId]?.at ||
      todayISO;
    const best = findBestNextAvailableDate(
      data,
      fromISO,
      testLookup,
      archivedSet,
      task.sourceTestId,
      todayISO
    );
    onUpdateData((prev) =>
      syncRescheduleAssignedTestInAppData(
        prev,
        task.sourceTestId!,
        best.dateISO,
        testLookup.get(task.sourceTestId!)
      )
    );
    showNotice(
      `${best.formattedLabel} gününe kaydırıldı${
        best.isRest ? ' (Mola / Hafif Gün — normal günler yoğun)' : ''
      }.`,
      4500
    );
  };

  /**
   * Coach-only removal strictly from the Weekly Plan (`plannerTasks`).
   * NEVER deletes books/tests from `soruBankalari`, preserves solved history & studyLogs for completed tasks,
   * and provides a 5.5s atomic Undo toast.
   */
  const executeRemoveTaskFromPlan = (task: PlannerTask) => {
    if (!isCoach) return;
    const previousIndex = data.plannerTasks.findIndex((t) => t.id === task.id);
    if (previousIndex === -1) return;
    const previousProgressEntry = task.sourceTestId
      ? data.questionBankProgress?.[task.sourceTestId]
      : undefined;

    onUpdateData((prev) => syncRemovePlannerTaskFromPlanInAppData(prev, task.id));
    showRemoveUndoToast({
      task,
      previousIndex,
      previousProgressEntry,
      message: 'Görev plandan çıkarıldı',
    });
  };

  const handleRequestRemoveTask = (task: PlannerTask) => {
    if (!isCoach) return;
    if (task.completed) {
      setPendingCompletedRemoveTask(task);
      return;
    }
    executeRemoveTaskFromPlan(task);
  };

  const handleUndoLastRemove = () => {
    if (!isCoach || !removeUndo) return;
    const undo = removeUndo;
    setRemoveUndo(null);
    if (removeUndoTimerRef.current !== null) {
      window.clearTimeout(removeUndoTimerRef.current);
      removeUndoTimerRef.current = null;
    }
    onUpdateData((prev) =>
      syncRestoreRemovedPlannerTaskInAppData(prev, {
        task: undo.task,
        previousIndex: undo.previousIndex,
        previousProgressEntry: undo.previousProgressEntry,
      })
    );
    showNotice('Görev plana geri alındı.');
  };

  const handleDeleteTask = (id: string) => {
    if (!isCoach) return;
    const task = data.plannerTasks.find((t) => t.id === id);
    if (!task) return;
    executeRemoveTaskFromPlan(task);
  };

  const handleToggleRestDay = (day: DayOfWeekKey) => {
    const matched = displayedWeekDays.find((w) => w.dayKey === day);
    const dateISO = matched ? matched.dateISO : todayISO;
    onUpdateData((prev) => toggleRestDayInAppData(prev, dateISO, day, todayISO));
  };

  // Pending task ID helpers for intra-day & intra-pool reordering
  const getGroupPendingIds = (group: DayOfWeekKey | 'pool'): string[] => {
    const list = group === 'pool' ? poolTasks : tasksByDay[group] || [];
    return list.filter((t) => !t.completed).map((t) => t.id);
  };

  const handleReorderGroupPending = (
    group: DayOfWeekKey | 'pool',
    nextOrderedIds: string[]
  ) => {
    if (group === 'pool' && !isCoach) return;
    if (nextOrderedIds.length === 0) return;
    onUpdateData((prev) => reorderPendingTaskIdsInAppData(prev, nextOrderedIds));
  };

  const handleStepTaskInGroup = (
    group: DayOfWeekKey | 'pool',
    taskId: string,
    direction: 'up' | 'down'
  ) => {
    if (group === 'pool' && !isCoach) return;
    const currentIds = getGroupPendingIds(group);
    if (currentIds.length < 2) return;
    const nextIds = stepIdInOrderedList(currentIds, taskId, direction);
    handleReorderGroupPending(group, nextIds);
  };

  // HTML5 Drag & Drop handlers:
  // - Same-day reorder: allowed for BOTH Student and Coach when day has >= 2 pending tasks
  // - Cross-day move & Pool reorder: strictly Coach-only (PIN unlocked)
  const handleCardDragStart = (
    e: React.DragEvent,
    task: PlannerTask,
    sourceGroup: DayOfWeekKey | 'pool'
  ) => {
    if (task.completed) {
      e.preventDefault();
      return;
    }
    if (sourceGroup === 'pool' && !isCoach) {
      e.preventDefault();
      return;
    }
    if (!isCoach && getGroupPendingIds(sourceGroup).length < 2) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', task.id);
    setDraggingTaskId(task.id);
    setDraggingFromGroup(sourceGroup);
  };

  const handleCardDragEnd = () => {
    setDraggingTaskId(null);
    setDraggingFromGroup(null);
    setDragOverDay(null);
    setDropIndicator(null);
  };

  const handleTaskCardDragOver = (
    e: React.DragEvent,
    targetTask: PlannerTask,
    targetGroup: DayOfWeekKey | 'pool'
  ) => {
    if (!draggingTaskId || !draggingFromGroup || targetTask.completed) return;
    if (draggingTaskId === targetTask.id) return;

    const isSameGroup = draggingFromGroup === targetGroup;
    if (!isSameGroup && !isCoach) return;
    if (targetGroup === 'pool' && !isCoach) return;

    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';

    const rect = e.currentTarget.getBoundingClientRect();
    const position: 'before' | 'after' =
      e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';

    if (
      dropIndicator?.group !== targetGroup ||
      dropIndicator?.targetTaskId !== targetTask.id ||
      dropIndicator?.position !== position
    ) {
      setDropIndicator({ group: targetGroup, targetTaskId: targetTask.id, position });
    }
    if (!isSameGroup && isCoach && dragOverDay !== targetGroup) {
      setDragOverDay(targetGroup);
    }
  };

  const handleTaskCardDrop = (
    e: React.DragEvent,
    targetTask: PlannerTask,
    targetGroup: DayOfWeekKey | 'pool'
  ) => {
    if (!draggingFromGroup || targetTask.completed) return;
    const droppedId = e.dataTransfer.getData('text/plain') || draggingTaskId;
    const sourceGroup = draggingFromGroup;
    const isSameGroup = sourceGroup === targetGroup;

    if (!isSameGroup && !isCoach) return;
    if (targetGroup === 'pool' && !isCoach) return;

    e.preventDefault();
    e.stopPropagation();

    const rect = e.currentTarget.getBoundingClientRect();
    const position: 'before' | 'after' =
      e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';

    setDraggingTaskId(null);
    setDraggingFromGroup(null);
    setDragOverDay(null);
    setDropIndicator(null);

    if (!droppedId || droppedId === targetTask.id) return;

    const targetPendingIds = getGroupPendingIds(targetGroup);
    if (isSameGroup) {
      const nextIds = moveIdInOrderedList(
        targetPendingIds,
        droppedId,
        targetTask.id,
        position
      );
      handleReorderGroupPending(targetGroup, nextIds);
      return;
    }

    // Coach cross-day or pool drop onto a specific task position
    const withoutDropped = targetPendingIds.filter((id) => id !== droppedId);
    const targetIdx = withoutDropped.indexOf(targetTask.id);
    const insertIdx =
      targetIdx === -1
        ? withoutDropped.length
        : position === 'before'
          ? targetIdx
          : targetIdx + 1;
    const nextDestIds = [...withoutDropped];
    nextDestIds.splice(insertIdx, 0, droppedId);
    handleMoveTaskDay(droppedId, targetGroup, { insertOrderedIds: nextDestIds });
  };

  const handleDayDragOver = (e: React.DragEvent, dayKey: DayOfWeekKey | 'pool') => {
    if (!draggingTaskId) return;
    if (!isCoach) {
      // Student mode: allow drag-over inside same day column only (no cross-day move)
      if (draggingFromGroup === dayKey && dayKey !== 'pool') {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      }
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverDay !== dayKey) {
      setDragOverDay(dayKey);
    }
  };

  const handleDayDrop = (e: React.DragEvent, targetDay: DayOfWeekKey | 'pool') => {
    e.preventDefault();
    const droppedId = e.dataTransfer.getData('text/plain') || draggingTaskId;
    const sourceGroup = draggingFromGroup;
    setDraggingTaskId(null);
    setDraggingFromGroup(null);
    setDragOverDay(null);
    setDropIndicator(null);
    if (!droppedId) return;
    if (!isCoach) return;
    if (sourceGroup === targetDay) return;
    handleMoveTaskDay(droppedId, targetDay);
  };

  const pct = (actual: number, goal: number) =>
    goal > 0 ? Math.min(100, Math.round((actual / goal) * 100)) : 0;

  return (
    <div className="space-y-6 min-w-0">
      {/* Header + View Switcher + Primary Actions */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <p className="text-sm text-muted">
            {isCoach
              ? 'Ebeveyn / Koç Program Yönetimi · Sürükle-Bırak & Soru Bankası Bağlı Planlama'
              : 'Haftalık Görev Dağıtımı & Denge'}
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
            Haftalık Planlayıcı ve Hedefler
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* 3-Option View Mode Switcher: Hafta Panosu (7 Gün) | Günlük Detay | Aylık Takvim */}
          <div
            role="group"
            aria-label="Haftalık plan görünümü"
            className="inline-flex flex-wrap items-center p-1 rounded-xl bg-surface-muted border border-subtle"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'board'}
              onClick={() => handleChangeViewMode('board')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'board'
                  ? 'bg-surface text-primary shadow-xs'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" />
              <span>Hafta Panosu (7 Gün)</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'daily'}
              onClick={() => handleChangeViewMode('daily')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'daily'
                  ? 'bg-surface text-primary shadow-xs'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <List className="w-4 h-4 shrink-0" />
              <span>Günlük Detay</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'month'}
              onClick={() => handleChangeViewMode('month')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'month'
                  ? 'bg-surface text-primary shadow-xs'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>Aylık Takvim</span>
            </button>
          </div>

          {canAddInActiveWeek && (
            <button
              type="button"
              onClick={() => openAddModal(selectedDay, 'free')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Görev Ekle</span>
            </button>
          )}

          {isCoach && (
            <>
              <button
                type="button"
                onClick={() => openAddModal(selectedDay, 'qb')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] text-sm font-semibold rounded-lg border border-accent bg-accent-soft text-accent hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <BookMarked className="w-4 h-4 shrink-0" />
                <span>Soru Bankasından Seç</span>
              </button>
              <button
                type="button"
                onClick={() => openAddModal(selectedDay, 'mock')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] text-sm font-semibold rounded-lg border transition-opacity hover:opacity-90 whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--info-soft)',
                  borderColor: 'var(--info)',
                  color: 'var(--info)',
                }}
              >
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                <span>Deneme Planla</span>
              </button>
            </>
          )}

          {onOpenPeriodSummary && (
            <button
              type="button"
              onClick={onOpenPeriodSummary}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] text-sm font-medium rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              <CalendarRange className="w-4 h-4 text-accent shrink-0" />
              <span>Dönem Özeti</span>
            </button>
          )}
        </div>
      </div>

      {/* Multi-Week Navigation Bar (Board & Daily views) */}
      {viewMode !== 'month' && (
        <div className="bg-surface border border-subtle rounded-xl px-3.5 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-surface-muted border border-subtle">
              <button
                type="button"
                onClick={() => setActiveWeekStartISO((w) => addDaysISO(w, -7))}
                className="min-h-[38px] px-2.5 py-1 rounded-md text-xs sm:text-sm font-semibold text-secondary hover:text-primary hover:bg-surface inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <ChevronLeft className="w-4 h-4 shrink-0" />
                <span>Önceki Hafta</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveWeekStartISO(currentWeekStartISO);
                  setSelectedDay(getDayOfWeekKey(todayISO));
                  setActiveMonthYM(todayISO.slice(0, 7));
                }}
                disabled={isCurrentWeek}
                className={`min-h-[38px] px-3 py-1 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  isCurrentWeek
                    ? 'bg-accent text-accent-fg cursor-default'
                    : 'text-accent hover:bg-surface'
                }`}
              >
                Bu Hafta
              </button>
              <button
                type="button"
                onClick={() => setActiveWeekStartISO((w) => addDaysISO(w, 7))}
                className="min-h-[38px] px-2.5 py-1 rounded-md text-xs sm:text-sm font-semibold text-secondary hover:text-primary hover:bg-surface inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <span>Sonraki Hafta</span>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-primary">
                {activeWeekRangeLabel}
              </span>
              {isPastWeek && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-surface-muted text-secondary border border-subtle whitespace-nowrap">
                  Geçmiş Hafta
                </span>
              )}
              {isFutureWeek && (
                <span
                  className="px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--info-soft)',
                    color: 'var(--info)',
                  }}
                >
                  Gelecek Hafta
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-medium text-muted whitespace-nowrap">
              Tarihe Git:
            </label>
            <input
              type="date"
              aria-label="Haftalık planda tarihe git"
              value={
                displayedWeekDays.find((d) => d.dayKey === selectedDay)?.dateISO ||
                activeWeekStartISO
              }
              onChange={(e) => {
                if (e.target.value) jumpToDate(e.target.value);
              }}
              className="min-h-[38px] px-2.5 py-1 text-xs sm:text-sm font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
            />
          </div>
        </div>
      )}

      {/* Remove Undo Toast (5.5s, Coach-only atomic undo) */}
      {removeUndo && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl border text-sm font-medium flex flex-wrap items-center justify-between gap-3 shadow-xs"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--accent)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-semibold text-primary">{removeUndo.message}</span>
            <span className="text-xs text-muted truncate max-w-[260px]">
              · {removeUndo.task.title}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleUndoLastRemove}
              className="min-h-[36px] px-3 py-1 rounded-lg bg-accent-soft text-accent text-xs sm:text-sm font-bold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Geri Al</span>
            </button>
            <button
              type="button"
              onClick={() => setRemoveUndo(null)}
              className="text-xs text-muted hover:text-primary underline"
            >
              Kapat
            </button>
          </div>
        </div>
      )}

      {/* Move Undo Toast (5.5s, Coach-only atomic undo) */}
      {moveUndo && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl border text-sm font-medium flex flex-wrap items-center justify-between gap-3 shadow-xs"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--accent)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-semibold text-accent">{moveUndo.message}</span>
            {moveUndo.warning && (
              <span
                className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  color: 'var(--warning)',
                }}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{moveUndo.warning}</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleUndoLastMove}
              className="min-h-[36px] px-3 py-1 rounded-lg bg-accent-soft text-accent text-xs sm:text-sm font-bold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Geri Al</span>
            </button>
            <button
              type="button"
              onClick={() => setMoveUndo(null)}
              className="text-xs text-muted hover:text-primary underline"
            >
              Kapat
            </button>
          </div>
        </div>
      )}

      {/* General Planner Notice */}
      {plannerNotice && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl border text-sm font-medium flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--info-soft)',
            borderColor: 'var(--info)',
            color: 'var(--info)',
          }}
        >
          <span>{plannerNotice}</span>
          <button
            type="button"
            onClick={() => setPlannerNotice(null)}
            className="text-xs underline shrink-0"
          >
            Kapat
          </button>
        </div>
      )}

      {/* Weekly Balance Summary Bar (Hafta Panosu & Günlük Detay — works for past/current/future weeks) */}
      {viewMode !== 'month' && (() => {
        const weekStyle = getDensityVisualStyle(weekDensitySummary.densityLevel, data.settings.theme);
        const weekBarPct =
          weekDensitySummary.utilizationPct === null
            ? 100
            : Math.min(100, Math.max(0, Math.round(weekDensitySummary.utilizationPct)));
        return (
          <section
            className="rounded-xl border p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs sm:text-sm font-bold font-mono tabular-nums whitespace-nowrap"
                style={{
                  backgroundColor: weekStyle.bg,
                  borderColor: weekStyle.border,
                  color: weekStyle.text,
                }}
              >
                <span>Haftalık Denge: {formatDensityPct(weekDensitySummary.utilizationPct)}</span>
                <span>·</span>
                <span className="font-sans">{weekDensitySummary.densityLabel}</span>
              </span>
              <span className="text-xs sm:text-sm font-mono tabular-nums text-secondary">
                Planlı:{' '}
                <strong className="text-primary">
                  {formatMinutesReadable(weekDensitySummary.totalPlannedMinutes)}
                </strong>{' '}
                / Serbest:{' '}
                <strong className="text-primary">
                  {formatMinutesReadable(weekDensitySummary.totalFreeMinutes)}
                </strong>
              </span>
              {weekDensitySummary.remainingFreeMinutes >= 0 ? (
                <span className="text-xs font-mono tabular-nums text-muted">
                  (Kalan: {formatMinutesReadable(weekDensitySummary.remainingFreeMinutes)})
                </span>
              ) : (
                <span
                  className="text-xs font-mono tabular-nums font-semibold"
                  style={{ color: weekStyle.text }}
                >
                  ({Math.abs(weekDensitySummary.remainingFreeMinutes)} dk aşım)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted min-w-0">
              {weekDensitySummary.busiestDay && (
                <span>
                  En yoğun:{' '}
                  <strong className="text-primary">
                    {DAY_SHORT_LABELS[weekDensitySummary.busiestDay.dayKey]}{' '}
                    {formatDensityPct(weekDensitySummary.busiestDay.utilizationPct)}
                  </strong>
                </span>
              )}
              {weekDensitySummary.lightestDay &&
                weekDensitySummary.lightestDay.dateISO !==
                  weekDensitySummary.busiestDay?.dateISO && (
                  <span>
                    En rahat:{' '}
                    <strong className="text-primary">
                      {DAY_SHORT_LABELS[weekDensitySummary.lightestDay.dayKey]}{' '}
                      {formatDensityPct(weekDensitySummary.lightestDay.utilizationPct)}
                    </strong>
                  </span>
                )}
              <div className="w-24 sm:w-28 h-2 rounded-full bg-surface-muted overflow-hidden shrink-0">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${weekBarPct}%`,
                    backgroundColor: weekStyle.bar,
                  }}
                />
              </div>
            </div>
          </section>
        );
      })()}

      {/* VIEW 0: MONTHLY CALENDAR OVERVIEW (Aylık Takvim) */}
      {viewMode === 'month' && (
        <section className="bg-surface border border-subtle rounded-xl p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Calendar className="w-5 h-5 text-accent shrink-0" />
              <h2 className="text-lg sm:text-xl font-bold text-primary capitalize">
                {formatTurkishMonthYear(activeMonthYM)}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-surface-muted border border-subtle">
                <button
                  type="button"
                  onClick={() => setActiveMonthYM((ym) => shiftYearMonth(ym, -1))}
                  className="min-h-[38px] px-2.5 py-1 rounded-md text-xs sm:text-sm font-semibold text-secondary hover:text-primary hover:bg-surface inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                  <span>Önceki Ay</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMonthYM(todayISO.slice(0, 7))}
                  disabled={activeMonthYM === todayISO.slice(0, 7)}
                  className={`min-h-[38px] px-3 py-1 rounded-md text-xs sm:text-sm font-semibold whitespace-nowrap ${
                    activeMonthYM === todayISO.slice(0, 7)
                      ? 'bg-accent text-accent-fg cursor-default'
                      : 'text-accent hover:bg-surface'
                  }`}
                >
                  Bu Ay
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMonthYM((ym) => shiftYearMonth(ym, 1))}
                  className="min-h-[38px] px-2.5 py-1 rounded-md text-xs sm:text-sm font-semibold text-secondary hover:text-primary hover:bg-surface inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>Sonraki Ay</span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-accent/80 inline-block" />
              Görev (Tamamlanan/Toplam)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm inline-block"
                style={{ backgroundColor: 'var(--warning)' }}
              />
              Okul Yazılısı
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm inline-block"
                style={{ backgroundColor: 'var(--info)' }}
              />
              Deneme
            </span>
            <span className="inline-flex items-center gap-1">
              <Coffee className="w-3.5 h-3.5 text-accent" />
              Mola / Dinlenme
            </span>
            {isCoach && (
              <span className="inline-flex items-center gap-1 text-secondary">
                <SlidersHorizontal className="w-3.5 h-3.5 text-accent" />
                Günün serbest zamanını ayarlamak için köşedeki ayar ikonuna tıklayın
              </span>
            )}
          </div>

          {/* Mon–Sun 7-Column Month Grid */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {DAYS_OF_WEEK.map((dk) => (
              <div
                key={dk}
                className="text-center text-[11px] sm:text-xs font-bold text-muted py-1"
              >
                {DAY_SHORT_LABELS[dk]}
              </div>
            ))}

            {monthCells.map((cell) => {
              const st = monthStatsByDate.get(cell.dateISO);
              const cellLoad = st?.load;
              const allDone =
                st && st.totalTasks > 0 && st.completedTasks === st.totalTasks;
              const cellStyle = cellLoad
                ? getDensityVisualStyle(cellLoad.densityLevel, data.settings.theme)
                : null;
              const overrideShortTag = cellLoad?.overrideTag
                ? getDailyFreeTimeTagLabel(cellLoad.overrideTag, true)
                : '';

              return (
                <div
                  key={cell.dateISO}
                  role="button"
                  tabIndex={0}
                  onClick={() => jumpToDate(cell.dateISO, { openWeekView: true })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      jumpToDate(cell.dateISO, { openWeekView: true });
                    }
                  }}
                  title={
                    cellLoad
                      ? `${cell.dayKey}, ${formatTurkishShortDate(cell.dateISO)} — ${formatDensityPct(
                          cellLoad.utilizationPct
                        )} ${cellLoad.densityLabel} (${Math.round(
                          cellLoad.totalPlannedMinutes
                        )}/${cellLoad.freeTimeMinutes} dk) · haftasını aç`
                      : `${cell.dayKey}, ${formatTurkishShortDate(cell.dateISO)} — haftasını aç`
                  }
                  className={`min-h-[80px] sm:min-h-[104px] rounded-xl border p-1.5 sm:p-2 text-left flex flex-col justify-between gap-1 transition-all hover:border-accent cursor-pointer min-w-0 ${
                    cell.isToday
                      ? 'border-accent ring-1 ring-accent bg-accent-soft/25'
                      : cell.inCurrentMonth
                        ? 'border-subtle bg-canvas'
                        : 'border-subtle/50 bg-surface-muted/35 opacity-55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <span
                      className={`text-xs sm:text-sm font-mono tabular-nums font-bold ${
                        cell.isToday ? 'text-accent' : 'text-primary'
                      }`}
                    >
                      {cell.dayOfMonth}
                    </span>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {cellLoad?.isOverride && (
                        <span
                          className="hidden sm:inline-block px-1 py-0.5 rounded text-[9px] font-mono font-bold bg-accent-soft text-accent leading-none truncate max-w-[54px]"
                          title={
                            overrideShortTag
                              ? `Özel: ${overrideShortTag} (${formatMinutesReadable(cellLoad.freeTimeMinutes)})`
                              : `Özel serbest zaman: ${formatMinutesReadable(cellLoad.freeTimeMinutes)}`
                          }
                        >
                          {overrideShortTag ||
                            (cellLoad.freeTimeMinutes === 0
                              ? 'Mola'
                              : `${Math.round((cellLoad.freeTimeMinutes / 60) * 10) / 10}sa`)}
                        </span>
                      )}
                      {st?.isRest && !cellLoad?.isOverride && (
                        <Coffee
                          className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-accent shrink-0"
                          aria-label="Mola günü"
                        />
                      )}
                      {isCoach && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingFreeTimeDateISO(cell.dateISO);
                          }}
                          title={`${formatTurkishShortDate(cell.dateISO)} serbest zamanını düzenle`}
                          aria-label={`${formatTurkishShortDate(cell.dateISO)} serbest zamanını düzenle`}
                          className="w-6 h-6 rounded-md inline-flex items-center justify-center text-muted hover:text-accent hover:bg-surface-hover transition-colors"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Compact percentage density & bar */}
                  {cellLoad && cellStyle && (
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums leading-none">
                        <span className="font-bold truncate" style={{ color: cellStyle.text }}>
                          {cellLoad.freeTimeMinutes === 0
                            ? 'Mola'
                            : cellLoad.totalPlannedMinutes > 0
                              ? formatDensityPct(cellLoad.utilizationPct)
                              : '%0'}
                        </span>
                        <span className="hidden md:inline text-[9px] text-muted truncate">
                          {cellLoad.densityLabel}
                        </span>
                      </div>
                      <div className="flex h-1 w-full rounded-full bg-surface-muted overflow-hidden">
                        {cellLoad.completedPctOfFree > 0 && (
                          <div
                            className="h-full"
                            style={{
                              width: `${cellLoad.completedPctOfFree}%`,
                              backgroundColor: 'var(--success)',
                            }}
                          />
                        )}
                        {cellLoad.pendingPctOfFree > 0 && (
                          <div
                            className="h-full"
                            style={{
                              width: `${cellLoad.pendingPctOfFree}%`,
                              backgroundColor: cellStyle.bar,
                            }}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1">
                    {st && st.totalTasks > 0 && (
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums font-semibold leading-none"
                        style={
                          allDone
                            ? {
                                backgroundColor: 'var(--success-soft)',
                                color: 'var(--success)',
                              }
                            : {
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent)',
                              }
                        }
                      >
                        {st.completedTasks}/{st.totalTasks}
                      </span>
                    )}
                    {st && st.writtenCount > 0 && (
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold leading-none truncate max-w-full"
                        style={{
                          backgroundColor: 'var(--warning-soft)',
                          color: 'var(--warning)',
                        }}
                      >
                        <span className="hidden sm:inline">Yazılı</span>
                        <span className="sm:hidden">Y{st.writtenCount}</span>
                      </span>
                    )}
                    {st && st.mockCount > 0 && (
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold leading-none truncate max-w-full"
                        style={{
                          backgroundColor: 'var(--info-soft)',
                          color: 'var(--info)',
                        }}
                      >
                        <span className="hidden sm:inline">Deneme</span>
                        <span className="sm:hidden">D{st.mockCount}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* VIEW 1: 7-COLUMN WEEK BOARD */}
      {viewMode === 'board' && (
        <div className="space-y-4 min-w-0">
          <section className="bg-surface border border-subtle rounded-xl p-4 sm:p-5 space-y-3.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <CalendarDays className="w-4 h-4 text-accent shrink-0" />
                <h2 className="text-base font-bold text-primary">
                  Hafta Panosu ({activeWeekRangeLabel})
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted font-mono tabular-nums">
                <span>
                  Bu hafta tamamlanan:{' '}
                  <strong className="text-primary">
                    {displayedWeekCompletedCount}/{displayedWeekTotalCount}
                  </strong>
                </span>
                {isCoach && (
                  <span className="hidden lg:inline font-sans text-muted">
                    Kartları günler arasında sürükleyebilir veya tıklayıp taşıyabilirsin
                  </span>
                )}
              </div>
            </div>

            {/* Horizontal scroll container on 1024-1279px; fits cleanly without scroll on >= 1280px */}
            <div className="overflow-x-auto pb-2 -mx-1 px-1">
              <div className="grid grid-cols-7 gap-2 min-w-[1028px] xl:min-w-0 items-stretch">
                {displayedWeekDays.map((wd) => {
                  const dayKey = wd.dayKey;
                  const isToday = wd.dateISO === todayISO;
                  const isPastDate = wd.dateISO < todayISO;
                  const load = weekLoadByDay[dayKey];
                  const dayTasks = tasksByDay[dayKey] || [];
                  const dayExams = examsByDate.get(wd.dateISO);
                  const isDropTarget = isCoach && dragOverDay === dayKey;
                  const densityStyle = load
                    ? getDensityVisualStyle(load.densityLevel, data.settings.theme)
                    : getDensityVisualStyle('empty', data.settings.theme);
                  const isOverflowDensity =
                    load?.densityLevel === 'exceeded' || load?.densityLevel === 'rest_load';
                  const overrideTagShort = load?.overrideTag
                    ? getDailyFreeTimeTagLabel(load.overrideTag, true)
                    : '';

                  return (
                    <div
                      key={wd.dateISO}
                      onDragOver={(e) => handleDayDragOver(e, dayKey)}
                      onDragLeave={() => {
                        if (dragOverDay === dayKey) setDragOverDay(null);
                      }}
                      onDrop={(e) => handleDayDrop(e, dayKey)}
                      className={`min-w-[140px] xl:min-w-0 rounded-xl border flex flex-col justify-between transition-colors ${
                        isDropTarget
                          ? 'border-2 border-dashed border-accent bg-accent-soft/35'
                          : isToday
                            ? 'border-accent/65 bg-canvas'
                            : 'border-subtle bg-canvas/75'
                      }`}
                    >
                      {/* Column Top: Day Header + Dynamic Percentage Density Bar + Read-only Exam Badges + Task Cards */}
                      <div className="p-2.5 space-y-2 flex-1 flex flex-col min-w-0">
                        {/* Column Header */}
                        <div className="space-y-1.5 pb-2 border-b border-subtle">
                          <div className="flex items-start justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayKey);
                                handleChangeViewMode('daily');
                              }}
                              title={`${dayKey} (${formatTurkishShortDate(wd.dateISO)}) günlük detay görünümünü aç`}
                              className="text-left min-w-0 group"
                            >
                              <div className="flex items-center gap-1 flex-wrap">
                                <span
                                  className={`text-xs font-bold leading-tight group-hover:text-accent transition-colors ${
                                    isToday ? 'text-accent' : 'text-primary'
                                  }`}
                                >
                                  {DAY_SHORT_LABELS[dayKey]} {formatTurkishShortDate(wd.dateISO)}
                                </span>
                                {isToday && (
                                  <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-accent text-accent-fg leading-4">
                                    Bugün
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-muted mt-0.5">
                                {dayKey}
                              </div>
                            </button>

                            <div className="flex items-center gap-0.5 shrink-0">
                              {isCoach && (
                                <button
                                  type="button"
                                  onClick={() => setEditingFreeTimeDateISO(wd.dateISO)}
                                  title="Bu günün serbest zamanını düzenle"
                                  aria-label={`${dayKey} serbest zamanını düzenle`}
                                  className={`w-7 h-7 rounded-md inline-flex items-center justify-center shrink-0 transition-colors ${
                                    load?.isOverride
                                      ? 'bg-accent-soft text-accent'
                                      : 'text-muted hover:text-primary hover:bg-surface-hover'
                                  }`}
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canAddInActiveWeek && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleRestDay(dayKey)}
                                  title={
                                    load?.isRest
                                      ? 'Mola (Hafif Gün) işaretini kaldır'
                                      : 'Mola (Hafif Gün) olarak işaretle'
                                  }
                                  aria-label={`${dayKey} mola günü değiştir`}
                                  className={`w-7 h-7 rounded-md inline-flex items-center justify-center shrink-0 transition-colors ${
                                    load?.isRest
                                      ? 'bg-accent-soft text-accent'
                                      : 'text-muted hover:text-primary hover:bg-surface-hover'
                                  }`}
                                >
                                  <Coffee className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Override Tag / Mola chips */}
                          {(load?.isOverride || load?.isRest) && (
                            <div className="flex flex-wrap items-center gap-1">
                              {load.isOverride && (
                                <span
                                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-accent-soft text-accent truncate max-w-full"
                                  title={load.overrideNote || 'Bu güne özel serbest zaman ayarlı'}
                                >
                                  {overrideTagShort || 'Özel Süre'}
                                </span>
                              )}
                              {load.isRest && !overrideTagShort && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-surface-muted text-secondary">
                                  Mola / Dinlenme
                                </span>
                              )}
                            </div>
                          )}

                          {/* Dynamic percentage density strip (clickable for Coach to edit free time) */}
                          {load && (
                            <div
                              role={isCoach ? 'button' : undefined}
                              tabIndex={isCoach ? 0 : undefined}
                              onClick={
                                isCoach ? () => setEditingFreeTimeDateISO(wd.dateISO) : undefined
                              }
                              onKeyDown={
                                isCoach
                                  ? (e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setEditingFreeTimeDateISO(wd.dateISO);
                                      }
                                    }
                                  : undefined
                              }
                              className={`space-y-1 rounded-lg p-1.5 border transition-colors ${
                                isCoach ? 'cursor-pointer hover:opacity-95' : ''
                              }`}
                              style={{
                                backgroundColor: densityStyle.bg,
                                borderColor: isOverflowDensity
                                  ? densityStyle.border
                                  : 'var(--border-subtle)',
                              }}
                              title={`${load.feedbackText}${
                                isCoach ? ' · Düzenlemek için tıklayın' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px] font-bold leading-tight">
                                <span
                                  className="font-mono tabular-nums"
                                  style={{ color: densityStyle.text }}
                                >
                                  {formatDensityPct(load.utilizationPct)}
                                </span>
                                <span
                                  className="truncate text-right"
                                  style={{ color: densityStyle.text }}
                                >
                                  {load.densityLabel}
                                </span>
                              </div>

                              {/* Two-segment progress bar: completed (green) + pending (density accent) */}
                              <div
                                className={`flex h-1.5 w-full rounded-full bg-surface overflow-hidden ${
                                  isOverflowDensity ? 'ring-1 ring-rose-500/60' : ''
                                }`}
                              >
                                {load.completedPctOfFree > 0 && (
                                  <div
                                    className="h-full transition-all duration-200"
                                    style={{
                                      width: `${load.completedPctOfFree}%`,
                                      backgroundColor: 'var(--success)',
                                    }}
                                  />
                                )}
                                {load.pendingPctOfFree > 0 && (
                                  <div
                                    className="h-full transition-all duration-200"
                                    style={{
                                      width: `${load.pendingPctOfFree}%`,
                                      backgroundColor: densityStyle.bar,
                                    }}
                                  />
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums text-secondary leading-tight">
                                <span className="truncate font-semibold text-primary">
                                  {Math.round(load.totalPlannedMinutes)} / {load.freeTimeMinutes} dk
                                </span>
                              </div>

                              {(Math.round(load.completedMinutes) > 0 ||
                                Math.round(load.pendingMinutes) > 0) && (
                                <div className="text-[9.5px] font-mono tabular-nums leading-tight truncate">
                                  {Math.round(load.completedMinutes) > 0 && (
                                    <span
                                      className="font-semibold"
                                      style={{ color: 'var(--success)' }}
                                    >
                                      ✓ {Math.round(load.completedMinutes)} dk bitti
                                    </span>
                                  )}
                                  {Math.round(load.completedMinutes) > 0 &&
                                    Math.round(load.pendingMinutes) > 0 && (
                                      <span className="text-muted"> · </span>
                                    )}
                                  {Math.round(load.pendingMinutes) > 0 && (
                                    <span className="text-secondary">
                                      +{Math.round(load.pendingMinutes)} dk
                                    </span>
                                  )}
                                </div>
                              )}

                              <div className="text-[10px] font-mono tabular-nums text-muted leading-tight truncate">
                                {load.remainingFreeMinutes >= 0
                                  ? `Kalan: ${formatMinutesReadable(load.remainingFreeMinutes)}`
                                  : `Aşım: ${Math.abs(load.remainingFreeMinutes)} dk`}
                              </div>

                              {load.breakMinutes > 0 && (
                                <div className="text-[9px] font-mono tabular-nums text-muted/90 leading-tight truncate">
                                  {Math.round(load.studyMinutes)} dk + {load.breakMinutes} dk ara
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Read-only Calendar Badges for Written Exams & Mock Exams (NOT draggable) */}
                        {dayExams && (dayExams.written.length > 0 || dayExams.mocks.length > 0) && (
                          <div className="space-y-1">
                            {dayExams.written.map((exam) => (
                              <button
                                key={`we-${exam.id}`}
                                type="button"
                                draggable={false}
                                onClick={() => onOpenWrittenExam?.(exam.id)}
                                title={`Okul Yazılısı: ${exam.subject} — ${exam.examName}`}
                                className="w-full text-left px-2 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 truncate transition-opacity hover:opacity-85"
                                style={{
                                  backgroundColor: 'var(--warning-soft)',
                                  borderColor: 'var(--warning)',
                                  color: 'var(--warning)',
                                }}
                              >
                                <BookOpenCheck className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  Yazılı: {exam.subject}
                                </span>
                              </button>
                            ))}
                            {dayExams.mocks.map((mock) => (
                              <button
                                key={`me-${mock.id}`}
                                type="button"
                                draggable={false}
                                onClick={() => onOpenMockExams?.(mock.id)}
                                title={`Deneme Sınavı: ${mock.name}`}
                                className="w-full text-left px-2 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 truncate transition-opacity hover:opacity-85"
                                style={{
                                  backgroundColor: 'var(--info-soft)',
                                  borderColor: 'var(--info)',
                                  color: 'var(--info)',
                                }}
                              >
                                <BarChart3 className="w-3 h-3 shrink-0" />
                                <span className="truncate">Deneme: {mock.name}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Task Cards List + passive 10-min inter-task dividers */}
                        <div className="space-y-1.5 flex-1">
                          {dayTasks.length === 0 ? (
                            <div className="py-4 px-1 text-center text-[11px] text-muted">
                              {load?.isRest ? 'Dinlenme' : 'Görev yok'}
                            </div>
                          ) : (() => {
                            const pendingDayIds = dayTasks
                              .filter((t) => !t.completed)
                              .map((t) => t.id);
                            const canReorderDay = pendingDayIds.length >= 2;

                            return dayTasks.map((task, taskIdx) => {
                              const mockTask = isMockExamTask(task);
                              const linkedMock =
                                mockTask && task.linkedExamId
                                  ? mockExamById.get(task.linkedExamId)
                                  : undefined;
                              const linkedMockSummary = linkedMock
                                ? calculateMockSummary(linkedMock)
                                : null;
                              const subj = getSubjectIdentity(task.subject);
                              const meta = task.sourceTestId
                                ? testLookup.get(task.sourceTestId) || null
                                : null;
                              const compactTitle = mockTask
                                ? task.title
                                : buildCompactPlannerCardTitle(task, meta);
                              const canDrag = !task.completed && (isCoach || canReorderDay);
                              const pendingIdx = !task.completed
                                ? pendingDayIds.indexOf(task.id)
                                : -1;
                              const canStepTask = !task.completed && canReorderDay;
                              const isDragging = draggingTaskId === task.id;
                              const showDropBefore =
                                !task.completed &&
                                dropIndicator?.group === dayKey &&
                                dropIndicator.targetTaskId === task.id &&
                                dropIndicator.position === 'before' &&
                                draggingTaskId !== task.id;
                              const showDropAfter =
                                !task.completed &&
                                dropIndicator?.group === dayKey &&
                                dropIndicator.targetTaskId === task.id &&
                                dropIndicator.position === 'after' &&
                                draggingTaskId !== task.id;

                              return (
                                <React.Fragment key={task.id}>
                                  {showDropBefore && (
                                    <div
                                      className="h-0.5 w-full rounded-full"
                                      style={{ backgroundColor: 'var(--accent)' }}
                                      aria-hidden="true"
                                    />
                                  )}
                                  <div
                                    draggable={canDrag}
                                    onDragStart={(e) => handleCardDragStart(e, task, dayKey)}
                                    onDragOver={(e) => handleTaskCardDragOver(e, task, dayKey)}
                                    onDrop={(e) => handleTaskCardDrop(e, task, dayKey)}
                                    onDragEnd={handleCardDragEnd}
                                    onClick={() => openDetailModal(task)}
                                    title={
                                      mockTask
                                        ? `Deneme Sınavı (${getExamTypeLabel(task.examType)}): ${task.title}`
                                        : task.title
                                    }
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        openDetailModal(task);
                                      }
                                    }}
                                    className={`group rounded-lg border border-subtle bg-surface p-2 space-y-1.5 transition-all select-none cursor-pointer hover:border-strong ${
                                      isDragging ? 'opacity-40 scale-[0.98]' : ''
                                    } ${task.completed ? 'opacity-75' : ''}`}
                                    style={{
                                      borderLeftWidth: '4px',
                                      borderLeftColor: mockTask ? 'var(--info)' : subj.accent,
                                    }}
                                  >
                                    {mockTask && (
                                      <div className="flex flex-wrap items-center gap-1">
                                        <span
                                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold leading-none max-w-full truncate"
                                          style={{
                                            backgroundColor: 'var(--info-soft)',
                                            color: 'var(--info)',
                                          }}
                                        >
                                          <ClipboardCheck className="w-2.5 h-2.5 shrink-0" />
                                          <span className="truncate">
                                            {getExamTypeLabel(task.examType)}
                                          </span>
                                        </span>
                                      </div>
                                    )}

                                    <div className="flex items-start gap-1 min-w-0">
                                      {canDrag && (
                                        <GripVertical
                                          className="w-3.5 h-3.5 text-muted/70 group-hover:text-secondary shrink-0 mt-0.5 cursor-grab active:cursor-grabbing"
                                          aria-hidden="true"
                                        />
                                      )}
                                      <div
                                        className={`text-xs font-semibold leading-snug line-clamp-2 break-words flex-1 min-w-0 ${
                                          task.completed
                                            ? 'line-through text-muted'
                                            : 'text-primary'
                                        }`}
                                      >
                                        {compactTitle}
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-1 pt-0.5">
                                      <div className="flex items-center gap-1 text-[10px] font-mono tabular-nums text-muted min-w-0 truncate">
                                        {task.sourceTestId && (
                                          <BookMarked
                                            className="w-3 h-3 text-accent shrink-0"
                                            aria-label="Soru Bankası"
                                          />
                                        )}
                                        <span className="truncate">
                                          {task.completed ? (
                                            mockTask && linkedMockSummary ? (
                                              <span
                                                className="font-semibold"
                                                style={{ color: 'var(--success)' }}
                                              >
                                                {formatTRNumber(linkedMockSummary.totalNet, 2)} Net · %
                                                {linkedMockSummary.successPct}
                                              </span>
                                            ) : (
                                              <>
                                                {task.completedDurationMinutes
                                                  ? `${task.completedDurationMinutes}dk`
                                                  : task.estimatedMinutes
                                                    ? `~${task.estimatedMinutes}dk`
                                                    : ''}
                                                {typeof task.completedCorrect === 'number' ||
                                                typeof task.completedWrong === 'number'
                                                  ? `${task.completedDurationMinutes || task.estimatedMinutes ? ' · ' : ''}${task.completedCorrect ?? 0}D/${task.completedWrong ?? 0}Y`
                                                  : ''}
                                                {task.completedAt
                                                  ? ` · ${formatTurkishShortDate(task.completedAt)}`
                                                  : ''}
                                              </>
                                            )
                                          ) : (
                                            <>
                                              {task.targetQuestions ? `${task.targetQuestions}s` : ''}
                                              {task.targetQuestions && task.estimatedMinutes ? ' · ' : ''}
                                              {task.estimatedMinutes
                                                ? mockTask
                                                  ? `${task.estimatedMinutes}dk`
                                                  : `~${task.estimatedMinutes}dk`
                                                : ''}
                                              {!task.targetQuestions && !task.estimatedMinutes
                                                ? mockTask
                                                  ? 'Deneme Sınavı'
                                                  : task.subject
                                                : ''}
                                            </>
                                          )}
                                        </span>
                                        {!task.completed && isPastDate && (
                                          <span
                                            className="px-1 py-0.2 rounded text-[9px] font-sans font-semibold shrink-0"
                                            style={{
                                              backgroundColor: 'var(--warning-soft)',
                                              color: 'var(--warning)',
                                            }}
                                          >
                                            Eksik
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-0.5 shrink-0">
                                        {canStepTask && (
                                          <>
                                            <button
                                              type="button"
                                              draggable={false}
                                              disabled={pendingIdx <= 0}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handleStepTaskInGroup(dayKey, task.id, 'up');
                                              }}
                                              title="Yukarı taşı"
                                              aria-label="Görevi yukarı taşı"
                                              className="min-w-[36px] min-h-[36px] -my-1.5 inline-flex items-center justify-center rounded-md text-muted hover:text-primary hover:bg-surface-hover disabled:opacity-30 disabled:pointer-events-none transition-colors shrink-0"
                                            >
                                              <ArrowUp className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                              type="button"
                                              draggable={false}
                                              disabled={pendingIdx >= pendingDayIds.length - 1}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handleStepTaskInGroup(dayKey, task.id, 'down');
                                              }}
                                              title="Aşağı taşı"
                                              aria-label="Görevi aşağı taşı"
                                              className="min-w-[36px] min-h-[36px] -my-1.5 inline-flex items-center justify-center rounded-md text-muted hover:text-primary hover:bg-surface-hover disabled:opacity-30 disabled:pointer-events-none transition-colors shrink-0"
                                            >
                                              <ArrowDown className="w-3.5 h-3.5" />
                                            </button>
                                          </>
                                        )}
                                        {isCoach && (
                                          <button
                                            type="button"
                                            draggable={false}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleRequestRemoveTask(task);
                                            }}
                                            title="Plandan Çıkar"
                                            aria-label="Plandan Çıkar"
                                            className="min-w-[36px] min-h-[36px] -my-1.5 inline-flex items-center justify-center rounded-md text-muted hover:text-primary hover:bg-surface-hover transition-colors shrink-0"
                                          >
                                            <X className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          draggable={false}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleToggleTask(task.id);
                                          }}
                                          aria-label={
                                            task.completed
                                              ? isCoach
                                                ? mockTask
                                                  ? 'Deneme detayı'
                                                  : 'Tamamlandı işaretini kaldır'
                                                : 'Tamamlandı özeti'
                                              : mockTask
                                                ? 'Deneme sınavını başlat veya sonuç gir'
                                                : 'Görevi başlat veya tamamla'
                                          }
                                          title={
                                            task.completed
                                              ? 'Tamamlandı'
                                              : !isCoach
                                                ? mockTask
                                                  ? 'Sınavı Aç / Başlat'
                                                  : 'Görevi Aç / Başlat'
                                                : mockTask
                                                  ? 'Sonuç Gir'
                                                  : task.sourceTestId
                                                    ? 'Çözüldü işaretle'
                                                    : 'Tamamla'
                                          }
                                          className="min-w-[32px] min-h-[32px] -my-1 inline-flex items-center justify-center rounded-md hover:bg-surface-hover shrink-0"
                                        >
                                          {task.completed ? (
                                            <CheckCircle2
                                              className="w-4 h-4"
                                              style={{ color: 'var(--success)' }}
                                            />
                                          ) : (
                                            <Circle className="w-4 h-4 text-muted hover:text-accent" />
                                          )}
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                  {showDropAfter && (
                                    <div
                                      className="h-0.5 w-full rounded-full"
                                      style={{ backgroundColor: 'var(--accent)' }}
                                      aria-hidden="true"
                                    />
                                  )}

                                  {taskIdx < dayTasks.length - 1 && (
                                    <div
                                      className="flex items-center gap-1.5 py-0.5 px-1 select-none pointer-events-none"
                                      aria-hidden="true"
                                    >
                                      <span className="h-px flex-1 bg-subtle" />
                                      <span className="text-[10px] font-mono tabular-nums text-muted/85 whitespace-nowrap">
                                        {TASK_BREAK_MINUTES} dk ara
                                      </span>
                                      <span className="h-px flex-1 bg-subtle" />
                                    </div>
                                  )}
                                </React.Fragment>
                              );
                            });
                          })()}
                        </div>
                      </div>

                      {/* Column Footer: + Görev button strictly Coach-only */}
                      {isCoach && (
                        <div className="p-2 pt-0">
                          <button
                            type="button"
                            onClick={() => openAddModal(dayKey, 'free')}
                            className="w-full min-h-[34px] px-2 py-1 rounded-lg border border-dashed border-subtle text-xs font-medium text-muted hover:text-primary hover:border-accent hover:bg-surface transition-colors inline-flex items-center justify-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Görev</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Compact Pool & Future-Week Strip below 7-Day Board */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <section
              onDragOver={(e) => handleDayDragOver(e, 'pool')}
              onDragLeave={() => {
                if (dragOverDay === 'pool') setDragOverDay(null);
              }}
              onDrop={(e) => handleDayDrop(e, 'pool')}
              className={`${
                otherWeekTasks.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
              } bg-surface border rounded-xl p-4 space-y-3 transition-colors ${
                isCoach && dragOverDay === 'pool'
                  ? 'border-2 border-dashed border-accent bg-accent-soft/25'
                  : 'border-subtle'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Inbox className="w-4 h-4 text-muted shrink-0" />
                  <h3 className="text-sm font-bold text-primary truncate">
                    Haftalık Görev Havuzu ({poolTasks.length})
                  </h3>
                </div>
                {isCoach && (
                  <button
                    type="button"
                    onClick={() => openAddModal('pool', 'free')}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-subtle bg-canvas text-xs font-semibold text-primary hover:bg-surface-hover inline-flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Havuza Ekle</span>
                  </button>
                )}
              </div>

              {poolTasks.length === 0 ? (
                <p className="text-xs sm:text-sm text-muted">
                  Henüz belirli bir güne atanmamış tarihsiz görev yok.
                </p>
              ) : (() => {
                const pendingPoolIds = poolTasks.filter((t) => !t.completed).map((t) => t.id);
                const canReorderPool = isCoach && pendingPoolIds.length >= 2;
                return (
                  <div className="flex flex-wrap gap-2">
                    {poolTasks.map((task) => {
                      const mockTask = isMockExamTask(task);
                      const linkedMock =
                        mockTask && task.linkedExamId
                          ? mockExamById.get(task.linkedExamId)
                          : undefined;
                      const linkedMockSummary = linkedMock
                        ? calculateMockSummary(linkedMock)
                        : null;
                      const subj = getSubjectIdentity(task.subject);
                      const canDrag = isCoach && !task.completed;
                      const pendingIdx = !task.completed ? pendingPoolIds.indexOf(task.id) : -1;
                      const showDropBefore =
                        isCoach &&
                        !task.completed &&
                        dropIndicator?.group === 'pool' &&
                        dropIndicator.targetTaskId === task.id &&
                        dropIndicator.position === 'before' &&
                        draggingTaskId !== task.id;
                      const showDropAfter =
                        isCoach &&
                        !task.completed &&
                        dropIndicator?.group === 'pool' &&
                        dropIndicator.targetTaskId === task.id &&
                        dropIndicator.position === 'after' &&
                        draggingTaskId !== task.id;

                      return (
                        <div key={task.id} className="inline-flex items-center gap-1.5 max-w-full">
                          {showDropBefore && (
                            <span
                              className="w-0.5 self-stretch rounded-full shrink-0"
                              style={{ backgroundColor: 'var(--accent)' }}
                              aria-hidden="true"
                            />
                          )}
                          <div
                            draggable={canDrag}
                            onDragStart={(e) => handleCardDragStart(e, task, 'pool')}
                            onDragOver={(e) => handleTaskCardDragOver(e, task, 'pool')}
                            onDrop={(e) => handleTaskCardDrop(e, task, 'pool')}
                            onDragEnd={handleCardDragEnd}
                            onClick={() => openDetailModal(task)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openDetailModal(task);
                              }
                            }}
                            className={`px-3 py-2 rounded-lg border border-subtle bg-canvas hover:border-strong cursor-pointer inline-flex flex-wrap items-center gap-2 text-xs max-w-full min-w-0 ${
                              draggingTaskId === task.id ? 'opacity-40' : ''
                            } ${task.completed ? 'opacity-75' : ''}`}
                            style={{
                              borderLeftWidth: '4px',
                              borderLeftColor: mockTask ? 'var(--info)' : subj.accent,
                            }}
                            title={
                              mockTask
                                ? `Deneme Sınavı (${getExamTypeLabel(task.examType)}): ${task.title}`
                                : task.title
                            }
                          >
                            {canDrag && (
                              <GripVertical className="w-3.5 h-3.5 text-muted shrink-0 cursor-grab active:cursor-grabbing" />
                            )}
                            {mockTask ? (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold leading-none shrink-0"
                                style={{
                                  backgroundColor: 'var(--info-soft)',
                                  color: 'var(--info)',
                                }}
                              >
                                <ClipboardCheck className="w-3 h-3 shrink-0" />
                                <span>Deneme · {getExamTypeLabel(task.examType)}</span>
                              </span>
                            ) : task.sourceTestId ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold leading-none bg-accent-soft text-accent shrink-0">
                                <BookMarked className="w-3 h-3 shrink-0" />
                                <span>Soru Bankası</span>
                              </span>
                            ) : null}
                            <span
                              className={`font-semibold truncate max-w-[220px] ${
                                task.completed ? 'line-through text-muted' : 'text-primary'
                              }`}
                            >
                              {task.title}
                            </span>
                            {task.completed && mockTask && linkedMockSummary ? (
                              <span
                                className="font-mono text-[11px] font-semibold shrink-0"
                                style={{ color: 'var(--success)' }}
                              >
                                {formatTRNumber(linkedMockSummary.totalNet, 2)} Net · %
                                {linkedMockSummary.successPct}
                              </span>
                            ) : (
                              <>
                                {task.targetQuestions ? (
                                  <span className="font-mono text-muted shrink-0">
                                    {task.targetQuestions}s
                                  </span>
                                ) : null}
                                {task.estimatedMinutes ? (
                                  <span className="font-mono text-muted shrink-0">
                                    {mockTask ? `${task.estimatedMinutes}dk` : `~${task.estimatedMinutes}dk`}
                                  </span>
                                ) : null}
                              </>
                            )}
                            {canReorderPool && !task.completed && (
                              <span
                                className="inline-flex items-center gap-0.5 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  draggable={false}
                                  disabled={pendingIdx <= 0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStepTaskInGroup('pool', task.id, 'up');
                                  }}
                                  title="Havuzda yukarı taşı"
                                  aria-label="Havuzda yukarı taşı"
                                  className="min-w-[36px] min-h-[36px] -my-1.5 inline-flex items-center justify-center rounded-md text-muted hover:text-primary hover:bg-surface-hover disabled:opacity-30 disabled:pointer-events-none"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  draggable={false}
                                  disabled={pendingIdx >= pendingPoolIds.length - 1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStepTaskInGroup('pool', task.id, 'down');
                                  }}
                                  title="Havuzda aşağı taşı"
                                  aria-label="Havuzda aşağı taşı"
                                  className="min-w-[36px] min-h-[36px] -my-1.5 inline-flex items-center justify-center rounded-md text-muted hover:text-primary hover:bg-surface-hover disabled:opacity-30 disabled:pointer-events-none"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </span>
                            )}
                            {isCoach && (
                              <button
                                type="button"
                                draggable={false}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRequestRemoveTask(task);
                                }}
                                title="Plandan Çıkar"
                                aria-label="Plandan Çıkar"
                                className="min-w-[36px] min-h-[36px] -mr-1.5 -my-1.5 inline-flex items-center justify-center rounded-md text-muted hover:text-primary hover:bg-surface-hover shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {showDropAfter && (
                            <span
                              className="w-0.5 self-stretch rounded-full shrink-0"
                              style={{ backgroundColor: 'var(--accent)' }}
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </section>

            {otherWeekTasks.length > 0 && (
              <section className="lg:col-span-5 bg-surface border border-subtle rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-primary">
                    Diğer Haftalara Planlı Görevler ({otherWeekTasks.length})
                  </h3>
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {otherWeekTasks.map(({ task, resolvedDateISO }) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => jumpToDate(resolvedDateISO)}
                      title={`${formatTurkishShortDate(resolvedDateISO)} haftasına git`}
                      className="w-full text-left px-3 py-1.5 rounded-lg border border-subtle bg-canvas hover:bg-surface-hover flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-primary truncate">{task.title}</span>
                      <span className="font-mono text-accent shrink-0">
                        {formatTurkishShortDate(resolvedDateISO)} →
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: DAILY DETAIL VIEW (Default on < 1024px mobile/tablet, optional on desktop) */}
      {viewMode === 'daily' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Day Selector + Selected Day Board (8 cols) */}
          <section className="lg:col-span-8 bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-primary">Günlük Program Detayı</h2>
              <span className="text-xs sm:text-sm font-medium text-muted font-mono tabular-nums">
                {activeWeekRangeLabel}
              </span>
            </div>

            {/* Interactive Day Tabs with Short Dates */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {displayedWeekDays.map((wd) => {
                const day = wd.dayKey;
                const count = (tasksByDay[day] || []).length;
                const load = weekLoadByDay[day];
                const isSelected = selectedDay === day;
                return (
                  <button
                    key={wd.dateISO}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`min-h-[42px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-accent text-accent-fg border-accent'
                        : wd.isToday
                          ? 'bg-canvas text-accent border-accent/60 hover:bg-surface-hover'
                          : 'bg-canvas text-secondary border-subtle hover:bg-surface-hover'
                    }`}
                  >
                    <span className="font-semibold">
                      {DAY_SHORT_LABELS[day]} {formatTurkishShortDate(wd.dateISO)}
                    </span>
                    {load?.isRest ? (
                      <Coffee className="w-3.5 h-3.5" />
                    ) : (
                      <span className="font-mono tabular-nums opacity-80">{count}</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Day Header + Dynamic Percentage Density Card + Mola Toggle */}
            {(() => {
              const wd = displayedWeekDays.find((d) => d.dayKey === selectedDay);
              const load = weekLoadByDay[selectedDay];
              const dayExams = wd ? examsByDate.get(wd.dateISO) : undefined;
              const dStyle = load
                ? getDensityVisualStyle(load.densityLevel, data.settings.theme)
                : null;
              const tagLabel = load?.overrideTag
                ? getDailyFreeTimeTagLabel(load.overrideTag, false)
                : '';

              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-subtle">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xl font-bold text-primary">{selectedDay}</h3>
                        {wd && (
                          <span className="text-sm font-mono tabular-nums text-muted">
                            {formatTurkishShortDate(wd.dateISO)}
                          </span>
                        )}
                        {load?.isOverride && (
                          <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-accent-soft text-accent">
                            {tagLabel || 'Özel Serbest Zaman'}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-muted mt-0.5">
                        {load && load.breakMinutes > 0
                          ? `${activeDayTasks.length} planlı görev · ${Math.round(load.studyMinutes)} dk çalışma + ${load.breakMinutes} dk ara`
                          : `${activeDayTasks.length} planlı görev`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {isCoach && wd && (
                        <button
                          type="button"
                          onClick={() => setEditingFreeTimeDateISO(wd.dateISO)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg border border-accent/40 bg-accent-soft text-accent hover:opacity-90 transition-opacity whitespace-nowrap"
                        >
                          <SlidersHorizontal className="w-4 h-4" />
                          <span>Serbest Zamanı Düzenle</span>
                        </button>
                      )}
                      {canAddInActiveWeek && (
                        <button
                          type="button"
                          onClick={() => handleToggleRestDay(selectedDay)}
                          className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap ${
                            load?.isRest
                              ? 'bg-accent-soft text-accent border-accent'
                              : 'border-subtle text-secondary hover:bg-surface-hover'
                          }`}
                        >
                          <Coffee className="w-4 h-4" />
                          {load?.isRest ? 'Mola Kaldır' : 'Mola (Hafif Gün)'}
                        </button>
                      )}
                      {canAddInActiveWeek && (
                        <button
                          type="button"
                          onClick={() => openAddModal(selectedDay, 'free')}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg whitespace-nowrap"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Bu Güne Ekle</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Top Percentage Density Card */}
                  {load && dStyle && (
                    <div
                      className="rounded-xl border p-4 space-y-2.5"
                      style={{
                        backgroundColor: dStyle.bg,
                        borderColor: dStyle.border,
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-baseline gap-2.5 flex-wrap">
                          <span
                            className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums leading-none"
                            style={{ color: dStyle.text }}
                          >
                            {formatDensityPct(load.utilizationPct)}
                          </span>
                          <span
                            className="px-2.5 py-0.5 rounded-md text-xs sm:text-sm font-bold border"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: dStyle.border,
                              color: dStyle.text,
                            }}
                          >
                            {load.densityLabel}
                          </span>
                        </div>

                        <div className="text-right text-xs sm:text-sm font-mono tabular-nums">
                          <div className="font-semibold text-primary">
                            {Math.round(load.totalPlannedMinutes)} dk /{' '}
                            {load.freeTimeMinutes === 0
                              ? '0 dk (Mola)'
                              : formatMinutesReadable(load.freeTimeMinutes)}
                          </div>
                          <div className="text-xs text-secondary">
                            {load.remainingFreeMinutes >= 0
                              ? `Kalan Boş Zaman: ${formatMinutesReadable(load.remainingFreeMinutes)}`
                              : `Serbest Zaman Aşımı: ${Math.abs(load.remainingFreeMinutes)} dk`}
                          </div>
                        </div>
                      </div>

                      {/* Two-segment progress bar: completed (green) + pending (density accent) */}
                      <div className="flex h-2 w-full rounded-full bg-surface/85 overflow-hidden border border-subtle">
                        {load.completedPctOfFree > 0 && (
                          <div
                            className="h-full transition-all duration-200"
                            style={{
                              width: `${load.completedPctOfFree}%`,
                              backgroundColor: 'var(--success)',
                            }}
                          />
                        )}
                        {load.pendingPctOfFree > 0 && (
                          <div
                            className="h-full transition-all duration-200"
                            style={{
                              width: `${load.pendingPctOfFree}%`,
                              backgroundColor: dStyle.bar,
                            }}
                          />
                        )}
                      </div>

                      {(Math.round(load.completedMinutes) > 0 ||
                        Math.round(load.pendingMinutes) > 0) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums">
                          {Math.round(load.completedMinutes) > 0 && (
                            <span className="font-semibold" style={{ color: 'var(--success)' }}>
                              ✓ {Math.round(load.completedMinutes)} dk bitti
                              {load.completedQuestions > 0 ? ` (${load.completedQuestions} soru)` : ''}
                            </span>
                          )}
                          {Math.round(load.pendingMinutes) > 0 && (
                            <span className="text-secondary">
                              +{Math.round(load.pendingMinutes)} dk bekliyor
                              {load.pendingQuestions > 0 ? ` (${load.pendingQuestions} soru)` : ''}
                            </span>
                          )}
                          {load.breakMinutes > 0 && (
                            <span className="text-muted">+{load.breakMinutes} dk ara</span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium" style={{ color: dStyle.text }}>
                          {load.feedbackText}
                        </span>
                        {load.overrideNote && (
                          <span className="text-secondary italic">Not: {load.overrideNote}</span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Read-only Exam Badges for Selected Day */}
                  {dayExams && (dayExams.written.length > 0 || dayExams.mocks.length > 0) && (
                    <div className="flex flex-wrap gap-2">
                      {dayExams.written.map((exam) => (
                        <button
                          key={`daily-we-${exam.id}`}
                          type="button"
                          onClick={() => onOpenWrittenExam?.(exam.id)}
                          className="min-h-[36px] px-3 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5"
                          style={{
                            backgroundColor: 'var(--warning-soft)',
                            borderColor: 'var(--warning)',
                            color: 'var(--warning)',
                          }}
                        >
                          <BookOpenCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Okul Yazılısı: {exam.subject} — {exam.examName}
                          </span>
                        </button>
                      ))}
                      {dayExams.mocks.map((mock) => (
                        <button
                          key={`daily-me-${mock.id}`}
                          type="button"
                          onClick={() => onOpenMockExams?.(mock.id)}
                          className="min-h-[36px] px-3 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5"
                          style={{
                            backgroundColor: 'var(--info-soft)',
                            borderColor: 'var(--info)',
                            color: 'var(--info)',
                          }}
                        >
                          <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                          <span>Deneme Sınavı: {mock.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}

            {/* Task list for selected day */}
            {activeDayTasks.length === 0 ? (
              <div className="py-8 px-4 rounded-xl border border-dashed border-subtle bg-canvas text-center space-y-3">
                <div className="mx-auto w-11 h-11 rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
                  {weekLoadByDay[selectedDay]?.isRest ? (
                    <Coffee className="w-5 h-5" />
                  ) : (
                    <CalendarPlus className="w-5 h-5" />
                  )}
                </div>
                <p className="text-sm sm:text-base text-secondary max-w-md mx-auto">
                  {weekLoadByDay[selectedDay]?.isRest
                    ? 'Mola (Hafif Gün). Zihnini dinlendir; dilersen hafif tempo bir test veya kitap okuma ekleyebilirsin.'
                    : `${selectedDay} günü henüz boş. Hemen yeni bir çalışma adımı ekleyerek ritmini oluşturabilirsin.`}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {canAddInActiveWeek && (
                    <button
                      type="button"
                      onClick={() => openAddModal(selectedDay, 'free')}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold transition-colors inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Bu Güne Görev Ekle</span>
                    </button>
                  )}
                  {isCoach && (
                    <>
                      <button
                        type="button"
                        onClick={() => openAddModal(selectedDay, 'qb')}
                        className="min-h-[42px] px-4 py-2 rounded-xl border border-accent bg-accent-soft text-accent text-sm font-semibold inline-flex items-center gap-1.5"
                      >
                        <BookMarked className="w-4 h-4" />
                        <span>Soru Bankasından Seç</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openAddModal(selectedDay, 'mock')}
                        className="min-h-[42px] px-4 py-2 rounded-xl border text-sm font-semibold inline-flex items-center gap-1.5"
                        style={{
                          backgroundColor: 'var(--info-soft)',
                          borderColor: 'var(--info)',
                          color: 'var(--info)',
                        }}
                      >
                        <ClipboardCheck className="w-4 h-4" />
                        <span>Deneme Sınavı Planla</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (() => {
              const pendingActiveDayIds = activeDayTasks
                .filter((t) => !t.completed)
                .map((t) => t.id);
              const canReorderActiveDay = pendingActiveDayIds.length >= 2;

              return (
                <div className="space-y-2.5">
                  {activeDayTasks.map((task, taskIdx) => {
                    const mockTask = isMockExamTask(task);
                    const linkedMock =
                      mockTask && task.linkedExamId
                        ? mockExamById.get(task.linkedExamId)
                        : undefined;
                    const linkedMockSummary = linkedMock
                      ? calculateMockSummary(linkedMock)
                      : null;
                    const subj = getSubjectIdentity(task.subject);
                    const SubjIcon = subj.icon;
                    const canReorderItem = !task.completed && canReorderActiveDay;
                    const pendingIdx = !task.completed
                      ? pendingActiveDayIds.indexOf(task.id)
                      : -1;
                    const showDropBefore =
                      canReorderItem &&
                      dropIndicator?.group === selectedDay &&
                      dropIndicator.targetTaskId === task.id &&
                      dropIndicator.position === 'before' &&
                      draggingTaskId !== task.id;
                    const showDropAfter =
                      canReorderItem &&
                      dropIndicator?.group === selectedDay &&
                      dropIndicator.targetTaskId === task.id &&
                      dropIndicator.position === 'after' &&
                      draggingTaskId !== task.id;

                    return (
                      <React.Fragment key={task.id}>
                        {showDropBefore && (
                          <div
                            className="h-0.5 w-full rounded-full"
                            style={{ backgroundColor: 'var(--accent)' }}
                            aria-hidden="true"
                          />
                        )}
                        <div
                          draggable={canReorderItem}
                          onDragStart={(e) => handleCardDragStart(e, task, selectedDay)}
                          onDragOver={(e) => handleTaskCardDragOver(e, task, selectedDay)}
                          onDrop={(e) => handleTaskCardDrop(e, task, selectedDay)}
                          onDragEnd={handleCardDragEnd}
                          className={`p-3.5 rounded-xl border border-subtle bg-canvas flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
                            draggingTaskId === task.id ? 'opacity-45 scale-[0.99]' : ''
                          }`}
                          style={{
                            borderLeftWidth: '4px',
                            borderLeftColor: mockTask ? 'var(--info)' : subj.accent,
                          }}
                        >
                          <div className="flex items-start gap-2.5 flex-1 min-w-0">
                            {canReorderItem && (
                              <span
                                className="hidden sm:inline-flex items-center justify-center pt-0.5 text-muted/70 hover:text-secondary cursor-grab active:cursor-grabbing shrink-0"
                                title="Sürükleyerek sırala"
                                aria-hidden="true"
                              >
                                <GripVertical className="w-4 h-4" />
                              </span>
                            )}
                            <button
                              type="button"
                              draggable={false}
                              onClick={() => handleToggleTask(task.id)}
                              aria-label={task.completed ? 'Tamamlandı' : 'Görevi başlat veya tamamla'}
                              className="mt-0.5 shrink-0"
                            >
                              {task.completed ? (
                                <CheckCircle2
                                  className="w-5 h-5"
                                  style={{ color: 'var(--success)' }}
                                />
                              ) : (
                                <Circle className="w-5 h-5 text-muted hover:text-accent" />
                              )}
                            </button>
                            <button
                              type="button"
                              draggable={false}
                              onClick={() => openDetailModal(task)}
                              className="min-w-0 flex-1 text-left"
                            >
                            <div
                              className={`text-base font-medium break-words ${
                                task.completed ? 'line-through text-muted' : 'text-primary'
                              }`}
                            >
                              {task.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted mt-1">
                              {mockTask ? (
                                <>
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-xs border"
                                    style={{
                                      backgroundColor: 'var(--info-soft)',
                                      color: 'var(--info)',
                                      borderColor: 'var(--info)',
                                    }}
                                  >
                                    <ClipboardCheck className="w-3 h-3 shrink-0" />
                                    <span>Deneme Sınavı</span>
                                  </span>
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded-md font-semibold text-xs border border-subtle bg-surface text-secondary"
                                  >
                                    {getExamTypeLabel(task.examType)}
                                  </span>
                                </>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-xs border"
                                  style={{
                                    backgroundColor: subj.bg,
                                    color: subj.text,
                                    borderColor: subj.border,
                                  }}
                                >
                                  <SubjIcon className="w-3 h-3 shrink-0" />
                                  <span>{task.subject}</span>
                                </span>
                              )}
                              {task.sourceTestId && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-accent-soft text-accent border border-accent/25">
                                  <BookMarked className="w-3 h-3 shrink-0" />
                                  <span>Soru Bankası</span>
                                  {task.scheduledDate && (
                                    <span className="font-mono opacity-80">
                                      · {formatTurkishShortDate(task.scheduledDate)}
                                    </span>
                                  )}
                                </span>
                              )}
                              {task.targetQuestions && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono tabular-nums">
                                    {task.targetQuestions} soru
                                  </span>
                                </>
                              )}
                              {task.estimatedMinutes && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono tabular-nums">
                                    {task.estimatedMinutes} dk
                                  </span>
                                </>
                              )}
                              {task.isWrittenExamPrep && (
                                <>
                                  <span>·</span>
                                  <span
                                    className="font-semibold"
                                    style={{ color: 'var(--warning)' }}
                                  >
                                    Yazılı Hazırlık
                                  </span>
                                </>
                              )}
                              {task.completed ? (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-mono tabular-nums font-semibold"
                                  style={{
                                    backgroundColor: 'var(--success-soft)',
                                    color: 'var(--success)',
                                  }}
                                >
                                  {mockTask && linkedMockSummary ? (
                                    <span>
                                      Tamamlandı · {formatTRNumber(linkedMockSummary.totalNet, 2)} Net · %
                                      {linkedMockSummary.successPct}
                                      {linkedMock?.durationMinutes
                                        ? ` · ${linkedMock.durationMinutes} dk`
                                        : ''}
                                    </span>
                                  ) : (
                                    <>
                                      <span>
                                        Tamamlandı
                                        {task.completedAt
                                          ? `: ${formatTurkishShortDate(task.completedAt)}`
                                          : ''}
                                      </span>
                                      {task.completedDurationMinutes
                                        ? ` · ${task.completedDurationMinutes} dk`
                                        : ''}
                                      {(typeof task.completedCorrect === 'number' ||
                                        typeof task.completedWrong === 'number') &&
                                        ` · ${task.completedCorrect ?? 0}D/${task.completedWrong ?? 0}Y${
                                          typeof task.completedBlank === 'number' &&
                                          task.completedBlank > 0
                                            ? `/${task.completedBlank}B`
                                            : ''
                                        }`}
                                    </>
                                  )}
                                </span>
                              ) : (
                                (displayedWeekDays.find((d) => d.dayKey === selectedDay)?.dateISO ||
                                  todayISO) < todayISO && (
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold"
                                    style={{
                                      backgroundColor: 'var(--warning-soft)',
                                      color: 'var(--warning)',
                                    }}
                                  >
                                    Eksik
                                  </span>
                                )
                              )}
                            </div>
                            {mockTask && task.note?.trim() && (
                              <p className="text-xs text-secondary mt-1.5 line-clamp-2 break-words">
                                Not: {task.note}
                              </p>
                            )}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                          {canReorderItem && (
                            <div
                              className="inline-flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                draggable={false}
                                disabled={pendingIdx <= 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStepTaskInGroup(selectedDay, task.id, 'up');
                                }}
                                aria-label="Görevi yukarı taşı"
                                title="Yukarı taşı"
                                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md border border-subtle bg-surface text-secondary hover:text-primary hover:bg-surface-hover disabled:opacity-35 disabled:pointer-events-none transition-colors"
                              >
                                <ArrowUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                draggable={false}
                                disabled={pendingIdx >= pendingActiveDayIds.length - 1}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStepTaskInGroup(selectedDay, task.id, 'down');
                                }}
                                aria-label="Görevi aşağı taşı"
                                title="Aşağı taşı"
                                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md border border-subtle bg-surface text-secondary hover:text-primary hover:bg-surface-hover disabled:opacity-35 disabled:pointer-events-none transition-colors"
                              >
                                <ArrowDown className="w-4 h-4" />
                              </button>
                            </div>
                          )}

                          {mockTask && task.completed && task.linkedExamId && onOpenMockExams && (
                            <button
                              type="button"
                              onClick={() => onOpenMockExams(task.linkedExamId)}
                              className="min-h-[40px] px-2.5 py-1.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap hover:opacity-90"
                              style={{
                                backgroundColor: 'var(--info-soft)',
                                borderColor: 'var(--info)',
                                color: 'var(--info)',
                              }}
                            >
                              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                              <span>Analizde Gör</span>
                            </button>
                          )}

                          {isCoach && task.sourceTestId && !task.completed && (
                            <button
                              type="button"
                              onClick={() => handleSmartRescheduleTask(task)}
                              title="Önce mola dışı en uygun ertesi güne, tüm normal günler yoğunsa hafif/mola gününe kaydır"
                              className="min-h-[40px] px-2.5 py-1.5 rounded-md border border-subtle bg-surface text-xs font-semibold text-secondary hover:text-primary hover:bg-surface-hover inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <ArrowRight className="w-3.5 h-3.5 text-accent shrink-0" />
                              <span>Ertesi Boş Güne Kaydır</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openDetailModal(task)}
                            aria-label={isCoach ? 'Görev detayı ve taşıma' : 'Görevi aç'}
                            title={isCoach ? 'Detay / Düzenle / Taşı' : 'Görev Detayı / Başlat'}
                            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center px-2.5 py-1.5 rounded-md border border-subtle bg-surface text-xs font-medium text-secondary hover:text-primary hover:bg-surface-hover gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>
                              {isCoach
                                ? 'Taşı / Düzenle'
                                : task.completed
                                  ? 'Özet'
                                  : mockTask
                                    ? 'Sınavı Aç'
                                    : 'Başlat / Detay'}
                            </span>
                          </button>

                          {isCoach && (
                            <button
                              type="button"
                              draggable={false}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRequestRemoveTask(task);
                              }}
                              title="Plandan Çıkar"
                              aria-label="Plandan Çıkar"
                              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center p-1.5 rounded-md border border-subtle bg-surface text-muted hover:text-primary hover:bg-surface-hover transition-colors"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                      {showDropAfter && (
                        <div
                          className="h-0.5 w-full rounded-full"
                          style={{ backgroundColor: 'var(--accent)' }}
                          aria-hidden="true"
                        />
                      )}

                      {taskIdx < activeDayTasks.length - 1 && (
                        <div
                          className="flex items-center gap-2.5 px-3 py-0.5 select-none pointer-events-none"
                          aria-hidden="true"
                        >
                          <span className="h-px flex-1 bg-subtle" />
                          <span className="text-[11px] font-mono tabular-nums text-muted whitespace-nowrap">
                            — {TASK_BREAK_MINUTES} dk ara —
                          </span>
                          <span className="h-px flex-1 bg-subtle" />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
              );
            })()}
          </section>

          {/* Right: Weekly Task Pool + Full Week Load Overview (4 cols) */}
          <aside className="lg:col-span-4 space-y-6">
            <section className="bg-surface border border-subtle rounded-xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-subtle">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-primary">Haftalık Görev Havuzu</h3>
                  <p className="text-sm text-muted mt-0.5">
                    Henüz belirli bir güne atanmamış tarihsiz görevler
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-mono tabular-nums text-muted">
                    {poolTasks.length}
                  </span>
                  {isCoach && poolTasks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => openAddModal('pool', 'free')}
                      className="min-h-[38px] px-2.5 py-1 rounded-lg border border-subtle bg-canvas text-xs font-semibold text-primary hover:bg-surface-hover inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Havuza Ekle</span>
                    </button>
                  )}
                </div>
              </div>

              {poolTasks.length === 0 ? (
                <div className="py-5 text-center space-y-2.5">
                  <div className="mx-auto w-9 h-9 rounded-xl bg-surface-muted text-muted flex items-center justify-center">
                    <Inbox className="w-4 h-4" />
                  </div>
                  <p className="text-sm text-secondary">
                    {isCoach
                      ? 'Görev havuzun temiz — sonra planlamak istediğin görevleri, testleri veya denemeleri buraya tarihsiz biriktirebilirsin.'
                      : 'Şu an havuzda bekleyen tarihsiz görev bulunmuyor.'}
                  </p>
                  {isCoach && (
                    <button
                      type="button"
                      onClick={() => openAddModal('pool', 'free')}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-subtle bg-canvas text-xs font-semibold text-primary hover:bg-surface-hover transition-colors"
                    >
                      Havuz Görevi Ekle
                    </button>
                  )}
                </div>
              ) : (() => {
                const pendingPoolIds = poolTasks.filter((t) => !t.completed).map((t) => t.id);
                const canReorderPool = isCoach && pendingPoolIds.length >= 2;
                return (
                  <div className="divide-y divide-[var(--border-subtle)] mt-2">
                    {poolTasks.map((task) => {
                      const mockTask = isMockExamTask(task);
                      const linkedMock =
                        mockTask && task.linkedExamId
                          ? mockExamById.get(task.linkedExamId)
                          : undefined;
                      const linkedMockSummary = linkedMock
                        ? calculateMockSummary(linkedMock)
                        : null;
                      const subj = getSubjectIdentity(task.subject);
                      const SubjIcon = subj.icon;
                      const canDragPoolItem = isCoach && !task.completed && canReorderPool;
                      const pendingIdx = !task.completed ? pendingPoolIds.indexOf(task.id) : -1;
                      const showDropBefore =
                        canDragPoolItem &&
                        dropIndicator?.group === 'pool' &&
                        dropIndicator.targetTaskId === task.id &&
                        dropIndicator.position === 'before' &&
                        draggingTaskId !== task.id;
                      const showDropAfter =
                        canDragPoolItem &&
                        dropIndicator?.group === 'pool' &&
                        dropIndicator.targetTaskId === task.id &&
                        dropIndicator.position === 'after' &&
                        draggingTaskId !== task.id;

                      return (
                        <div
                          key={task.id}
                          draggable={canDragPoolItem}
                          onDragStart={(e) => handleCardDragStart(e, task, 'pool')}
                          onDragOver={(e) => handleTaskCardDragOver(e, task, 'pool')}
                          onDrop={(e) => handleTaskCardDrop(e, task, 'pool')}
                          onDragEnd={handleCardDragEnd}
                          className={`py-3 space-y-2 transition-opacity ${
                            draggingTaskId === task.id ? 'opacity-45' : ''
                          }`}
                        >
                          {showDropBefore && (
                            <div
                              className="h-0.5 w-full rounded-full mb-1.5"
                              style={{ backgroundColor: 'var(--accent)' }}
                              aria-hidden="true"
                            />
                          )}
                          <div className="flex items-start gap-2">
                            {canDragPoolItem && (
                              <span
                                className="hidden sm:inline-flex pt-1 text-muted/70 hover:text-secondary cursor-grab active:cursor-grabbing shrink-0"
                                title="Sürükleyerek sırala"
                                aria-hidden="true"
                              >
                                <GripVertical className="w-4 h-4" />
                              </span>
                            )}
                            <button
                              type="button"
                              draggable={false}
                              onClick={() => openDetailModal(task)}
                              className={`text-base font-medium text-left hover:text-accent transition-colors break-words flex-1 min-w-0 ${
                                task.completed ? 'line-through text-muted' : 'text-primary'
                              }`}
                            >
                              {task.title}
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              {mockTask ? (
                                <>
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-xs border"
                                    style={{
                                      backgroundColor: 'var(--info-soft)',
                                      color: 'var(--info)',
                                      borderColor: 'var(--info)',
                                    }}
                                  >
                                    <ClipboardCheck className="w-3 h-3 shrink-0" />
                                    <span>Deneme Sınavı</span>
                                  </span>
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md font-semibold text-xs border border-subtle bg-canvas text-secondary">
                                    {getExamTypeLabel(task.examType)}
                                  </span>
                                </>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-xs border"
                                  style={{
                                    backgroundColor: subj.bg,
                                    color: subj.text,
                                    borderColor: subj.border,
                                  }}
                                >
                                  <SubjIcon className="w-3 h-3 shrink-0" />
                                  <span>{task.subject}</span>
                                </span>
                              )}
                              {task.sourceTestId && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-accent-soft text-accent border border-accent/25">
                                  <BookMarked className="w-3 h-3 shrink-0" />
                                  <span>Soru Bankası</span>
                                </span>
                              )}
                              {task.completed && mockTask && linkedMockSummary ? (
                                <span
                                  className="text-xs font-mono font-semibold"
                                  style={{ color: 'var(--success)' }}
                                >
                                  · {formatTRNumber(linkedMockSummary.totalNet, 2)} Net · %
                                  {linkedMockSummary.successPct}
                                </span>
                              ) : (
                                <>
                                  {task.targetQuestions ? (
                                    <span className="text-xs font-mono tabular-nums text-muted">
                                      · {task.targetQuestions} soru
                                    </span>
                                  ) : null}
                                  {task.estimatedMinutes ? (
                                    <span className="text-xs font-mono tabular-nums text-muted">
                                      · {task.estimatedMinutes} dk
                                    </span>
                                  ) : null}
                                </>
                              )}
                              {task.isWrittenExamPrep && (
                                <span
                                  className="text-xs font-semibold"
                                  style={{ color: 'var(--warning)' }}
                                >
                                  · Yazılı Hazırlık
                                </span>
                              )}
                            </div>
                            {isCoach && (
                              <div className="flex items-center gap-1 shrink-0">
                                {canReorderPool && !task.completed && (
                                  <>
                                    <button
                                      type="button"
                                      draggable={false}
                                      disabled={pendingIdx <= 0}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleStepTaskInGroup('pool', task.id, 'up');
                                      }}
                                      title="Havuzda yukarı taşı"
                                      aria-label="Havuzda yukarı taşı"
                                      className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover disabled:opacity-35 disabled:pointer-events-none"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      draggable={false}
                                      disabled={pendingIdx >= pendingPoolIds.length - 1}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleStepTaskInGroup('pool', task.id, 'down');
                                      }}
                                      title="Havuzda aşağı taşı"
                                      aria-label="Havuzda aşağı taşı"
                                      className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover disabled:opacity-35 disabled:pointer-events-none"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  draggable={false}
                                  onClick={() => openDetailModal(task)}
                                  className="min-h-[38px] px-2.5 py-1 text-xs font-semibold rounded-md border border-subtle bg-canvas text-secondary hover:text-primary"
                                >
                                  Güne Ata / Taşı
                                </button>
                                <button
                                  type="button"
                                  draggable={false}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRequestRemoveTask(task);
                                  }}
                                  title="Plandan Çıkar"
                                  aria-label="Plandan Çıkar"
                                  className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center p-1 rounded-md text-muted hover:text-primary hover:bg-surface-hover"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                          {showDropAfter && (
                            <div
                              className="h-0.5 w-full rounded-full mt-1.5"
                              style={{ backgroundColor: 'var(--accent)' }}
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </section>

            {/* Compact 7-day load summary (dynamic free-time percentage density + 10-min breaks) */}
            <section className="bg-surface border border-subtle rounded-xl p-5">
              <h3 className="text-base font-bold text-primary mb-3">Haftalık Yoğunluk Özeti</h3>
              <div className="divide-y divide-[var(--border-subtle)]">
                {displayedWeekDays.map((wd) => {
                  const day = wd.dayKey;
                  const load = weekLoadByDay[day];
                  const dStyle = load
                    ? getDensityVisualStyle(load.densityLevel, data.settings.theme)
                    : null;
                  return (
                    <button
                      key={wd.dateISO}
                      type="button"
                      onClick={() => setSelectedDay(day)}
                      className="w-full py-2.5 flex items-center justify-between gap-2 text-sm hover:text-accent transition-colors"
                    >
                      <span className="font-medium text-primary flex items-center gap-1.5 min-w-0">
                        <span className="truncate">
                          {DAY_SHORT_LABELS[day]} {formatTurkishShortDate(wd.dateISO)}
                        </span>
                        {load?.isRest && <Coffee className="w-3.5 h-3.5 text-accent shrink-0" />}
                      </span>
                      {load && dStyle && (
                        <span className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums text-xs">
                          {Math.round(load.completedMinutes) > 0 && (
                            <span
                              className="text-[10px] font-semibold hidden sm:inline"
                              style={{ color: 'var(--success)' }}
                              title="Bu gün tamamlanan süre"
                            >
                              ✓{Math.round(load.completedMinutes)}
                            </span>
                          )}
                          <span className="text-muted">
                            {Math.round(load.totalPlannedMinutes)}/{load.freeTimeMinutes} dk
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded font-bold border"
                            style={{
                              backgroundColor: dStyle.bg,
                              borderColor: dStyle.border,
                              color: dStyle.text,
                            }}
                          >
                            {formatDensityPct(load.utilizationPct)} · {load.densityLabel}
                          </span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          </aside>
        </div>
      )}

      {/* Unplanned / Extra Studies & Mock Exams in the Viewed Week (Zero double-counting) */}
      {viewMode !== 'month' &&
        (unplannedStudyLogs.length > 0 || weekMockExams.length > 0) && (
          <section className="bg-surface border border-subtle rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-accent shrink-0" />
                <h2 className="text-base font-bold text-primary">
                  Plansız / Ek Çalışmalar ({activeWeekRangeLabel})
                </h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-muted">
                {unplannedStudyLogs.length} ek çalışma
                {weekMockExams.length > 0 ? ` · ${weekMockExams.length} deneme` : ''}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {unplannedStudyLogs.map((log) => {
                const subj = getSubjectIdentity(log.subject);
                return (
                  <div
                    key={log.id}
                    className="px-3.5 py-2.5 rounded-xl border border-subtle bg-canvas flex items-start justify-between gap-3"
                    style={{ borderLeftWidth: '4px', borderLeftColor: subj.accent }}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-semibold text-primary break-words">
                        {log.topic || log.studyType}
                      </div>
                      <div className="text-xs text-muted flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold" style={{ color: subj.text }}>
                          {log.subject}
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {formatTurkishShortDate(log.date)}
                        </span>
                      </div>
                    </div>
                    <div className="text-right text-xs font-mono tabular-nums text-secondary shrink-0 space-y-0.5">
                      {log.durationMinutes > 0 && (
                        <div className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-accent shrink-0" />
                          <span>{log.durationMinutes} dk</span>
                        </div>
                      )}
                      {log.totalQuestions > 0 && (
                        <div className="text-[11px] text-muted">
                          {log.correct}D/{log.wrong}Y
                          {log.blank > 0 ? `/${log.blank}B` : ''}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {weekMockExams.map((mock) => (
                <button
                  key={mock.id}
                  type="button"
                  onClick={() => onOpenMockExams?.(mock.id)}
                  className="text-left px-3.5 py-2.5 rounded-xl border border-subtle bg-canvas hover:bg-surface-hover flex items-start justify-between gap-3 transition-colors"
                  style={{ borderLeftWidth: '4px', borderLeftColor: 'var(--info)' }}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-semibold text-primary flex items-center gap-1.5">
                      <BarChart3 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--info)' }} />
                      <span className="truncate">{mock.name}</span>
                    </div>
                    <div className="text-xs text-muted font-mono tabular-nums">
                      Deneme Sınavı · {formatTurkishShortDate(mock.date)}
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-secondary shrink-0">
                    {mock.totalQuestions
                      ? `${mock.totalQuestions} soru`
                      : `${mock.branches.length} branş`}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

      {/* Weekly Target Progress Bars */}
      <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-lg font-bold text-primary">Haftalık Hedef İlerlemesi</h2>
          <span className="text-sm font-medium text-muted">
            Son 7 gün (kayan pencere)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <div className="flex justify-between gap-2 text-sm mb-1.5">
              <span className="font-medium text-secondary">Toplam Çalışma Süresi</span>
              <span className="font-mono tabular-nums text-primary font-semibold whitespace-nowrap">
                {weeklyProgress.totalMinutes} / {data.settings.weeklyGoals.totalMinutes} dk
              </span>
            </div>
            <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{
                  width: `${pct(
                    weeklyProgress.totalMinutes,
                    data.settings.weeklyGoals.totalMinutes
                  )}%`,
                }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between gap-2 text-sm mb-1.5">
              <span className="font-medium text-secondary">Toplam Soru</span>
              <span className="font-mono tabular-nums text-primary font-semibold whitespace-nowrap">
                {weeklyProgress.totalQuestions} / {data.settings.weeklyGoals.totalQuestions} soru
              </span>
            </div>
            <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{
                  width: `${pct(
                    weeklyProgress.totalQuestions,
                    data.settings.weeklyGoals.totalQuestions
                  )}%`,
                }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between gap-2 text-sm mb-1.5">
              <span className="font-medium text-secondary">Kitap Okuma</span>
              <span className="font-mono tabular-nums text-primary font-semibold whitespace-nowrap">
                {weeklyProgress.totalPages} / {data.settings.weeklyGoals.readingPages} sayfa
              </span>
            </div>
            <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{
                  width: `${pct(
                    weeklyProgress.totalPages,
                    data.settings.weeklyGoals.readingPages
                  )}%`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Per-subject target mini bars */}
        <div className="mt-5 pt-4 border-t border-subtle grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Object.entries(data.settings.weeklyGoals.subjectTargets).map(([subj, target]) => {
            if (!target) return null;
            const actual = weeklyProgress.bySubject[subj] || { minutes: 0, questions: 0 };
            return (
              <div key={subj} className="space-y-1">
                <div className="flex justify-between gap-2 text-sm">
                  <span className="font-medium text-primary truncate">{subj}</span>
                  <span className="font-mono tabular-nums text-muted whitespace-nowrap">
                    {actual.minutes}/{target.minutes} dk
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent/80"
                    style={{ width: `${pct(actual.minutes, target.minutes)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Three-Tab Add Task Modal & Task Detail / Edit / Move Modal */}
      <PlannerTaskModal
        isOpen={modalOpen}
        mode={modalMode}
        initialDay={modalInitialDay}
        initialTab={modalInitialTab}
        task={detailTask}
        data={data}
        isCoach={isCoach}
        todayISO={todayISO}
        currentWeekDays={displayedWeekDays}
        catalogBooks={catalogBooks}
        testLookup={testLookup}
        archivedSet={archivedSet}
        onClose={() => setModalOpen(false)}
        onAddFreeTask={handleAddFreeTask}
        onAddQuestionBankTests={handleAddQuestionBankTests}
        onAddQuestionBankTestsToPool={handleAddQuestionBankTestsToPool}
        onAddMockExamTask={handleAddMockExamTask}
        onMoveAssignedTestToDate={handleMoveAssignedTestToDate}
        onMoveAssignedTestToPool={handleMoveAssignedTestToPool}
        onUpdateTask={handleUpdateTaskDetails}
        onToggleTask={handleToggleTask}
        onMoveTask={(taskId, nextDay) => handleMoveTaskDay(taskId, nextDay)}
        onMoveTaskToDate={handleMoveTaskToDate}
        onSmartReschedule={handleSmartRescheduleTask}
        onDeleteTask={handleDeleteTask}
        onOpenMockExams={(examId) => {
          setModalOpen(false);
          onOpenMockExams?.(examId);
        }}
      />

      {/* Solve Modal triggered when Coach marks a Question Bank linked task solved */}
      <QuestionBankSolveModal
        isOpen={Boolean(solveTarget)}
        book={solveTarget?.book || null}
        unitName={solveTarget?.unitName || ''}
        test={solveTarget?.test || null}
        existingEntry={
          solveTarget ? data.questionBankProgress?.[solveTarget.test.id] : undefined
        }
        onClose={() => setSolveTarget(null)}
        onConfirm={handleConfirmLinkedSolve}
      />

      {/* Student Task Detail Pop-up (Görevi Başlat / Sınavı Başlat -> Focus Timer, or Direct Result Entry) */}
      <StudentTaskDetailModal
        isOpen={Boolean(studentDetailTarget)}
        target={studentDetailTarget}
        onClose={() => setStudentDetailTaskId(null)}
        onStartTaskWithTimer={(target) => {
          setStudentDetailTaskId(null);
          onStartTaskTimer?.(toCompletionContext(target));
        }}
        onManualCompleteTask={(target) => {
          setStudentDetailTaskId(null);
          setManualCompleteContext(toCompletionContext(target));
        }}
        onOpenMockExamEntry={(target) => {
          setStudentDetailTaskId(null);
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
          setStudentDetailTaskId(null);
          onOpenMockExams?.(examId);
        }}
      />

      {/* Student Manual Completion Modal (Mandatory D/Y entry when completing without timer) */}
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

      {/* Coach Confirmation Modal for Removing an Already-Completed Task from Plan */}
      {isCoach && pendingCompletedRemoveTask && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tamamlanan görevi plandan çıkar"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingCompletedRemoveTask(null);
          }}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-surface border border-subtle p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  color: 'var(--warning)',
                }}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-primary">
                  {isMockExamTask(pendingCompletedRemoveTask)
                    ? 'Tamamlanan deneme görevini plandan çıkar?'
                    : 'Tamamlanan görevi plandan çıkar?'}
                </h3>
                <p className="text-sm text-secondary mt-1.5 leading-relaxed">
                  {isMockExamTask(pendingCompletedRemoveTask)
                    ? 'Bu planlı deneme görevi haftalık plandan çıkarılır; Deneme & Analiz modülündeki gerçek sınav kaydı, netleri ve istatistikleri ASLA silinmez.'
                    : 'Bu görev tamamlandı görünüyor. Plandan çıkarsanız bile soru bankası kaynağı ve geçmiş çözüm/çalışma kayıtları korunur.'}
                </p>
              </div>
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-canvas border border-subtle text-xs sm:text-sm font-medium text-primary break-words">
              {pendingCompletedRemoveTask.title}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingCompletedRemoveTask(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-subtle text-sm font-medium text-secondary hover:bg-surface-hover"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingCompletedRemoveTask;
                  setPendingCompletedRemoveTask(null);
                  executeRemoveTaskFromPlan(target);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl text-sm font-semibold border border-subtle bg-canvas hover:bg-surface-hover"
                style={{ color: 'var(--warning)' }}
              >
                Plandan Çıkar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Coach-only Date-Specific Free-Time Quick Edit Modal */}
      {isCoach && (
        <DayFreeTimeModal
          isOpen={Boolean(editingFreeTimeDateISO)}
          dateISO={editingFreeTimeDateISO}
          weekDateISOs={editingFreeTimeWeekISOs}
          data={data}
          dayLoad={editingFreeTimeDayLoad}
          onClose={() => setEditingFreeTimeDateISO(null)}
          onSaveSingleDay={handleSaveSingleDayFreeTime}
          onApplyToWeek={handleApplyWeekFreeTime}
          onResetToTemplate={handleResetDayFreeTimeToTemplate}
        />
      )}
    </div>
  );
};
