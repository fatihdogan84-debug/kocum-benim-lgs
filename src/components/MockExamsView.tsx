import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Check,
  Clock,
  Edit3,
  Info,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppData,
  ErrorRootCause,
  MockBranch,
  MockBranchResult,
  MockExam,
  MockExamTaskPrefill,
  MockExamType,
  MockQuickErrorTag,
  Subject,
} from '../types';
import {
  AGIS_DEFAULT_BRANCH_QUESTIONS,
  AGIS_DEFAULT_TOTAL_QUESTIONS,
  calculateBranchNet,
  calculateExamScore,
  calculateMockSummary,
  createWrongReviewRecord,
  ERROR_ROOT_CAUSES,
  formatTRNumber,
  formatTurkishDate,
  formatTurkishShortDate,
  getExamType,
  getExamTypeLabel,
  getMockBranchQuestionCount,
  getMockExamDurationMinutes,
  getStudyLogLessons,
  getSubjectTargetPace,
  getTodayISO,
  isMockExamTask,
  isPaceEligibleStudyLog,
  isStandardLgsBranchDistribution,
  MOCK_BRANCHES,
  parseTRNumber,
  STANDARD_LGS_BRANCH_QUESTIONS,
  STANDARD_LGS_NUMERICAL_MINUTES,
  STANDARD_LGS_TOTAL_MINUTES,
  STANDARD_LGS_TOTAL_QUESTIONS,
  STANDARD_LGS_VERBAL_MINUTES,
  toIstanbulDateKey,
} from '../utils/calculations';
import { SubjectBreakdownCard } from './SubjectBreakdownCard';
import { getSubjectIdentity } from '../utils/subjectStyles';
import {
  WrongReviewQuickModal,
  WrongReviewQuickPrefill,
} from './WrongReviewQuickModal';

interface MockExamsViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  prefillRequest?: MockExamTaskPrefill | null;
  onClearPrefill?: () => void;
  focusExamId?: string | null;
  focusExamNonce?: number;
  onCelebrate?: (message: string, subtitle?: string) => void;
}

type ChartExamTypeFilter = 'standard_lgs' | 'branch_custom' | 'all';
type HistoryExamTypeFilter = 'all' | 'standard_lgs' | 'branch_custom';
type ChartMetricMode = 'net' | 'successPct' | 'score';

interface MockProgressionPoint {
  id: string;
  label: string;
  examName: string;
  dateFormatted: string;
  examType: MockExamType;
  branchName?: MockBranch;
  value: number;
  net: number;
  questionCount: number;
  successPct: number | null;
  score: number | null;
  isScaledPartial: boolean;
  branchContribution: number | null;
  branchMaxContribution: number | null;
  durationMinutes: number | null;
  paceMinPerQ: number | null;
}

function createStandardLgsBranchRows(): MockBranchResult[] {
  return MOCK_BRANCHES.map((branch) => ({
    branch,
    questionCount: STANDARD_LGS_BRANCH_QUESTIONS[branch],
    correct: 0,
    wrong: 0,
    blank: STANDARD_LGS_BRANCH_QUESTIONS[branch],
    durationMinutes: undefined,
  }));
}

function createAgisDefaultBranchRows(): MockBranchResult[] {
  return MOCK_BRANCHES.map((branch) => ({
    branch,
    questionCount: AGIS_DEFAULT_BRANCH_QUESTIONS[branch],
    correct: 0,
    wrong: 0,
    blank: AGIS_DEFAULT_BRANCH_QUESTIONS[branch],
    durationMinutes: undefined,
  }));
}

function parseOptionalPositiveInt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = parseTRNumber(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return Math.round(parsed);
}

function parseNonNegativeInt(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const parsed = parseTRNumber(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed);
}

export const MockExamsView: React.FC<MockExamsViewProps> = ({
  data,
  onUpdateData,
  prefillRequest,
  onClearPrefill,
  focusExamId,
  focusExamNonce,
  onCelebrate,
}) => {
  const isCoach = data.role === 'coach';
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingMockId, setEditingMockId] = useState<string | null>(null);
  const [linkedPlannerTaskId, setLinkedPlannerTaskId] = useState<string | null>(null);
  const [linkedPlannedQuestionsHint, setLinkedPlannedQuestionsHint] = useState<number | null>(null);
  const [highlightedExamId, setHighlightedExamId] = useState<string | null>(null);

  // Smart initial default for chart type & metric: Standart LGS -> Net, unless only AGİS/Özel exist
  const hasOnlyCustomInitially =
    data.mockExams.length > 0 &&
    data.mockExams.every((e) => getExamType(e) === 'branch_custom');
  const [chartExamType, setChartExamType] = useState<ChartExamTypeFilter>(
    hasOnlyCustomInitially ? 'branch_custom' : 'standard_lgs'
  );
  const [chartMetric, setChartMetric] = useState<ChartMetricMode>(
    hasOnlyCustomInitially ? 'successPct' : 'net'
  );
  const [selectedChartBranch, setSelectedChartBranch] = useState<'ALL' | MockBranch>('ALL');
  const [historyExamTypeFilter, setHistoryExamTypeFilter] = useState<HistoryExamTypeFilter>('all');
  const userPickedChartTypeRef = useRef(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  // Form states
  const [examType, setExamType] = useState<MockExamType>('standard_lgs');
  const [autoReclassifiedNotice, setAutoReclassifiedNotice] = useState<boolean>(false);
  const [name, setName] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [durationDraft, setDurationDraft] = useState<string>(String(STANDARD_LGS_TOTAL_MINUTES));
  const [verbalDurationDraft, setVerbalDurationDraft] = useState<string>(
    String(STANDARD_LGS_VERBAL_MINUTES)
  );
  const [numericalDurationDraft, setNumericalDurationDraft] = useState<string>(
    String(STANDARD_LGS_NUMERICAL_MINUTES)
  );
  const [showSessionDurations, setShowSessionDurations] = useState<boolean>(false);
  const [showBranchDurations, setShowBranchDurations] = useState<boolean>(false);
  const [autoComputeBlank, setAutoComputeBlank] = useState<boolean>(true);
  const [customTotalQuestionsDraft, setCustomTotalQuestionsDraft] = useState<string>('');
  const [applyThreeWrongPenalty, setApplyThreeWrongPenalty] = useState<boolean>(true);
  const [branches, setBranches] = useState<MockBranchResult[]>(createStandardLgsBranchRows);
  const [errorCauseCounts, setErrorCauseCounts] = useState<
    Partial<Record<ErrorRootCause, number>>
  >({});
  const [quickErrorTags, setQuickErrorTags] = useState<MockQuickErrorTag[]>([]);
  const [selectedQuickBranch, setSelectedQuickBranch] = useState<MockBranch | ''>('');
  const [notes, setNotes] = useState('');
  const [wrongModalOpen, setWrongModalOpen] = useState(false);
  const [wrongPrefill, setWrongPrefill] = useState<WrongReviewQuickPrefill | null>(null);
  const [wrongNotice, setWrongNotice] = useState<string | null>(null);

  const resetForm = () => {
    setEditingMockId(null);
    setLinkedPlannerTaskId(null);
    setLinkedPlannedQuestionsHint(null);
    setExamType('standard_lgs');
    setAutoReclassifiedNotice(false);
    setName('');
    setDate(getTodayISO());
    setDurationDraft(String(STANDARD_LGS_TOTAL_MINUTES));
    setVerbalDurationDraft(String(STANDARD_LGS_VERBAL_MINUTES));
    setNumericalDurationDraft(String(STANDARD_LGS_NUMERICAL_MINUTES));
    setShowSessionDurations(false);
    setShowBranchDurations(false);
    setAutoComputeBlank(true);
    setCustomTotalQuestionsDraft('');
    setApplyThreeWrongPenalty(true);
    setBranches(createStandardLgsBranchRows());
    setErrorCauseCounts({});
    setQuickErrorTags([]);
    setSelectedQuickBranch('');
    setNotes('');
  };

  // Pre-fill Add Form when launched from a scheduled Planner mock_exam task (timer or direct entry)
  useEffect(() => {
    if (!prefillRequest) return;
    setEditingMockId(null);
    setLinkedPlannerTaskId(prefillRequest.taskId || null);
    setLinkedPlannedQuestionsHint(
      prefillRequest.plannedQuestions && prefillRequest.plannedQuestions > 0
        ? prefillRequest.plannedQuestions
        : null
    );
    setExamType(prefillRequest.examType);
    setAutoReclassifiedNotice(false);
    setName(prefillRequest.name);
    setDate(prefillRequest.date || getTodayISO());
    setApplyThreeWrongPenalty(true);
    setAutoComputeBlank(true);
    setErrorCauseCounts({});
    setQuickErrorTags([]);
    setSelectedQuickBranch('');
    setNotes(prefillRequest.note || '');
    setShowSessionDurations(false);
    setShowBranchDurations(false);

    if (prefillRequest.examType === 'standard_lgs') {
      setBranches(createStandardLgsBranchRows());
      setCustomTotalQuestionsDraft('');
      setDurationDraft(
        prefillRequest.durationMinutes && prefillRequest.durationMinutes > 0
          ? String(prefillRequest.durationMinutes)
          : String(STANDARD_LGS_TOTAL_MINUTES)
      );
      setVerbalDurationDraft(String(STANDARD_LGS_VERBAL_MINUTES));
      setNumericalDurationDraft(String(STANDARD_LGS_NUMERICAL_MINUTES));
    } else {
      const useAgisDefault =
        !prefillRequest.plannedQuestions ||
        prefillRequest.plannedQuestions === AGIS_DEFAULT_TOTAL_QUESTIONS;
      if (useAgisDefault) {
        setBranches(createAgisDefaultBranchRows());
        setCustomTotalQuestionsDraft('');
      } else {
        setBranches(
          MOCK_BRANCHES.map((branch) => ({
            branch,
            questionCount: 0,
            correct: 0,
            wrong: 0,
            blank: 0,
            durationMinutes: undefined,
          }))
        );
        setCustomTotalQuestionsDraft(String(prefillRequest.plannedQuestions));
      }
      setDurationDraft(
        prefillRequest.durationMinutes && prefillRequest.durationMinutes > 0
          ? String(prefillRequest.durationMinutes)
          : ''
      );
      setVerbalDurationDraft('');
      setNumericalDurationDraft('');
    }

    setShowAddForm(true);
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, [prefillRequest]);

  // Focus & gently highlight a specific saved exam when navigated from "Analizde Gör"
  useEffect(() => {
    if (!focusExamId || !focusExamNonce) return;
    setHistoryExamTypeFilter('all');
    setHighlightedExamId(focusExamId);
    const scrollTimer = window.setTimeout(() => {
      const el = document.querySelector(`[data-mock-exam-id="${focusExamId}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    const clearTimer = window.setTimeout(() => {
      setHighlightedExamId((curr) => (curr === focusExamId ? null : curr));
    }, 3800);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusExamId, focusExamNonce]);

  const applyStandardLgsPreset = () => {
    setExamType('standard_lgs');
    setAutoReclassifiedNotice(false);
    setVerbalDurationDraft(String(STANDARD_LGS_VERBAL_MINUTES));
    setNumericalDurationDraft(String(STANDARD_LGS_NUMERICAL_MINUTES));
    setDurationDraft(String(STANDARD_LGS_TOTAL_MINUTES));
    setCustomTotalQuestionsDraft('');
    setBranches((prev) =>
      MOCK_BRANCHES.map((branch) => {
        const existing = prev.find((r) => r.branch === branch);
        const q = STANDARD_LGS_BRANCH_QUESTIONS[branch];
        const correct = existing?.correct ?? 0;
        const wrong = existing?.wrong ?? 0;
        const blank = autoComputeBlank
          ? Math.max(0, q - correct - wrong)
          : existing?.blank ?? Math.max(0, q - correct - wrong);
        return {
          branch,
          questionCount: q,
          correct,
          wrong,
          blank,
          durationMinutes: existing?.durationMinutes,
        };
      })
    );
  };

  const applyCustomBranchPreset = () => {
    setExamType('branch_custom');
    setAutoReclassifiedNotice(false);
    setVerbalDurationDraft('');
    setNumericalDurationDraft('');
    setDurationDraft('');
    setCustomTotalQuestionsDraft('');
    // Default new AGİS / Özel exams to 12/12/12/6/6/6 (54 questions), never overwriting saved counts in edit mode
    if (!editingMockId) {
      setBranches((prev) =>
        MOCK_BRANCHES.map((branch) => {
          const existing = prev.find((r) => r.branch === branch);
          const q = AGIS_DEFAULT_BRANCH_QUESTIONS[branch];
          const correct = Math.min(q, existing?.correct ?? 0);
          const wrong = Math.min(Math.max(0, q - correct), existing?.wrong ?? 0);
          const blank = autoComputeBlank
            ? Math.max(0, q - correct - wrong)
            : existing?.blank ?? Math.max(0, q - correct - wrong);
          return {
            branch,
            questionCount: q,
            correct,
            wrong,
            blank,
            durationMinutes: existing?.durationMinutes,
          };
        })
      );
    }
  };

  const handleZeroAllBranchQuestions = () => {
    if (examType === 'standard_lgs') {
      setAutoReclassifiedNotice(true);
    }
    setExamType('branch_custom');
    setCustomTotalQuestionsDraft('');
    setBranches((prev) =>
      prev.map((row) => ({
        ...row,
        questionCount: 0,
        correct: 0,
        wrong: 0,
        blank: 0,
        durationMinutes: undefined,
      }))
    );
  };

  const handleOpenNewForm = () => {
    if (showAddForm && !editingMockId) {
      setShowAddForm(false);
      return;
    }
    resetForm();
    setShowAddForm(true);
  };

  const handleStartEditMock = (exam: MockExam) => {
    setEditingMockId(exam.id);
    setName(exam.name);
    setDate(exam.date);
    setApplyThreeWrongPenalty(exam.applyThreeWrongPenalty ?? true);

    const branchMap = new Map(exam.branches.map((b) => [b.branch, b]));
    const mappedBranches = MOCK_BRANCHES.map((branch) => {
      const existing = branchMap.get(branch);
      if (existing) {
        return {
          branch,
          questionCount: getMockBranchQuestionCount(existing),
          correct: existing.correct,
          wrong: existing.wrong,
          blank: existing.blank,
          durationMinutes:
            typeof existing.durationMinutes === 'number' && existing.durationMinutes > 0
              ? existing.durationMinutes
              : undefined,
        };
      }
      // If an older or custom mock omitted a branch entirely, treat it as 0 questions
      return {
        branch,
        questionCount: 0,
        correct: 0,
        wrong: 0,
        blank: 0,
        durationMinutes: undefined,
      };
    });

    setExamType(getExamType(exam));
    setAutoReclassifiedNotice(false);
    setBranches(mappedBranches);

    const branchSum = mappedBranches.reduce((s, b) => s + (b.questionCount ?? 0), 0);
    if (
      typeof exam.totalQuestions === 'number' &&
      exam.totalQuestions > 0 &&
      exam.totalQuestions !== branchSum
    ) {
      setCustomTotalQuestionsDraft(String(exam.totalQuestions));
    } else {
      setCustomTotalQuestionsDraft('');
    }

    const resolvedDur = getMockExamDurationMinutes(exam);
    setDurationDraft(resolvedDur !== null ? String(resolvedDur) : '');
    setVerbalDurationDraft(
      typeof exam.verbalDurationMinutes === 'number' && exam.verbalDurationMinutes > 0
        ? String(exam.verbalDurationMinutes)
        : ''
    );
    setNumericalDurationDraft(
      typeof exam.numericalDurationMinutes === 'number' && exam.numericalDurationMinutes > 0
        ? String(exam.numericalDurationMinutes)
        : ''
    );
    setShowSessionDurations(
      Boolean(
        (exam.verbalDurationMinutes && exam.verbalDurationMinutes > 0) ||
          (exam.numericalDurationMinutes && exam.numericalDurationMinutes > 0)
      )
    );
    setShowBranchDurations(
      mappedBranches.some((b) => typeof b.durationMinutes === 'number' && b.durationMinutes > 0)
    );
    setAutoComputeBlank(false);
    setErrorCauseCounts({ ...(exam.errorCauseCounts || {}) });
    setQuickErrorTags(exam.quickErrorTags ? exam.quickErrorTags.map((t) => ({ ...t })) : []);
    setSelectedQuickBranch('');
    setNotes(exam.notes || '');
    setShowAddForm(true);
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleSessionDurationChange = (
    session: 'verbal' | 'numerical',
    value: string
  ) => {
    const nextVerbal = session === 'verbal' ? value : verbalDurationDraft;
    const nextNumerical = session === 'numerical' ? value : numericalDurationDraft;
    if (session === 'verbal') setVerbalDurationDraft(value);
    else setNumericalDurationDraft(value);

    const v = parseOptionalPositiveInt(nextVerbal) ?? 0;
    const n = parseOptionalPositiveInt(nextNumerical) ?? 0;
    if (v + n > 0) {
      setDurationDraft(String(v + n));
    } else if (!nextVerbal.trim() && !nextNumerical.trim()) {
      setDurationDraft('');
    }
  };

  const sortedMocks = useMemo(
    () => [...data.mockExams].sort((a, b) => a.date.localeCompare(b.date)),
    [data.mockExams]
  );

  const standardLgsMocks = useMemo(
    () => sortedMocks.filter((exam) => getExamType(exam) === 'standard_lgs'),
    [sortedMocks]
  );

  const branchCustomMocks = useMemo(
    () => sortedMocks.filter((exam) => getExamType(exam) === 'branch_custom'),
    [sortedMocks]
  );

  // Sync smart default after async Firestore hydration (never overrides user's explicit selection)
  useEffect(() => {
    if (userPickedChartTypeRef.current) return;
    if (standardLgsMocks.length === 0 && branchCustomMocks.length > 0) {
      setChartExamType('branch_custom');
      setChartMetric('successPct');
    } else if (standardLgsMocks.length > 0) {
      setChartExamType('standard_lgs');
      setChartMetric('net');
    }
  }, [standardLgsMocks.length, branchCustomMocks.length]);

  const handleSelectChartExamType = (nextType: ChartExamTypeFilter) => {
    userPickedChartTypeRef.current = true;
    setChartExamType(nextType);
    setChartMetric(nextType === 'standard_lgs' ? 'net' : 'successPct');
  };

  const historyFilteredMocks = useMemo(() => {
    const base =
      historyExamTypeFilter === 'standard_lgs'
        ? standardLgsMocks
        : historyExamTypeFilter === 'branch_custom'
          ? branchCustomMocks
          : sortedMocks;
    return [...base].reverse();
  }, [historyExamTypeFilter, standardLgsMocks, branchCustomMocks, sortedMocks]);

  // Branch question sum & optional custom total consistency check
  const formBranchQuestionSum = useMemo(
    () => branches.reduce((s, b) => s + Math.max(0, b.questionCount ?? 0), 0),
    [branches]
  );
  const formEffectiveTotalQuestions = useMemo(() => {
    const manual = parseOptionalPositiveInt(customTotalQuestionsDraft);
    return manual ?? formBranchQuestionSum;
  }, [customTotalQuestionsDraft, formBranchQuestionSum]);

  const formBranchWarnings = useMemo(() => {
    const warnings: Record<string, string> = {};
    for (const b of branches) {
      const q = Math.max(0, b.questionCount ?? 0);
      if (q === 0) continue; // Excluded from validation
      const sum = b.correct + b.wrong + b.blank;
      if (sum !== q) {
        warnings[b.branch] = `D+Y+B (${sum}) ≠ ${q} soru`;
      }
    }
    return warnings;
  }, [branches]);

  const formDurationParsed = parseOptionalPositiveInt(durationDraft);
  const formVerbalParsed = parseOptionalPositiveInt(verbalDurationDraft);
  const formNumericalParsed = parseOptionalPositiveInt(numericalDurationDraft);

  // Live preview of form totals via unified `calculateMockSummary` and `calculateExamScore`
  const formPreviewExam = useMemo<MockExam>(
    () => ({
      id: 'preview',
      name: name || 'Önizleme',
      date,
      examType,
      totalQuestions: formEffectiveTotalQuestions > 0 ? formEffectiveTotalQuestions : undefined,
      durationMinutes: formDurationParsed,
      verbalDurationMinutes: formVerbalParsed,
      numericalDurationMinutes: formNumericalParsed,
      branches,
      errorCauseCounts,
      applyThreeWrongPenalty,
    }),
    [
      name,
      date,
      examType,
      formEffectiveTotalQuestions,
      formDurationParsed,
      formVerbalParsed,
      formNumericalParsed,
      branches,
      errorCauseCounts,
      applyThreeWrongPenalty,
    ]
  );

  const formSummary = useMemo(() => calculateMockSummary(formPreviewExam), [formPreviewExam]);
  const formScore = useMemo(() => calculateExamScore(formPreviewExam), [formPreviewExam]);

  // Filtered exams feeding the progression chart & linked top KPI summary
  const chartFilteredMocks = useMemo(() => {
    if (chartExamType === 'standard_lgs') return standardLgsMocks;
    if (chartExamType === 'branch_custom') return branchCustomMocks;
    return sortedMocks;
  }, [chartExamType, standardLgsMocks, branchCustomMocks, sortedMocks]);

  // Count how many exams in the active tab contain each standard LGS branch (questionCount > 0)
  const activeTabBranchCounts = useMemo(() => {
    const counts: Record<MockBranch, number> = {
      Türkçe: 0,
      Matematik: 0,
      'Fen Bilimleri': 0,
      'İnkılap / Sosyal': 0,
      'Din Kültürü': 0,
      İngilizce: 0,
    };
    for (const exam of chartFilteredMocks) {
      for (const b of exam.branches) {
        if (getMockBranchQuestionCount(b) > 0) {
          counts[b.branch] = (counts[b.branch] || 0) + 1;
        }
      }
    }
    return counts;
  }, [chartFilteredMocks]);

  // 1. Net, Success (%), & LGS Score Progression Line Chart Data
  const netProgressionData = useMemo<MockProgressionPoint[]>(() => {
    const points: MockProgressionPoint[] = [];
    const useBranchSlice = selectedChartBranch !== 'ALL';

    for (const exam of chartFilteredMocks) {
      const summary = calculateMockSummary(exam);
      const examScore = calculateExamScore(exam);
      const resolvedType = getExamType(exam);

      if (!useBranchSlice) {
        const val =
          chartMetric === 'score'
            ? (examScore.totalScore ?? Number.NaN)
            : chartMetric === 'successPct'
              ? summary.successPct ?? 0
              : summary.totalNet;
        if (!Number.isFinite(val)) continue;
        points.push({
          id: exam.id,
          label: formatTurkishShortDate(exam.date),
          examName: exam.name,
          dateFormatted: formatTurkishDate(exam.date),
          examType: resolvedType,
          value: val,
          net: summary.totalNet,
          questionCount: summary.totalQuestions,
          successPct: summary.successPct,
          score: examScore.totalScore,
          isScaledPartial: examScore.isScaledPartial,
          branchContribution: null,
          branchMaxContribution: null,
          durationMinutes: summary.durationMinutes,
          paceMinPerQ: summary.avgPaceMinPerQ,
        });
      } else {
        const b = exam.branches.find((row) => row.branch === selectedChartBranch);
        if (!b) continue;
        // Strictly include only exams where the selected subject has questionCount > 0
        const qCount = getMockBranchQuestionCount(b);
        if (qCount <= 0) continue;
        const bNet = calculateBranchNet(b, summary.applyThreeWrongPenalty);
        const bPct = Math.round((bNet / qCount) * 1000) / 10;
        const contrib = examScore.subjectContributions[selectedChartBranch];
        // ONLY use explicit per-subject durationMinutes (never divide total exam duration)
        const bDur =
          typeof b.durationMinutes === 'number' && b.durationMinutes > 0
            ? Math.round(b.durationMinutes)
            : null;
        const bPace =
          bDur !== null ? Math.round((bDur / qCount) * 100) / 100 : null;
        const val =
          chartMetric === 'score'
            ? (contrib ? contrib.netContribution : Number.NaN)
            : chartMetric === 'successPct'
              ? bPct
              : bNet;
        if (!Number.isFinite(val)) continue;
        points.push({
          id: exam.id,
          label: formatTurkishShortDate(exam.date),
          examName: exam.name,
          dateFormatted: formatTurkishDate(exam.date),
          examType: resolvedType,
          branchName: selectedChartBranch,
          value: val,
          net: bNet,
          questionCount: qCount,
          successPct: bPct,
          score: examScore.totalScore,
          isScaledPartial: examScore.isScaledPartial,
          branchContribution: contrib ? contrib.netContribution : null,
          branchMaxContribution: contrib ? contrib.maxContribution : null,
          durationMinutes: bDur,
          paceMinPerQ: bPace,
        });
      }
    }
    return points;
  }, [chartFilteredMocks, selectedChartBranch, chartMetric]);

  const hasMixedSubjectQuestionCounts = useMemo(() => {
    if (selectedChartBranch === 'ALL') return false;
    if (chartExamType !== 'all' && chartExamType !== 'branch_custom') return false;
    const distinctCounts = new Set(netProgressionData.map((pt) => pt.questionCount));
    return distinctCounts.size > 1;
  }, [selectedChartBranch, chartExamType, netProgressionData]);

  // Dynamic Y-Axis Domain recalculated cleanly for metric & filtered data range
  const chartYAxisDomain = useMemo<[number, number]>(() => {
    if (chartMetric === 'successPct') {
      return [0, 100];
    }
    if (chartMetric === 'score' && selectedChartBranch === 'ALL') {
      if (netProgressionData.length === 0) return [100, 500];
      let minVal = Infinity;
      let maxVal = -Infinity;
      for (const pt of netProgressionData) {
        if (pt.value < minVal) minVal = pt.value;
        if (pt.value > maxVal) maxVal = pt.value;
      }
      if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return [100, 500];
      const span = Math.max(20, maxVal - minVal);
      const pad = Math.max(15, Math.ceil(span * 0.2));
      const lower = Math.max(100, Math.floor((minVal - pad) / 10) * 10);
      const upper = Math.min(500, Math.ceil((maxVal + pad) / 10) * 10);
      return upper > lower ? [lower, upper] : [Math.max(100, lower - 20), Math.min(500, upper + 20)];
    }
    if (netProgressionData.length === 0) {
      return [0, STANDARD_LGS_TOTAL_QUESTIONS];
    }
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const pt of netProgressionData) {
      if (pt.value < minVal) minVal = pt.value;
      if (pt.value > maxVal) maxVal = pt.value;
    }
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
      return [0, STANDARD_LGS_TOTAL_QUESTIONS];
    }
    const span = Math.max(1, maxVal - minVal);
    const pad = Math.max(2, Math.ceil(span * 0.18));
    const lower = minVal < 0 ? Math.floor(minVal - pad) : Math.max(0, Math.floor(minVal - pad));
    const rawUpper = Math.ceil(maxVal + pad);
    const upper = rawUpper > lower ? rawUpper : lower + 5;
    return [lower, upper];
  }, [chartMetric, selectedChartBranch, netProgressionData]);

  // Dynamic KPI & Reference Line stats strictly bound to the active chart filter
  const chartSummaryStats = useMemo(() => {
    const baseScopeLabel =
      chartExamType === 'standard_lgs'
        ? 'Standart LGS'
        : chartExamType === 'branch_custom'
          ? 'AGİS / Özel'
          : 'Tüm Denemeler';
    const scopeLabel =
      selectedChartBranch === 'ALL'
        ? baseScopeLabel
        : `${baseScopeLabel} · ${selectedChartBranch}`;

    if (netProgressionData.length === 0) {
      return {
        scopeLabel,
        count: 0,
        timedCount: 0,
        avgNet: null as number | null,
        avgSuccessPct: null as number | null,
        avgScore: null as number | null,
        avgBranchContribution: null as number | null,
        bestScorePoint: null as MockProgressionPoint | null,
        avgMetricValue: null as number | null,
        avgPaceMinPerQ: null as number | null,
        bestPoint: null as MockProgressionPoint | null,
        latestPoint: null as MockProgressionPoint | null,
        lastDelta: null as number | null,
      };
    }

    let netSum = 0;
    let pctSum = 0;
    let pctCount = 0;
    let scoreSum = 0;
    let scoreCount = 0;
    let contribSum = 0;
    let contribCount = 0;
    let timedMinutes = 0;
    let timedQuestions = 0;
    let timedCount = 0;
    let bestPoint = netProgressionData[0];
    let bestScorePoint: MockProgressionPoint | null = null;

    for (const pt of netProgressionData) {
      netSum += pt.net;
      if (pt.successPct !== null) {
        pctSum += pt.successPct;
        pctCount += 1;
      }
      if (pt.score !== null) {
        scoreSum += pt.score;
        scoreCount += 1;
        if (!bestScorePoint || (bestScorePoint.score ?? -Infinity) < pt.score) {
          bestScorePoint = pt;
        }
      }
      if (pt.branchContribution !== null) {
        contribSum += pt.branchContribution;
        contribCount += 1;
      }
      if (pt.durationMinutes !== null && pt.durationMinutes > 0 && pt.questionCount > 0) {
        timedMinutes += pt.durationMinutes;
        timedQuestions += pt.questionCount;
        timedCount += 1;
      }
      if (pt.value > bestPoint.value) {
        bestPoint = pt;
      }
    }

    const avgNet = Math.round((netSum / netProgressionData.length) * 100) / 100;
    const avgSuccessPct =
      pctCount > 0 ? Math.round((pctSum / pctCount) * 10) / 10 : null;
    const avgScore =
      scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 100) / 100 : null;
    const avgBranchContribution =
      contribCount > 0 ? Math.round((contribSum / contribCount) * 100) / 100 : null;
    const avgMetricValue =
      chartMetric === 'score'
        ? selectedChartBranch === 'ALL'
          ? avgScore
          : avgBranchContribution
        : chartMetric === 'successPct'
          ? avgSuccessPct
          : avgNet;
    const avgPaceMinPerQ =
      timedQuestions > 0 && timedMinutes > 0
        ? Math.round((timedMinutes / timedQuestions) * 100) / 100
        : null;

    const latestPoint = netProgressionData[netProgressionData.length - 1];
    const prevPoint =
      netProgressionData.length >= 2
        ? netProgressionData[netProgressionData.length - 2]
        : null;
    const lastDelta =
      prevPoint !== null
        ? Math.round((latestPoint.value - prevPoint.value) * 100) / 100
        : null;

    return {
      scopeLabel,
      count: netProgressionData.length,
      timedCount,
      avgNet,
      avgSuccessPct,
      avgScore,
      avgBranchContribution,
      bestScorePoint,
      avgMetricValue,
      avgPaceMinPerQ,
      bestPoint,
      latestPoint,
      lastDelta,
    };
  }, [netProgressionData, chartExamType, selectedChartBranch, chartMetric]);

  // 2. Pace (dk/soru) & Accuracy (%) by Subject (pace-eligible Study Logs & explicitly timed Mock Branches)
  const paceAccuracyData = useMemo(() => {
    const acc: Record<
      string,
      { minutes: number; questions: number; correct: number; targetPace: number }
    > = {};

    const ensure = (subj: Subject) => {
      if (!acc[subj]) {
        acc[subj] = {
          minutes: 0,
          questions: 0,
          correct: 0,
          targetPace: getSubjectTargetPace(subj, data.settings.paceTargets),
        };
      }
    };

    for (const log of data.studyLogs) {
      if (!isPaceEligibleStudyLog(log)) continue;
      ensure(log.subject);
      acc[log.subject].minutes += log.durationMinutes;
      acc[log.subject].questions += log.totalQuestions;
      acc[log.subject].correct += log.correct;
    }

    for (const exam of data.mockExams) {
      for (const b of exam.branches) {
        const declaredQ = getMockBranchQuestionCount(b);
        const enteredQ = b.correct + b.wrong + b.blank;
        if (declaredQ === 0 && enteredQ === 0) continue;
        const qCount = enteredQ > 0 ? enteredQ : declaredQ;
        // ONLY use explicit per-branch duration (never artificially divide total exam duration)
        if (qCount <= 0 || !b.durationMinutes || b.durationMinutes <= 0) continue;
        const key: Subject =
          b.branch === 'İnkılap / Sosyal'
            ? 'Sosyal Bilgiler / İnkılap'
            : (b.branch as Subject);
        ensure(key);
        acc[key].minutes += b.durationMinutes;
        acc[key].questions += qCount;
        acc[key].correct += b.correct;
      }
    }

    return Object.entries(acc)
      .filter(([, v]) => v.questions > 0 && v.minutes > 0)
      .map(([subj, v]) => ({
        subject: subj.replace('Sosyal Bilgiler / İnkılap', 'Sosyal/İnk.'),
        avgPace: Math.round((v.minutes / v.questions) * 100) / 100,
        targetPace: v.targetPace,
        accuracyPct: Math.round((v.correct / v.questions) * 100),
        questions: v.questions,
      }));
  }, [data.studyLogs, data.mockExams, data.settings.paceTargets]);

  // 3. Error Root Cause Distribution (Study Logs + Mock Exams)
  const errorCauseData = useMemo(() => {
    const counts: Record<ErrorRootCause, number> = {
      'Bilgi Eksiği': 0,
      'Okuma / Paragraf Hatası': 0,
      'İşlem / Dikkat Hatası': 0,
      'Yeni Nesil Yorum': 0,
      'Süre Yetmedi': 0,
    };

    for (const log of data.studyLogs) {
      if (!isPaceEligibleStudyLog(log)) continue;
      for (const c of log.errorCauses) {
        counts[c] = (counts[c] || 0) + Math.max(1, log.wrong);
      }
    }
    for (const exam of data.mockExams) {
      for (const [cause, cnt] of Object.entries(exam.errorCauseCounts || {})) {
        if (cnt && cnt > 0 && cause in counts) {
          counts[cause as ErrorRootCause] += cnt;
        }
      }
    }

    return Object.entries(counts)
      .map(([causeName, count]) => ({ name: causeName, count }))
      .sort((a, b) => b.count - a.count);
  }, [data.studyLogs, data.mockExams]);

  const top3Causes = errorCauseData.filter((c) => c.count > 0).slice(0, 3);

  // 4. Lessons Learned Frequency (from multi-select Study Logs)
  const lessonsLearnedStats = useMemo(() => {
    const map: Record<string, { count: number; subjects: Set<string> }> = {};
    for (const log of data.studyLogs) {
      for (const lesson of getStudyLogLessons(log)) {
        if (!map[lesson]) {
          map[lesson] = { count: 0, subjects: new Set() };
        }
        map[lesson].count += 1;
        map[lesson].subjects.add(log.subject);
      }
    }
    const items = Object.entries(map)
      .map(([lesson, info]) => ({
        lesson,
        count: info.count,
        subjects: Array.from(info.subjects),
      }))
      .sort((a, b) => b.count - a.count);

    const maxCount = items.length ? items[0].count : 1;
    return { items, maxCount, totalTags: items.reduce((s, i) => s + i.count, 0) };
  }, [data.studyLogs]);

  const updateBranchField = (
    idx: number,
    field: 'questionCount' | 'correct' | 'wrong' | 'blank' | 'durationMinutes',
    value: string
  ) => {
    const nextBranches = branches.map((row, i) => {
      if (i !== idx) return row;

      if (field === 'durationMinutes') {
        return {
          ...row,
          durationMinutes: parseOptionalPositiveInt(value),
        };
      }

      const num = parseNonNegativeInt(value);

      if (field === 'questionCount') {
        if (num === 0) {
          return {
            ...row,
            questionCount: 0,
            correct: 0,
            wrong: 0,
            blank: 0,
            durationMinutes: undefined,
          };
        }
        const nextBlank = autoComputeBlank
          ? Math.max(0, num - row.correct - row.wrong)
          : row.blank;
        return {
          ...row,
          questionCount: num,
          blank: nextBlank,
        };
      }

      const q = Math.max(0, row.questionCount ?? 0);
      if (field === 'correct') {
        const nextBlank =
          autoComputeBlank && q > 0 ? Math.max(0, q - num - row.wrong) : row.blank;
        return { ...row, correct: num, blank: nextBlank };
      }
      if (field === 'wrong') {
        const nextBlank =
          autoComputeBlank && q > 0 ? Math.max(0, q - row.correct - num) : row.blank;
        return { ...row, wrong: num, blank: nextBlank };
      }
      return { ...row, blank: num };
    });

    setBranches(nextBranches);

    if (
      field === 'questionCount' &&
      examType === 'standard_lgs' &&
      !isStandardLgsBranchDistribution(
        nextBranches,
        parseOptionalPositiveInt(customTotalQuestionsDraft)
      )
    ) {
      setExamType('branch_custom');
      setAutoReclassifiedNotice(true);
    }
  };

  const handleCustomTotalQuestionsChange = (value: string) => {
    setCustomTotalQuestionsDraft(value);
    const parsed = parseOptionalPositiveInt(value);
    if (
      examType === 'standard_lgs' &&
      parsed !== undefined &&
      parsed !== STANDARD_LGS_TOTAL_QUESTIONS
    ) {
      setExamType('branch_custom');
      setAutoReclassifiedNotice(true);
    }
  };

  const handleSaveMock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const cleanedBranches: MockBranchResult[] = branches.map((b) => {
      const q = Math.max(0, Math.round(b.questionCount ?? 0));
      const dur =
        typeof b.durationMinutes === 'number' && b.durationMinutes > 0
          ? Math.round(b.durationMinutes)
          : undefined;
      return {
        branch: b.branch,
        questionCount: q,
        correct: q === 0 ? 0 : Math.max(0, Math.round(b.correct)),
        wrong: q === 0 ? 0 : Math.max(0, Math.round(b.wrong)),
        blank: q === 0 ? 0 : Math.max(0, Math.round(b.blank)),
        ...(dur !== undefined ? { durationMinutes: dur } : {}),
      };
    });

    const totalQ =
      formEffectiveTotalQuestions > 0 ? Math.round(formEffectiveTotalQuestions) : undefined;
    const resolvedDur =
      formDurationParsed ??
      ((formVerbalParsed ?? 0) + (formNumericalParsed ?? 0) > 0
        ? (formVerbalParsed ?? 0) + (formNumericalParsed ?? 0)
        : undefined);

    const finalExamType: MockExamType =
      examType === 'standard_lgs' && isStandardLgsBranchDistribution(cleanedBranches, totalQ)
        ? 'standard_lgs'
        : 'branch_custom';

    const payload: MockExam = {
      id: editingMockId ?? `me-${Date.now()}`,
      name: name.trim(),
      date,
      examType: finalExamType,
      ...(totalQ !== undefined ? { totalQuestions: totalQ } : {}),
      ...(resolvedDur !== undefined
        ? { durationMinutes: resolvedDur, totalDurationMinutes: resolvedDur }
        : {}),
      ...(formVerbalParsed !== undefined ? { verbalDurationMinutes: formVerbalParsed } : {}),
      ...(formNumericalParsed !== undefined
        ? { numericalDurationMinutes: formNumericalParsed }
        : {}),
      branches: cleanedBranches,
      errorCauseCounts,
      ...(quickErrorTags.length > 0 ? { quickErrorTags } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      applyThreeWrongPenalty,
    };

    const savedSummary = calculateMockSummary(payload);
    const completedTaskId = !editingMockId ? linkedPlannerTaskId : null;
    const todayISO = getTodayISO();

    if (editingMockId) {
      onUpdateData((prev) => ({
        ...prev,
        mockExams: prev.mockExams.map((m) => (m.id === editingMockId ? payload : m)),
      }));
    } else {
      // Single atomic _rev + runTransaction update: save MockExam and (if linked) complete PlannerTask
      onUpdateData((prev) => ({
        ...prev,
        mockExams: [...prev.mockExams, payload],
        ...(completedTaskId
          ? {
              plannerTasks: prev.plannerTasks.map((t) =>
                t.id === completedTaskId
                  ? {
                      ...t,
                      completed: true,
                      linkedExamId: payload.id,
                      completedAt: toIstanbulDateKey(payload.date) || todayISO,
                      completedDurationMinutes: resolvedDur ?? t.completedDurationMinutes,
                      completedCorrect: savedSummary.totalCorrect,
                      completedWrong: savedSummary.totalWrong,
                      completedBlank: savedSummary.totalBlank,
                    }
                  : t
              ),
            }
          : {}),
      }));

      if (completedTaskId) {
        const pctPart =
          savedSummary.successPct !== null
            ? ` · %${formatTRNumber(savedSummary.successPct, 1)}`
            : '';
        onCelebrate?.(
          'Deneme tamamlandı ve kaydedildi!',
          `${payload.name} · ${formatTRNumber(savedSummary.totalNet, 2)} Net${pctPart}`
        );
      }
    }

    resetForm();
    onClearPrefill?.();
    setShowAddForm(false);
  };

  const handleDeleteMock = (id: string) => {
    if (!isCoach) return;
    const hadLinkedTask = data.plannerTasks.some(
      (t) => isMockExamTask(t) && t.linkedExamId === id
    );
    onUpdateData((prev) => ({
      ...prev,
      mockExams: prev.mockExams.filter((m) => m.id !== id),
      plannerTasks: prev.plannerTasks.map((t) =>
        isMockExamTask(t) && t.linkedExamId === id
          ? { ...t, linkedExamId: undefined }
          : t
      ),
    }));
    if (hadLinkedTask) {
      setWrongNotice(
        'Deneme kaydı silindi ve haftalık plandaki görev bağlantısı temizlendi.'
      );
      window.setTimeout(() => setWrongNotice(null), 4200);
    }
    if (editingMockId === id) {
      resetForm();
      onClearPrefill?.();
      setShowAddForm(false);
    }
  };

  const barColors = ['#2563eb', '#0ea5e9', '#6366f1', '#14b8a6', '#d97706'];
  const manualTotalMismatch =
    Boolean(customTotalQuestionsDraft.trim()) &&
    formEffectiveTotalQuestions !== formBranchQuestionSum;

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <p className="text-sm text-muted">
            Resmi 6 Branş LGS Yapısı · Değişken Soru &amp; Süre Destekli Net, Başarı (%) ve Hız Analizi
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
            Deneme Sınavı ve Analiz
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={() => {
              setWrongPrefill(null);
              setWrongModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-sm sm:text-base font-medium rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4 text-accent shrink-0" />
            Yanlış Tekrara Ekle
          </button>
          <button
            type="button"
            onClick={handleOpenNewForm}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-sm sm:text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Yeni Deneme Ekle
          </button>
        </div>
      </div>

      {wrongNotice && (
        <div
          className="px-4 py-3 rounded-xl border text-sm font-medium"
          style={{
            backgroundColor: 'var(--success-soft)',
            color: 'var(--success)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {wrongNotice}
        </div>
      )}

      {/* Add / Edit Mock Exam Form */}
      {showAddForm && (
        <form
          ref={formRef}
          onSubmit={handleSaveMock}
          className="bg-surface border border-subtle rounded-xl p-4 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="text-lg font-bold text-primary">
              {editingMockId
                ? 'Deneme Sınavını Düzenle'
                : linkedPlannerTaskId
                  ? 'Planlı Deneme Sonucu Girişi'
                  : 'Yeni Deneme Sınavı Kaydı'}
            </div>
            <button
              type="button"
              onClick={() => {
                resetForm();
                onClearPrefill?.();
                setShowAddForm(false);
              }}
              aria-label="Formu kapat"
              className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {linkedPlannerTaskId && !editingMockId && (
            <div
              className="px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2"
              style={{
                backgroundColor: 'var(--info-soft)',
                borderColor: 'var(--info)',
                color: 'var(--info)',
              }}
            >
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <strong>Planlı deneme görevi bağlı:</strong> Ders bazlı D/Y/B sonuçlarını girip
                kaydettiğinde haftalık plandaki deneme görevi otomatik tamamlandı olarak işaretlenir.
                Kaydetmeden çıkarsan görev tamamlanmamış kalır.
                {examType === 'branch_custom' && linkedPlannedQuestionsHint && (
                  <span className="block mt-1 opacity-90">
                    Planlanan hedef: {linkedPlannedQuestionsHint} soru — sınavdaki derslerin soru
                    sayılarını aşağıdan girebilirsin.
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Quick Preset Bar */}
          <div className="p-3.5 rounded-xl bg-canvas border border-subtle space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-secondary">Deneme Şablonu ve Türü</div>
                <p className="text-xs text-muted">
                  Standart 90 soruluk LGS veya değişken sorulu AGİS / Özel deneme seçin.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={applyStandardLgsPreset}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap ${
                    examType === 'standard_lgs'
                      ? 'bg-accent text-accent-fg border-accent'
                      : 'bg-surface border-subtle text-secondary hover:text-primary'
                  }`}
                >
                  Standart LGS (90s · 155 dk)
                </button>
                <button
                  type="button"
                  onClick={applyCustomBranchPreset}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap ${
                    examType === 'branch_custom'
                      ? 'bg-accent text-accent-fg border-accent'
                      : 'bg-surface border-subtle text-secondary hover:text-primary'
                  }`}
                >
                  {editingMockId ? 'AGİS / Özel' : 'AGİS / Özel (54s)'}
                </button>
                {examType === 'branch_custom' && (
                  <button
                    type="button"
                    onClick={handleZeroAllBranchQuestions}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium border border-subtle bg-surface text-secondary hover:text-primary whitespace-nowrap"
                  >
                    Tüm Dersleri 0 Yap
                  </button>
                )}
              </div>
            </div>
            {autoReclassifiedNotice && (
              <div
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-subtle"
                style={{
                  backgroundColor: 'var(--info-soft)',
                  color: 'var(--info)',
                }}
              >
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>Soru dağılımı değiştiği için AGİS / Özel olarak sınıflandırıldı</span>
              </div>
            )}
          </div>

          {/* General Info Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Deneme Adı
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Örn: Özdebir 2 veya AGİS 4"
                className="w-full min-h-[42px] px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">Tarih</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Toplam Süre (dk, ops.)
              </label>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Opsiyonel (boş = girilmedi)"
                value={durationDraft}
                onChange={(e) => setDurationDraft(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary placeholder:text-xs"
              />
            </div>
          </div>

          {/* Auto Total Questions + Optional Session Durations Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 rounded-xl bg-canvas border border-subtle">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-secondary">Toplam Soru Sayısı</div>
                <div className="text-sm font-mono tabular-nums text-primary mt-0.5">
                  Dersler toplamı:{' '}
                  <strong className="text-accent">{formBranchQuestionSum} soru</strong>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-muted whitespace-nowrap">Özel toplam:</label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder={String(formBranchQuestionSum)}
                  value={customTotalQuestionsDraft}
                  onChange={(e) => handleCustomTotalQuestionsChange(e.target.value)}
                  aria-label="Özel toplam soru sayısı"
                  className="w-20 min-h-[38px] px-2.5 py-1 text-right text-sm font-mono tabular-nums rounded-lg border border-subtle bg-surface text-primary"
                />
              </div>
              {manualTotalMismatch && (
                <div
                  className="w-full text-xs flex items-center gap-1.5 mt-1"
                  style={{ color: 'var(--warning)' }}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Girilen toplam soru ({formEffectiveTotalQuestions}), ders soru toplamından (
                    {formBranchQuestionSum}) farklı.
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowSessionDurations((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline min-h-[34px]"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {showSessionDurations
                      ? 'Sözel / Sayısal Oturum Sürelerini Gizle'
                      : 'Sözel / Sayısal Oturum Süresi Gir (ops.)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowBranchDurations((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-secondary hover:text-primary min-h-[34px]"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>
                    {showBranchDurations ? 'Ders Sürelerini Gizle' : 'Ders Bazlı Süre (ops.)'}
                  </span>
                </button>
              </div>

              {showSessionDurations && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="block text-xs text-muted mb-1">Sözel Süre (dk)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Örn: 75"
                      value={verbalDurationDraft}
                      onChange={(e) => handleSessionDurationChange('verbal', e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-surface text-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted mb-1">Sayısal Süre (dk)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Örn: 80"
                      value={numericalDurationDraft}
                      onChange={(e) => handleSessionDurationChange('numerical', e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-surface text-primary"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3Y=1D Toggle + Auto Blank Toggle + Live Summary Preview */}
          <div className="p-3.5 rounded-xl bg-canvas border border-subtle space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none min-h-[34px]">
                  <input
                    type="checkbox"
                    checked={applyThreeWrongPenalty}
                    onChange={(e) => setApplyThreeWrongPenalty(e.target.checked)}
                    className="w-4 h-4 rounded accent-[var(--accent)]"
                  />
                  <span className="text-sm font-medium text-primary">
                    3 Yanlış = 1 Doğru (LGS kuralı)
                  </span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none min-h-[34px]">
                  <input
                    type="checkbox"
                    checked={autoComputeBlank}
                    onChange={(e) => setAutoComputeBlank(e.target.checked)}
                    className="w-4 h-4 rounded accent-[var(--accent)]"
                  />
                  <span className="text-sm text-secondary">
                    Boşları otomatik hesapla (Soru − D − Y)
                  </span>
                </label>
              </div>
            </div>

            <div className="pt-2 border-t border-subtle space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm font-mono tabular-nums text-secondary">
                <span>
                  Canlı Özet:{' '}
                  <strong className="text-accent">
                    {formatTRNumber(formSummary.totalNet, 2)} Net
                  </strong>
                </span>
                <span>
                  · {formatTRNumber(formSummary.totalNet, 2)} / {formSummary.totalQuestions} soru
                </span>
                {formSummary.successPct !== null && (
                  <span className="font-semibold text-primary">
                    · %{formatTRNumber(formSummary.successPct, 1)} başarı
                  </span>
                )}
                <span className="inline-flex flex-wrap items-center gap-1.5 font-semibold text-primary">
                  · Tahmini Puan:{' '}
                  <strong className="text-accent">
                    {formScore.totalScore !== null
                      ? `${formatTRNumber(formScore.totalScore, 2)} / 500`
                      : '—'}
                  </strong>
                  {formScore.isScaledPartial && (
                    <span
                      className="px-1.5 py-0.5 rounded text-[11px] font-medium whitespace-nowrap"
                      style={{
                        backgroundColor: 'var(--info-soft)',
                        color: 'var(--info)',
                      }}
                    >
                      Ölçekli · {formScore.totalQuestions} soru
                    </span>
                  )}
                </span>
                <span>
                  ·{' '}
                  {formSummary.avgPaceMinPerQ !== null && formSummary.durationMinutes !== null ? (
                    <>
                      Tahmini ortalama hız:{' '}
                      <strong className="text-primary">
                        {formatTRNumber(formSummary.avgPaceMinPerQ, 2)} dk/soru
                      </strong>{' '}
                      ({formSummary.durationMinutes} dk)
                    </>
                  ) : (
                    <span className="text-muted">Süre girilmedi</span>
                  )}
                </span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                MEB yapısal katsayılarıyla (TR/MAT/FEN: 4, diğerleri: 1) 200 taban + 300 ağırlıklı
                net üzerinden hesaplanır. Gerçek LGS puanı standart sapmaya göre küçük farklılık
                gösterebilir.
              </p>
            </div>
          </div>

          {/* 6-Branch Responsive Entry: Desktop Table (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-subtle text-xs text-muted">
                  <th className="py-2 pr-3 font-semibold">Branş</th>
                  <th className="py-2 px-2 font-semibold text-right">Soru</th>
                  <th className="py-2 px-2 font-semibold text-right">Doğru</th>
                  <th className="py-2 px-2 font-semibold text-right">Yanlış</th>
                  <th className="py-2 px-2 font-semibold text-right">Boş</th>
                  {showBranchDurations && (
                    <th className="py-2 px-2 font-semibold text-right">Süre (dk)</th>
                  )}
                  <th className="py-2 px-2 font-semibold text-right">Net / %</th>
                  <th className="py-2 pl-2 font-semibold text-right">Puan Katkısı</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {branches.map((b, idx) => {
                  const q = Math.max(0, b.questionCount ?? 0);
                  const excluded = q === 0;
                  const warn = formBranchWarnings[b.branch];
                  const bNet = excluded ? 0 : calculateBranchNet(b, applyThreeWrongPenalty);
                  const bPct = !excluded && q > 0 ? Math.round((bNet / q) * 1000) / 10 : null;
                  const contrib = formScore.subjectContributions[b.branch];

                  return (
                    <tr key={b.branch} className={excluded ? 'opacity-55' : ''}>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-primary whitespace-nowrap">
                          {b.branch}
                          {excluded && (
                            <span className="ml-1.5 text-[11px] font-normal text-muted">
                              (Hariç)
                            </span>
                          )}
                        </div>
                        {warn && (
                          <div
                            className="text-[11px] font-mono mt-0.5 flex items-center gap-1"
                            style={{ color: 'var(--warning)' }}
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>{warn}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          aria-label={`${b.branch} soru sayısı`}
                          value={q}
                          onChange={(e) =>
                            updateBranchField(idx, 'questionCount', e.target.value)
                          }
                          className="w-18 min-h-[38px] px-2 py-1 text-right text-sm font-mono tabular-nums rounded-md border border-accent/40 bg-canvas text-primary font-semibold"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          disabled={excluded}
                          aria-label={`${b.branch} doğru`}
                          value={b.correct}
                          onChange={(e) => updateBranchField(idx, 'correct', e.target.value)}
                          className="w-18 min-h-[38px] px-2 py-1 text-right text-sm font-mono tabular-nums rounded-md border border-subtle bg-canvas text-primary disabled:opacity-50"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          disabled={excluded}
                          aria-label={`${b.branch} yanlış`}
                          value={b.wrong}
                          onChange={(e) => updateBranchField(idx, 'wrong', e.target.value)}
                          className="w-18 min-h-[38px] px-2 py-1 text-right text-sm font-mono tabular-nums rounded-md border border-subtle bg-canvas text-primary disabled:opacity-50"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          disabled={excluded}
                          aria-label={`${b.branch} boş`}
                          value={b.blank}
                          onChange={(e) => updateBranchField(idx, 'blank', e.target.value)}
                          className="w-18 min-h-[38px] px-2 py-1 text-right text-sm font-mono tabular-nums rounded-md border border-subtle bg-canvas text-primary disabled:opacity-50"
                        />
                      </td>
                      {showBranchDurations && (
                        <td className="py-2.5 px-2 text-right">
                          <input
                            type="text"
                            inputMode="numeric"
                            disabled={excluded}
                            placeholder="—"
                            aria-label={`${b.branch} süre`}
                            value={b.durationMinutes ?? ''}
                            onChange={(e) =>
                              updateBranchField(idx, 'durationMinutes', e.target.value)
                            }
                            className="w-20 min-h-[38px] px-2 py-1 text-right text-sm font-mono tabular-nums rounded-md border border-subtle bg-canvas text-primary disabled:opacity-50"
                          />
                        </td>
                      )}
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {excluded ? (
                          <span className="text-xs text-muted">—</span>
                        ) : (
                          <div>
                            <div className="font-semibold text-accent">
                              {formatTRNumber(bNet, 2)}
                            </div>
                            {bPct !== null && (
                              <div className="text-[11px] text-muted">
                                %{formatTRNumber(bPct, 1)}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {excluded || !contrib ? (
                          <span className="text-xs text-muted">—</span>
                        ) : (
                          <div>
                            <div className="font-semibold text-primary">
                              {contrib.netContribution >= 0 ? '+' : ''}
                              {formatTRNumber(contrib.netContribution, 2)}
                            </div>
                            <div className="text-[11px] text-muted">
                              / {formatTRNumber(contrib.maxContribution, 2)}
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 6-Branch Responsive Entry: Mobile Vertical Cards (< 768px, zero horizontal overflow) */}
          <div className="md:hidden space-y-2.5">
            {branches.map((b, idx) => {
              const q = Math.max(0, b.questionCount ?? 0);
              const excluded = q === 0;
              const warn = formBranchWarnings[b.branch];
              const bNet = excluded ? 0 : calculateBranchNet(b, applyThreeWrongPenalty);
              const bPct = !excluded && q > 0 ? Math.round((bNet / q) * 1000) / 10 : null;
              const contrib = formScore.subjectContributions[b.branch];

              return (
                <div
                  key={b.branch}
                  className={`p-3 rounded-xl bg-canvas border border-subtle space-y-2.5 ${
                    excluded ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <div className="font-semibold text-sm text-primary">
                      {b.branch}
                      {excluded && (
                        <span className="ml-1.5 text-xs font-normal text-muted">(Hariç)</span>
                      )}
                    </div>
                    <div className="font-mono text-xs tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {excluded ? (
                        <span className="text-muted">0 soru</span>
                      ) : (
                        <>
                          <span className="font-semibold text-accent">
                            {formatTRNumber(bNet, 2)} Net
                            {bPct !== null ? ` · %${formatTRNumber(bPct, 1)}` : ''}
                          </span>
                          {contrib && (
                            <span className="text-secondary">
                              · {contrib.netContribution >= 0 ? '+' : ''}
                              {formatTRNumber(contrib.netContribution, 2)} /{' '}
                              {formatTRNumber(contrib.maxContribution, 2)} p
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-accent mb-1">
                        Soru
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={q}
                        onChange={(e) =>
                          updateBranchField(idx, 'questionCount', e.target.value)
                        }
                        className="w-full min-h-[40px] px-2 py-1 text-center text-sm font-mono tabular-nums rounded-lg border border-accent/40 bg-surface text-primary font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-muted mb-1">Doğru</label>
                      <input
                        type="number"
                        min={0}
                        disabled={excluded}
                        value={b.correct}
                        onChange={(e) => updateBranchField(idx, 'correct', e.target.value)}
                        className="w-full min-h-[40px] px-2 py-1 text-center text-sm font-mono tabular-nums rounded-lg border border-subtle bg-surface text-primary disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-muted mb-1">Yanlış</label>
                      <input
                        type="number"
                        min={0}
                        disabled={excluded}
                        value={b.wrong}
                        onChange={(e) => updateBranchField(idx, 'wrong', e.target.value)}
                        className="w-full min-h-[40px] px-2 py-1 text-center text-sm font-mono tabular-nums rounded-lg border border-subtle bg-surface text-primary disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-muted mb-1">Boş</label>
                      <input
                        type="number"
                        min={0}
                        disabled={excluded}
                        value={b.blank}
                        onChange={(e) => updateBranchField(idx, 'blank', e.target.value)}
                        className="w-full min-h-[40px] px-2 py-1 text-center text-sm font-mono tabular-nums rounded-lg border border-subtle bg-surface text-primary disabled:opacity-50"
                      />
                    </div>
                  </div>

                  {showBranchDurations && !excluded && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label className="text-xs text-muted">Ders Süresi (dk, ops.)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="—"
                        value={b.durationMinutes ?? ''}
                        onChange={(e) =>
                          updateBranchField(idx, 'durationMinutes', e.target.value)
                        }
                        className="w-24 min-h-[40px] px-2.5 py-1 text-right text-sm font-mono tabular-nums rounded-lg border border-subtle bg-surface text-primary"
                      />
                    </div>
                  )}

                  {warn && (
                    <div
                      className="text-xs font-mono flex items-center gap-1"
                      style={{ color: 'var(--warning)' }}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{warn}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* One-Tap Quick Error Root Cause Picker + Numeric Distribution (Idempotent, zero duplicate counts) */}
          <div className="pt-4 border-t border-subtle space-y-4">
            <div className="rounded-xl border border-subtle bg-canvas p-3.5 sm:p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-primary">
                    Bu denemede en çok nerede takıldın? (Tek tıkla seç)
                  </div>
                  <p className="text-xs text-muted mt-0.5">
                    İsteğe bağlı: hızlıca 1 veya daha fazla neden işaretle — aşağıdaki hata dağılımıyla otomatik senkronlanır.
                  </p>
                </div>
                <select
                  aria-label="Hızlı etiket branş seçimi"
                  value={selectedQuickBranch}
                  onChange={(e) => setSelectedQuickBranch(e.target.value as MockBranch | '')}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-subtle bg-surface text-xs sm:text-sm text-primary shrink-0"
                >
                  <option value="">Ders: Genel / Tümü</option>
                  {MOCK_BRANCHES.map((branch) => (
                    <option key={branch} value={branch}>
                      {branch}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                {ERROR_ROOT_CAUSES.map((cause) => {
                  const targetBranch = selectedQuickBranch || undefined;
                  const isSelected = quickErrorTags.some(
                    (t) => t.cause === cause && (t.branch || undefined) === targetBranch
                  );
                  return (
                    <button
                      key={cause}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (isSelected) {
                          const nextTags = quickErrorTags.filter(
                            (t) => !(t.cause === cause && (t.branch || undefined) === targetBranch)
                          );
                          setQuickErrorTags(nextTags);
                          const stillHasCause = nextTags.some((t) => t.cause === cause);
                          if (!stillHasCause && (errorCauseCounts[cause] ?? 0) === 1) {
                            setErrorCauseCounts((prev) => ({ ...prev, [cause]: 0 }));
                          }
                        } else {
                          const nextTag: MockQuickErrorTag = targetBranch
                            ? { cause, branch: targetBranch }
                            : { cause };
                          setQuickErrorTags((prev) => [...prev, nextTag]);
                          if ((errorCauseCounts[cause] ?? 0) === 0) {
                            setErrorCauseCounts((prev) => ({ ...prev, [cause]: 1 }));
                          }
                        }
                      }}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-accent text-accent-fg border-accent shadow-xs'
                          : 'bg-surface border-subtle text-secondary hover:text-primary hover:bg-surface-hover'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      <span>{cause}</span>
                    </button>
                  );
                })}
              </div>

              {quickErrorTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-subtle">
                  <span className="text-xs text-muted mr-1">Seçilenler:</span>
                  {quickErrorTags.map((tag, idx) => (
                    <span
                      key={`${tag.cause}-${tag.branch || 'all'}-${idx}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-accent-soft text-accent border border-accent/25"
                    >
                      <span>{tag.branch ? `${tag.branch} · ${tag.cause}` : tag.cause}</span>
                      <button
                        type="button"
                        aria-label="Etiketi kaldır"
                        onClick={() => {
                          const nextTags = quickErrorTags.filter((_, i) => i !== idx);
                          setQuickErrorTags(nextTags);
                          const stillHasCause = nextTags.some((t) => t.cause === tag.cause);
                          if (!stillHasCause && (errorCauseCounts[tag.cause] ?? 0) === 1) {
                            setErrorCauseCounts((prev) => ({ ...prev, [tag.cause]: 0 }));
                          }
                        }}
                        className="hover:opacity-75"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="text-sm font-semibold text-primary">
                Deneme Yanlışları Hata Kök Nedeni Dağılımı (Soru Adedi)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {ERROR_ROOT_CAUSES.map((cause) => (
                  <div key={cause}>
                    <label className="block text-xs sm:text-sm text-muted mb-1 truncate" title={cause}>
                      {cause}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={errorCauseCounts[cause] ?? 0}
                      onChange={(e) =>
                        setErrorCauseCounts((prev) => ({
                          ...prev,
                          [cause]: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full min-h-[40px] px-2.5 py-1.5 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-secondary mb-1.5">
              Deneme Değerlendirme Notu
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Örn: Matematik zaman yönetimi geçen denemeye göre belirgin iyileşti."
              className="w-full min-h-[42px] px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-subtle">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm font-mono tabular-nums text-secondary">
              <span>
                Toplam Net:{' '}
                <strong className="text-primary">
                  {formatTRNumber(formSummary.totalNet, 2)}
                </strong>
              </span>
              {formSummary.successPct !== null && (
                <span>
                  · Başarı:{' '}
                  <strong className="text-primary">
                    %{formatTRNumber(formSummary.successPct, 1)}
                  </strong>
                </span>
              )}
              <span>
                · Tahmini Puan:{' '}
                <strong className="text-accent">
                  {formScore.totalScore !== null
                    ? `${formatTRNumber(formScore.totalScore, 2)} / 500`
                    : '—'}
                </strong>
              </span>
            </div>
            <div className="flex flex-wrap justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  onClearPrefill?.();
                  setShowAddForm(false);
                }}
                className="px-4 py-2 min-h-[44px] text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                className="px-5 py-2 min-h-[44px] text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
              >
                {editingMockId ? 'Değişiklikleri Kaydet' : 'Denemeyi Kaydet'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter-Synced Mock Comparison Summary Strip */}
      {sortedMocks.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">
              {chartSummaryStats.scopeLabel} Özeti
            </span>
            {chartSummaryStats.avgPaceMinPerQ !== null && (
              <span className="text-xs font-mono tabular-nums text-muted">
                Ort. hız:{' '}
                <strong className="text-secondary">
                  {formatTRNumber(chartSummaryStats.avgPaceMinPerQ, 2)} dk/soru
                </strong>{' '}
                ({chartSummaryStats.timedCount} süreli)
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="col-span-2 lg:col-span-1 rounded-xl bg-surface border border-subtle p-4">
              <div className="text-xs text-muted font-medium">
                {selectedChartBranch === 'ALL'
                  ? 'Ortalama Puan'
                  : `Ort. Katkı (${selectedChartBranch})`}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-accent mt-1">
                {selectedChartBranch === 'ALL'
                  ? chartSummaryStats.avgScore !== null
                    ? formatTRNumber(chartSummaryStats.avgScore, 2)
                    : '—'
                  : chartSummaryStats.avgBranchContribution !== null
                    ? `${chartSummaryStats.avgBranchContribution >= 0 ? '+' : ''}${formatTRNumber(
                        chartSummaryStats.avgBranchContribution,
                        2
                      )}`
                    : '—'}
                {selectedChartBranch === 'ALL' && chartSummaryStats.avgScore !== null && (
                  <span className="text-xs font-medium text-muted ml-1">/ 500</span>
                )}
              </div>
              <div className="text-xs text-muted mt-0.5 font-mono tabular-nums truncate">
                {chartSummaryStats.count === 0
                  ? 'Karşılaştırma için kayıt gerekli'
                  : selectedChartBranch === 'ALL'
                    ? chartSummaryStats.bestScorePoint?.score !== null &&
                      chartSummaryStats.bestScorePoint?.score !== undefined
                      ? `En yüksek: ${formatTRNumber(chartSummaryStats.bestScorePoint.score, 2)}`
                      : '—'
                    : chartSummaryStats.avgScore !== null
                      ? `Genel Ort. Puan: ${formatTRNumber(chartSummaryStats.avgScore, 2)}`
                      : '—'}
              </div>
            </div>

            <div className="rounded-xl bg-surface border border-subtle p-4">
              <div className="text-xs text-muted font-medium">Deneme Sayısı</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-primary mt-1">
                {chartSummaryStats.count}
              </div>
              <div className="text-xs text-muted mt-0.5 truncate">
                {chartSummaryStats.count > 0
                  ? `${chartSummaryStats.timedCount} süreli · ${chartSummaryStats.scopeLabel}`
                  : `${chartSummaryStats.scopeLabel} kaydı yok`}
              </div>
            </div>

            <div className="rounded-xl bg-surface border border-subtle p-4">
              <div className="text-xs text-muted font-medium">
                {chartMetric === 'successPct' ? 'Ortalama Başarı (%)' : 'Ortalama Net'}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-primary mt-1">
                {chartMetric === 'successPct'
                  ? chartSummaryStats.avgSuccessPct !== null
                    ? `%${formatTRNumber(chartSummaryStats.avgSuccessPct, 1)}`
                    : '—'
                  : chartSummaryStats.avgNet !== null
                    ? formatTRNumber(chartSummaryStats.avgNet, 2)
                    : '—'}
              </div>
              <div className="text-xs text-muted mt-0.5 font-mono tabular-nums truncate">
                {chartSummaryStats.count === 0
                  ? 'Karşılaştırma için kayıt gerekli'
                  : chartMetric === 'successPct'
                    ? chartSummaryStats.avgNet !== null
                      ? `Ort. Net: ${formatTRNumber(chartSummaryStats.avgNet, 2)}`
                      : '—'
                    : chartSummaryStats.avgSuccessPct !== null
                      ? `Ort. Başarı: %${formatTRNumber(chartSummaryStats.avgSuccessPct, 1)}`
                      : '—'}
              </div>
            </div>

            <div className="rounded-xl bg-surface border border-subtle p-4">
              <div className="text-xs text-muted font-medium">En Yüksek Sonuç</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-primary mt-1">
                {chartSummaryStats.bestPoint
                  ? chartMetric === 'score'
                    ? selectedChartBranch === 'ALL'
                      ? chartSummaryStats.bestPoint.score !== null
                        ? formatTRNumber(chartSummaryStats.bestPoint.score, 2)
                        : '—'
                      : chartSummaryStats.bestPoint.branchContribution !== null
                        ? `${chartSummaryStats.bestPoint.branchContribution >= 0 ? '+' : ''}${formatTRNumber(
                            chartSummaryStats.bestPoint.branchContribution,
                            2
                          )}`
                        : '—'
                    : chartMetric === 'successPct'
                      ? chartSummaryStats.bestPoint.successPct !== null
                        ? `%${formatTRNumber(chartSummaryStats.bestPoint.successPct, 1)}`
                        : '—'
                      : formatTRNumber(chartSummaryStats.bestPoint.net, 2)
                  : '—'}
              </div>
              <div className="text-xs text-muted mt-0.5 truncate">
                {chartSummaryStats.bestPoint
                  ? `${formatTRNumber(chartSummaryStats.bestPoint.net, 2)} / ${chartSummaryStats.bestPoint.questionCount}s · ${chartSummaryStats.bestPoint.examName}`
                  : 'Henüz sonuç yok'}
              </div>
            </div>

            <div className="rounded-xl bg-surface border border-subtle p-4">
              <div className="text-xs text-muted font-medium">Son Değişim</div>
              <div
                className="text-2xl font-bold font-mono tabular-nums mt-1"
                style={{
                  color:
                    chartSummaryStats.lastDelta === null
                      ? 'var(--text-primary)'
                      : chartSummaryStats.lastDelta > 0
                        ? 'var(--success)'
                        : chartSummaryStats.lastDelta < 0
                          ? 'var(--warning)'
                          : 'var(--text-primary)',
                }}
              >
                {chartSummaryStats.lastDelta !== null
                  ? chartMetric === 'successPct'
                    ? `${chartSummaryStats.lastDelta >= 0 ? '+' : ''}%${formatTRNumber(
                        chartSummaryStats.lastDelta,
                        1
                      )}`
                    : `${chartSummaryStats.lastDelta >= 0 ? '+' : ''}${formatTRNumber(
                        chartSummaryStats.lastDelta,
                        2
                      )}`
                  : chartSummaryStats.latestPoint
                    ? chartMetric === 'score'
                      ? formatTRNumber(chartSummaryStats.latestPoint.value, 2)
                      : chartMetric === 'successPct' &&
                          chartSummaryStats.latestPoint.successPct !== null
                        ? `%${formatTRNumber(chartSummaryStats.latestPoint.successPct, 1)}`
                        : formatTRNumber(chartSummaryStats.latestPoint.net, 2)
                    : '—'}
              </div>
              <div className="text-xs text-muted mt-0.5 truncate">
                {chartSummaryStats.lastDelta !== null && chartSummaryStats.latestPoint
                  ? chartMetric === 'score' && chartSummaryStats.latestPoint.score !== null
                    ? `Son: ${formatTRNumber(chartSummaryStats.latestPoint.score, 2)} Puan`
                    : `Son: ${formatTRNumber(chartSummaryStats.latestPoint.net, 2)} / ${chartSummaryStats.latestPoint.questionCount}s`
                  : chartSummaryStats.latestPoint
                    ? 'Değişim için 2. kayıt gerekli'
                    : 'Henüz sonuç yok'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Recharts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chart 1: Mock Net, Success (%), & LGS Score Progression */}
        <section className="lg:col-span-7 bg-surface border border-subtle rounded-xl p-4 sm:p-6 space-y-4">
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-primary">
                  Deneme Gelişimi
                </h2>
                <p className="text-xs sm:text-sm text-muted mt-0.5">
                  Standart LGS ve AGİS / Özel denemeleri Net, Başarı (%) ve 500 LGS Puanı üzerinden izleyin
                </p>
              </div>
              {chartSummaryStats.avgMetricValue !== null && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-canvas border border-subtle text-xs font-mono tabular-nums text-secondary self-start shrink-0">
                  <span>Ort:</span>
                  <strong className="text-accent">
                    {chartMetric === 'score'
                      ? selectedChartBranch === 'ALL'
                        ? `${formatTRNumber(chartSummaryStats.avgMetricValue, 2)} Puan`
                        : `${chartSummaryStats.avgMetricValue >= 0 ? '+' : ''}${formatTRNumber(
                            chartSummaryStats.avgMetricValue,
                            2
                          )} Katkı`
                      : chartMetric === 'successPct'
                        ? `%${formatTRNumber(chartSummaryStats.avgMetricValue, 1)}`
                        : `${formatTRNumber(chartSummaryStats.avgMetricValue, 2)} Net`}
                  </strong>
                </div>
              )}
            </div>

            {/* Compact Segmented Filter Bar: Exam Type + Metric Switch */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Deneme türü filtresi"
                className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-canvas border border-subtle max-w-full"
              >
                {(
                  [
                    {
                      id: 'standard_lgs' as const,
                      label: 'Standart LGS',
                      count: standardLgsMocks.length,
                    },
                    {
                      id: 'branch_custom' as const,
                      label: 'AGİS / Özel',
                      count: branchCustomMocks.length,
                    },
                    {
                      id: 'all' as const,
                      label: 'Tümü',
                      count: sortedMocks.length,
                    },
                  ] as const
                ).map((tab) => {
                  const active = chartExamType === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectChartExamType(tab.id)}
                      className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-secondary hover:text-primary hover:bg-surface-hover'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`text-[11px] font-mono tabular-nums ${
                          active ? 'opacity-90' : 'text-muted'
                        }`}
                      >
                        ({tab.count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div
                role="group"
                aria-label="Grafik metriği"
                className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-canvas border border-subtle max-w-full"
              >
                <button
                  type="button"
                  aria-pressed={chartMetric === 'net'}
                  onClick={() => setChartMetric('net')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                    chartMetric === 'net'
                      ? 'bg-accent text-accent-fg shadow-xs'
                      : 'text-secondary hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  Net
                </button>
                <button
                  type="button"
                  aria-pressed={chartMetric === 'successPct'}
                  onClick={() => setChartMetric('successPct')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                    chartMetric === 'successPct'
                      ? 'bg-accent text-accent-fg shadow-xs'
                      : 'text-secondary hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  Başarı (%)
                </button>
                <button
                  type="button"
                  aria-pressed={chartMetric === 'score'}
                  onClick={() => setChartMetric('score')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                    chartMetric === 'score'
                      ? 'bg-accent text-accent-fg shadow-xs'
                      : 'text-secondary hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  Puan
                </button>
              </div>
            </div>

            {/* Subject Breakdown Selector (Active across Standart LGS, Branş/Özel, and Tümü tabs) */}
            {sortedMocks.length > 0 && (
              <div
                role="group"
                aria-label="Ders kırılımı filtresi"
                className="flex flex-wrap items-center gap-1.5 pt-1"
              >
                <button
                  type="button"
                  aria-pressed={selectedChartBranch === 'ALL'}
                  onClick={() => setSelectedChartBranch('ALL')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    selectedChartBranch === 'ALL'
                      ? 'bg-accent text-accent-fg border-accent shadow-xs'
                      : 'bg-canvas border-subtle text-secondary hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  Tüm Dersler (Genel)
                </button>
                {MOCK_BRANCHES.map((branch) => {
                  const active = selectedChartBranch === branch;
                  const identity = getSubjectIdentity(branch);
                  const BranchIcon = identity.icon;
                  const countInTab = activeTabBranchCounts[branch] || 0;
                  return (
                    <button
                      key={branch}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedChartBranch(branch)}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                        active
                          ? 'shadow-xs'
                          : countInTab === 0
                            ? 'bg-canvas border-subtle text-muted hover:text-secondary opacity-70'
                            : 'bg-canvas border-subtle text-secondary hover:text-primary hover:bg-surface-hover'
                      }`}
                      style={
                        active
                          ? {
                              backgroundColor: identity.bg,
                              borderColor: identity.accent,
                              color: identity.text,
                            }
                          : undefined
                      }
                    >
                      <BranchIcon
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: active ? identity.text : identity.accent }}
                      />
                      <span>{branch}</span>
                      <span
                        className="text-[11px] font-mono tabular-nums opacity-80"
                      >
                        ({countInTab})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {netProgressionData.length === 0 ? (
            <div className="min-h-[256px] flex flex-col items-center justify-center gap-3 text-center px-4 py-6 rounded-xl bg-canvas border border-subtle">
              <p className="text-sm sm:text-base text-muted max-w-md">
                {sortedMocks.length === 0
                  ? 'Grafik için en az bir deneme kaydı ekleyin.'
                  : selectedChartBranch !== 'ALL'
                    ? `${
                        chartExamType === 'standard_lgs'
                          ? 'Standart LGS'
                          : chartExamType === 'branch_custom'
                            ? 'AGİS / Özel'
                            : 'Tüm Denemeler'
                      } görünümünde ${selectedChartBranch} dersi içeren deneme kaydı bulunmuyor.`
                    : chartExamType === 'standard_lgs'
                      ? 'Henüz Standart LGS deneme kaydı bulunmuyor.'
                      : chartExamType === 'branch_custom'
                        ? 'Henüz AGİS / Özel deneme kaydı bulunmuyor.'
                        : 'Gösterilecek deneme kaydı bulunmuyor.'}
              </p>
              {sortedMocks.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {selectedChartBranch !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setSelectedChartBranch('ALL')}
                      className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-accent hover:bg-accent-hover text-accent-fg transition-colors"
                    >
                      Tüm Derslere Dön
                    </button>
                  )}
                  {chartExamType === 'standard_lgs' && branchCustomMocks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleSelectChartExamType('branch_custom')}
                      className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors"
                    >
                      AGİS / Özel Denemelerine Geç ({branchCustomMocks.length})
                    </button>
                  )}
                  {chartExamType === 'branch_custom' && standardLgsMocks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleSelectChartExamType('standard_lgs')}
                      className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors"
                    >
                      Standart LGS Denemelerine Geç ({standardLgsMocks.length})
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={netProgressionData}
                    margin={{ top: 12, right: 18, left: -4, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis dataKey="label" stroke="var(--chart-axis)" fontSize={12} />
                    <YAxis
                      stroke="var(--chart-axis)"
                      fontSize={12}
                      domain={chartYAxisDomain}
                      tickFormatter={(v) =>
                        chartMetric === 'successPct'
                          ? `${Math.round(Number(v))}%`
                          : formatTRNumber(Number(v), 0)
                      }
                    />
                    {chartSummaryStats.avgMetricValue !== null &&
                      netProgressionData.length >= 2 && (
                        <ReferenceLine
                          y={chartSummaryStats.avgMetricValue}
                          stroke="var(--text-muted)"
                          strokeDasharray="4 4"
                          strokeOpacity={0.75}
                          label={{
                            value:
                              chartMetric === 'score'
                                ? selectedChartBranch === 'ALL'
                                  ? `Ort ${formatTRNumber(chartSummaryStats.avgMetricValue, 2)} Puan`
                                  : `Ort ${formatTRNumber(chartSummaryStats.avgMetricValue, 2)}`
                                : chartMetric === 'successPct'
                                  ? `Ort %${formatTRNumber(chartSummaryStats.avgMetricValue, 1)}`
                                  : `Ort ${formatTRNumber(chartSummaryStats.avgMetricValue, 2)}`,
                            position: 'insideTopRight',
                            fill: 'var(--text-muted)',
                            fontSize: 11,
                          }}
                        />
                      )}
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const pt = payload[0]?.payload as MockProgressionPoint | undefined;
                        if (!pt) return null;
                        const isStd = pt.examType === 'standard_lgs';
                        const branchIdentity = pt.branchName
                          ? getSubjectIdentity(pt.branchName)
                          : null;
                        const BranchIcon = branchIdentity?.icon ?? null;
                        return (
                          <div className="rounded-lg border border-subtle bg-surface px-3 py-2.5 shadow-md text-xs space-y-1 max-w-[280px]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-primary">{pt.examName}</span>
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap"
                                style={
                                  isStd
                                    ? {
                                        backgroundColor: 'var(--accent-soft)',
                                        color: 'var(--accent-text)',
                                      }
                                    : {
                                        backgroundColor: 'var(--info-soft)',
                                        color: 'var(--info)',
                                      }
                                }
                              >
                                {getExamTypeLabel(pt.examType)}
                              </span>
                            </div>
                            <div className="text-muted font-mono">{pt.dateFormatted}</div>
                            {pt.branchName && branchIdentity && BranchIcon && (
                              <div className="pt-0.5">
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border"
                                  style={{
                                    backgroundColor: branchIdentity.bg,
                                    color: branchIdentity.text,
                                    borderColor: branchIdentity.border,
                                  }}
                                >
                                  <BranchIcon className="w-3 h-3 shrink-0" />
                                  <span>{pt.branchName}</span>
                                </span>
                              </div>
                            )}
                            <div className="font-mono text-primary">
                              Net:{' '}
                              <strong className="text-accent">
                                {formatTRNumber(pt.net, 2)}
                              </strong>{' '}
                              / {pt.questionCount} soru
                            </div>
                            <div className="font-mono text-primary">
                              Başarı:{' '}
                              <strong>
                                {pt.successPct !== null
                                  ? `%${formatTRNumber(pt.successPct, 1)}`
                                  : '—'}
                              </strong>
                            </div>
                            <div className="font-mono text-primary">
                              Puan:{' '}
                              <strong className="text-accent">
                                {pt.score !== null
                                  ? `${formatTRNumber(pt.score, 2)} / 500`
                                  : '—'}
                              </strong>
                              {pt.isScaledPartial && (
                                <span className="text-[11px] text-muted ml-1">
                                  (Ölçekli)
                                </span>
                              )}
                            </div>
                            {pt.branchName &&
                              pt.branchContribution !== null &&
                              pt.branchMaxContribution !== null && (
                                <div className="font-mono text-secondary">
                                  Katkı Puanı:{' '}
                                  <strong className="text-primary">
                                    {pt.branchContribution >= 0 ? '+' : ''}
                                    {formatTRNumber(pt.branchContribution, 2)}
                                  </strong>{' '}
                                  / {formatTRNumber(pt.branchMaxContribution, 2)}
                                </div>
                              )}
                            {pt.branchName ? (
                              pt.durationMinutes !== null && (
                                <div className="font-mono text-secondary">
                                  Ders Süresi: {pt.durationMinutes} dk
                                  {pt.paceMinPerQ !== null
                                    ? ` · ${formatTRNumber(pt.paceMinPerQ, 2)} dk/soru`
                                    : ''}
                                </div>
                              )
                            ) : (
                              <div className="font-mono text-secondary">
                                {pt.durationMinutes !== null
                                  ? `${pt.durationMinutes} dk${
                                      pt.paceMinPerQ !== null
                                        ? ` · ${formatTRNumber(pt.paceMinPerQ, 2)} dk/soru`
                                        : ''
                                    }`
                                  : 'Süre girilmedi'}
                              </div>
                            )}
                          </div>
                        );
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="value"
                      name={
                        chartMetric === 'score'
                          ? selectedChartBranch === 'ALL'
                            ? `${chartSummaryStats.scopeLabel} Puan`
                            : `${chartSummaryStats.scopeLabel} Katkı Puanı`
                          : chartMetric === 'successPct'
                            ? `${chartSummaryStats.scopeLabel} Başarı (%)`
                            : `${chartSummaryStats.scopeLabel} Net`
                      }
                      stroke={
                        selectedChartBranch === 'ALL'
                          ? 'var(--accent)'
                          : getSubjectIdentity(selectedChartBranch).accent
                      }
                      strokeWidth={2.5}
                      dot={{
                        r: 4,
                        fill:
                          selectedChartBranch === 'ALL'
                            ? 'var(--accent)'
                            : getSubjectIdentity(selectedChartBranch).accent,
                      }}
                      activeDot={{ r: 6 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Calm advisory banner when comparing mixed question counts using raw Net */}
              {hasMixedSubjectQuestionCounts && chartMetric === 'net' ? (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border border-subtle text-xs"
                  style={{
                    backgroundColor: 'var(--warning-soft)',
                    color: 'var(--warning)',
                  }}
                >
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Bu derste farklı soru sayılı denemeler var; kıyaslama için Başarı (%) önerilir.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChartMetric('successPct')}
                    className="min-h-[34px] px-2.5 py-1 rounded-md font-semibold underline underline-offset-2 hover:opacity-80 whitespace-nowrap"
                  >
                    Başarı (%)'ye geç
                  </button>
                </div>
              ) : (
                chartExamType === 'all' &&
                selectedChartBranch === 'ALL' &&
                chartMetric === 'net' && (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border border-subtle text-xs"
                    style={{
                      backgroundColor: 'var(--warning-soft)',
                      color: 'var(--warning)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Farklı soru sayılarındaki denemeleri kıyaslarken Puan veya Başarı (%) görünümü önerilir.
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setChartMetric('score')}
                        className="min-h-[34px] px-2.5 py-1 rounded-md font-semibold underline underline-offset-2 hover:opacity-80 whitespace-nowrap"
                      >
                        Puan'a geç
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartMetric('successPct')}
                        className="min-h-[34px] px-2.5 py-1 rounded-md font-semibold underline underline-offset-2 hover:opacity-80 whitespace-nowrap"
                      >
                        Başarı (%)'ye geç
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </section>

        {/* Chart 3: Error Root Cause Distribution */}
        <section className="lg:col-span-5 bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-primary">Hata Kök Nedeni Dağılımı</h2>
            <p className="text-sm text-muted mt-0.5">
              Soru çözümlü çalışma ve denemelerden biriken toplam hata kaynakları
            </p>
          </div>

          {top3Causes.length > 0 && (
            <div className="p-3.5 rounded-lg bg-canvas border border-subtle">
              <div className="text-sm font-semibold text-secondary mb-1.5">
                En Çok Net Kaybettiren İlk 3 Neden
              </div>
              <div className="space-y-1">
                {top3Causes.map((item, idx) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <span className="text-primary">
                      <span className="font-mono text-accent mr-1.5">0{idx + 1}.</span>
                      {item.name}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-secondary shrink-0">
                      {item.count} yanlış
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={errorCauseData}
                layout="vertical"
                margin={{ top: 0, right: 16, left: 8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                <XAxis type="number" stroke="var(--chart-axis)" fontSize={12} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={148}
                  stroke="var(--chart-axis)"
                  fontSize={12}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    borderRadius: '0.5rem',
                    fontSize: '13px',
                    color: 'var(--text-primary)',
                  }}
                />
                <Bar dataKey="count" name="Yanlış Sayısı" radius={[0, 4, 4, 0]}>
                  {errorCauseData.map((entry, idx) => (
                    <Cell key={entry.name} fill={barColors[idx % barColors.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Chart 2A & 2B: Separate Pace (dk/soru) and Accuracy (%) Charts for crisp scale readability */}
        <section className="lg:col-span-12 bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-primary">
              Ders Bazlı Hız (dk/soru) ve Doğruluk (%) Analizi
            </h2>
            <p className="text-sm text-muted mt-0.5">
              Yalnızca süresi girilmiş soru çözümleri ve ders bazlı süresi girilmiş deneme
              branşları hız hesabına dahil edilir; toplam süre derslere yapay olarak bölünmez.
            </p>
          </div>

          {paceAccuracyData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-base text-muted text-center px-4">
              Hız ve doğruluk analizi için soru çözümlü çalışma veya ders bazlı süreli deneme
              kaydı ekleyin.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Subchart A: Pace (dk/soru) vs Target */}
              <div className="p-4 rounded-xl bg-canvas border border-subtle space-y-3">
                <div>
                  <h3 className="text-base font-bold text-primary">
                    Ortalama Soru Hızı vs. Hedef (dk/soru)
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    Düşük çubuk daha hızlı çözüm demektir · Birim: dk/soru
                  </p>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={paceAccuracyData}
                      margin={{ top: 8, right: 12, left: -6, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                      <XAxis dataKey="subject" stroke="var(--chart-axis)" fontSize={12} />
                      <YAxis
                        stroke="var(--chart-axis)"
                        fontSize={12}
                        tickFormatter={(v) => formatTRNumber(Number(v), 1)}
                      />
                      <Tooltip
                        formatter={(val, seriesName) => {
                          if (typeof val !== 'number') {
                            return [String(val ?? ''), String(seriesName ?? '')];
                          }
                          return [`${formatTRNumber(val, 2)} dk/soru`, String(seriesName ?? '')];
                        }}
                        contentStyle={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          borderRadius: '0.5rem',
                          fontSize: '13px',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar
                        dataKey="avgPace"
                        name="Ortalama Hız (dk/soru)"
                        fill="var(--accent)"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={32}
                      />
                      <Bar
                        dataKey="targetPace"
                        name="Hedef Hız (dk/soru)"
                        fill="#94a3b8"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={24}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Subchart B: Accuracy (%) */}
              <div className="p-4 rounded-xl bg-canvas border border-subtle space-y-3">
                <div>
                  <h3 className="text-base font-bold text-primary">
                    Ders Bazlı Doğruluk Oranı (%)
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    Doğru sayısı / toplam soru oranı · Ölçek: %0 – %100
                  </p>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={paceAccuracyData}
                      margin={{ top: 8, right: 12, left: -6, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                      <XAxis dataKey="subject" stroke="var(--chart-axis)" fontSize={12} />
                      <YAxis
                        domain={[0, 100]}
                        stroke="var(--chart-axis)"
                        fontSize={12}
                        unit="%"
                      />
                      <Tooltip
                        formatter={(val, seriesName) => {
                          if (typeof val !== 'number') {
                            return [String(val ?? ''), String(seriesName ?? '')];
                          }
                          return [`%${formatTRNumber(val, 0)}`, String(seriesName ?? '')];
                        }}
                        contentStyle={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          borderRadius: '0.5rem',
                          fontSize: '13px',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar
                        dataKey="accuracyPct"
                        name="Doğruluk (%)"
                        fill="#15803d"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={36}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Chart 4: Lessons Learned Frequency & Habit Focus */}
        <section className="lg:col-span-12 bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-primary">
                Yanlıştan Çıkarılan Dersler Analizi
              </h2>
              <p className="text-sm text-muted mt-0.5">
                Çalışma kayıtlarında en sık tekrarlanan çözüm alışkanlıkları ve dikkat noktaları
              </p>
            </div>
            <span className="text-sm font-mono tabular-nums text-muted">
              {lessonsLearnedStats.totalTags} toplam ders işaretlemesi
            </span>
          </div>

          {lessonsLearnedStats.items.length === 0 ? (
            <div className="py-8 text-center text-base text-muted">
              Çalışma kayıtlarında yanlıştan çıkarılan ders maddeleri işaretledikçe tekrar eden odak alışkanlıkların burada özetlenir.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 pt-1">
              {lessonsLearnedStats.items.slice(0, 8).map((item, idx) => {
                const widthPct = Math.max(
                  10,
                  Math.round((item.count / lessonsLearnedStats.maxCount) * 100)
                );
                return (
                  <div key={item.lesson} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3 text-base">
                      <span className="text-primary font-medium truncate">
                        <span className="font-mono text-sm text-accent mr-2">
                          0{idx + 1}.
                        </span>
                        {item.lesson}
                      </span>
                      <span className="font-mono tabular-nums text-sm font-semibold text-secondary shrink-0">
                        {item.count} kez
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <div className="text-sm text-muted">
                      {item.subjects.join(' · ')}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Subject Pace & Volume Breakdown (Combined Study + Timed Mock Branches) */}
      <SubjectBreakdownCard
        data={data}
        defaultRange="all"
        includeMocks
        title="Ders Bazlı Hız & Hacim Kırılımı"
        subtitle="Çalışma kayıtları ve ders bazlı süreli deneme branşlarına göre Sayısal/Sözel özetleri ve hız (dk/soru)"
      />

      {/* Mock Exam History List */}
      <section className="bg-surface border border-subtle rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold text-primary">Kayıtlı Deneme Sınavları</h2>
            <span className="text-sm font-mono tabular-nums text-muted">
              ({historyFilteredMocks.length})
            </span>
          </div>

          <div
            role="group"
            aria-label="Deneme geçmişi tür filtresi"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-canvas border border-subtle self-start sm:self-auto"
          >
            {(
              [
                { id: 'all' as const, label: 'Tümü', count: sortedMocks.length },
                {
                  id: 'standard_lgs' as const,
                  label: 'Standart LGS',
                  count: standardLgsMocks.length,
                },
                {
                  id: 'branch_custom' as const,
                  label: 'AGİS / Özel',
                  count: branchCustomMocks.length,
                },
              ] as const
            ).map((tab) => {
              const active = historyExamTypeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setHistoryExamTypeFilter(tab.id)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-accent text-accent-fg shadow-xs'
                      : 'text-secondary hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[11px] font-mono tabular-nums ${
                      active ? 'opacity-90' : 'text-muted'
                    }`}
                  >
                    ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {sortedMocks.length === 0 ? (
          <div className="py-10 px-4 rounded-xl border border-dashed border-subtle bg-canvas text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
              <Target className="w-6 h-6" />
            </div>
            <p className="text-sm sm:text-base text-secondary max-w-md mx-auto">
              Henüz kayıtlı deneme sınavın yok. İlk denemeni girerek net gelişimini ve hata kök nedenlerini takip etmeye başlayabilirsin.
            </p>
            <button
              type="button"
              onClick={handleOpenNewForm}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold transition-colors inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>İlk Denemeyi Ekle</span>
            </button>
          </div>
        ) : historyFilteredMocks.length === 0 ? (
          <div className="py-8 flex flex-col items-center justify-center gap-3 text-center rounded-xl bg-canvas border border-subtle px-4">
            <p className="text-sm sm:text-base text-muted">
              {historyExamTypeFilter === 'standard_lgs'
                ? 'Henüz Standart LGS deneme kaydı bulunmuyor.'
                : 'Henüz AGİS / Özel deneme kaydı bulunmuyor.'}
            </p>
            <button
              type="button"
              onClick={() => setHistoryExamTypeFilter('all')}
              className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors"
            >
              Tüm Denemeleri Göster ({sortedMocks.length})
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {historyFilteredMocks.map((exam) => {
              const summary = calculateMockSummary(exam);
              const examScore = calculateExamScore(exam);
              const resolvedType = getExamType(exam);
              const isStandard = resolvedType === 'standard_lgs';
              const isHighlighted = highlightedExamId === exam.id;
              const visibleBranches = exam.branches.filter(
                (b) => getMockBranchQuestionCount(b) > 0 || b.correct + b.wrong + b.blank > 0
              );

              return (
                <div
                  key={exam.id}
                  data-mock-exam-id={exam.id}
                  className={`py-4 space-y-3 transition-colors ${
                    isHighlighted
                      ? 'px-3 -mx-3 rounded-xl bg-accent-soft/30 ring-1 ring-accent'
                      : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-primary">{exam.name}</span>
                        <span
                          className="px-2 py-0.5 rounded text-xs font-semibold font-mono tabular-nums whitespace-nowrap"
                          style={
                            isStandard
                              ? {
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-text)',
                                }
                              : {
                                  backgroundColor: 'var(--info-soft)',
                                  color: 'var(--info)',
                                }
                          }
                        >
                          {isStandard
                            ? `Standart LGS · ${summary.totalQuestions}`
                            : `AGİS / Özel · ${summary.totalQuestions} soru`}
                        </span>
                        {!summary.applyThreeWrongPenalty && (
                          <span
                            className="px-2 py-0.5 rounded text-xs font-medium"
                            style={{
                              backgroundColor: 'var(--info-soft)',
                              color: 'var(--info)',
                            }}
                          >
                            3Y=1D kapalı (Cezasız)
                          </span>
                        )}
                      </div>
                      <div className="text-xs sm:text-sm text-muted font-mono tabular-nums mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{formatTurkishDate(exam.date)}</span>
                        <span>·</span>
                        {summary.durationMinutes !== null ? (
                          <span>
                            {summary.durationMinutes} dk
                            {summary.verbalDurationMinutes !== null ||
                            summary.numericalDurationMinutes !== null
                              ? ` (Söz ${summary.verbalDurationMinutes ?? '—'} / Say ${
                                  summary.numericalDurationMinutes ?? '—'
                                })`
                              : ''}
                            {summary.avgPaceMinPerQ !== null
                              ? ` · ${formatTRNumber(summary.avgPaceMinPerQ, 2)} dk/soru`
                              : ''}
                          </span>
                        ) : (
                          <span>Süre girilmedi</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <div className="text-right font-mono tabular-nums">
                        <div className="flex flex-wrap items-baseline justify-end gap-x-2 gap-y-0.5">
                          <span className="text-xl font-bold text-accent">
                            {examScore.totalScore !== null
                              ? `${formatTRNumber(examScore.totalScore, 2)} Puan`
                              : '— Puan'}
                          </span>
                          <span className="text-sm sm:text-base font-bold text-primary">
                            · {formatTRNumber(summary.totalNet, 2)} Net
                          </span>
                          <span className="text-xs sm:text-sm font-medium text-secondary">
                            ({summary.totalQuestions}s
                            {summary.successPct !== null
                              ? ` · %${formatTRNumber(summary.successPct, 1)}`
                              : ''}
                            )
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5 text-xs sm:text-sm text-muted mt-0.5">
                          <span>
                            {summary.totalCorrect}D / {summary.totalWrong}Y / {summary.totalBlank}B
                          </span>
                          {examScore.isScaledPartial && (
                            <span
                              title="54 soruluk tam AGİS dağılımından farklı soru sayısıyla 500 tam puan ölçeğine uyarlanmıştır"
                              className="px-1.5 py-0.5 rounded text-[11px] font-medium whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--info-soft)',
                                color: 'var(--info)',
                              }}
                            >
                              Ölçekli · {examScore.totalQuestions} soru
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const topCause = (
                              Object.entries(exam.errorCauseCounts || {}) as Array<
                                [ErrorRootCause, number]
                              >
                            ).sort((a, b) => (b[1] || 0) - (a[1] || 0))[0]?.[0];
                            setWrongPrefill({
                              lesson: 'Matematik',
                              topic: '',
                              rootCause: topCause || 'İşlem / Dikkat Hatası',
                              note: `${exam.name} (${formatTurkishDate(exam.date)})`,
                            });
                            setWrongModalOpen(true);
                          }}
                          title="Bu denemeden yanlış tekrar kaydı ekle"
                          className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] rounded-lg border border-subtle text-xs sm:text-sm font-medium text-secondary hover:text-primary hover:bg-surface-hover"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span className="hidden md:inline">Tekrara Ekle</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEditMock(exam)}
                          aria-label="Denemeyi düzenle"
                          className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] rounded-lg border border-subtle text-xs sm:text-sm font-medium text-secondary hover:text-primary hover:bg-surface-hover"
                        >
                          <Edit3 className="w-4 h-4" />
                          <span className="hidden sm:inline">Düzenle</span>
                        </button>
                        {isCoach && (
                          <button
                            type="button"
                            onClick={() => handleDeleteMock(exam.id)}
                            aria-label="Denemeyi sil"
                            className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Active Branch Breakdown Row */}
                  {visibleBranches.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
                      {visibleBranches.map((b) => {
                        const qCount = getMockBranchQuestionCount(b);
                        const denom = qCount > 0 ? qCount : b.correct + b.wrong + b.blank;
                        const bNet = calculateBranchNet(b, summary.applyThreeWrongPenalty);
                        const bPct =
                          denom > 0 ? Math.round((bNet / denom) * 1000) / 10 : null;
                        const bDur =
                          typeof b.durationMinutes === 'number' && b.durationMinutes > 0
                            ? Math.round(b.durationMinutes)
                            : null;
                        const bPace = bDur !== null && denom > 0 ? bDur / denom : null;
                        const contrib = examScore.subjectContributions[b.branch];

                        return (
                          <div
                            key={b.branch}
                            className="px-3 py-2.5 rounded-lg bg-canvas border border-subtle"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs sm:text-sm text-muted truncate">
                                {b.branch}
                              </span>
                              <span className="text-[11px] font-mono text-muted shrink-0">
                                {denom}s
                              </span>
                            </div>
                            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-primary mt-0.5">
                              {formatTRNumber(bNet, 2)} net
                              {bPct !== null && (
                                <span className="text-xs font-medium text-accent ml-1">
                                  (%{formatTRNumber(bPct, 1)})
                                </span>
                              )}
                            </div>
                            {contrib && (
                              <div className="text-[11px] font-mono tabular-nums text-secondary mt-0.5">
                                Katkı:{' '}
                                <strong className="text-primary">
                                  {contrib.netContribution >= 0 ? '+' : ''}
                                  {formatTRNumber(contrib.netContribution, 2)}
                                </strong>{' '}
                                / {formatTRNumber(contrib.maxContribution, 2)}
                              </div>
                            )}
                            <div className="text-xs font-mono tabular-nums text-muted mt-0.5">
                              {b.correct}D {b.wrong}Y {b.blank}B
                              {bDur !== null ? ` · ${bDur} dk` : ''}
                              {bPace !== null ? ` (${formatTRNumber(bPace, 2)} dk/s)` : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {exam.quickErrorTags && exam.quickErrorTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted">Öne çıkan takılma:</span>
                      {exam.quickErrorTags.map((tag, idx) => (
                        <span
                          key={`${exam.id}-qet-${idx}`}
                          className="px-2 py-0.5 rounded-md text-xs font-medium bg-surface-muted text-secondary border border-subtle"
                        >
                          {tag.branch ? `${tag.branch} · ${tag.cause}` : tag.cause}
                        </span>
                      ))}
                    </div>
                  )}

                  {exam.notes && (
                    <p className="text-sm text-secondary">{exam.notes}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <WrongReviewQuickModal
        isOpen={wrongModalOpen}
        prefill={wrongPrefill}
        onClose={() => setWrongModalOpen(false)}
        onSave={(payload) => {
          const created = createWrongReviewRecord(payload);
          onUpdateData((prev) => ({
            ...prev,
            wrongReviews: [created, ...(prev.wrongReviews || [])],
          }));
          setWrongNotice(
            `"${created.topic}" yanlış tekrar listesine eklendi (1. tekrar: ${formatTurkishDate(
              created.nextReviewDate
            )}).`
          );
          window.setTimeout(() => setWrongNotice(null), 4000);
        }}
      />
    </div>
  );
};
