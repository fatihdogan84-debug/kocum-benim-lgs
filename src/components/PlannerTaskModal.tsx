import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookMarked,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Coffee,
  Inbox,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppData,
  DayOfWeekKey,
  MockExamType,
  PlannerTask,
  QuestionBankBook,
  Subject,
} from '../types';
import {
  calculateMockSummary,
  computeInterTaskBreakMinutes,
  evaluateDayDensity,
  formatDensityPct,
  formatMinutesReadable,
  formatTRNumber,
  formatTurkishShortDate,
  getDayCapacityLevel,
  getDayLoadSummary,
  getDayOfWeekKey,
  getDensityVisualStyle,
  getExamTypeLabel,
  isMockExamTask,
  resolvePlannerTaskDateISO,
  STANDARD_LGS_TOTAL_MINUTES,
  STANDARD_LGS_TOTAL_QUESTIONS,
  SUBJECTS,
} from '../utils/calculations';
import { getSubjectIdentity } from '../utils/subjectStyles';
import {
  estimateTestMinutesExact,
  QuestionBankTestMeta,
} from '../services/questionBankSync';

const SHORT_DAY_LABELS: Record<DayOfWeekKey, string> = {
  Pazartesi: 'Pzt',
  Salı: 'Sal',
  Çarşamba: 'Çar',
  Perşembe: 'Per',
  Cuma: 'Cum',
  Cumartesi: 'Cmt',
  Pazar: 'Paz',
};

interface WeekDayOption {
  dayKey: DayOfWeekKey;
  dateISO: string;
}

interface PlannerTaskModalProps {
  isOpen: boolean;
  mode: 'add' | 'detail';
  initialDay: DayOfWeekKey | 'pool';
  initialTab?: 'free' | 'qb' | 'mock';
  task: PlannerTask | null;
  data: AppData;
  isCoach: boolean;
  todayISO: string;
  currentWeekDays: WeekDayOption[];
  catalogBooks: QuestionBankBook[];
  testLookup: Map<string, QuestionBankTestMeta>;
  archivedSet: Set<string>;
  onClose: () => void;
  onAddFreeTask: (payload: {
    title: string;
    subject: Subject;
    day: DayOfWeekKey | 'pool';
    estimatedMinutes?: number;
    targetQuestions?: number;
    isWrittenExamPrep: boolean;
  }) => void;
  onAddQuestionBankTests: (
    items: QuestionBankTestMeta[],
    targetDateISO: string,
    customDurationByTestId: Record<string, number>
  ) => void;
  onAddQuestionBankTestsToPool?: (
    items: QuestionBankTestMeta[],
    customDurationByTestId: Record<string, number>
  ) => void;
  onAddMockExamTask?: (payload: {
    name: string;
    examType: MockExamType;
    assignedDate?: string;
    targetQuestions?: number;
    estimatedMinutes?: number;
    note?: string;
  }) => void;
  onMoveAssignedTestToDate: (meta: QuestionBankTestMeta, targetDateISO: string) => void;
  onMoveAssignedTestToPool?: (meta: QuestionBankTestMeta) => void;
  onUpdateTask: (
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
  ) => void;
  onToggleTask: (taskId: string) => void;
  onMoveTask: (taskId: string, targetDay: DayOfWeekKey | 'pool') => void;
  onMoveTaskToDate?: (taskId: string, targetDateISO: string) => void;
  onSmartReschedule: (task: PlannerTask) => void;
  onDeleteTask: (taskId: string) => void;
  onOpenMockExams?: (examId?: string) => void;
}

type TestRowStatus = 'unsolved' | 'assigned_here' | 'assigned_elsewhere' | 'in_pool' | 'solved';

interface TestPickerRow {
  meta: QuestionBankTestMeta;
  status: TestRowStatus;
  assignedDayLabel?: string;
  assignedDateISO?: string;
  defaultMinutes: number;
}

export const PlannerTaskModal: React.FC<PlannerTaskModalProps> = ({
  isOpen,
  mode,
  initialDay,
  initialTab = 'free',
  task,
  data,
  isCoach,
  todayISO,
  currentWeekDays,
  catalogBooks,
  testLookup,
  archivedSet,
  onClose,
  onAddFreeTask,
  onAddQuestionBankTests,
  onAddQuestionBankTestsToPool,
  onAddMockExamTask,
  onMoveAssignedTestToDate,
  onMoveAssignedTestToPool,
  onUpdateTask,
  onToggleTask,
  onMoveTask,
  onMoveTaskToDate,
  onSmartReschedule,
  onDeleteTask,
  onOpenMockExams,
}) => {
  const currentWeekDateSet = useMemo(
    () => new Set(currentWeekDays.map((d) => d.dateISO)),
    [currentWeekDays]
  );

  // Add mode tabs: 'free' | 'qb' | 'mock' (qb & mock strictly Coach-only)
  const [addTab, setAddTab] = useState<'free' | 'qb' | 'mock'>('free');
  // Shared Add Target Mode across ALL 3 tabs: 'pool' (dateless) | 'date' (specific calendar date)
  const [addTargetMode, setAddTargetMode] = useState<'pool' | 'date'>('date');

  // Free task form state (also used in detail mode for editing)
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<Subject>('Matematik');
  const [targetDay, setTargetDay] = useState<DayOfWeekKey>('Pazartesi');
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(30);
  const [targetQuestions, setTargetQuestions] = useState<number>(0);
  const [isWrittenPrep, setIsWrittenPrep] = useState(false);

  // Mock Exam task form state (Coach-only 3rd tab & detail editing)
  const [mockExamType, setMockExamType] = useState<MockExamType>('standard_lgs');
  const [mockExamName, setMockExamName] = useState('');
  const [mockExamDate, setMockExamDate] = useState<string>(todayISO);
  const [mockExamQuestionsStr, setMockExamQuestionsStr] = useState<string>(
    String(STANDARD_LGS_TOTAL_QUESTIONS)
  );
  const [mockExamMinutesStr, setMockExamMinutesStr] = useState<string>(
    String(STANDARD_LGS_TOTAL_MINUTES)
  );
  const [mockExamNote, setMockExamNote] = useState('');

  // Question Bank picker state (Coach-only)
  const [qbTargetDay, setQbTargetDay] = useState<DayOfWeekKey>('Pazartesi');
  const [filterLesson, setFilterLesson] = useState<string>('ALL');
  const [filterBookId, setFilterBookId] = useState<string>('ALL');
  const [filterUnitName, setFilterUnitName] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showSolved, setShowSolved] = useState<boolean>(false);
  const [selectedTestIds, setSelectedTestIds] = useState<string[]>([]);
  const [customDurations, setCustomDurations] = useState<Record<string, number>>({});

  // Detail mode delete confirmation, cross-week date picker & completed-move guard notice
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [moveGuardNotice, setMoveGuardNotice] = useState<string | null>(null);
  const [detailDateInput, setDetailDateInput] = useState<string>(todayISO);

  useEffect(() => {
    if (!isOpen) return;
    setConfirmDelete(false);
    setMoveGuardNotice(null);

    if (mode === 'add') {
      const safeInitialTab: 'free' | 'qb' | 'mock' =
        isCoach && (initialTab === 'qb' || initialTab === 'mock') ? initialTab : 'free';
      setAddTab(safeInitialTab);
      setAddTargetMode(isCoach && initialDay === 'pool' ? 'pool' : 'date');
      setTitle('');
      setSubject('Matematik');
      const safeCalendarDay: DayOfWeekKey =
        initialDay === 'pool' ? getDayOfWeekKey(todayISO) : initialDay;
      setTargetDay(safeCalendarDay);
      setEstimatedMinutes(30);
      setTargetQuestions(0);
      setIsWrittenPrep(false);

      setQbTargetDay(safeCalendarDay);
      setSelectedTestIds([]);
      setCustomDurations({});
      setSearchQuery('');
      setShowSolved(false);

      const matchedInitialDate =
        initialDay !== 'pool'
          ? currentWeekDays.find((d) => d.dayKey === initialDay)?.dateISO || todayISO
          : currentWeekDays.find((d) => d.dayKey === safeCalendarDay)?.dateISO || todayISO;
      setMockExamType('standard_lgs');
      setMockExamName('');
      setMockExamDate(matchedInitialDate);
      setMockExamQuestionsStr(String(STANDARD_LGS_TOTAL_QUESTIONS));
      setMockExamMinutesStr(String(STANDARD_LGS_TOTAL_MINUTES));
      setMockExamNote('');
    } else if (task) {
      setTitle(task.title);
      setSubject(task.subject);
      setTargetDay(task.day === 'pool' ? getDayOfWeekKey(todayISO) : task.day);
      setEstimatedMinutes(task.estimatedMinutes || 0);
      setTargetQuestions(task.targetQuestions || 0);
      setIsWrittenPrep(Boolean(task.isWrittenExamPrep));
      setMockExamType(task.examType || 'standard_lgs');
      setMockExamNote(task.note || '');
      setDetailDateInput(resolvePlannerTaskDateISO(task, todayISO) || todayISO);
    }
  }, [isOpen, mode, initialDay, initialTab, task, isCoach, todayISO, currentWeekDays]);

  // Active (non-archived) Question Bank books
  const activeBooks = useMemo(
    () => catalogBooks.filter((b) => !archivedSet.has(b.id)),
    [catalogBooks, archivedSet]
  );

  const availableLessons = useMemo(() => {
    const set = new Set<Subject>();
    for (const b of activeBooks) set.add(b.lesson);
    return SUBJECTS.filter((s) => set.has(s));
  }, [activeBooks]);

  const booksForLesson = useMemo(() => {
    if (filterLesson === 'ALL') return activeBooks;
    return activeBooks.filter((b) => b.lesson === filterLesson);
  }, [activeBooks, filterLesson]);

  // Keep chained filters consistent
  useEffect(() => {
    if (filterBookId !== 'ALL' && !booksForLesson.some((b) => b.id === filterBookId)) {
      setFilterBookId('ALL');
      setFilterUnitName('ALL');
    }
  }, [filterBookId, booksForLesson]);

  const unitsForBook = useMemo(() => {
    if (filterBookId === 'ALL') return [];
    const book = booksForLesson.find((b) => b.id === filterBookId);
    return book ? book.units.map((u) => u.name) : [];
  }, [booksForLesson, filterBookId]);

  useEffect(() => {
    if (filterUnitName !== 'ALL' && !unitsForBook.includes(filterUnitName)) {
      setFilterUnitName('ALL');
    }
  }, [filterUnitName, unitsForBook]);

  const isPoolTarget = isCoach && addTargetMode === 'pool';

  const qbTargetDateISO = useMemo(() => {
    const found = currentWeekDays.find((d) => d.dayKey === qbTargetDay);
    return found ? found.dateISO : todayISO;
  }, [currentWeekDays, qbTargetDay, todayISO]);

  const freeTargetDateISO = useMemo(() => {
    if (isPoolTarget) return null;
    const found = currentWeekDays.find((d) => d.dayKey === targetDay);
    return found ? found.dateISO : todayISO;
  }, [currentWeekDays, targetDay, todayISO, isPoolTarget]);

  // Build filtered test rows with accurate status badges (including dateless 'in_pool')
  const filteredTestRows = useMemo<TestPickerRow[]>(() => {
    if (!isOpen || mode !== 'add' || !isCoach) return [];
    const progressMap = data.questionBankProgress || {};
    const linkedTaskByTestId = new Map<string, PlannerTask>();
    for (const t of data.plannerTasks) {
      if (t.sourceTestId) linkedTaskByTestId.set(t.sourceTestId, t);
    }

    const q = searchQuery.trim().toLowerCase();
    const rows: TestPickerRow[] = [];

    for (const book of booksForLesson) {
      if (filterBookId !== 'ALL' && book.id !== filterBookId) continue;
      for (const unit of book.units) {
        if (filterUnitName !== 'ALL' && unit.name !== filterUnitName) continue;
        for (const test of unit.tests) {
          if (q) {
            const hay = `${book.lesson} ${book.name} ${unit.name} ${test.name}`.toLowerCase();
            if (!hay.includes(q)) continue;
          }

          const entry = progressMap[test.id];
          const linkedTask = linkedTaskByTestId.get(test.id);
          const isSolved =
            entry?.s === 'solved' ||
            entry?.s === 'solved_legacy' ||
            entry?.s === 'review_needed' ||
            Boolean(linkedTask?.completed);

          if (isSolved && !showSolved) continue;

          let status: TestRowStatus = 'unsolved';
          let assignedDayLabel: string | undefined;
          let assignedDateISO: string | undefined;

          const isPooled =
            !isSolved &&
            ((entry?.s === 'assigned' && !entry?.at) ||
              (Boolean(linkedTask) && !linkedTask?.completed && linkedTask?.day === 'pool'));

          if (isSolved) {
            status = 'solved';
          } else if (isPooled) {
            status = 'in_pool';
            assignedDayLabel = 'Havuzda (Tarihsiz)';
          } else if (entry?.s === 'assigned' || linkedTask) {
            assignedDateISO = entry?.at || linkedTask?.assignedDate || linkedTask?.scheduledDate;
            const assignedDayKey = assignedDateISO
              ? getDayOfWeekKey(assignedDateISO)
              : linkedTask && linkedTask.day !== 'pool'
                ? linkedTask.day
                : undefined;

            if (
              !isPoolTarget &&
              (assignedDateISO === qbTargetDateISO ||
                (!assignedDateISO && assignedDayKey === qbTargetDay))
            ) {
              status = 'assigned_here';
              assignedDayLabel = qbTargetDay;
            } else {
              status = 'assigned_elsewhere';
              assignedDayLabel =
                assignedDateISO && assignedDayKey
                  ? `${formatTurkishShortDate(assignedDateISO)} ${SHORT_DAY_LABELS[assignedDayKey]}`
                  : assignedDateISO
                    ? formatTurkishShortDate(assignedDateISO)
                    : assignedDayKey || 'Başka gün';
            }
          }

          const defaultMinutes = Math.max(
            1,
            Math.round(
              estimateTestMinutesExact(book.lesson, test.questionCount, data.settings.paceTargets)
            )
          );

          rows.push({
            meta: { book, unitName: unit.name, test },
            status,
            assignedDayLabel,
            assignedDateISO,
            defaultMinutes,
          });
        }
      }
    }

    return rows;
  }, [
    isOpen,
    mode,
    isCoach,
    isPoolTarget,
    data.questionBankProgress,
    data.plannerTasks,
    data.settings.paceTargets,
    booksForLesson,
    filterBookId,
    filterUnitName,
    searchQuery,
    showSolved,
    qbTargetDateISO,
    qbTargetDay,
  ]);

  // Selected test metas & total projected minutes
  const selectedRows = useMemo(() => {
    const idSet = new Set(selectedTestIds);
    const list: Array<{ meta: QuestionBankTestMeta; minutes: number }> = [];
    for (const id of idSet) {
      const meta = testLookup.get(id);
      if (!meta) continue;
      const defaultMin = Math.max(
        1,
        Math.round(
          estimateTestMinutesExact(meta.book.lesson, meta.test.questionCount, data.settings.paceTargets)
        )
      );
      const custom = customDurations[id];
      const mins = typeof custom === 'number' && custom > 0 ? Math.round(custom) : defaultMin;
      list.push({ meta, minutes: mins });
    }
    return list;
  }, [selectedTestIds, testLookup, data.settings.paceTargets, customDurations]);

  const selectedTotalMinutes = useMemo(
    () => selectedRows.reduce((s, r) => s + r.minutes, 0),
    [selectedRows]
  );

  // Target day load summary (NEVER computed when adding to dateless Pool)
  const activeDayLoadInfo = useMemo(() => {
    if (isPoolTarget) return null;
    const iso =
      addTab === 'qb'
        ? qbTargetDateISO
        : addTab === 'mock'
          ? /^\d{4}-\d{2}-\d{2}$/.test(mockExamDate)
            ? mockExamDate
            : null
          : freeTargetDateISO;
    if (!iso) return null;
    const baseLoad = getDayLoadSummary(data, iso, {
      currentWeekDateSet,
      testLookup,
      archivedSet,
      todayISO,
    });
    const addedCount = addTab === 'qb' ? selectedRows.length : 1;
    const parsedMockMins = Math.max(0, Math.round(Number(mockExamMinutesStr) || 0));
    const addedStudyMinutes =
      addTab === 'qb'
        ? selectedTotalMinutes
        : addTab === 'mock'
          ? parsedMockMins
          : Math.max(0, Number(estimatedMinutes) || 0);
    const projectedBreakMinutes = computeInterTaskBreakMinutes(
      baseLoad.activeTaskCount + addedCount
    );
    const projectedStudyMinutes = Math.round(baseLoad.studyMinutes + addedStudyMinutes);
    const projectedMinutes = Math.round(projectedStudyMinutes + projectedBreakMinutes);
    const addedMinutes = Math.max(0, projectedMinutes - Math.round(baseLoad.totalPlannedMinutes));
    const projectedCap = getDayCapacityLevel(projectedMinutes, data.settings);
    const projectedDensity = evaluateDayDensity(
      projectedMinutes,
      baseLoad.freeTimeMinutes,
      baseLoad.densityThresholds
    );
    return {
      baseLoad,
      projectedMinutes,
      projectedStudyMinutes,
      projectedBreakMinutes,
      projectedCap,
      projectedDensity,
      addedMinutes,
    };
  }, [
    isPoolTarget,
    addTab,
    qbTargetDateISO,
    mockExamDate,
    mockExamMinutesStr,
    freeTargetDateISO,
    data,
    currentWeekDateSet,
    testLookup,
    archivedSet,
    todayISO,
    selectedRows.length,
    selectedTotalMinutes,
    estimatedMinutes,
  ]);

  if (!isOpen) return null;

  const toggleSelectTest = (row: TestPickerRow) => {
    if (row.status !== 'unsolved') return;
    const id = row.meta.test.id;
    setSelectedTestIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      setCustomDurations((durPrev) =>
        durPrev[id] ? durPrev : { ...durPrev, [id]: row.defaultMinutes }
      );
      return [...prev, id];
    });
  };

  const handleSelectNextThree = () => {
    const next3 = filteredTestRows
      .filter((r) => r.status === 'unsolved')
      .slice(0, 3);
    if (next3.length === 0) return;
    const ids = next3.map((r) => r.meta.test.id);
    setSelectedTestIds(ids);
    setCustomDurations((prev) => {
      const next = { ...prev };
      for (const r of next3) {
        if (!next[r.meta.test.id]) {
          next[r.meta.test.id] = r.defaultMinutes;
        }
      }
      return next;
    });
  };

  const handleSubmitFreeAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddFreeTask({
      title: title.trim(),
      subject,
      day: isPoolTarget ? 'pool' : targetDay,
      estimatedMinutes: estimatedMinutes > 0 ? Math.round(estimatedMinutes) : undefined,
      targetQuestions: !isWrittenPrep && targetQuestions > 0 ? Math.round(targetQuestions) : undefined,
      isWrittenExamPrep: isWrittenPrep,
    });
    onClose();
  };

  const handleSubmitQbAdd = () => {
    if (!isCoach || selectedRows.length === 0) return;
    const durationMap: Record<string, number> = {};
    for (const r of selectedRows) {
      durationMap[r.meta.test.id] = r.minutes;
    }
    if (isPoolTarget) {
      onAddQuestionBankTestsToPool?.(
        selectedRows.map((r) => r.meta),
        durationMap
      );
      onClose();
      return;
    }
    onAddQuestionBankTests(
      selectedRows.map((r) => r.meta),
      qbTargetDateISO,
      durationMap
    );
    onClose();
  };

  const handleSelectMockExamType = (nextType: MockExamType) => {
    setMockExamType(nextType);
    if (nextType === 'standard_lgs') {
      setMockExamQuestionsStr(String(STANDARD_LGS_TOTAL_QUESTIONS));
      setMockExamMinutesStr(String(STANDARD_LGS_TOTAL_MINUTES));
    } else {
      if (mockExamQuestionsStr === String(STANDARD_LGS_TOTAL_QUESTIONS)) {
        setMockExamQuestionsStr('');
      }
      if (mockExamMinutesStr === String(STANDARD_LGS_TOTAL_MINUTES)) {
        setMockExamMinutesStr('');
      }
    }
  };

  const handleSubmitMockExamAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCoach || !onAddMockExamTask) return;
    const trimmedName = mockExamName.trim();
    if (!trimmedName) return;
    if (!isPoolTarget && !/^\d{4}-\d{2}-\d{2}$/.test(mockExamDate)) return;
    const parsedQ = Math.round(Number(mockExamQuestionsStr) || 0);
    const parsedMin = Math.round(Number(mockExamMinutesStr) || 0);
    const trimmedNote = mockExamNote.trim();
    onAddMockExamTask({
      name: trimmedName,
      examType: mockExamType,
      ...(isPoolTarget ? {} : { assignedDate: mockExamDate }),
      targetQuestions: parsedQ > 0 ? parsedQ : undefined,
      estimatedMinutes: parsedMin > 0 ? parsedMin : undefined,
      note: trimmedNote || undefined,
    });
    onClose();
  };

  const handleSubmitDetailSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    if (task.sourceTestId) {
      if (!isCoach) {
        onClose();
        return;
      }
      onUpdateTask(task.id, {
        estimatedMinutes: estimatedMinutes > 0 ? Math.round(estimatedMinutes) : undefined,
      });
      onClose();
      return;
    }

    if (isMockExamTask(task)) {
      if (!isCoach || !title.trim()) {
        onClose();
        return;
      }
      onUpdateTask(task.id, {
        title: title.trim(),
        examType: mockExamType,
        estimatedMinutes: estimatedMinutes > 0 ? Math.round(estimatedMinutes) : undefined,
        targetQuestions: targetQuestions > 0 ? Math.round(targetQuestions) : undefined,
        note: mockExamNote.trim() || undefined,
      });
      onClose();
      return;
    }

    if (!title.trim()) return;
    onUpdateTask(task.id, {
      title: title.trim(),
      subject,
      estimatedMinutes: estimatedMinutes > 0 ? Math.round(estimatedMinutes) : undefined,
      targetQuestions: !isWrittenPrep && targetQuestions > 0 ? Math.round(targetQuestions) : undefined,
      isWrittenExamPrep: isWrittenPrep,
    });
    onClose();
  };

  const detailMeta = task?.sourceTestId ? testLookup.get(task.sourceTestId) || null : null;
  const detailIsMockExam = task ? isMockExamTask(task) : false;
  const detailLinkedMock =
    detailIsMockExam && task?.linkedExamId
      ? data.mockExams.find((m) => m.id === task.linkedExamId) || null
      : null;
  const detailLinkedMockSummary = detailLinkedMock
    ? calculateMockSummary(detailLinkedMock)
    : null;
  const detailSubj = task ? getSubjectIdentity(task.subject) : null;
  const DetailSubjIcon = detailSubj?.icon ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'add' ? 'Görev Ekle' : 'Görev Detayı'}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-surface border border-subtle rounded-2xl shadow-xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-primary truncate">
              {mode === 'add' ? 'Haftalık Plana Görev Ekle' : 'Görev Detayı & Düzenleme'}
            </h2>
            {mode === 'add' && isCoach && (
              <p className="text-xs text-muted mt-0.5">
                Serbest görev ekleyebilir, Soru Bankasından test seçebilir veya Deneme Sınavı planlayabilirsin.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode: ADD */}
        {mode === 'add' && (
          <>
            {/* Shared Target Mode Selector + Three-tab switcher (Coach-only) */}
            {isCoach && (
              <div className="px-4 sm:px-5 pt-3 space-y-2.5 shrink-0">
                {/* Common Target Mode across ALL 3 tabs (preserved when switching tabs!) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="Hedef konumu seçici"
                    className="inline-flex flex-wrap w-full sm:w-auto items-center gap-1 p-1 rounded-xl bg-surface-muted border border-subtle"
                  >
                    <button
                      type="button"
                      aria-pressed={addTargetMode === 'pool'}
                      onClick={() => setAddTargetMode('pool')}
                      className={`flex-1 sm:flex-none min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                        addTargetMode === 'pool'
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      <Inbox className="w-3.5 h-3.5 shrink-0" />
                      <span>Havuza Ekle (Tarihsiz)</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={addTargetMode === 'date'}
                      onClick={() => setAddTargetMode('date')}
                      className={`flex-1 sm:flex-none min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                        addTargetMode === 'date'
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>Belirli Güne Ata</span>
                    </button>
                  </div>
                </div>

                {isPoolTarget && (
                  <div
                    className="px-3 py-2 rounded-xl border text-xs sm:text-sm flex items-center gap-2"
                    style={{
                      backgroundColor: 'var(--info-soft)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--info)',
                    }}
                  >
                    <Inbox className="w-4 h-4 shrink-0" />
                    <span>
                      Bu görev belirli bir güne değil, görev havuzuna tarihsiz eklenecek.
                    </span>
                  </div>
                )}

                <div
                  role="tablist"
                  aria-label="Görev ekleme türü"
                  className="inline-flex flex-wrap w-full sm:w-auto items-center gap-1 p-1 rounded-xl bg-surface-muted border border-subtle"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={addTab === 'free'}
                    onClick={() => setAddTab('free')}
                    className={`flex-1 sm:flex-none min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                      addTab === 'free'
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-secondary hover:text-primary'
                    }`}
                  >
                    Serbest Görev
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={addTab === 'qb'}
                    onClick={() => setAddTab('qb')}
                    className={`flex-1 sm:flex-none min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
                      addTab === 'qb'
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-secondary hover:text-primary'
                    }`}
                  >
                    <BookMarked className="w-4 h-4 text-accent shrink-0" />
                    <span>Soru Bankasından Seç</span>
                  </button>
                  {onAddMockExamTask && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={addTab === 'mock'}
                      onClick={() => setAddTab('mock')}
                      className={`flex-1 sm:flex-none min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
                        addTab === 'mock'
                          ? 'bg-surface text-primary shadow-xs'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      <ClipboardCheck
                        className="w-4 h-4 shrink-0"
                        style={{ color: 'var(--info)' }}
                      />
                      <span>Deneme Sınavı</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* TAB A: Free Task Form */}
            {addTab === 'free' && (
              <form
                onSubmit={handleSubmitFreeAdd}
                className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4"
              >
                <div>
                  <label className="block text-sm font-medium text-secondary mb-1.5">
                    Görev Açıklaması
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Örn: Fen Bilimleri açık uçlu 10 soru çözümü"
                    className="w-full min-h-[44px] px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                  />
                </div>

                <div
                  className={`grid grid-cols-1 gap-3 ${
                    isPoolTarget ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
                  }`}
                >
                  <div>
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Ders
                    </label>
                    <select
                      value={subject}
                      onChange={(e) => setSubject(e.target.value as Subject)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                    >
                      {SUBJECTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  {!isPoolTarget && (
                    <div>
                      <label className="block text-sm font-medium text-secondary mb-1.5">
                        Hedef Gün
                      </label>
                      <select
                        value={targetDay}
                        onChange={(e) => setTargetDay(e.target.value as DayOfWeekKey)}
                        className="w-full min-h-[44px] px-3 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                      >
                        {currentWeekDays.map((d) => (
                          <option key={d.dayKey} value={d.dayKey}>
                            {d.dayKey} ({formatTurkishShortDate(d.dateISO)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Tahmini Süre (dk)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={estimatedMinutes}
                      onChange={(e) => setEstimatedMinutes(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full min-h-[44px] px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 text-sm text-secondary cursor-pointer min-h-[40px]">
                    <input
                      type="checkbox"
                      checked={isWrittenPrep}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsWrittenPrep(checked);
                        if (checked) setTargetQuestions(0);
                      }}
                      className="rounded border-subtle accent-[var(--accent)]"
                    />
                    Yazılı Hazırlık görevi olarak işaretle
                  </label>
                  {!isWrittenPrep && (
                    <div className="flex items-center gap-2 text-sm text-secondary">
                      <span>Hedef soru (opsiyonel):</span>
                      <input
                        type="number"
                        min={0}
                        value={targetQuestions}
                        onChange={(e) =>
                          setTargetQuestions(Math.max(0, Number(e.target.value) || 0))
                        }
                        className="w-20 min-h-[40px] px-2.5 py-1 text-sm font-mono tabular-nums rounded-md border border-subtle bg-canvas text-primary"
                      />
                    </div>
                  )}
                </div>

                {/* Live non-blocking percentage density impact preview (skipped in Pool mode) */}
                {activeDayLoadInfo && (() => {
                  const pStyle = getDensityVisualStyle(
                    activeDayLoadInfo.projectedDensity.densityLevel,
                    data.settings.theme
                  );
                  const beforeStr = `${formatDensityPct(activeDayLoadInfo.baseLoad.utilizationPct)} ${activeDayLoadInfo.baseLoad.densityLabel}`;
                  const afterStr = `${formatDensityPct(activeDayLoadInfo.projectedDensity.utilizationPct)} ${activeDayLoadInfo.projectedDensity.densityLabel}`;
                  const remText =
                    activeDayLoadInfo.projectedDensity.remainingFreeMinutes >= 0
                      ? `Kalan: ${formatMinutesReadable(activeDayLoadInfo.projectedDensity.remainingFreeMinutes)}`
                      : `Aşım: ${Math.abs(activeDayLoadInfo.projectedDensity.remainingFreeMinutes)} dk`;
                  return (
                    <div
                      className="px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm space-y-1"
                      style={{
                        backgroundColor: pStyle.bg,
                        borderColor: pStyle.border,
                        color: pStyle.text,
                      }}
                    >
                      <div className="font-semibold flex flex-wrap items-center gap-1.5">
                        {(activeDayLoadInfo.baseLoad.isRest ||
                          activeDayLoadInfo.projectedDensity.densityLevel === 'busy' ||
                          activeDayLoadInfo.projectedDensity.densityLevel === 'very_busy' ||
                          activeDayLoadInfo.projectedDensity.densityLevel === 'exceeded' ||
                          activeDayLoadInfo.projectedDensity.densityLevel === 'rest_load') && (
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                        )}
                        <span>
                          Eklendiğinde: <span className="font-mono tabular-nums">{beforeStr}</span> →{' '}
                          <span className="font-mono tabular-nums">{afterStr}</span> olur ({remText})
                        </span>
                      </div>
                      <div className="text-xs opacity-90">
                        {activeDayLoadInfo.projectedDensity.feedbackText}
                      </div>
                      {Math.round(activeDayLoadInfo.baseLoad.completedMinutes) > 0 && (
                        <div className="text-[11px] font-mono tabular-nums opacity-95">
                          Mevcut gün yükü: ✓ {Math.round(activeDayLoadInfo.baseLoad.completedMinutes)} dk bitti
                          {Math.round(activeDayLoadInfo.baseLoad.pendingMinutes) > 0
                            ? ` + ${Math.round(activeDayLoadInfo.baseLoad.pendingMinutes)} dk bekliyor`
                            : ''}
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="pt-2 border-t border-subtle flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 py-2 text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg inline-flex items-center gap-1.5"
                  >
                    {isPoolTarget ? <Inbox className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    <span>{isPoolTarget ? 'Havuza Ekle' : 'Görevi Ekle'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* TAB B: Question Bank Picker (Coach-only) */}
            {addTab === 'qb' && isCoach && (
              <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                <div className="px-4 sm:px-5 pt-3.5 pb-3 space-y-3 border-b border-subtle shrink-0">
                  {/* Target Day + Live Load Strip (Shown only in Belirli Güne Ata mode) */}
                  {!isPoolTarget && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <label className="text-xs sm:text-sm font-semibold text-secondary whitespace-nowrap">
                          Hedef Gün:
                        </label>
                        <select
                          aria-label="Test atanacak gün"
                          value={qbTargetDay}
                          onChange={(e) => setQbTargetDay(e.target.value as DayOfWeekKey)}
                          className="min-h-[40px] px-3 py-1.5 text-sm font-medium rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                        >
                          {currentWeekDays.map((d) => (
                            <option key={d.dayKey} value={d.dayKey}>
                              {d.dayKey} ({formatTurkishShortDate(d.dateISO)})
                            </option>
                          ))}
                        </select>
                      </div>
                      {activeDayLoadInfo && (() => {
                        const qbStyle = getDensityVisualStyle(
                          selectedRows.length > 0
                            ? activeDayLoadInfo.projectedDensity.densityLevel
                            : activeDayLoadInfo.baseLoad.densityLevel,
                          data.settings.theme
                        );
                        return (
                          <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                            {activeDayLoadInfo.baseLoad.isRest && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent-soft text-accent font-sans font-semibold">
                                <Coffee className="w-3 h-3" />
                                Mola
                              </span>
                            )}
                            <span
                              className="px-2 py-0.5 rounded-md border font-semibold"
                              style={{
                                backgroundColor: qbStyle.bg,
                                borderColor: qbStyle.border,
                                color: qbStyle.text,
                              }}
                            >
                              {formatDensityPct(activeDayLoadInfo.baseLoad.utilizationPct)}
                              {selectedRows.length > 0 && (
                                <>
                                  {' '}→ {formatDensityPct(activeDayLoadInfo.projectedDensity.utilizationPct)}{' '}
                                  <span className="font-sans">
                                    {activeDayLoadInfo.projectedDensity.densityLabel}
                                  </span>
                                </>
                              )}
                              {selectedRows.length === 0 && (
                                <span className="font-sans">
                                  {' '}· {activeDayLoadInfo.baseLoad.densityLabel}
                                </span>
                              )}
                            </span>
                            <span className="text-muted">
                              ({Math.round(activeDayLoadInfo.baseLoad.totalPlannedMinutes)}
                              {selectedRows.length > 0 ? `→${activeDayLoadInfo.projectedMinutes}` : ''}/
                              {activeDayLoadInfo.baseLoad.freeTimeMinutes} dk)
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Chained Compact Filters: Lesson -> Book -> Unit + Search */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      aria-label="Ders filtresi"
                      value={filterLesson}
                      onChange={(e) => {
                        setFilterLesson(e.target.value);
                        setFilterBookId('ALL');
                        setFilterUnitName('ALL');
                      }}
                      className="min-h-[40px] px-2.5 py-1.5 text-xs sm:text-sm rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                    >
                      <option value="ALL">Tüm Dersler</option>
                      {availableLessons.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Kitap filtresi"
                      value={filterBookId}
                      onChange={(e) => {
                        setFilterBookId(e.target.value);
                        setFilterUnitName('ALL');
                      }}
                      className="min-h-[40px] px-2.5 py-1.5 text-xs sm:text-sm rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                    >
                      <option value="ALL">Tüm Kitaplar ({booksForLesson.length})</option>
                      {booksForLesson.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Ünite filtresi"
                      value={filterUnitName}
                      disabled={filterBookId === 'ALL'}
                      onChange={(e) => setFilterUnitName(e.target.value)}
                      className="min-h-[40px] px-2.5 py-1.5 text-xs sm:text-sm rounded-lg border border-subtle bg-canvas text-primary disabled:opacity-55 focus:outline-none focus:border-accent"
                    >
                      <option value="ALL">
                        {filterBookId === 'ALL' ? 'Önce kitap seç...' : 'Tüm Üniteler'}
                      </option>
                      {unitsForBook.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Search + Quick Shortcut + Show Solved toggle */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Test, ünite veya kitap ara..."
                        className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-xs sm:text-sm rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleSelectNextThree}
                        disabled={!filteredTestRows.some((r) => r.status === 'unsolved')}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg border border-accent bg-accent-soft text-accent text-xs font-semibold hover:opacity-90 disabled:opacity-45 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>Sıradaki 3 Çözülmemiş</span>
                      </button>
                      <label className="inline-flex items-center gap-1.5 text-xs text-secondary cursor-pointer min-h-[40px] px-1">
                        <input
                          type="checkbox"
                          checked={showSolved}
                          onChange={(e) => setShowSolved(e.target.checked)}
                          className="rounded border-subtle accent-[var(--accent)]"
                        />
                        <span className="whitespace-nowrap">Çözülmüşleri göster</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Scrollable Test List */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3 space-y-2 bg-canvas/50">
                  {activeBooks.length === 0 ? (
                    <div className="py-8 text-center text-sm text-muted">
                      Katalogda aktif soru bankası bulunamadı.
                    </div>
                  ) : filteredTestRows.length === 0 ? (
                    <div className="py-8 text-center text-sm text-muted">
                      Bu filtreye uygun test bulunamadı. Farklı bir ders/kitap seçebilir veya çözülmüş testleri görünür yapabilirsin.
                    </div>
                  ) : (
                    filteredTestRows.slice(0, 120).map((row) => {
                      const testId = row.meta.test.id;
                      const isSelected = selectedTestIds.includes(testId);
                      const subj = getSubjectIdentity(row.meta.book.lesson);
                      const estMin = customDurations[testId] ?? row.defaultMinutes;

                      return (
                        <div
                          key={testId}
                          className={`p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                            isSelected
                              ? 'border-accent bg-accent-soft/50'
                              : row.status === 'unsolved'
                                ? 'border-subtle bg-surface hover:bg-surface-hover/50'
                                : 'border-subtle bg-surface/70 opacity-85'
                          }`}
                          style={{ borderLeftWidth: '4px', borderLeftColor: subj.accent }}
                        >
                          <div
                            className={`flex items-start gap-2.5 flex-1 min-w-0 ${
                              row.status === 'unsolved' ? 'cursor-pointer' : ''
                            }`}
                            onClick={() => toggleSelectTest(row)}
                          >
                            <div className="pt-0.5 shrink-0">
                              {row.status === 'unsolved' ? (
                                <span
                                  className={`w-5 h-5 rounded-md border inline-flex items-center justify-center transition-colors ${
                                    isSelected
                                      ? 'bg-accent border-accent text-accent-fg'
                                      : 'border-strong bg-canvas'
                                  }`}
                                >
                                  {isSelected && <Check className="w-3.5 h-3.5" />}
                                </span>
                              ) : row.status === 'solved' ? (
                                <CheckCircle2
                                  className="w-5 h-5"
                                  style={{ color: 'var(--success)' }}
                                />
                              ) : (
                                <BookMarked className="w-4 h-4 text-accent mt-0.5" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-primary break-words leading-snug">
                                {row.meta.test.name}
                              </div>
                              <div className="text-xs text-muted truncate mt-0.5">
                                {row.meta.book.lesson} · {row.meta.book.name}
                                {row.meta.unitName ? ` · ${row.meta.unitName}` : ''}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs font-mono tabular-nums text-secondary">
                                <span>{row.meta.test.questionCount} soru</span>
                                <span>·</span>
                                <span>~{row.defaultMinutes} dk</span>

                                {row.status === 'unsolved' && (
                                  <span
                                    className="px-1.5 py-0.5 rounded text-[11px] font-sans font-semibold"
                                    style={{
                                      backgroundColor: 'var(--success-soft)',
                                      color: 'var(--success)',
                                    }}
                                  >
                                    Çözülmemiş
                                  </span>
                                )}
                                {row.status === 'in_pool' && (
                                  <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-sans font-semibold"
                                    style={{
                                      backgroundColor: 'var(--info-soft)',
                                      color: 'var(--info)',
                                    }}
                                  >
                                    <Inbox className="w-3 h-3 shrink-0" />
                                    <span>Havuzda (Tarihsiz)</span>
                                  </span>
                                )}
                                {row.status === 'assigned_here' && (
                                  <span className="px-1.5 py-0.5 rounded text-[11px] font-sans font-semibold bg-accent-soft text-accent">
                                    Bu günde atanmış
                                  </span>
                                )}
                                {row.status === 'assigned_elsewhere' && (
                                  <span
                                    className="px-1.5 py-0.5 rounded text-[11px] font-sans font-semibold"
                                    style={{
                                      backgroundColor: 'var(--info-soft)',
                                      color: 'var(--info)',
                                    }}
                                  >
                                    {row.assignedDayLabel} gününe atanmış
                                  </span>
                                )}
                                {row.status === 'solved' && (
                                  <span
                                    className="px-1.5 py-0.5 rounded text-[11px] font-sans font-semibold"
                                    style={{
                                      backgroundColor: 'var(--bg-surface-muted)',
                                      color: 'var(--text-muted)',
                                    }}
                                  >
                                    Çözüldü
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Right action: Editable minutes when selected OR 1-click Move button */}
                          <div className="flex items-center justify-end gap-2 shrink-0">
                            {isSelected && row.status === 'unsolved' && (
                              <div
                                className="flex items-center gap-1.5 text-xs text-secondary"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <label className="text-[11px] text-muted">Süre:</label>
                                <input
                                  type="number"
                                  min={1}
                                  max={240}
                                  value={estMin}
                                  onChange={(e) => {
                                    const val = Math.max(1, Number(e.target.value) || 1);
                                    setCustomDurations((prev) => ({ ...prev, [testId]: val }));
                                  }}
                                  className="w-16 min-h-[36px] px-2 py-1 text-xs font-mono tabular-nums text-center rounded-lg border border-accent bg-surface text-primary"
                                />
                                <span className="text-[11px] text-muted">dk</span>
                              </div>
                            )}

                            {!isPoolTarget &&
                              (row.status === 'assigned_elsewhere' || row.status === 'in_pool') && (
                                <button
                                  type="button"
                                  onClick={() => onMoveAssignedTestToDate(row.meta, qbTargetDateISO)}
                                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-subtle bg-canvas text-xs font-semibold text-primary hover:bg-surface-hover inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <ArrowRight className="w-3.5 h-3.5 text-accent" />
                                  <span>Bu güne taşı</span>
                                </button>
                              )}

                            {isPoolTarget &&
                              row.status === 'assigned_elsewhere' &&
                              onMoveAssignedTestToPool && (
                                <button
                                  type="button"
                                  onClick={() => onMoveAssignedTestToPool(row.meta)}
                                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-subtle bg-canvas text-xs font-semibold text-primary hover:bg-surface-hover inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Inbox className="w-3.5 h-3.5 text-accent" />
                                  <span>Havuza Al</span>
                                </button>
                              )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  {filteredTestRows.length > 120 && (
                    <p className="text-xs text-muted text-center py-2">
                      İlk 120 test gösteriliyor. Daha hızlı bulmak için kitap, ünite veya arama kutusunu daralt.
                    </p>
                  )}
                </div>

                {/* Sticky Footer with Non-Blocking Warning & Atomic Save */}
                <div className="px-4 sm:px-5 py-3.5 border-t border-subtle bg-surface space-y-2.5 shrink-0">
                  {activeDayLoadInfo && selectedRows.length > 0 && (() => {
                    const pStyle = getDensityVisualStyle(
                      activeDayLoadInfo.projectedDensity.densityLevel,
                      data.settings.theme
                    );
                    const remText =
                      activeDayLoadInfo.projectedDensity.remainingFreeMinutes >= 0
                        ? `Kalan: ${formatMinutesReadable(activeDayLoadInfo.projectedDensity.remainingFreeMinutes)}`
                        : `Aşım: ${Math.abs(activeDayLoadInfo.projectedDensity.remainingFreeMinutes)} dk`;
                    return (
                      <div
                        className="px-3 py-2 rounded-lg border text-xs flex items-start gap-2"
                        style={{
                          backgroundColor: pStyle.bg,
                          borderColor: pStyle.border,
                          color: pStyle.text,
                        }}
                      >
                        {(activeDayLoadInfo.baseLoad.isRest ||
                          activeDayLoadInfo.projectedDensity.densityLevel === 'busy' ||
                          activeDayLoadInfo.projectedDensity.densityLevel === 'very_busy' ||
                          activeDayLoadInfo.projectedDensity.densityLevel === 'exceeded' ||
                          activeDayLoadInfo.projectedDensity.densityLevel === 'rest_load') && (
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        )}
                        <span className="font-medium">
                          Eklendiğinde:{' '}
                          <strong className="font-mono tabular-nums">
                            {formatDensityPct(activeDayLoadInfo.baseLoad.utilizationPct)}{' '}
                            {activeDayLoadInfo.baseLoad.densityLabel}
                          </strong>{' '}
                          →{' '}
                          <strong className="font-mono tabular-nums">
                            {formatDensityPct(activeDayLoadInfo.projectedDensity.utilizationPct)}{' '}
                            {activeDayLoadInfo.projectedDensity.densityLabel}
                          </strong>{' '}
                          olur ({remText})
                        </span>
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs sm:text-sm text-secondary font-mono tabular-nums">
                      {selectedRows.length > 0 ? (
                        <>
                          <strong className="text-primary">{selectedRows.length} test</strong> seçili
                          {' · '}~{selectedTotalMinutes} dk
                          <button
                            type="button"
                            onClick={() => setSelectedTestIds([])}
                            className="ml-2 text-xs font-sans text-muted hover:text-primary underline"
                          >
                            Temizle
                          </button>
                        </>
                      ) : (
                        <span className="font-sans text-muted">
                          Eklemek istediğin çözülmemiş testleri işaretle
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onClose}
                        className="min-h-[42px] px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="button"
                        disabled={selectedRows.length === 0}
                        onClick={handleSubmitQbAdd}
                        className="min-h-[42px] px-4 py-2 text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-45 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        {isPoolTarget ? <Inbox className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                        <span>
                          {isPoolTarget
                            ? selectedRows.length > 1
                              ? `${selectedRows.length} Testi Havuza Ekle`
                              : 'Havuza Ekle'
                            : selectedRows.length > 0
                              ? `${selectedRows.length} Testi ${qbTargetDay} Gününe Ekle`
                              : 'Test Ekle'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB C: Mock Exam Scheduling (Coach-only) */}
            {addTab === 'mock' && isCoach && onAddMockExamTask && (
              <form
                onSubmit={handleSubmitMockExamAdd}
                className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4"
              >
                {/* Segmented Mock Exam Type Picker */}
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-secondary">
                    Deneme Türü
                  </label>
                  <div
                    role="group"
                    aria-label="Deneme türü seçici"
                    className="inline-flex flex-wrap w-full sm:w-auto items-center gap-1 p-1 rounded-xl bg-surface-muted border border-subtle"
                  >
                    <button
                      type="button"
                      aria-pressed={mockExamType === 'standard_lgs'}
                      onClick={() => handleSelectMockExamType('standard_lgs')}
                      className={`flex-1 sm:flex-none min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                        mockExamType === 'standard_lgs'
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      Standart LGS
                    </button>
                    <button
                      type="button"
                      aria-pressed={mockExamType === 'branch_custom'}
                      onClick={() => handleSelectMockExamType('branch_custom')}
                      className={`flex-1 sm:flex-none min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                        mockExamType === 'branch_custom'
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      AGİS / Özel
                    </button>
                  </div>
                  <p className="text-xs text-muted">
                    {mockExamType === 'standard_lgs'
                      ? 'Standart LGS seçildiğinde 90 soru ve 155 dk (Sözel 75 + Sayısal 80) otomatik dolar.'
                      : 'AGİS / Özel seçildiğinde soru sayısını ve tahmini süreyi serbestçe belirleyebilirsin.'}
                  </p>
                </div>

                {/* Name + Date (Date disabled/not required when adding to dateless Pool) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Deneme Adı / Kaynak <span style={{ color: 'var(--warning)' }}>*</span>
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={mockExamName}
                      onChange={(e) => setMockExamName(e.target.value)}
                      placeholder={
                        mockExamType === 'standard_lgs'
                          ? 'Örn: Özdebir 2, Töder 1...'
                          : 'Örn: AGİS 4, Fen Özel Denemesi...'
                      }
                      className="w-full min-h-[44px] px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Tarih {!isPoolTarget && <span style={{ color: 'var(--warning)' }}>*</span>}
                    </label>
                    {isPoolTarget ? (
                      <div className="w-full min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-lg border border-dashed border-subtle bg-surface-muted/60 text-muted flex items-center gap-1.5 select-none">
                        <Inbox className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Tarihsiz (Havuz)</span>
                      </div>
                    ) : (
                      <input
                        type="date"
                        required
                        value={mockExamDate}
                        onChange={(e) => setMockExamDate(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 text-sm sm:text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                      />
                    )}
                  </div>
                </div>

                {/* Question Count & Estimated Duration */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Soru Sayısı {mockExamType === 'branch_custom' ? '(opsiyonel)' : ''}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={300}
                      value={mockExamQuestionsStr}
                      onChange={(e) => setMockExamQuestionsStr(e.target.value)}
                      placeholder={mockExamType === 'standard_lgs' ? '90' : 'Örn: 54 veya 20'}
                      className="w-full min-h-[44px] px-3.5 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Tahmini Süre (dk) {mockExamType === 'branch_custom' ? '(opsiyonel)' : ''}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={360}
                      value={mockExamMinutesStr}
                      onChange={(e) => setMockExamMinutesStr(e.target.value)}
                      placeholder={mockExamType === 'standard_lgs' ? '155' : 'Örn: 135 veya 30'}
                      className="w-full min-h-[44px] px-3.5 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>

                {/* Optional Short Note */}
                <div>
                  <label className="block text-sm font-medium text-secondary mb-1.5">
                    Kısa Not (opsiyonel)
                  </label>
                  <input
                    type="text"
                    value={mockExamNote}
                    onChange={(e) => setMockExamNote(e.target.value)}
                    placeholder="Örn: Sözel sonrası 10 dk mola, optik formla çöz"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                  />
                </div>

                {/* Live Percentage Density Preview (only in Belirli Güne Ata mode) */}
                {activeDayLoadInfo && (() => {
                  const mStyle = getDensityVisualStyle(
                    activeDayLoadInfo.projectedDensity.densityLevel,
                    data.settings.theme
                  );
                  const remText =
                    activeDayLoadInfo.projectedDensity.remainingFreeMinutes >= 0
                      ? `Kalan: ${formatMinutesReadable(activeDayLoadInfo.projectedDensity.remainingFreeMinutes)}`
                      : `Aşım: ${Math.abs(activeDayLoadInfo.projectedDensity.remainingFreeMinutes)} dk`;
                  return (
                    <div
                      className="px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm space-y-1"
                      style={{
                        backgroundColor: mStyle.bg,
                        borderColor: mStyle.border,
                        color: mStyle.text,
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                        <span>
                          Eklendiğinde:{' '}
                          <span className="font-mono tabular-nums">
                            {formatDensityPct(activeDayLoadInfo.baseLoad.utilizationPct)}{' '}
                            {activeDayLoadInfo.baseLoad.densityLabel}
                          </span>{' '}
                          →{' '}
                          <span className="font-mono tabular-nums">
                            {formatDensityPct(activeDayLoadInfo.projectedDensity.utilizationPct)}{' '}
                            {activeDayLoadInfo.projectedDensity.densityLabel}
                          </span>{' '}
                          olur ({remText})
                        </span>
                        <span className="text-xs font-mono tabular-nums opacity-90">
                          {Math.round(activeDayLoadInfo.baseLoad.totalPlannedMinutes)}→
                          {activeDayLoadInfo.projectedMinutes}/
                          {activeDayLoadInfo.baseLoad.freeTimeMinutes} dk
                        </span>
                      </div>
                      <div className="text-xs opacity-90">
                        {activeDayLoadInfo.projectedDensity.feedbackText}
                      </div>
                    </div>
                  );
                })()}

                <div className="pt-2 border-t border-subtle flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    disabled={!mockExamName.trim() || (!isPoolTarget && !mockExamDate)}
                    className="min-h-[44px] px-5 py-2 text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-45 inline-flex items-center gap-1.5"
                  >
                    {isPoolTarget ? (
                      <Inbox className="w-4 h-4" />
                    ) : (
                      <ClipboardCheck className="w-4 h-4" />
                    )}
                    <span>{isPoolTarget ? 'Havuza Ekle' : 'Denemeyi Plana Ekle'}</span>
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        {/* Mode: DETAIL / EDIT / MOVE */}
        {mode === 'detail' && task && (
          <form
            onSubmit={handleSubmitDetailSave}
            className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4"
          >
            {/* Status + Subject / Mock Exam Header */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {detailIsMockExam ? (
                  <>
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border"
                      style={{
                        backgroundColor: 'var(--info-soft)',
                        color: 'var(--info)',
                        borderColor: 'var(--info)',
                      }}
                    >
                      <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Deneme Sınavı</span>
                    </span>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold bg-accent-soft text-accent">
                      {getExamTypeLabel(task.examType || 'standard_lgs')}
                    </span>
                  </>
                ) : (
                  detailSubj &&
                  DetailSubjIcon && (
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border"
                      style={{
                        backgroundColor: detailSubj.bg,
                        color: detailSubj.text,
                        borderColor: detailSubj.border,
                      }}
                    >
                      <DetailSubjIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>{task.subject}</span>
                    </span>
                  )
                )}
                {task.sourceTestId && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-accent-soft text-accent border border-accent/25">
                    <BookMarked className="w-3.5 h-3.5 shrink-0" />
                    <span>Soru Bankası Bağlı</span>
                  </span>
                )}
              </div>

              {detailIsMockExam && task.completed && task.linkedExamId && onOpenMockExams ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenMockExams(task.linkedExamId);
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold bg-accent hover:bg-accent-hover text-accent-fg inline-flex items-center gap-1.5 transition-colors"
                >
                  <BarChart3 className="w-4 h-4 shrink-0" />
                  <span>Analizde Gör</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onToggleTask(task.id);
                    if ((task.sourceTestId || detailIsMockExam) && !task.completed) {
                      onClose();
                    }
                  }}
                  disabled={Boolean(task.sourceTestId && task.completed && !isCoach)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                    task.completed
                      ? 'bg-canvas border-subtle text-secondary hover:bg-surface-hover'
                      : 'bg-accent text-accent-fg border-accent hover:bg-accent-hover'
                  }`}
                >
                  {task.completed ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--success)' }} />
                      <span>Tamamlandı</span>
                    </>
                  ) : (
                    <>
                      <Circle className="w-4 h-4" />
                      <span>
                        {task.sourceTestId
                          ? 'Çözüldü İşaretle'
                          : detailIsMockExam
                            ? 'Sonuç Gir'
                            : 'Tamamla'}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Linked Question Bank Details OR Mock Exam Details OR Editable Free Task Fields */}
            {detailIsMockExam ? (
              <div className="space-y-3">
                {task.completed && detailLinkedMockSummary && (
                  <div
                    className="p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
                    style={{
                      backgroundColor: 'var(--success-soft)',
                      borderColor: 'var(--success)',
                    }}
                  >
                    <div className="font-semibold" style={{ color: 'var(--success)' }}>
                      Tamamlandı · {formatTRNumber(detailLinkedMockSummary.totalNet, 2)} Net
                      {detailLinkedMockSummary.successPct !== null
                        ? ` (%${formatTRNumber(detailLinkedMockSummary.successPct, 1)})`
                        : ''}
                    </div>
                    <div className="font-mono tabular-nums text-secondary">
                      {detailLinkedMockSummary.totalCorrect}D / {detailLinkedMockSummary.totalWrong}Y /{' '}
                      {detailLinkedMockSummary.totalBlank}B
                      {detailLinkedMockSummary.durationMinutes !== null
                        ? ` · ${detailLinkedMockSummary.durationMinutes} dk`
                        : ''}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs sm:text-sm font-medium text-secondary mb-1">
                    Deneme Adı / Kaynak
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-secondary mb-1">
                      Deneme Türü
                    </label>
                    <select
                      value={mockExamType}
                      onChange={(e) => setMockExamType(e.target.value as MockExamType)}
                      className="w-full min-h-[42px] px-2.5 py-1.5 text-sm rounded-lg border border-subtle bg-canvas text-primary"
                    >
                      <option value="standard_lgs">Standart LGS</option>
                      <option value="branch_custom">AGİS / Özel</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-secondary mb-1">
                      Soru Sayısı
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={targetQuestions}
                      onChange={(e) =>
                        setTargetQuestions(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-full min-h-[42px] px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-secondary mb-1">
                      Tahmini Süre (dk)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={estimatedMinutes}
                      onChange={(e) =>
                        setEstimatedMinutes(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-full min-h-[42px] px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium text-secondary mb-1">
                    Kısa Not
                  </label>
                  <input
                    type="text"
                    value={mockExamNote}
                    onChange={(e) => setMockExamNote(e.target.value)}
                    placeholder="Örn: Sözel sonrası 10 dk mola"
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                  />
                </div>
              </div>
            ) : task.sourceTestId ? (
              <div className="p-3.5 rounded-xl bg-canvas border border-subtle space-y-2.5">
                <div className="text-base font-bold text-primary leading-snug break-words">
                  {task.title}
                </div>
                {detailMeta && (
                  <div className="text-xs text-muted">
                    {detailMeta.book.name}
                    {detailMeta.unitName ? ` · ${detailMeta.unitName}` : ''} ·{' '}
                    {detailMeta.test.name}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-secondary">
                  {task.targetQuestions ? <span>{task.targetQuestions} soru</span> : null}
                  {task.day === 'pool' ? (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-sans font-semibold"
                      style={{ backgroundColor: 'var(--info-soft)', color: 'var(--info)' }}
                    >
                      <Inbox className="w-3 h-3 shrink-0" />
                      <span>Havuzda (Tarihsiz)</span>
                    </span>
                  ) : task.scheduledDate ? (
                    <span>Planlanan: {formatTurkishShortDate(task.scheduledDate)}</span>
                  ) : null}
                </div>

                {isCoach && (
                  <div className="pt-2 border-t border-subtle flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs sm:text-sm text-secondary">
                      <label>Tahmini Süre (dk):</label>
                      <input
                        type="number"
                        min={1}
                        max={240}
                        value={estimatedMinutes}
                        onChange={(e) =>
                          setEstimatedMinutes(Math.max(1, Number(e.target.value) || 1))
                        }
                        className="w-20 min-h-[38px] px-2.5 py-1 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-surface text-primary"
                      />
                    </div>
                    {!task.completed && task.day !== 'pool' && (
                      <button
                        type="button"
                        onClick={() => {
                          onSmartReschedule(task);
                          onClose();
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-subtle bg-surface text-xs font-semibold text-secondary hover:text-primary hover:bg-surface-hover inline-flex items-center gap-1.5"
                      >
                        <ArrowRight className="w-3.5 h-3.5 text-accent" />
                        <span>Ertesi Boş Güne Kaydır</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-secondary mb-1">
                    Görev Başlığı
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-secondary mb-1">
                      Ders
                    </label>
                    <select
                      value={subject}
                      onChange={(e) => setSubject(e.target.value as Subject)}
                      className="w-full min-h-[42px] px-2.5 py-1.5 text-sm rounded-lg border border-subtle bg-canvas text-primary"
                    >
                      {SUBJECTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-secondary mb-1">
                      Tahmini Süre (dk)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={estimatedMinutes}
                      onChange={(e) =>
                        setEstimatedMinutes(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-full min-h-[42px] px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
                    />
                  </div>
                  {!isWrittenPrep && (
                    <div>
                      <label className="block text-xs sm:text-sm font-medium text-secondary mb-1">
                        Hedef Soru
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={targetQuestions}
                        onChange={(e) =>
                          setTargetQuestions(Math.max(0, Number(e.target.value) || 0))
                        }
                        className="w-full min-h-[42px] px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
                      />
                    </div>
                  )}
                </div>
                <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isWrittenPrep}
                    onChange={(e) => {
                      setIsWrittenPrep(e.target.checked);
                      if (e.target.checked) setTargetQuestions(0);
                    }}
                    className="rounded border-subtle accent-[var(--accent)]"
                  />
                  Yazılı Hazırlık görevi
                </label>
              </div>
            )}

            {/* Coach-Only Move Control: Quick Week Days + Any Calendar Date */}
            {isCoach && (
              <div className="pt-3 border-t border-subtle space-y-2.5">
                {(() => {
                  const resolvedTaskDate = resolvePlannerTaskDateISO(task, todayISO);
                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-bold text-primary">
                          Günü / Tarihi Değiştir (Taşı)
                        </span>
                        <span className="text-xs text-muted font-mono tabular-nums">
                          Mevcut:{' '}
                          <strong className="text-secondary font-sans">
                            {task.day === 'pool'
                              ? 'Havuz'
                              : resolvedTaskDate
                                ? `${task.day} (${formatTurkishShortDate(resolvedTaskDate)})`
                                : task.day}
                          </strong>
                        </span>
                      </div>

                      {task.completed ? (
                        <p className="text-xs text-muted px-3 py-2 rounded-lg bg-canvas border border-subtle">
                          Tamamlanan görevler taşınamaz.
                          {task.completedAt
                            ? ` (Tamamlandı: ${formatTurkishShortDate(task.completedAt)})`
                            : ''}
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {currentWeekDays.map((wd) => {
                              const d = wd.dayKey;
                              const isCurrent =
                                task.day !== 'pool' && resolvedTaskDate === wd.dateISO;
                              const wdLoad = getDayLoadSummary(data, wd.dateISO, {
                                currentWeekDateSet,
                                testLookup,
                                archivedSet,
                                todayISO,
                              });
                              const wdStyle = getDensityVisualStyle(
                                wdLoad.densityLevel,
                                data.settings.theme
                              );
                              return (
                                <button
                                  key={wd.dateISO}
                                  type="button"
                                  disabled={isCurrent}
                                  onClick={() => {
                                    if (task.completed) {
                                      setMoveGuardNotice('Tamamlanan görevler taşınamaz.');
                                      return;
                                    }
                                    onMoveTask(task.id, d);
                                    onClose();
                                  }}
                                  className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1 ${
                                    isCurrent
                                      ? 'bg-accent text-accent-fg border-accent cursor-default'
                                      : 'bg-canvas border-subtle text-secondary hover:text-primary hover:bg-surface-hover'
                                  }`}
                                  title={`${d} (${formatTurkishShortDate(wd.dateISO)}) · ${formatDensityPct(wdLoad.utilizationPct)} ${wdLoad.densityLabel}`}
                                >
                                  <span>{SHORT_DAY_LABELS[d]}</span>
                                  {!isCurrent && (
                                    <span
                                      className="font-mono tabular-nums text-[10px]"
                                      style={{ color: wdStyle.text }}
                                    >
                                      {formatDensityPct(wdLoad.utilizationPct)}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                            {/* Havuza Gönder (available for ANY uncompleted task: Free, QB, or Mock Exam) */}
                            {task.day !== 'pool' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onMoveTask(task.id, 'pool');
                                  onClose();
                                }}
                                className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover inline-flex items-center gap-1.5 whitespace-nowrap"
                                title="Tarihini temizleyip Görev Havuzuna gönder"
                              >
                                <Inbox className="w-3.5 h-3.5 shrink-0" />
                                <span>Havuza Gönder</span>
                              </button>
                            )}
                          </div>

                          {/* Cross-week explicit date picker (Assign from Pool or Move to any YYYY-MM-DD) */}
                          {onMoveTaskToDate && (
                            <div className="space-y-2 pt-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <label className="text-xs font-medium text-secondary whitespace-nowrap">
                                  {task.day === 'pool' ? 'Belirli Güne Ata:' : 'Tarih Değiştir:'}
                                </label>
                                <input
                                  type="date"
                                  aria-label="Görevin taşınacağı tarih"
                                  value={detailDateInput}
                                  onChange={(e) => setDetailDateInput(e.target.value)}
                                  className="min-h-[40px] px-2.5 py-1.5 text-xs sm:text-sm font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                                />
                                <button
                                  type="button"
                                  disabled={
                                    !detailDateInput ||
                                    (task.day !== 'pool' && detailDateInput === resolvedTaskDate)
                                  }
                                  onClick={() => {
                                    if (!detailDateInput || task.completed) return;
                                    onMoveTaskToDate(task.id, detailDateInput);
                                    onClose();
                                  }}
                                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-accent bg-accent-soft text-accent text-xs font-semibold hover:opacity-90 disabled:opacity-45 inline-flex items-center gap-1.5 whitespace-nowrap"
                                >
                                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {task.day === 'pool' ? 'Bu Tarihe Ata' : 'Bu Tarihe Taşı'}
                                  </span>
                                </button>
                              </div>

                              {/^\d{4}-\d{2}-\d{2}$/.test(detailDateInput) &&
                                (task.day === 'pool' || detailDateInput !== resolvedTaskDate) &&
                                (() => {
                                  const destLoad = getDayLoadSummary(data, detailDateInput, {
                                    currentWeekDateSet,
                                    testLookup,
                                    archivedSet,
                                    excludeTestId: task.sourceTestId,
                                    todayISO,
                                  });
                                  const taskEstMin = Math.max(0, Number(estimatedMinutes) || 0);
                                  const projBreak = computeInterTaskBreakMinutes(
                                    destLoad.activeTaskCount + 1
                                  );
                                  const projMin = Math.round(
                                    destLoad.studyMinutes + taskEstMin + projBreak
                                  );
                                  const projDensity = evaluateDayDensity(
                                    projMin,
                                    destLoad.freeTimeMinutes,
                                    destLoad.densityThresholds
                                  );
                                  const pStyle = getDensityVisualStyle(
                                    projDensity.densityLevel,
                                    data.settings.theme
                                  );
                                  const remText =
                                    projDensity.remainingFreeMinutes >= 0
                                      ? `Kalan: ${formatMinutesReadable(projDensity.remainingFreeMinutes)}`
                                      : `Aşım: ${Math.abs(projDensity.remainingFreeMinutes)} dk`;
                                  return (
                                    <div
                                      className="px-3 py-2 rounded-lg border text-xs font-medium"
                                      style={{
                                        backgroundColor: pStyle.bg,
                                        borderColor: pStyle.border,
                                        color: pStyle.text,
                                      }}
                                    >
                                      {formatTurkishShortDate(detailDateInput)} (
                                      {getDayOfWeekKey(detailDateInput)}):{' '}
                                      <strong className="font-mono tabular-nums">
                                        {formatDensityPct(destLoad.utilizationPct)}{' '}
                                        {destLoad.densityLabel}
                                      </strong>{' '}
                                      →{' '}
                                      <strong className="font-mono tabular-nums">
                                        {formatDensityPct(projDensity.utilizationPct)}{' '}
                                        {projDensity.densityLabel}
                                      </strong>{' '}
                                      ({remText})
                                    </div>
                                  );
                                })()}
                            </div>
                          )}

                          {moveGuardNotice && (
                            <p className="text-xs font-medium" style={{ color: 'var(--warning)' }}>
                              {moveGuardNotice}
                            </p>
                          )}
                        </>
                      )}
                    </>
                  );
                })()}
              </div>
            )}

            {/* Footer actions */}
            <div className="pt-3 border-t border-subtle flex flex-wrap items-center justify-between gap-2">
              {isCoach ? (
                confirmDelete ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium max-w-xs" style={{ color: 'var(--warning)' }}>
                      {detailIsMockExam
                        ? task.completed || task.linkedExamId
                          ? "Planlı deneme plandan çıkarılır; Deneme & Analiz'deki gerçek sınav kaydı ve istatistikleri ASLA silinmez."
                          : 'Bu planlı deneme görevi plandan çıkarılsın mı?'
                        : task.completed
                          ? 'Tamamlanan görev plandan çıkarılır; soru bankası kaynağı ve geçmiş kayıtlar korunur.'
                          : 'Plandan çıkarılsın mı? (Soru bankası kaynağı korunur)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[38px] px-2.5 py-1 rounded-lg border border-subtle text-xs text-secondary"
                    >
                      Vazgeç
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteTask(task.id);
                        onClose();
                      }}
                      className="min-h-[38px] px-3 py-1 rounded-lg border border-subtle bg-canvas text-xs font-semibold"
                      style={{ color: 'var(--warning)' }}
                    >
                      Plandan Çıkar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium text-muted hover:text-primary hover:bg-surface-hover inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Plandan Çıkar</span>
                  </button>
                )
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] px-4 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
                >
                  Kapat
                </button>
                {(!task.sourceTestId || isCoach) && (
                  <button
                    type="submit"
                    className="min-h-[42px] px-4 py-2 text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
                  >
                    Değişiklikleri Kaydet
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
