import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  ArrowUp,
  BookMarked,
  CalendarCheck2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Download,
  Filter,
  FolderOpen,
  Inbox,
  Layers,
  ListChecks,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  AppData,
  DayOfWeekKey,
  NavTab,
  QuestionBankBook,
  QuestionBankLevel,
  QuestionBankProgressEntry,
  QuestionBankTest,
  QuestionBankTestStatus,
  Subject,
} from '../types';
import {
  applyBookMetaOverrides,
  deleteBookFromCatalog,
  getSampleCatalogTemplateJson,
  loadHybridCatalog,
  QB_CATALOG_UPDATED_EVENT,
  triggerJsonDownload,
} from '../services/questionBankService';
import {
  addWrongReviewForTestInAppData,
  buildTestLookup,
  cleanupAppDataAfterCatalogReplace,
  computeDailyLoadForDate,
  findBestNextAvailableDate,
  QuestionBankTestMeta,
  syncAssignTestsInAppData,
  syncAssignTestsToPoolInAppData,
  syncClearOrLegacyTestsInAppData,
  syncRescheduleAssignedTestInAppData,
  syncSolveTestInAppData,
} from '../services/questionBankSync';
import { storageService } from '../services/storageService';
import {
  addDaysISO,
  DAY_SHORT_LABELS,
  DayCapacityLevel,
  formatDensityPct,
  formatMinutesReadable,
  formatTRNumber,
  formatTurkishShortDate,
  formatTurkishWeekRange,
  getCurrentWeekDays,
  getDailyFreeTimeTagLabel,
  getDailyTargetMinutes,
  getDayLoadSummary,
  getDayOfWeekKey,
  getDensityVisualStyle,
  getEffectiveCapacityThresholds,
  getEffectiveDensityPercentThresholds,
  getTodayISO,
  getWeekDaysForDate,
  SUBJECTS,
  toIstanbulDateKey,
} from '../utils/calculations';
import { buildBookTimeMetricsMap } from '../services/questionBankAnalytics';
import { getSubjectIdentity } from '../utils/subjectStyles';
import { QuestionBankImportModal } from './QuestionBankImportModal';
import { QuestionBankSolveModal } from './QuestionBankSolveModal';
import { QuestionBankAIPlannerModal } from './QuestionBankAIPlannerModal';

interface QuestionBanksViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  isCloudMode: boolean;
  focusAssignedNonce?: number;
  onNavigate?: (tab: NavTab) => void;
  onCelebrate?: (message: string, subtitle?: string) => void;
  onExportJSON?: () => void;
}

type DayStripRangeMode = 'rolling7' | 'currentWeek';
type StudentSubTab = 'assigned' | 'catalog';

interface UndoToastState {
  message: string;
  previousEntries: Record<string, QuestionBankProgressEntry | undefined>;
}

const LEVELS: QuestionBankLevel[] = ['Temel', 'Orta', 'Yeni Nesil'];

const STATUS_LABELS: Record<QuestionBankTestStatus, string> = {
  unsolved: 'Çözülmedi',
  assigned: 'Atandı',
  in_progress: 'Çözülüyor',
  review_needed: 'Tekrar Gerekli',
  solved_legacy: 'Çözüldü (Eski)',
  solved: 'Çözüldü',
};

function isCompletedStatus(status: QuestionBankTestStatus): boolean {
  return status === 'solved' || status === 'solved_legacy';
}

export const QuestionBanksView: React.FC<QuestionBanksViewProps> = ({
  data,
  onUpdateData,
  isCloudMode,
  focusAssignedNonce = 0,
  onNavigate,
  onCelebrate,
  onExportJSON,
}) => {
  const isCoach = data.role === 'coach';
  const todayISO = getTodayISO();

  // Catalog state
  const [rawBooks, setRawBooks] = useState<QuestionBankBook[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [firestorePermDenied, setFirestorePermDenied] = useState(false);
  const [catalogNotice, setCatalogNotice] = useState<string | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Coach modes & modals
  const [quickSetupMode, setQuickSetupMode] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [aiPlannerOpen, setAiPlannerOpen] = useState(false);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [deleteConfirmBookId, setDeleteConfirmBookId] = useState<string | null>(null);
  const [deletingBookId, setDeletingBookId] = useState<string | null>(null);

  // Student sub-tab
  const [studentTab, setStudentTab] = useState<StudentSubTab>('assigned');

  // Target Day Picker state (Coach Normal Mode)
  const [dayRangeMode, setDayRangeMode] = useState<DayStripRangeMode>('rolling7');
  const [dayStripWeekOffset, setDayStripWeekOffset] = useState<number>(0);
  const [selectedTargetDate, setSelectedTargetDate] = useState<string>(todayISO);
  const [restAssignToast, setRestAssignToast] = useState<string | null>(null);
  const restToastTimerRef = useRef<number | null>(null);
  const dayPickerRef = useRef<HTMLDivElement | null>(null);

  // Solve modal state
  const [solveTarget, setSolveTarget] = useState<{
    book: QuestionBankBook;
    unitName: string;
    test: QuestionBankTest;
  } | null>(null);

  // Filters
  const [onlyUnsolved, setOnlyUnsolved] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [lessonFilter, setLessonFilter] = useState<Subject | 'ALL'>('ALL');
  const [gradeFilter, setGradeFilter] = useState<7 | 8 | 'ALL'>('ALL');
  const [bookFilter, setBookFilter] = useState<string>('ALL');
  const [unitFilter, setUnitFilter] = useState<string>('ALL');
  const [levelFilter, setLevelFilter] = useState<QuestionBankLevel | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<QuestionBankTestStatus | 'ALL'>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeAdvancedFilterCount =
    (lessonFilter !== 'ALL' ? 1 : 0) +
    (gradeFilter !== 'ALL' ? 1 : 0) +
    (bookFilter !== 'ALL' ? 1 : 0) +
    (unitFilter !== 'ALL' ? 1 : 0) +
    (levelFilter !== 'ALL' ? 1 : 0) +
    (statusFilter !== 'ALL' ? 1 : 0) +
    (showArchived ? 1 : 0);

  // Expand / collapse state
  const [expandedBooks, setExpandedBooks] = useState<Record<string, boolean>>({});
  const [expandedUnits, setExpandedUnits] = useState<Record<string, boolean>>({});

  // 5-second Undo toast
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  // Switch straight to "Bana Atananlar" when navigated from Dashboard assigned indicator
  useEffect(() => {
    if (focusAssignedNonce > 0) {
      setStudentTab('assigned');
      setSelectedTargetDate(todayISO);
    }
  }, [focusAssignedNonce, todayISO]);

  // Auto-reset coach-only UI if user locks coach session
  useEffect(() => {
    if (!isCoach) {
      setQuickSetupMode(false);
      setImportOpen(false);
      setAiPlannerOpen(false);
      setEditingBookId(null);
      setDeleteConfirmBookId(null);
      setRestAssignToast(null);
    }
  }, [isCoach]);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      if (restToastTimerRef.current !== null) {
        window.clearTimeout(restToastTimerRef.current);
      }
    };
  }, []);

  const triggerUndoToast = (
    message: string,
    previousEntries: Record<string, QuestionBankProgressEntry | undefined>
  ) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoToast({ message, previousEntries });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
      undoTimerRef.current = null;
    }, 5000);
  };

  const handlePerformUndo = () => {
    if (!undoToast) return;
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    const snapshot = undoToast.previousEntries;
    const now = Date.now();
    onUpdateData((prev) => {
      let next = prev;
      const toClear: string[] = [];
      const toLegacy: string[] = [];
      const toAssignByDate = new Map<string, QuestionBankTestMeta[]>();
      const toPool: QuestionBankTestMeta[] = [];
      const toSolve: Array<{ meta: QuestionBankTestMeta; entry: QuestionBankProgressEntry }> = [];
      const fallbackRaw: Record<string, QuestionBankProgressEntry> = {};

      for (const [testId, oldEntry] of Object.entries(snapshot)) {
        if (!oldEntry || oldEntry.s === 'unsolved') {
          toClear.push(testId);
        } else if (oldEntry.s === 'solved_legacy') {
          toLegacy.push(testId);
        } else if (oldEntry.s === 'assigned' && oldEntry.at) {
          const meta = testLookup.get(testId);
          if (meta) {
            const list = toAssignByDate.get(oldEntry.at) || [];
            list.push(meta);
            toAssignByDate.set(oldEntry.at, list);
          } else {
            fallbackRaw[testId] = { ...oldEntry, u: now };
          }
        } else if (oldEntry.s === 'assigned' && !oldEntry.at) {
          const meta = testLookup.get(testId);
          if (meta) {
            toPool.push(meta);
          } else {
            fallbackRaw[testId] = { ...oldEntry, u: now };
          }
        } else if (oldEntry.s === 'solved' || oldEntry.s === 'review_needed') {
          const meta = testLookup.get(testId);
          if (meta) {
            toSolve.push({ meta, entry: { ...oldEntry, u: now } });
          } else {
            fallbackRaw[testId] = { ...oldEntry, u: now };
          }
        } else {
          fallbackRaw[testId] = { ...oldEntry, u: now };
        }
      }

      if (toClear.length > 0) {
        next = syncClearOrLegacyTestsInAppData(next, toClear, 'unsolved');
      }
      if (toLegacy.length > 0) {
        next = syncClearOrLegacyTestsInAppData(next, toLegacy, 'solved_legacy');
      }
      for (const [dateISO, metas] of toAssignByDate.entries()) {
        next = syncAssignTestsInAppData(next, metas, dateISO);
      }
      if (toPool.length > 0) {
        next = syncAssignTestsToPoolInAppData(next, toPool);
      }
      for (const item of toSolve) {
        next = syncSolveTestInAppData(next, item.meta, item.entry);
      }
      if (Object.keys(fallbackRaw).length > 0) {
        next = {
          ...next,
          questionBankProgress: {
            ...(next.questionBankProgress || {}),
            ...fallbackRaw,
          },
        };
      }
      return next;
    });
    setUndoToast(null);
  };

  // Load hybrid catalog
  const refreshCatalog = async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const res = await loadHybridCatalog(isCloudMode);
      setRawBooks(res.books);
      setFirestorePermDenied(res.firestorePermissionDenied);
      if (res.firestoreError) {
        setCatalogError(res.firestoreError);
      }
      if (res.books.length > 0) {
        setExpandedBooks((prev) => {
          if (Object.keys(prev).length > 0) return prev;
          return { [res.books[0].id]: true };
        });
      }
    } catch (err) {
      setCatalogError(
        err instanceof Error ? err.message : 'Soru bankası kataloğu yüklenemedi.'
      );
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    refreshCatalog();
  }, [isCloudMode]);

  useEffect(() => {
    const handleCatalogEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ books?: QuestionBankBook[] }>).detail;
      if (Array.isArray(detail?.books)) {
        setRawBooks(detail.books);
      }
    };
    window.addEventListener(QB_CATALOG_UPDATED_EVENT, handleCatalogEvent);
    return () => window.removeEventListener(QB_CATALOG_UPDATED_EVENT, handleCatalogEvent);
  }, []);

  const handleExportFullBackup = () => {
    if (onExportJSON) {
      onExportJSON();
      return;
    }
    const nowISO = new Date().toISOString();
    const json = storageService.exportJSON({
      ...data,
      lastBackupAt: nowISO,
    });
    triggerJsonDownload(`kocum-benim-yedek-${todayISO}.json`, json);
  };

  const progressMap = data.questionBankProgress || {};
  const archivedSet = useMemo(
    () => new Set(data.archivedBookIds || []),
    [data.archivedBookIds]
  );

  // Apply book meta overrides (grade/level)
  const books = useMemo(
    () => rawBooks.map((b) => applyBookMetaOverrides(b, data.bookMetaOverrides)),
    [rawBooks, data.bookMetaOverrides]
  );

  // Fast lookup map for tests -> book & unit
  const testLookup = useMemo(() => buildTestLookup(books), [books]);

  // Open Wrong Review test IDs (for duplicate prevention & "Tekrar Listesinde" badge)
  const openWrongReviewTestIds = useMemo(() => {
    const set = new Set<string>();
    for (const r of data.wrongReviews || []) {
      if (r.sourceTestId && r.stage !== 'done') {
        set.add(r.sourceTestId);
      }
    }
    return set;
  }, [data.wrongReviews]);

  const getTestStatus = (testId: string): QuestionBankTestStatus => {
    return progressMap[testId]?.s || 'unsolved';
  };

  // Active books (excluding archived unless showArchived)
  const activeNonArchivedBooks = useMemo(
    () => books.filter((b) => !archivedSet.has(b.id)),
    [books, archivedSet]
  );

  // Per-book solve-time summary metrics (all-time, single-source, excludes solved_legacy & untimed from averages)
  const bookTimeMetricsMap = useMemo(
    () => buildBookTimeMetricsMap(data, books),
    [data, books]
  );

  // 5 Summary KPI metrics (computed across non-archived books)
  const kpiStats = useMemo(() => {
    let totalTests = 0;
    let solvedLegacy = 0;
    let solvedNew = 0;
    let remainingTests = 0;
    let remainingQuestions = 0;
    let assignedTodayTests = 0;
    let assignedTodayQuestions = 0;
    let completedTodayTests = 0;
    let completedTodayQuestions = 0;
    const completedTodayTestIds = new Set<string>();

    for (const book of activeNonArchivedBooks) {
      for (const unit of book.units) {
        for (const test of unit.tests) {
          totalTests++;
          const entry = progressMap[test.id];
          const status = entry?.s || 'unsolved';
          if (status === 'solved_legacy') {
            solvedLegacy++;
          } else if (status === 'solved' || status === 'review_needed') {
            solvedNew++;
            if (toIstanbulDateKey(entry?.cd) === todayISO) {
              completedTodayTestIds.add(test.id);
              completedTodayTests++;
              completedTodayQuestions += test.questionCount;
            }
          } else {
            remainingTests++;
            remainingQuestions += test.questionCount;
          }
          if (
            (status === 'assigned' || status === 'in_progress') &&
            toIstanbulDateKey(entry?.at) === todayISO
          ) {
            assignedTodayTests++;
            assignedTodayQuestions += test.questionCount;
          }
        }
      }
    }

    // Also catch any completed plannerTask linked via sourceTestId today (excluding solved_legacy & archived)
    for (const task of data.plannerTasks || []) {
      if (!task.completed || !task.sourceTestId) continue;
      if (completedTodayTestIds.has(task.sourceTestId)) continue;
      const entry = progressMap[task.sourceTestId];
      if (entry?.s === 'solved_legacy') continue;
      if (toIstanbulDateKey(task.completedAt) !== todayISO) continue;
      const meta = testLookup.get(task.sourceTestId);
      if (meta && archivedSet.has(meta.book.id)) continue;
      completedTodayTestIds.add(task.sourceTestId);
      completedTodayTests++;
      completedTodayQuestions += meta?.test.questionCount || Math.max(0, Number(task.targetQuestions) || 0);
    }

    // Also catch any StudyLog linked via sourceTestId today (excluding solved_legacy & archived)
    for (const log of data.studyLogs || []) {
      if (!log.sourceTestId || completedTodayTestIds.has(log.sourceTestId)) continue;
      const entry = progressMap[log.sourceTestId];
      if (entry?.s === 'solved_legacy') continue;
      if (toIstanbulDateKey(log.date) !== todayISO) continue;
      const meta = testLookup.get(log.sourceTestId);
      if (meta && archivedSet.has(meta.book.id)) continue;
      completedTodayTestIds.add(log.sourceTestId);
      completedTodayTests++;
      completedTodayQuestions += meta?.test.questionCount || Math.max(0, Number(log.totalQuestions) || 0);
    }

    return {
      totalTests,
      solvedTotal: solvedLegacy + solvedNew,
      solvedLegacy,
      solvedNew,
      remainingTests,
      remainingQuestions,
      assignedTodayTests,
      assignedTodayQuestions,
      completedTodayTests,
      completedTodayQuestions,
    };
  }, [activeNonArchivedBooks, progressMap, todayISO, data.plannerTasks, data.studyLogs, testLookup, archivedSet]);

  // Day Strip (7 days) with planner + Question Bank load & density color
  const currentWeekDays = useMemo(() => getCurrentWeekDays(todayISO), [todayISO]);
  const currentWeekDateSet = useMemo(
    () => new Set(currentWeekDays.map((d) => d.dateISO)),
    [currentWeekDays]
  );

  const dailyTargetMinutes = useMemo(
    () => getDailyTargetMinutes(data.settings),
    [data.settings]
  );
  const capacityThresholds = useMemo(
    () => getEffectiveCapacityThresholds(data.settings),
    [data.settings]
  );
  const densityPercentThresholds = useMemo(
    () => getEffectiveDensityPercentThresholds(data),
    [data.densityPercentThresholds]
  );

  const dayStripCards = useMemo(() => {
    const shiftedAnchorISO = addDaysISO(todayISO, dayStripWeekOffset * 7);
    const rawDays: Array<{
      dateISO: string;
      dayKey: DayOfWeekKey;
      shortLabel: string;
      isToday: boolean;
    }> =
      dayRangeMode === 'currentWeek'
        ? getWeekDaysForDate(shiftedAnchorISO, todayISO)
        : Array.from({ length: 7 }, (_, idx) => {
            const dateISO = addDaysISO(shiftedAnchorISO, idx);
            const dayKey = getDayOfWeekKey(dateISO);
            return {
              dateISO,
              dayKey,
              shortLabel: DAY_SHORT_LABELS[dayKey],
              isToday: dateISO === todayISO,
            };
          });

    return rawDays.map((d) => {
      // Single-source daily load & percentage density calculation (no double counting)
      const load = computeDailyLoadForDate(
        data,
        d.dateISO,
        currentWeekDateSet,
        testLookup,
        archivedSet
      );

      return {
        ...d,
        isRest: load.isRest,
        activeItemCount: load.activeItemCount,
        completedItemCount: load.completedItemCount,
        pendingItemCount: load.pendingItemCount,
        plannerTaskCount: load.plannerTaskCount,
        plannerMinutes: load.plannerMinutes,
        untimedPlannerTaskCount: load.untimedPlannerTaskCount,
        qbTestCount: load.qbTestCount,
        qbQuestionCount: load.qbQuestionCount,
        qbEstMinutes: load.qbEstMinutes,
        completedMinutes: load.completedMinutes,
        pendingMinutes: load.pendingMinutes,
        completedQuestions: load.completedQuestions,
        pendingQuestions: load.pendingQuestions,
        totalQuestions: load.totalQuestions,
        studyMinutes: load.studyMinutes,
        breakMinutes: load.breakMinutes,
        totalPlannedMinutes: load.totalPlannedMinutes,
        totalMinutes: load.totalMinutes,
        completedPctOfFree: load.completedPctOfFree,
        pendingPctOfFree: load.pendingPctOfFree,
        capacityLevel: load.capacityLevel,
        capacityLabel: load.capacityLabel,
        freeTimeMinutes: load.freeTimeMinutes,
        remainingFreeMinutes: load.remainingFreeMinutes,
        isOverride: load.isOverride,
        overrideTag: load.overrideTag,
        utilizationPct: load.utilizationPct,
        densityLevel: load.densityLevel,
        densityLabel: load.densityLabel,
        feedbackText: load.feedbackText,
      };
    });
  }, [
    dayRangeMode,
    dayStripWeekOffset,
    currentWeekDateSet,
    todayISO,
    data,
    testLookup,
    archivedSet,
  ]);

  const dayStripRangeLabel = useMemo(() => {
    if (dayStripCards.length === 0) return '';
    return formatTurkishWeekRange(
      dayStripCards[0].dateISO,
      dayStripCards[dayStripCards.length - 1].dateISO
    );
  }, [dayStripCards]);

  // Keep selectedTargetDate valid inside current strip if user navigates weeks or toggles strip mode
  useEffect(() => {
    if (!dayStripCards.some((c) => c.dateISO === selectedTargetDate)) {
      const todayInStrip = dayStripCards.find((c) => c.isToday);
      setSelectedTargetDate(
        todayInStrip ? todayInStrip.dateISO : dayStripCards[0]?.dateISO || todayISO
      );
    }
  }, [dayStripCards, selectedTargetDate, todayISO]);

  const selectedDayCard = useMemo(
    () => dayStripCards.find((d) => d.dateISO === selectedTargetDate) || dayStripCards[0],
    [dayStripCards, selectedTargetDate]
  );

  // Mutations (synced atomically with Weekly Planner & Study Logs)
  const triggerRestAssignToast = (message: string) => {
    if (restToastTimerRef.current !== null) {
      window.clearTimeout(restToastTimerRef.current);
    }
    setRestAssignToast(message);
    restToastTimerRef.current = window.setTimeout(() => {
      setRestAssignToast(null);
      restToastTimerRef.current = null;
    }, 4500);
  };

  const applyAssignTests = (testIds: string[], targetDateISO: string) => {
    if (testIds.length === 0) return;
    const metas = testIds
      .map((id) => testLookup.get(id))
      .filter((m): m is QuestionBankTestMeta => Boolean(m));
    if (metas.length === 0) return;

    const beforeLoad = getDayLoadSummary(data, targetDateISO, {
      currentWeekDateSet,
      testLookup,
      archivedSet,
      todayISO,
    });
    const simulated = syncAssignTestsInAppData(data, metas, targetDateISO);
    const updatedLoad = getDayLoadSummary(simulated, targetDateISO, {
      currentWeekDateSet,
      testLookup,
      archivedSet,
      todayISO,
    });

    const targetIsRest = beforeLoad.isRest || beforeLoad.freeTimeMinutes === 0;
    const isHighDensity =
      updatedLoad.densityLevel === 'busy' ||
      updatedLoad.densityLevel === 'very_busy' ||
      updatedLoad.densityLevel === 'exceeded' ||
      updatedLoad.densityLevel === 'rest_load';

    if (targetIsRest || isHighDensity) {
      const remSuffix =
        updatedLoad.remainingFreeMinutes >= 0
          ? `Kalan: ${formatMinutesReadable(updatedLoad.remainingFreeMinutes)}`
          : `Aşım: ${Math.abs(updatedLoad.remainingFreeMinutes)} dk`;
      triggerRestAssignToast(
        `${formatTurkishShortDate(targetDateISO)} ${DAY_SHORT_LABELS[updatedLoad.dayKey]}: ${formatDensityPct(
          beforeLoad.utilizationPct
        )} ${beforeLoad.densityLabel} → ${formatDensityPct(updatedLoad.utilizationPct)} ${
          updatedLoad.densityLabel
        } (${remSuffix})`
      );
    }

    onUpdateData((prev) => syncAssignTestsInAppData(prev, metas, targetDateISO));
  };

  const requestAssignTests = (testIds: string[], _description: string) => {
    if (testIds.length === 0) return;
    // Mola (Hafif Gün) is non-blocking: assign immediately and show calm info toast
    applyAssignTests(testIds, selectedTargetDate);
  };

  const handleToggleSingleAssign = (test: QuestionBankTest) => {
    const entry = progressMap[test.id];
    if (entry?.s === 'assigned' && entry.at === selectedTargetDate) {
      // Unassign -> explicit 'unsolved' + remove linked PlannerTask (_deletedIds)
      onUpdateData((prev) => syncClearOrLegacyTestsInAppData(prev, [test.id], 'unsolved'));
      return;
    }
    requestAssignTests([test.id], `"${test.name}" testi`);
  };

  const handleSmartReschedule = (testId: string) => {
    const entry = progressMap[testId];
    const meta = testLookup.get(testId);
    const fromISO = entry?.at || todayISO;
    const best = findBestNextAvailableDate(
      data,
      fromISO,
      testLookup,
      archivedSet,
      testId,
      todayISO
    );
    onUpdateData((prev) =>
      syncRescheduleAssignedTestInAppData(prev, testId, best.dateISO, meta)
    );
    setCatalogNotice(
      `${meta ? `"${meta.test.name}" ` : ''}${best.formattedLabel} gününe kaydırıldı${
        best.isRest ? ' (Mola / Hafif Gün — normal günler yoğun)' : ''
      }.`
    );
  };

  const handleRevertSolvedToUnsolved = (test: QuestionBankTest) => {
    onUpdateData((prev) => syncClearOrLegacyTestsInAppData(prev, [test.id], 'unsolved'));
    setCatalogNotice(
      `"${test.name}" tekrar Çözülmedi durumuna alındı; bağlı çalışma kaydı temizlendi.`
    );
  };

  const handleAddWrongReviewForTest = (meta: QuestionBankTestMeta) => {
    const entry = progressMap[meta.test.id];
    let wasAdded = false;
    onUpdateData((prev) => {
      const res = addWrongReviewForTestInAppData(prev, meta, entry);
      wasAdded = res.added;
      return res.nextData;
    });
    if (wasAdded) {
      setCatalogNotice(
        `"${meta.test.name}" Yanlış Tekrar listesine eklendi (1. tekrar: +3 gün).`
      );
    }
  };

  const handleAssignNextTwoInUnit = (unitTests: QuestionBankTest[], unitName: string) => {
    const candidates = unitTests
      .filter((t) => getTestStatus(t.id) === 'unsolved')
      .slice(0, 2)
      .map((t) => t.id);
    if (candidates.length === 0) {
      setCatalogNotice(`"${unitName}" ünitesinde atanacak çözülmemiş test kalmadı.`);
      return;
    }
    setCatalogNotice(null);
    requestAssignTests(
      candidates,
      `"${unitName}" ünitesinden sıradaki ${candidates.length} test`
    );
  };

  // Quick Setup Mode actions (1-click solved_legacy, "Buraya kadar", unit mark, unit reset)
  // NEVER creates StudyLog or PlannerTask; cleans up any linked task/log if present.
  const handleQuickToggleLegacy = (testId: string) => {
    const current = progressMap[testId];
    const isLegacy = current?.s === 'solved_legacy';
    onUpdateData((prev) =>
      syncClearOrLegacyTestsInAppData(
        prev,
        [testId],
        isLegacy ? 'unsolved' : 'solved_legacy'
      )
    );
  };

  const handleMarkUpToHere = (unitTests: QuestionBankTest[], targetIdx: number) => {
    const slice = unitTests.slice(0, targetIdx + 1);
    const snapshot: Record<string, QuestionBankProgressEntry | undefined> = {};
    const idsToMark: string[] = [];

    for (const t of slice) {
      const cur = progressMap[t.id];
      if (cur?.s === 'solved' || cur?.s === 'solved_legacy') continue;
      snapshot[t.id] = cur;
      idsToMark.push(t.id);
    }

    if (idsToMark.length === 0) return;

    onUpdateData((prev) =>
      syncClearOrLegacyTestsInAppData(prev, idsToMark, 'solved_legacy')
    );
    triggerUndoToast(
      `${idsToMark.length} test "Önceden Çözüldü" olarak işaretlendi.`,
      snapshot
    );
  };

  const handleMarkUnitLegacy = (unitTests: QuestionBankTest[], unitName: string) => {
    const snapshot: Record<string, QuestionBankProgressEntry | undefined> = {};
    const idsToMark: string[] = [];

    for (const t of unitTests) {
      const cur = progressMap[t.id];
      if (cur?.s === 'solved' || cur?.s === 'solved_legacy') continue;
      snapshot[t.id] = cur;
      idsToMark.push(t.id);
    }

    if (idsToMark.length === 0) return;

    onUpdateData((prev) =>
      syncClearOrLegacyTestsInAppData(prev, idsToMark, 'solved_legacy')
    );
    triggerUndoToast(
      `"${unitName}" ünitesinde ${idsToMark.length} test önceden çözüldü yapıldı.`,
      snapshot
    );
  };

  const handleResetUnit = (unitTests: QuestionBankTest[], unitName: string) => {
    const snapshot: Record<string, QuestionBankProgressEntry | undefined> = {};
    const idsToReset: string[] = [];

    for (const t of unitTests) {
      const cur = progressMap[t.id];
      if (!cur || cur.s === 'unsolved') continue;
      snapshot[t.id] = cur;
      idsToReset.push(t.id);
    }

    if (idsToReset.length === 0) return;

    // CRITICAL: Never delete keys; always write explicit { s: 'unsolved', u: Date.now() }
    // and clean up linked PlannerTask / StudyLog into _deletedIds
    onUpdateData((prev) =>
      syncClearOrLegacyTestsInAppData(prev, idsToReset, 'unsolved')
    );
    triggerUndoToast(
      `"${unitName}" ünitesinde ${idsToReset.length} test sıfırlandı.`,
      snapshot
    );
  };

  const handleConfirmSolve = (testId: string, entry: QuestionBankProgressEntry) => {
    const meta = testLookup.get(testId);
    if (!meta) {
      onUpdateData((prev) => ({
        ...prev,
        questionBankProgress: {
          ...(prev.questionBankProgress || {}),
          [testId]: entry,
        },
      }));
      if (entry.s === 'solved') {
        onCelebrate?.('Test tamamlandı!', 'Çözümün kaydedildi.');
      }
      return;
    }
    onUpdateData((prev) => syncSolveTestInAppData(prev, meta, entry));
    if (entry.s === 'solved') {
      onCelebrate?.('Test çözüldü!', `${meta.book.lesson} · ${meta.test.name}`);
    }
  };

  // Book meta override / archive / delete
  const handleUpdateBookMeta = (
    bookId: string,
    patch: { grade?: 7 | 8; level?: QuestionBankLevel }
  ) => {
    const now = Date.now();
    onUpdateData((prev) => {
      const existing = prev.bookMetaOverrides?.[bookId];
      return {
        ...prev,
        bookMetaOverrides: {
          ...(prev.bookMetaOverrides || {}),
          [bookId]: {
            ...(existing || {}),
            ...patch,
            updatedAt: now,
          },
        },
      };
    });
  };

  const handleToggleArchiveBook = (bookId: string) => {
    onUpdateData((prev) => {
      const current = prev.archivedBookIds || [];
      const exists = current.includes(bookId);
      const next = exists
        ? current.filter((id) => id !== bookId)
        : [...current, bookId];
      return { ...prev, archivedBookIds: next };
    });
  };

  const handleDeleteBook = async (book: QuestionBankBook) => {
    setDeletingBookId(book.id);
    setCatalogError(null);
    try {
      const remaining = await deleteBookFromCatalog(book.id, rawBooks, isCloudMode);
      setRawBooks(remaining);
      setDeleteConfirmBookId(null);
      setCatalogNotice(
        book.source === 'static'
          ? `"${book.name}" yerel görünümden kaldırıldı. Statik catalog.json içinde bulunduğu için sayfayı yenilediğinizde tekrar görünebilir; kalıcı kaldırmak için Arşivle seçeneğini kullanabilir veya catalog.json dosyasından çıkarabilirsiniz.`
          : `"${book.name}" soru bankası kataloğundan silindi.`
      );
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Kitap silinemedi.');
    } finally {
      setDeletingBookId(null);
    }
  };

  // Student assigned tests list (dateless pooled tests are grouped under 'POOL', never under todayISO)
  const studentAssignedGroups = useMemo(() => {
    const items: Array<{
      book: QuestionBankBook;
      unitName: string;
      test: QuestionBankTest;
      entry: QuestionBankProgressEntry;
      dateISO: string;
    }> = [];

    for (const book of activeNonArchivedBooks) {
      for (const unit of book.units) {
        for (const test of unit.tests) {
          const entry = progressMap[test.id];
          if (!entry) continue;
          if (entry.s === 'assigned' || entry.s === 'in_progress' || entry.s === 'review_needed') {
            items.push({
              book,
              unitName: unit.name,
              test,
              entry,
              dateISO:
                entry.s === 'assigned' && !entry.at
                  ? 'POOL'
                  : entry.at || todayISO,
            });
          }
        }
      }
    }

    items.sort((a, b) => a.dateISO.localeCompare(b.dateISO));

    const grouped = new Map<string, typeof items>();
    for (const item of items) {
      const key =
        item.entry.s === 'review_needed'
          ? 'REVIEW'
          : item.entry.s === 'assigned' && !item.entry.at
            ? 'POOL'
            : item.dateISO;
      const list = grouped.get(key) || [];
      list.push(item);
      grouped.set(key, list);
    }

    return Array.from(grouped.entries()).sort(([a], [b]) => {
      if (a === 'REVIEW') return 1;
      if (b === 'REVIEW') return -1;
      if (a === 'POOL') return 1;
      if (b === 'POOL') return -1;
      return a.localeCompare(b);
    });
  }, [activeNonArchivedBooks, progressMap, todayISO]);

  // Cascading Book & Unit options based on current parent filters
  const availableBooksForFilter = useMemo(() => {
    return books
      .filter((book) => {
        const isArchived = archivedSet.has(book.id);
        if (isArchived && !showArchived) return false;
        if (lessonFilter !== 'ALL' && book.lesson !== lessonFilter) return false;
        if (gradeFilter !== 'ALL' && book.grade !== gradeFilter) return false;
        if (levelFilter !== 'ALL' && book.level !== levelFilter) return false;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
  }, [books, archivedSet, showArchived, lessonFilter, gradeFilter, levelFilter]);

  useEffect(() => {
    if (
      bookFilter !== 'ALL' &&
      !availableBooksForFilter.some((b) => b.id === bookFilter)
    ) {
      setBookFilter('ALL');
    }
  }, [bookFilter, availableBooksForFilter]);

  const availableUnits = useMemo(() => {
    const unitSet = new Set<string>();
    for (const book of availableBooksForFilter) {
      if (bookFilter !== 'ALL' && book.id !== bookFilter) continue;
      for (const unit of book.units) {
        const trimmed = unit.name.trim();
        if (trimmed) unitSet.add(trimmed);
      }
    }
    return Array.from(unitSet).sort((a, b) =>
      a.localeCompare(b, 'tr', { numeric: true })
    );
  }, [availableBooksForFilter, bookFilter]);

  useEffect(() => {
    if (unitFilter !== 'ALL' && !availableUnits.includes(unitFilter)) {
      setUnitFilter('ALL');
    }
  }, [unitFilter, availableUnits]);

  // Filtered Book -> Unit -> Test tree
  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    const effectiveOnlyUnsolved = isCoach && quickSetupMode ? false : onlyUnsolved;

    return books
      .filter((book) => {
        const isArchived = archivedSet.has(book.id);
        if (isArchived && !showArchived) return false;
        if (lessonFilter !== 'ALL' && book.lesson !== lessonFilter) return false;
        if (gradeFilter !== 'ALL' && book.grade !== gradeFilter) return false;
        if (levelFilter !== 'ALL' && book.level !== levelFilter) return false;
        if (bookFilter !== 'ALL' && book.id !== bookFilter) return false;
        return true;
      })
      .map((book) => {
        const bookMatchesSearch =
          !q ||
          book.name.toLocaleLowerCase('tr-TR').includes(q) ||
          book.lesson.toLocaleLowerCase('tr-TR').includes(q) ||
          book.id.toLocaleLowerCase('tr-TR').includes(q);

        const filteredUnits = book.units
          .filter((unit) => unitFilter === 'ALL' || unit.name.trim() === unitFilter)
          .map((unit) => {
            const unitMatchesSearch =
              bookMatchesSearch || unit.name.toLocaleLowerCase('tr-TR').includes(q);

            const filteredTests = unit.tests.filter((test) => {
              const status = getTestStatus(test.id);
              if (effectiveOnlyUnsolved && isCompletedStatus(status)) {
                return false;
              }
              if (statusFilter !== 'ALL' && status !== statusFilter) {
                return false;
              }
              if (!unitMatchesSearch) {
                const testHit =
                  test.name.toLocaleLowerCase('tr-TR').includes(q) ||
                  test.id.toLocaleLowerCase('tr-TR').includes(q);
                if (!testHit) return false;
              }
              return true;
            });

            return {
              unit,
              visibleTests: filteredTests,
            };
          })
          .filter((u) => u.visibleTests.length > 0);

        return {
          book,
          isArchived: archivedSet.has(book.id),
          filteredUnits,
        };
      })
      .filter((item) => item.filteredUnits.length > 0);
  }, [
    books,
    archivedSet,
    showArchived,
    lessonFilter,
    gradeFilter,
    levelFilter,
    bookFilter,
    unitFilter,
    statusFilter,
    onlyUnsolved,
    searchQuery,
    progressMap,
    isCoach,
    quickSetupMode,
  ]);

  // Auto-expand matching books & units when a specific Unit/Topic or Book is selected
  useEffect(() => {
    if (unitFilter === 'ALL' && bookFilter === 'ALL') return;
    if (filteredBooks.length === 0) return;
    setExpandedBooks((prev) => {
      const next = { ...prev };
      for (const item of filteredBooks) {
        next[item.book.id] = true;
      }
      return next;
    });
    if (unitFilter !== 'ALL') {
      setExpandedUnits((prev) => {
        const next = { ...prev };
        for (const item of filteredBooks) {
          for (const u of item.filteredUnits) {
            next[`${item.book.id}::${u.unit.name}`] = true;
          }
        }
        return next;
      });
    }
  }, [unitFilter, bookFilter, filteredBooks]);

  const toggleBookExpand = (bookId: string) => {
    setExpandedBooks((prev) => ({ ...prev, [bookId]: !prev[bookId] }));
  };

  const toggleUnitExpand = (unitKey: string) => {
    setExpandedUnits((prev) => ({ ...prev, [unitKey]: prev[unitKey] === false ? true : false }));
  };

  const renderStatusBadge = (
    status: QuestionBankTestStatus,
    entry?: QuestionBankProgressEntry
  ) => {
    if (status === 'solved_legacy') {
      return (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap"
          style={{
            backgroundColor: 'var(--bg-surface-muted)',
            color: 'var(--text-secondary)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Check className="w-3 h-3 shrink-0" />
          <span>Çözüldü (Eski)</span>
        </span>
      );
    }

    if (status === 'solved') {
      const hasScore =
        typeof entry?.c === 'number' || typeof entry?.w === 'number';
      return (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap"
          style={{
            backgroundColor: 'var(--success-soft)',
            color: 'var(--success)',
            borderColor: 'var(--success)',
          }}
        >
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>
            Çözüldü
            {hasScore ? ` · ${entry?.c ?? 0}D/${entry?.w ?? 0}Y` : ''}
            {entry?.dur ? ` · ${formatTRNumber(entry.dur, entry.dur % 1 === 0 ? 0 : 1)} dk` : ''}
          </span>
        </span>
      );
    }

    if (status === 'review_needed') {
      return (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap"
          style={{
            backgroundColor: 'var(--warning-soft)',
            color: 'var(--warning)',
            borderColor: 'var(--warning)',
          }}
        >
          <RotateCcw className="w-3 h-3 shrink-0" />
          <span>Tekrar Gerekli</span>
        </span>
      );
    }

    if (status === 'assigned') {
      if (!entry?.at) {
        return (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap"
            style={{
              backgroundColor: 'var(--info-soft)',
              color: 'var(--info)',
              borderColor: 'var(--info)',
            }}
            title="Görev havuzunda (tarihsiz)"
          >
            <Inbox className="w-3 h-3 shrink-0" />
            <span>Havuzda (Tarihsiz)</span>
          </span>
        );
      }
      const assignedLabel = `${formatTurkishShortDate(entry.at)} ${DAY_SHORT_LABELS[getDayOfWeekKey(entry.at)]}`;
      return (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap"
          style={{
            backgroundColor: 'var(--info-soft)',
            color: 'var(--info)',
            borderColor: 'var(--info)',
          }}
          title={`${assignedLabel} gününe atanmış`}
        >
          <CalendarCheck2 className="w-3 h-3 shrink-0" />
          <span>Atandı · {assignedLabel}</span>
        </span>
      );
    }

    if (status === 'in_progress') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-accent-soft text-accent border border-accent/30 whitespace-nowrap">
          <Clock className="w-3 h-3 shrink-0" />
          <span>Çözülüyor</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-surface-muted text-muted whitespace-nowrap">
        Çözülmedi
      </span>
    );
  };

  const renderCapacityStyles = (
    capacityLevel: DayCapacityLevel,
    isRest: boolean,
    selected: boolean
  ) => {
    const ring = selected ? 'ring-2 ring-accent border-accent shadow-xs' : '';
    const borderStyle = isRest ? 'border-dashed' : '';
    if (capacityLevel === 'yogun') {
      return `border-rose-500/55 bg-rose-500/10 ${borderStyle} ${ring}`;
    }
    if (capacityLevel === 'dengeli') {
      return `border-amber-500/55 bg-amber-500/10 ${borderStyle} ${ring}`;
    }
    return `border-emerald-500/45 bg-emerald-500/8 ${borderStyle} ${ring}`;
  };

  const renderCapacityLabel = (
    capacityLevel: DayCapacityLevel,
    capacityLabel: 'Rahat' | 'Dengeli' | 'Yoğun'
  ) => {
    if (capacityLevel === 'yogun') {
      return (
        <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
          {capacityLabel}
        </span>
      );
    }
    if (capacityLevel === 'dengeli') {
      return (
        <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
          {capacityLabel}
        </span>
      );
    }
    return (
      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
        {capacityLabel}
      </span>
    );
  };

  const renderCatalogTree = () => {
    if (filteredBooks.length === 0) {
      return (
        <div className="rounded-2xl bg-surface border border-subtle p-8 text-center space-y-2">
          <Filter className="w-7 h-7 mx-auto text-muted" />
          <div className="font-semibold text-primary">
            Seçili filtrelere uyan test bulunamadı
          </div>
          <p className="text-sm text-secondary max-w-md mx-auto">
            {onlyUnsolved && !quickSetupMode
              ? 'Tüm testler çözülmüş olabilir. "Yalnızca Çözülmemiş" filtresini kapatarak tamamlanan testleri de görebilirsin.'
              : 'Arama metnini veya filtreleri temizleyerek tüm soru bankalarını görüntüleyebilirsin.'}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
            {onlyUnsolved && !quickSetupMode && (
              <button
                type="button"
                onClick={() => setOnlyUnsolved(false)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-accent-soft text-accent text-sm font-semibold hover:opacity-90"
              >
                Çözülenleri de Göster
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setLessonFilter('ALL');
                setGradeFilter('ALL');
                setBookFilter('ALL');
                setUnitFilter('ALL');
                setLevelFilter('ALL');
                setStatusFilter('ALL');
                setOnlyUnsolved(false);
              }}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-subtle bg-surface text-sm font-medium text-secondary hover:text-primary"
            >
              Filtreleri Temizle
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {filteredBooks.map(({ book, isArchived, filteredUnits }) => {
          const badge = getSubjectIdentity(book.lesson);
          const SubjIcon = badge.icon;
          const expanded = Boolean(expandedBooks[book.id]);

          // When a specific Unit/Topic filter is active, show stats scoped to the matched unit(s)
          const statsUnits =
            unitFilter !== 'ALL' ? filteredUnits.map((fu) => fu.unit) : book.units;
          let bookTotalTests = 0;
          let bookCompletedTests = 0;
          let bookRemainingQuestions = 0;
          for (const u of statsUnits) {
            for (const t of u.tests) {
              bookTotalTests++;
              const st = getTestStatus(t.id);
              if (isCompletedStatus(st)) {
                bookCompletedTests++;
              } else {
                bookRemainingQuestions += t.questionCount;
              }
            }
          }
          const bookPct =
            bookTotalTests > 0
              ? Math.round((bookCompletedTests / bookTotalTests) * 100)
              : 0;

          const isEditingMeta = isCoach && editingBookId === book.id;
          const isConfirmingDelete = isCoach && deleteConfirmBookId === book.id;

          return (
            <section
              key={book.id}
              className="rounded-2xl bg-surface border border-subtle overflow-hidden shadow-xs"
              style={{ borderLeftWidth: '4px', borderLeftColor: badge.accent }}
            >
              {/* Book Header */}
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleBookExpand(book.id)}
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1 group"
                  >
                    <span className="mt-0.5 text-muted group-hover:text-primary shrink-0">
                      {expanded ? (
                        <ChevronDown className="w-5 h-5" />
                      ) : (
                        <ChevronRight className="w-5 h-5" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border"
                          style={{
                            backgroundColor: badge.bg,
                            color: badge.text,
                            borderColor: badge.border,
                          }}
                        >
                          <SubjIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{book.lesson}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-surface-muted text-secondary">
                          {book.grade}. Sınıf
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-surface-muted text-secondary">
                          {book.level}
                        </span>
                        {isArchived && (
                          <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300">
                            Arşivlendi
                          </span>
                        )}
                      </div>
                      <h3 className="font-display font-bold text-base sm:text-lg text-primary leading-snug break-words">
                        {book.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-secondary font-mono tabular-nums">
                        <span>
                          {unitFilter !== 'ALL' ? 'Ünite: ' : ''}
                          {bookCompletedTests}/{bookTotalTests} test · Kalan{' '}
                          <strong className="text-primary">{bookRemainingQuestions}</strong> soru
                        </span>
                        <span className="font-bold" style={{ color: badge.accent }}>
                          %{bookPct}
                        </span>
                      </div>
                      {(() => {
                        const timeMetrics = bookTimeMetricsMap.get(book.id);
                        if (!timeMetrics || timeMetrics.timedTests <= 0) return null;
                        return (
                          <div className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 px-2 py-0.5 rounded-md bg-surface-muted/80 border border-subtle text-[11px] font-mono tabular-nums text-secondary">
                            <Clock className="w-3 h-3 text-accent shrink-0" />
                            <span>
                              Top: {formatMinutesReadable(timeMetrics.totalDurationMinutes)}
                            </span>
                            {timeMetrics.avgMinPerQuestion !== null && (
                              <span>
                                · {formatTRNumber(timeMetrics.avgMinPerQuestion, 2)} dk/soru
                              </span>
                            )}
                            {timeMetrics.avgMinutesPerTest !== null && (
                              <span>
                                · Ort: {formatTRNumber(timeMetrics.avgMinutesPerTest, 1)} dk/test
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </button>

                  {/* Coach-only book actions */}
                  {isCoach && (
                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-start">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingBookId(isEditingMeta ? null : book.id)
                        }
                        title="Sınıf ve Seviye Düzenle"
                        className={`min-w-[40px] min-h-[40px] px-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                          isEditingMeta
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-subtle bg-surface text-secondary hover:bg-surface-hover hover:text-primary'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden md:inline">Düzenle</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleArchiveBook(book.id)}
                        title={isArchived ? 'Arşivden Çıkar' : 'Kitabı Arşivle'}
                        className="min-w-[40px] min-h-[40px] px-2.5 rounded-lg border border-subtle bg-surface text-secondary hover:bg-surface-hover hover:text-primary text-xs font-medium inline-flex items-center justify-center gap-1.5"
                      >
                        {isArchived ? (
                          <ArchiveRestore className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Archive className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="hidden md:inline">
                          {isArchived ? 'Çıkar' : 'Arşivle'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteConfirmBookId(isConfirmingDelete ? null : book.id)
                        }
                        title="Kitabı Sil"
                        className="min-w-[40px] min-h-[40px] px-2.5 rounded-lg border border-subtle bg-surface text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-medium inline-flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Prominent Subject-Tinted Progress Bar */}
                <div className="h-2.5 w-full rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${bookPct}%`, backgroundColor: badge.accent }}
                  />
                </div>

                {/* Inline Book Metadata Edit (Coach only) */}
                {isEditingMeta && (
                  <div className="rounded-xl bg-surface-muted/70 border border-subtle p-3.5 flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-secondary">Sınıf:</span>
                      {([7, 8] as const).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => handleUpdateBookMeta(book.id, { grade: g })}
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                            book.grade === g
                              ? 'bg-accent text-[var(--accent-fg)] border-accent'
                              : 'bg-surface border-subtle text-secondary hover:text-primary'
                          }`}
                        >
                          {g}. Sınıf
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-secondary">Seviye:</span>
                      {LEVELS.map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => handleUpdateBookMeta(book.id, { level: lvl })}
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                            book.level === lvl
                              ? 'bg-accent text-[var(--accent-fg)] border-accent'
                              : 'bg-surface border-subtle text-secondary hover:text-primary'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingBookId(null)}
                      className="ml-auto min-h-[36px] px-3 rounded-lg text-xs font-medium text-muted hover:text-primary"
                    >
                      Tamam
                    </button>
                  </div>
                )}

                {/* Double-confirmation delete banner (Coach only) */}
                {isConfirmingDelete && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm">
                    <div className="text-rose-700 dark:text-rose-300">
                      <strong>&ldquo;{book.name}&rdquo;</strong> kitabını katalogdan silmek
                      istediğinizden emin misiniz?
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmBookId(null)}
                        className="min-h-[38px] px-3 rounded-lg border border-subtle bg-surface text-xs font-medium text-secondary"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="button"
                        disabled={deletingBookId === book.id}
                        onClick={() => handleDeleteBook(book)}
                        className="min-h-[38px] px-3.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        {deletingBookId === book.id && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Evet, Kalıcı Sil</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Units & Tests */}
              {expanded && (
                <div className="border-t border-subtle divide-y divide-subtle">
                  {filteredUnits.map(({ unit, visibleTests }) => {
                    const unitKey = `${book.id}::${unit.name}`;
                    const unitOpen = expandedUnits[unitKey] !== false;

                    let unitDone = 0;
                    let unitRemQ = 0;
                    let unitUnsolvedCount = 0;
                    for (const t of unit.tests) {
                      const st = getTestStatus(t.id);
                      if (isCompletedStatus(st)) {
                        unitDone++;
                      } else {
                        unitRemQ += t.questionCount;
                        if (st === 'unsolved') unitUnsolvedCount++;
                      }
                    }
                    const unitPct =
                      unit.tests.length > 0
                        ? Math.round((unitDone / unit.tests.length) * 100)
                        : 0;

                    return (
                      <div key={unitKey} className="bg-surface-muted/25">
                        {/* Unit Header */}
                        <div className="px-4 sm:px-5 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                          <button
                            type="button"
                            onClick={() => toggleUnitExpand(unitKey)}
                            className="flex items-start gap-2 text-left min-w-0 flex-1"
                          >
                            <span className="mt-0.5 text-muted shrink-0">
                              {unitOpen ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-sm sm:text-base text-primary break-words">
                                {unit.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                                <span className="text-xs text-secondary font-mono tabular-nums">
                                  {unitDone}/{unit.tests.length} test · Kalan {unitRemQ} soru
                                </span>
                                <div className="w-24 h-1.5 rounded-full bg-surface-muted overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-accent"
                                    style={{ width: `${unitPct}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                          </button>

                          {/* Coach Unit Shortcuts */}
                          {isCoach && !quickSetupMode && (
                            <button
                              type="button"
                              disabled={unitUnsolvedCount === 0}
                              onClick={() =>
                                handleAssignNextTwoInUnit(unit.tests, unit.name)
                              }
                              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-subtle bg-surface text-xs font-semibold text-accent hover:bg-accent-soft disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 self-start md:self-center"
                            >
                              <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Sıradaki 2 testi seçili güne ata</span>
                            </button>
                          )}

                          {isCoach && quickSetupMode && (
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  handleMarkUnitLegacy(unit.tests, unit.name)
                                }
                                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Üniteyi Önceden Çözüldü Yap</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleResetUnit(unit.tests, unit.name)}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-subtle bg-surface text-secondary hover:text-primary text-xs font-medium inline-flex items-center gap-1.5"
                              >
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                <span>Üniteyi Sıfırla</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Test List */}
                        {unitOpen && (
                          <div className="px-3 sm:px-5 pb-3.5 space-y-2">
                            {visibleTests.map((test) => {
                              const entry = progressMap[test.id];
                              const status = entry?.s || 'unsolved';
                              const originalIndex = unit.tests.findIndex(
                                (t) => t.id === test.id
                              );
                              const isAssignedToSelected =
                                status === 'assigned' &&
                                entry?.at === selectedTargetDate;

                              // QUICK SETUP MODE ROW (Coach only): large 1-click toggle + "Buraya kadar"
                              if (isCoach && quickSetupMode) {
                                const isLegacy = status === 'solved_legacy';
                                const isNewSolved = status === 'solved';
                                return (
                                  <div
                                    key={test.id}
                                    className={`rounded-xl border px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors ${
                                      isLegacy
                                        ? 'border-amber-500/45 bg-amber-500/8'
                                        : 'border-subtle bg-surface'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleQuickToggleLegacy(test.id)}
                                      className="min-h-[40px] flex items-center gap-3 text-left flex-1 min-w-0"
                                    >
                                      <span
                                        className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                          isLegacy
                                            ? 'bg-amber-600 border-amber-600 text-white'
                                            : isNewSolved
                                            ? 'bg-emerald-600 border-emerald-600 text-white'
                                            : 'border-strong bg-canvas'
                                        }`}
                                      >
                                        {(isLegacy || isNewSolved) && (
                                          <Check className="w-4 h-4" />
                                        )}
                                      </span>
                                      <div className="min-w-0 flex-1">
                                        <div
                                          className={`text-sm font-medium break-words ${
                                            isLegacy
                                              ? 'line-through text-muted'
                                              : 'text-primary'
                                          }`}
                                        >
                                          {test.name}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                                          <span className="text-xs font-mono text-muted">
                                            {test.questionCount} soru
                                          </span>
                                          {renderStatusBadge(status, entry)}
                                        </div>
                                      </div>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleMarkUpToHere(unit.tests, originalIndex)
                                      }
                                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-subtle bg-surface-muted/70 hover:bg-surface-hover text-xs font-semibold text-secondary hover:text-primary whitespace-nowrap shrink-0 self-end sm:self-center"
                                    >
                                      Buraya kadar
                                    </button>
                                  </div>
                                );
                              }

                              // NORMAL MODE ROW (Coach & Student)
                              return (
                                <div
                                  key={test.id}
                                  className="rounded-xl border border-subtle bg-surface px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                                >
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="text-sm font-medium text-primary break-words">
                                      {test.name}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-xs font-mono text-muted">
                                        {test.questionCount} soru
                                      </span>
                                      {renderStatusBadge(status, entry)}
                                      {entry?.note && status !== 'solved_legacy' && (
                                        <span className="text-xs text-muted truncate max-w-[220px]">
                                          Not: {entry.note}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                                    {/* Coach Normal Mode: 1-click Assign to selected target day */}
                                    {isCoach && !isCompletedStatus(status) && (
                                      <button
                                        type="button"
                                        onClick={() => handleToggleSingleAssign(test)}
                                        title={
                                          status === 'assigned' && !entry?.at
                                            ? `Havuzda (Tarihsiz) — seçili güne (${formatTurkishShortDate(selectedTargetDate)}) taşı`
                                            : status === 'assigned' && entry?.at && !isAssignedToSelected
                                              ? `${formatTurkishShortDate(entry.at)} ${DAY_SHORT_LABELS[getDayOfWeekKey(entry.at)]} gününe atanmış — seçili güne (${formatTurkishShortDate(selectedTargetDate)}) taşı`
                                              : isAssignedToSelected
                                                ? 'Atamayı kaldır'
                                                : `${formatTurkishShortDate(selectedTargetDate)} gününe ata`
                                        }
                                        className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                                          isAssignedToSelected
                                            ? 'bg-accent text-[var(--accent-fg)] border-accent'
                                            : 'bg-accent-soft text-accent border-accent/30 hover:opacity-90'
                                        }`}
                                      >
                                        <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" />
                                        <span>
                                          {isAssignedToSelected
                                            ? 'Atandı ✓'
                                            : status === 'assigned'
                                            ? 'Bu Güne Taşı'
                                            : 'Ata'}
                                        </span>
                                      </button>
                                    )}

                                    {/* Coach Normal Mode: Smart Reschedule ("Ertesi Boş Güne Kaydır") for assigned tests */}
                                    {isCoach && status === 'assigned' && (
                                      <button
                                        type="button"
                                        onClick={() => handleSmartReschedule(test.id)}
                                        title="Önce mola dışı en uygun ertesi güne, tüm normal günler yoğunsa hafif/mola gününe kaydır"
                                        className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-subtle bg-surface text-secondary hover:text-primary hover:bg-surface-hover transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                                      >
                                        <ArrowRight className="w-3.5 h-3.5 text-accent shrink-0" />
                                        <span>Ertesi Boş Güne Kaydır</span>
                                      </button>
                                    )}

                                    {/* Both Student & Coach: 1-click Wrong Review when solved with wrong > 0 OR review_needed */}
                                    {((status === 'solved' && (entry?.w || 0) > 0) ||
                                      status === 'review_needed') &&
                                      (openWrongReviewTestIds.has(test.id) ? (
                                        <span
                                          className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 whitespace-nowrap"
                                          style={{
                                            backgroundColor: 'var(--info-soft)',
                                            color: 'var(--info)',
                                            borderColor: 'var(--info)',
                                          }}
                                        >
                                          <Check className="w-3.5 h-3.5 shrink-0" />
                                          <span>Tekrar Listesinde</span>
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleAddWrongReviewForTest({
                                              book,
                                              unitName: unit.name,
                                              test,
                                            })
                                          }
                                          className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-500/45 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:opacity-90 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                                        >
                                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                          <span>Yanlış Tekrar&apos;a Ekle</span>
                                        </button>
                                      ))}

                                    {/* Coach Normal Mode: Revert solved/review_needed test back to unsolved (clears linked StudyLog) */}
                                    {isCoach &&
                                      (status === 'solved' || status === 'review_needed') && (
                                        <button
                                          type="button"
                                          onClick={() => handleRevertSolvedToUnsolved(test)}
                                          title="Çözüldü durumunu geri al ve bağlı çalışma kaydını kaldır"
                                          className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium border border-subtle bg-surface text-muted hover:text-primary hover:bg-surface-hover transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                                        >
                                          <Undo2 className="w-3.5 h-3.5 shrink-0" />
                                          <span>Geri Al</span>
                                        </button>
                                      )}

                                    {/* Both Student & Coach: Solve / Mark Solved */}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSolveTarget({
                                          book,
                                          unitName: unit.name,
                                          test,
                                        })
                                      }
                                      className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                                        isCompletedStatus(status)
                                          ? 'border-subtle bg-surface-muted/60 text-secondary hover:text-primary'
                                          : 'border-subtle bg-surface text-primary hover:bg-surface-hover'
                                      }`}
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                      <span>
                                        {isCompletedStatus(status)
                                          ? 'Sonucu Düzenle'
                                          : 'Çözüldü İşaretle'}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-5 min-w-0">
      {/* Page Header */}
      <div className="space-y-3.5 min-w-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BookMarked className="w-6 h-6 text-accent shrink-0" />
            <h1 className="font-display font-bold text-2xl sm:text-3xl text-primary tracking-tight">
              Soru Bankaları
            </h1>
          </div>
          <p className="text-sm text-secondary mt-1">
            {isCoach
              ? 'Kitap kataloğunu yönetin, önceden çözülmüş testleri hızla işaretleyin ve günlük yoğunluğa göre tek tıkla ödev atayın.'
              : 'Sana atanan testleri takip et ve tamamladığında tek tıkla çözüldü olarak işaretle.'}
          </p>
        </div>

        {/* Header Actions */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {isCoach ? (
            <>
              <button
                type="button"
                onClick={() => setAiPlannerOpen(true)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-accent-soft text-accent border border-accent/40 text-xs sm:text-sm font-semibold hover:opacity-95 inline-flex items-center gap-2"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>YZ Ödev Öner</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setQuickSetupMode((v) => !v);
                  setRestAssignToast(null);
                }}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-colors inline-flex items-center gap-2 ${
                  quickSetupMode
                    ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                    : 'bg-surface border-subtle text-primary hover:bg-surface-hover'
                }`}
              >
                <Wand2 className="w-4 h-4 shrink-0" />
                <span>
                  {quickSetupMode
                    ? 'Hızlı Kurulum Açık (Bitir)'
                    : 'Hızlı Kurulum: Önceden Çözüldü İşaretle'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-accent text-[var(--accent-fg)] text-xs sm:text-sm font-semibold hover:opacity-95 inline-flex items-center gap-2"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>+ JSON Kitap Ekle / Değiştir</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  triggerJsonDownload(
                    'ornek-soru-bankasi-katalogu.json',
                    getSampleCatalogTemplateJson()
                  )
                }
                title="Örnek Katalog Şablonu İndir"
                className="min-h-[42px] px-3 py-2 rounded-xl border border-subtle bg-surface text-xs sm:text-sm font-medium text-secondary hover:text-primary hover:bg-surface-hover inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Örnek Şablon</span>
              </button>
            </>
          ) : (
            <div
              className="inline-flex flex-wrap items-center max-w-full p-1 rounded-xl bg-surface-muted border border-subtle"
              role="tablist"
              aria-label="Öğrenci soru bankası görünümü"
            >
              <button
                type="button"
                role="tab"
                aria-selected={studentTab === 'assigned'}
                onClick={() => setStudentTab('assigned')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 ${
                  studentTab === 'assigned'
                    ? 'bg-surface text-primary shadow-xs'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                <ListChecks className="w-4 h-4 shrink-0" />
                <span>Bana Atananlar</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={studentTab === 'catalog'}
                onClick={() => setStudentTab('catalog')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 ${
                  studentTab === 'catalog'
                    ? 'bg-surface text-primary shadow-xs'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                <Layers className="w-4 h-4 shrink-0" />
                <span>Tüm Kitaplar</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Permission / Status Notices */}
      {firestorePermDenied && (
        <div
          className="rounded-xl border p-3.5 text-xs sm:text-sm flex items-start gap-2.5"
          style={{
            backgroundColor: 'var(--warning-soft)',
            borderColor: 'var(--warning)',
            color: 'var(--warning)',
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>Bulut katalog izni henüz tanımlı değil:</strong> Firestore&apos;da{' '}
            <code className="font-mono">soruBankalari</code> koleksiyonu için okuma/yazma kuralı
            bulunamadı. Statik katalog (<code className="font-mono">catalog.json</code>) ve yerel
            önbellek kullanılmaya devam eder.
          </div>
        </div>
      )}

      {catalogError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs sm:text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <span>{catalogError}</span>
          <button
            type="button"
            onClick={() => setCatalogError(null)}
            className="text-xs underline shrink-0"
          >
            Kapat
          </button>
        </div>
      )}

      {catalogNotice && (
        <div
          className="rounded-xl border p-3.5 text-xs sm:text-sm flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--info-soft)',
            borderColor: 'var(--info)',
            color: 'var(--info)',
          }}
        >
          <span>{catalogNotice}</span>
          <button
            type="button"
            onClick={() => setCatalogNotice(null)}
            className="text-xs underline shrink-0"
          >
            Kapat
          </button>
        </div>
      )}

      {/* Loading State */}
      {catalogLoading ? (
        <div className="rounded-2xl bg-surface border border-subtle p-10 text-center space-y-2.5">
          <Loader2 className="w-7 h-7 mx-auto text-accent animate-spin" />
          <div className="text-sm font-medium text-secondary">
            Soru bankası kataloğu yükleniyor...
          </div>
        </div>
      ) : books.length === 0 ? (
        /* Empty Catalog State */
        <div className="rounded-2xl bg-surface border border-subtle p-8 sm:p-10 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
            <FolderOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-lg mx-auto">
            <h2 className="font-display font-bold text-xl text-primary">
              Henüz Soru Bankası Kataloğu Eklenmemiş
            </h2>
            <p className="text-sm text-secondary leading-relaxed">
              {isCoach
                ? 'Eldeki soru bankalarını Excel-JSON veya katalog JSON dosyası olarak yükleyip birkaç saniyede ünite ve test ağacını oluşturabilirsiniz.'
                : 'Soru bankası listesi henüz yüklenmemiş. Ebeveyn / Koç modundan kitap kataloğu JSON dosyası eklendiğinde tüm testler burada görünecektir.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() =>
                triggerJsonDownload(
                  'ornek-soru-bankasi-katalogu.json',
                  getSampleCatalogTemplateJson()
                )
              }
              className="min-h-[42px] px-4 py-2 rounded-xl border border-subtle bg-surface text-sm font-semibold text-primary hover:bg-surface-hover inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-accent shrink-0" />
              <span>Örnek Şablon İndir</span>
            </button>
            {isCoach && (
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-accent text-[var(--accent-fg)] text-sm font-semibold hover:opacity-95 inline-flex items-center gap-2"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>+ JSON Kitap Ekle / Değiştir</span>
              </button>
            )}
            <button
              type="button"
              onClick={refreshCatalog}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-subtle bg-surface text-sm font-medium text-secondary hover:text-primary inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4 shrink-0" />
              <span>Yenile</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Compact Single-Row Summary Strip */}
          <div className="rounded-2xl bg-surface border border-subtle px-4 py-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm">
              <div className="flex items-baseline gap-1.5">
                <span className="text-muted">Kitap / Test:</span>
                <strong className="font-mono tabular-nums text-primary font-bold">
                  {activeNonArchivedBooks.length}
                </strong>
                <span className="text-muted">kitap ·</span>
                <strong className="font-mono tabular-nums text-primary font-bold">
                  {kpiStats.totalTests}
                </strong>
                <span className="text-muted">test</span>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="text-muted">Çözülen:</span>
                <strong
                  className="font-mono tabular-nums font-bold"
                  style={{ color: 'var(--success)' }}
                >
                  {kpiStats.solvedTotal}
                </strong>
                <span className="text-xs text-muted font-mono tabular-nums">
                  ({kpiStats.totalTests > 0
                    ? `%${Math.round((kpiStats.solvedTotal / kpiStats.totalTests) * 100)}`
                    : '%0'})
                </span>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="text-muted">Kalan:</span>
                <strong className="font-mono tabular-nums text-primary font-bold">
                  {kpiStats.remainingTests}
                </strong>
                <span className="text-muted">test ·</span>
                <strong className="font-mono tabular-nums text-primary font-bold">
                  {kpiStats.remainingQuestions}
                </strong>
                <span className="text-muted">soru</span>
              </div>
            </div>

            <div
              className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-accent-soft text-accent text-xs sm:text-sm font-semibold font-mono tabular-nums shrink-0"
              title="Bugün tamamlanan gerçek soru bankası testleri (Önceden Çözüldü toplu işaretlemeleri hariç)"
            >
              <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                Bugün: {kpiStats.completedTodayTests} test ({kpiStats.completedTodayQuestions} soru)
              </span>
              {kpiStats.assignedTodayTests > 0 && (
                <span className="text-[11px] opacity-85 font-sans font-medium">
                  · {kpiStats.assignedTodayTests} bekliyor
                </span>
              )}
            </div>
          </div>

          {/* COACH: Quick Setup Calm Amber Banner */}
          {isCoach && quickSetupMode && (
            <div
              className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--warning-soft)',
                borderColor: 'var(--warning)',
                color: 'var(--warning)',
              }}
            >
              <div className="flex items-start gap-2.5 text-sm">
                <Sparkles className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    Hızlı Kurulum: Önceden Çözüldü Modu Aktif
                  </div>
                  <p className="text-xs sm:text-sm opacity-90 mt-0.5">
                    Eldeki kitaba göre önceden çözülmüş testleri tek tıkla işaretleyin. Bu
                    kayıtlar haftalık süre/hız istatistiğine karışmaz.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickSetupMode(false)}
                className="min-h-[40px] px-4 py-1.5 rounded-lg bg-surface text-primary border border-subtle text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
              >
                Normal Moda Dön
              </button>
            </div>
          )}

          {/* COACH NORMAL MODE: Hedef Gün Seçici & Yoğunluk Çubuğu (normal flow on mobile/tablet, compact sticky on lg+) */}
          {isCoach && !quickSetupMode && (
            <div
              id="qb-target-day-picker"
              ref={dayPickerRef}
              className="relative lg:sticky lg:top-[68px] lg:z-10 scroll-mt-20 rounded-2xl bg-surface/95 backdrop-blur border border-subtle shadow-sm p-3 sm:p-3.5 space-y-2.5"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <CalendarDays className="w-4 h-4 text-accent shrink-0" />
                  <span className="text-sm font-semibold text-primary truncate">
                    Hedef Gün Seçici &amp; Günlük Yoğunluk
                  </span>
                  {selectedDayCard && (
                    <span className="hidden xl:inline text-xs text-muted font-mono tabular-nums">
                      Seçili: {selectedDayCard.dayKey} ({formatTurkishShortDate(selectedDayCard.dateISO)})
                      {' · '}Hedef ~{dailyTargetMinutes} dk/gün
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Multi-week Navigation Controls */}
                  <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-surface-muted border border-subtle">
                    <button
                      type="button"
                      onClick={() => setDayStripWeekOffset((v) => v - 1)}
                      aria-label="Önceki hafta"
                      title="Önceki hafta"
                      className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-md text-secondary hover:text-primary hover:bg-surface transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="px-2 text-xs font-mono tabular-nums font-semibold text-primary whitespace-nowrap">
                      {dayStripRangeLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDayStripWeekOffset((v) => v + 1)}
                      aria-label="Sonraki hafta"
                      title="Sonraki hafta"
                      className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-md text-secondary hover:text-primary hover:bg-surface transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    {dayStripWeekOffset !== 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDayStripWeekOffset(0);
                          setSelectedTargetDate(todayISO);
                        }}
                        className="min-h-[34px] px-2 rounded-md text-xs font-semibold bg-accent-soft text-accent hover:opacity-90 whitespace-nowrap"
                      >
                        Bu Hafta
                      </button>
                    )}
                  </div>

                  {/* Range Mode Toggle */}
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-muted border border-subtle">
                    <button
                      type="button"
                      onClick={() => setDayRangeMode('rolling7')}
                      className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        dayRangeMode === 'rolling7'
                          ? 'bg-surface text-primary shadow-xs'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      Bugün + 6 Gün
                    </button>
                    <button
                      type="button"
                      onClick={() => setDayRangeMode('currentWeek')}
                      className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        dayRangeMode === 'currentWeek'
                          ? 'bg-surface text-primary shadow-xs'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      Hafta (Pzt–Paz)
                    </button>
                  </div>
                </div>
              </div>

              <div className="text-[11px] font-mono text-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Rahat ≤%{densityPercentThresholds.relaxedMaxPct} · Dengeli ≤%
                  {densityPercentThresholds.balancedMaxPct} · Yoğun ≤%
                  {densityPercentThresholds.busyMaxPct} · Çok Yoğun &gt;%
                  {densityPercentThresholds.busyMaxPct}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block w-2.5 h-1.5 rounded-full"
                    style={{ backgroundColor: 'var(--success)' }}
                  />
                  <span>Tamamlanan</span>
                  <span>·</span>
                  <span>Kesikli: Mola</span>
                </span>
                <span className="hidden xl:inline opacity-75">
                  (Ref: {capacityThresholds.rahatMaxMin}/{capacityThresholds.dengeliMaxMin} dk)
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {dayStripCards.map((card) => {
                  const selected = card.dateISO === selectedTargetDate;
                  const dStyle = getDensityVisualStyle(card.densityLevel, data.settings.theme);
                  const completedMinRounded = Math.round(card.completedMinutes);
                  const pendingMinRounded = Math.round(card.pendingMinutes);
                  const tagShort = card.overrideTag
                    ? getDailyFreeTimeTagLabel(card.overrideTag, true)
                    : '';
                  return (
                    <button
                      key={card.dateISO}
                      type="button"
                      onClick={() => setSelectedTargetDate(card.dateISO)}
                      title={card.feedbackText}
                      className={`min-h-[96px] rounded-xl border p-2 text-left transition-all flex flex-col justify-between gap-1 ${
                        card.isRest ? 'border-dashed' : ''
                      } ${selected ? 'ring-2 ring-[var(--accent)] shadow-xs' : 'hover:opacity-95'}`}
                      style={{
                        backgroundColor: dStyle.bg,
                        borderColor: selected ? 'var(--accent)' : dStyle.border,
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-primary truncate">
                          {card.shortLabel}
                          {card.isToday ? ' · Bugün' : ''}
                        </span>
                        <span
                          className="text-[11px] font-mono tabular-nums font-bold shrink-0"
                          style={{ color: dStyle.text }}
                        >
                          {formatDensityPct(card.utilizationPct)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-mono text-muted truncate">
                          {formatTurkishShortDate(card.dateISO)}
                        </span>
                        <span
                          className="text-[10px] font-semibold truncate"
                          style={{ color: dStyle.text }}
                        >
                          {card.densityLabel}
                        </span>
                      </div>

                      {/* Two-segment progress bar: completed (green) + pending (density accent) */}
                      <div className="flex h-1.5 w-full rounded-full bg-surface/80 overflow-hidden">
                        {card.completedPctOfFree > 0 && (
                          <div
                            className="h-full transition-all"
                            style={{
                              width: `${card.completedPctOfFree}%`,
                              backgroundColor: 'var(--success)',
                            }}
                          />
                        )}
                        {card.pendingPctOfFree > 0 && (
                          <div
                            className="h-full transition-all"
                            style={{
                              width: `${card.pendingPctOfFree}%`,
                              backgroundColor: dStyle.bar,
                            }}
                          />
                        )}
                      </div>

                      <div className="text-[10px] font-mono tabular-nums text-secondary leading-tight space-y-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate font-semibold text-primary">
                            {Math.round(card.totalPlannedMinutes)}/{card.freeTimeMinutes} dk
                          </span>
                          {card.isOverride && (
                            <span className="px-1 py-0.2 rounded bg-surface/80 text-accent font-sans font-semibold text-[9px] truncate max-w-[56px]">
                              {tagShort || 'Özel'}
                            </span>
                          )}
                          {card.isRest && !card.isOverride && (
                            <Coffee className="w-2.5 h-2.5 text-accent shrink-0" />
                          )}
                        </div>
                        {(completedMinRounded > 0 || pendingMinRounded > 0) && (
                          <div className="text-[9.5px] leading-tight truncate">
                            {completedMinRounded > 0 && (
                              <span className="font-semibold" style={{ color: 'var(--success)' }}>
                                ✓ {completedMinRounded} dk bitti
                              </span>
                            )}
                            {completedMinRounded > 0 && pendingMinRounded > 0 && (
                              <span className="text-muted"> · </span>
                            )}
                            {pendingMinRounded > 0 && (
                              <span className="text-secondary">
                                +{pendingMinRounded} dk bekliyor
                              </span>
                            )}
                          </div>
                        )}
                        <div className="text-[10px] text-muted truncate">
                          {card.totalQuestions > 0
                            ? `${card.totalQuestions} soru`
                            : '0 soru'}
                          {card.activeItemCount > 0 ? ` · ${card.activeItemCount} kayıt` : ''}
                          {card.breakMinutes > 0 ? ` · +${card.breakMinutes} ara` : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Calm Non-Blocking Toast when assigning onto a Mola (Hafif Gün) */}
              {restAssignToast && (
                <div
                  className="rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs sm:text-sm"
                  style={{
                    backgroundColor: 'var(--info-soft)',
                    borderColor: 'var(--info)',
                    color: 'var(--info)',
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Coffee className="w-4 h-4 shrink-0" />
                    <span className="truncate">{restAssignToast}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRestAssignToast(null)}
                    aria-label="Bilgi notunu kapat"
                    className="p-1 rounded hover:opacity-80 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* STUDENT VIEW: "Bana Atananlar" default tab */}
          {!isCoach && studentTab === 'assigned' ? (
            <div className="space-y-4">
              {studentAssignedGroups.length === 0 ? (
                <div className="rounded-2xl bg-surface border border-subtle p-8 text-center space-y-3">
                  <CheckCircle2
                    className="w-9 h-9 mx-auto"
                    style={{ color: 'var(--success)' }}
                  />
                  <div className="font-display font-bold text-lg text-primary">
                    Bekleyen Atanmış Test Yok
                  </div>
                  <p className="text-sm text-secondary max-w-md mx-auto">
                    Şu an sana atanmış bekleyen soru bankası testi bulunmuyor. İstersen
                    &ldquo;Tüm Kitaplar&rdquo; sekmesinden serbest çalışma seçebilirsin.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStudentTab('catalog')}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-accent-soft text-accent text-sm font-semibold hover:opacity-90"
                  >
                    Tüm Kitaplara Göz At
                  </button>
                </div>
              ) : (
                studentAssignedGroups.map(([groupKey, items]) => {
                  const isReviewGroup = groupKey === 'REVIEW';
                  const isPoolGroup = groupKey === 'POOL';
                  const isTodayGroup = groupKey === todayISO;
                  const isPastGroup = !isReviewGroup && !isPoolGroup && groupKey < todayISO;
                  const groupQuestions = items.reduce(
                    (s, i) => s + i.test.questionCount,
                    0
                  );

                  return (
                    <section
                      key={groupKey}
                      className="rounded-2xl bg-surface border border-subtle overflow-hidden"
                    >
                      <div className="px-4 sm:px-5 py-3 border-b border-subtle bg-surface-muted/40 flex items-center justify-between gap-2">
                        <div className="font-semibold text-sm sm:text-base text-primary flex items-center gap-2">
                          {isReviewGroup ? (
                            <>
                              <RotateCcw className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                              <span>Tekrar Gereken Testler</span>
                            </>
                          ) : isPoolGroup ? (
                            <>
                              <Inbox className="w-4 h-4 shrink-0" style={{ color: 'var(--info)' }} />
                              <span>Havuzda (Tarihsiz)</span>
                            </>
                          ) : (
                            <>
                              <CalendarCheck2 className="w-4 h-4 text-accent shrink-0" />
                              <span>
                                {isTodayGroup
                                  ? `Bugün (${formatTurkishShortDate(groupKey)})`
                                  : `${getDayOfWeekKey(groupKey)} · ${formatTurkishShortDate(
                                      groupKey
                                    )}`}
                                {isPastGroup ? ' · Önceki Günden Kalan' : ''}
                              </span>
                            </>
                          )}
                        </div>
                        <span className="text-xs font-mono text-secondary">
                          {items.length} test · {groupQuestions} soru
                        </span>
                      </div>

                      <div className="p-3 sm:p-4 space-y-2.5">
                        {items.map(({ book, unitName, test, entry }) => {
                          const badge = getSubjectIdentity(book.lesson);
                          const SubjIcon = badge.icon;
                          return (
                            <div
                              key={test.id}
                              className="rounded-xl border border-subtle bg-canvas/50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              style={{ borderLeftWidth: '4px', borderLeftColor: badge.accent }}
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border"
                                    style={{
                                      backgroundColor: badge.bg,
                                      color: badge.text,
                                      borderColor: badge.border,
                                    }}
                                  >
                                    <SubjIcon className="w-3 h-3 shrink-0" />
                                    <span>{book.lesson}</span>
                                  </span>
                                  <span className="text-xs font-mono text-muted">
                                    {test.questionCount} soru
                                  </span>
                                  {renderStatusBadge(entry.s, entry)}
                                </div>
                                <div className="font-semibold text-sm sm:text-base text-primary break-words">
                                  {test.name}
                                </div>
                                <div className="text-xs text-muted truncate">
                                  {book.name} · {unitName}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                                {entry.s === 'review_needed' &&
                                  (openWrongReviewTestIds.has(test.id) ? (
                                    <span
                                      className="min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 whitespace-nowrap"
                                      style={{
                                        backgroundColor: 'var(--info-soft)',
                                        color: 'var(--info)',
                                        borderColor: 'var(--info)',
                                      }}
                                    >
                                      <Check className="w-3.5 h-3.5 shrink-0" />
                                      <span>Tekrar Listesinde</span>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleAddWrongReviewForTest({
                                          book,
                                          unitName,
                                          test,
                                        })
                                      }
                                      className="min-h-[42px] px-3.5 py-2 rounded-xl border border-amber-500/45 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs sm:text-sm font-semibold hover:opacity-90 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                                    >
                                      <RotateCcw className="w-4 h-4 shrink-0" />
                                      <span>Yanlış Tekrar&apos;a Ekle</span>
                                    </button>
                                  ))}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSolveTarget({ book, unitName, test })
                                  }
                                  className="min-h-[42px] px-4 py-2 rounded-xl bg-accent text-[var(--accent-fg)] text-sm font-semibold hover:opacity-95 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                                >
                                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                                  <span>Çözüldü İşaretle</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })
              )}
            </div>
          ) : (
            /* CATALOG TREE + FILTERS (Coach always, Student in "Tüm Kitaplar") */
            <div className="space-y-4">
              {/* Compact Filter Bar + Collapsible Advanced Filters */}
              <div className="rounded-2xl bg-surface border border-subtle p-3 sm:p-3.5 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Search Input */}
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Kitap, ünite veya test ara..."
                      className="w-full min-h-[42px] pl-9 pr-8 rounded-xl border border-subtle bg-canvas text-sm text-primary placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Aramayı temizle"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-primary"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isCoach && quickSetupMode}
                    onClick={() => setOnlyUnsolved((v) => !v)}
                    className={`min-h-[42px] px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                      onlyUnsolved && !(isCoach && quickSetupMode)
                        ? 'bg-accent-soft text-accent border-accent/40'
                        : 'bg-canvas border-subtle text-secondary hover:text-primary'
                    } disabled:opacity-50`}
                  >
                    <Filter className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isCoach && quickSetupMode
                        ? 'Hızlı Kurulum: Tümü'
                        : 'Yalnızca Çözülmemiş'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFiltersOpen((v) => !v)}
                    aria-expanded={filtersOpen}
                    className={`min-h-[42px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                      filtersOpen || activeAdvancedFilterCount > 0
                        ? 'bg-accent-soft text-accent border-accent/40'
                        : 'bg-canvas border-subtle text-secondary hover:text-primary'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span>Filtreler</span>
                    {activeAdvancedFilterCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-md bg-accent text-accent-fg text-[11px] font-mono tabular-nums leading-none">
                        {activeAdvancedFilterCount}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                        filtersOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {activeAdvancedFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setLessonFilter('ALL');
                        setGradeFilter('ALL');
                        setBookFilter('ALL');
                        setUnitFilter('ALL');
                        setLevelFilter('ALL');
                        setStatusFilter('ALL');
                        setShowArchived(false);
                      }}
                      className="min-h-[42px] px-2.5 py-1.5 rounded-xl text-xs font-semibold text-muted hover:text-primary transition-colors whitespace-nowrap"
                    >
                      Sıfırla
                    </button>
                  )}

                  {/* Mobile/Tablet inline jump shortcut to Hedef Gün Seçici (never floating over cards) */}
                  {isCoach && !quickSetupMode && selectedDayCard && (
                    <button
                      type="button"
                      onClick={() =>
                        dayPickerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }
                      className="lg:hidden min-h-[38px] px-2.5 py-1 rounded-xl border border-accent/35 bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <ArrowUp className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Gün Seç: {selectedDayCard.shortLabel}{' '}
                        {formatTurkishShortDate(selectedDayCard.dateISO)}
                      </span>
                    </button>
                  )}
                </div>

                {/* Collapsible Advanced Filters Drawer */}
                {filtersOpen && (
                  <div className="pt-2.5 border-t border-subtle space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      <select
                        aria-label="Sınıf filtresi"
                        value={gradeFilter}
                        onChange={(e) =>
                          setGradeFilter(
                            e.target.value === 'ALL'
                              ? 'ALL'
                              : (Number(e.target.value) as 7 | 8)
                          )
                        }
                        className="min-h-[42px] px-3 rounded-xl border border-subtle bg-canvas text-xs sm:text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent/40"
                      >
                        <option value="ALL">Sınıf: Tümü</option>
                        <option value="7">7. Sınıf</option>
                        <option value="8">8. Sınıf</option>
                      </select>

                      <select
                        aria-label="Ders filtresi"
                        value={lessonFilter}
                        onChange={(e) => setLessonFilter(e.target.value as Subject | 'ALL')}
                        className="min-h-[42px] px-3 rounded-xl border border-subtle bg-canvas text-xs sm:text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent/40"
                      >
                        <option value="ALL">Ders: Tümü</option>
                        {SUBJECTS.map((subj) => (
                          <option key={subj} value={subj}>
                            {subj}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Kitap filtresi"
                        value={bookFilter}
                        onChange={(e) => setBookFilter(e.target.value)}
                        className="min-h-[42px] px-3 rounded-xl border border-subtle bg-canvas text-xs sm:text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent/40"
                      >
                        <option value="ALL">
                          Kitap: Tümü ({availableBooksForFilter.length})
                        </option>
                        {availableBooksForFilter.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Ünite / Konu filtresi"
                        value={unitFilter}
                        onChange={(e) => setUnitFilter(e.target.value)}
                        className="min-h-[42px] px-3 rounded-xl border border-subtle bg-canvas text-xs sm:text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent/40"
                      >
                        <option value="ALL">
                          Tüm Üniteler / Konular ({availableUnits.length})
                        </option>
                        {availableUnits.map((unitName) => (
                          <option key={unitName} value={unitName}>
                            {unitName}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Seviye filtresi"
                        value={levelFilter}
                        onChange={(e) =>
                          setLevelFilter(e.target.value as QuestionBankLevel | 'ALL')
                        }
                        className="min-h-[42px] px-3 rounded-xl border border-subtle bg-canvas text-xs sm:text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent/40"
                      >
                        <option value="ALL">Seviye: Tümü</option>
                        {LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Durum filtresi"
                        value={statusFilter}
                        onChange={(e) =>
                          setStatusFilter(e.target.value as QuestionBankTestStatus | 'ALL')
                        }
                        className="min-h-[42px] px-3 rounded-xl border border-subtle bg-canvas text-xs sm:text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent/40"
                      >
                        <option value="ALL">Durum: Tümü</option>
                        {(Object.keys(STATUS_LABELS) as QuestionBankTestStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </div>

                    {isCoach && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setShowArchived((v) => !v)}
                          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium border transition-colors inline-flex items-center gap-1.5 ${
                            showArchived
                              ? 'bg-accent-soft text-accent border-accent/40'
                              : 'bg-canvas border-subtle text-secondary hover:text-primary'
                          }`}
                        >
                          <Archive className="w-3.5 h-3.5 shrink-0" />
                          <span>Arşivlenenleri Göster</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Book -> Unit -> Test Tree */}
              {renderCatalogTree()}
            </div>
          )}
        </>
      )}

      {/* 5-second Undo Toast */}
      {undoToast && (
        <div
          role="status"
          className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-md z-40 rounded-xl bg-surface border border-accent shadow-xl px-4 py-3 flex items-center justify-between gap-3"
        >
          <span className="text-xs sm:text-sm font-medium text-primary">
            {undoToast.message}
          </span>
          <button
            type="button"
            onClick={handlePerformUndo}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-accent text-[var(--accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5 shrink-0" />
            <span>Geri Al</span>
          </button>
        </div>
      )}

      {/* Import Catalog Modal (Coach only) */}
      {isCoach && (
        <QuestionBankImportModal
          isOpen={importOpen}
          existingBooks={rawBooks}
          data={data}
          isCloudMode={isCloudMode}
          onClose={() => setImportOpen(false)}
          onExportFullBackup={handleExportFullBackup}
          onCatalogImported={(result) => {
            setRawBooks(result.nextBooks);
            setCatalogError(null);

            if (result.mode === 'replace') {
              onUpdateData((prev) =>
                cleanupAppDataAfterCatalogReplace(
                  prev,
                  result.nextBooks,
                  result.cleanupOptions || {
                    resetProgress: true,
                    removeBrokenTasks: true,
                  }
                )
              );
              // Clear filters so stale book/unit selections from old catalog never hide new books
              setLessonFilter('ALL');
              setGradeFilter('ALL');
              setBookFilter('ALL');
              setUnitFilter('ALL');
              setLevelFilter('ALL');
              setStatusFilter('ALL');
              setSearchQuery('');
              setShowArchived(false);
              setExpandedBooks(
                result.nextBooks.length > 0 ? { [result.nextBooks[0].id]: true } : {}
              );
              setExpandedUnits({});
              setCatalogNotice(
                `Katalog sıfırlandı ve yeni setle değiştirildi: ${formatTRNumber(
                  result.importedBookCount,
                  0
                )} kitap / ${formatTRNumber(result.importedTestCount, 0)} test (${formatTRNumber(
                  result.importedQuestionCount,
                  0
                )} soru) yüklendi.`
              );
            } else {
              if (result.nextBooks.length > 0) {
                setExpandedBooks((prev) => ({
                  ...prev,
                  [result.nextBooks[result.nextBooks.length - 1].id]: true,
                }));
              }
              setCatalogNotice(
                `${formatTRNumber(result.importedBookCount, 0)} kitap (${formatTRNumber(
                  result.importedTestCount,
                  0
                )} test / ${formatTRNumber(
                  result.importedQuestionCount,
                  0
                )} soru) veri korumalı olarak kataloğa eklendi / güncellendi.`
              );
            }
          }}
        />
      )}

      {/* AI Weekly Test Distribution Planner Modal (Coach PIN protected only) */}
      {isCoach && (
        <QuestionBankAIPlannerModal
          isOpen={aiPlannerOpen}
          onClose={() => setAiPlannerOpen(false)}
          data={data}
          books={books}
          catalogLoading={catalogLoading}
          onUpdateData={onUpdateData}
          onNavigate={onNavigate}
          initialWindowMode={dayRangeMode}
          initialStartDate={dayStripCards[0]?.dateISO || todayISO}
          onAssignedSuccess={(count, mins) => {
            setCatalogNotice(
              `YZ taslağından onaylanan ${count} test (${formatTRNumber(
                mins,
                0
              )} dk) Soru Bankaları ve Haftalık Plan'a atandı.`
            );
          }}
        />
      )}

      {/* Solve / Mark Complete Modal (Student & Coach) */}
      <QuestionBankSolveModal
        isOpen={Boolean(solveTarget)}
        book={solveTarget?.book || null}
        unitName={solveTarget?.unitName || ''}
        test={solveTarget?.test || null}
        existingEntry={solveTarget ? progressMap[solveTarget.test.id] : undefined}
        onClose={() => setSolveTarget(null)}
        onConfirm={handleConfirmSolve}
      />
    </div>
  );
};
