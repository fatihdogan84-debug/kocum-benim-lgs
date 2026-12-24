import React, { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Clock, Edit3, Plus, RotateCcw, SlidersHorizontal, Trash2, X } from 'lucide-react';
import {
  AppData,
  ErrorRootCause,
  MockBranch,
  MockBranchResult,
  MockExam,
  Subject,
} from '../types';
import {
  calculateBranchNet,
  calculateMockSummary,
  createWrongReviewRecord,
  ERROR_ROOT_CAUSES,
  formatTRNumber,
  formatTurkishDate,
  formatTurkishShortDate,
  getMockBranchQuestionCount,
  getMockExamDurationMinutes,
  getStudyLogLessons,
  getSubjectTargetPace,
  getTodayISO,
  isPaceEligibleStudyLog,
  MOCK_BRANCHES,
  parseTRNumber,
  STANDARD_LGS_BRANCH_QUESTIONS,
  STANDARD_LGS_NUMERICAL_MINUTES,
  STANDARD_LGS_TOTAL_MINUTES,
  STANDARD_LGS_VERBAL_MINUTES,
} from '../utils/calculations';
import { SubjectBreakdownCard } from './SubjectBreakdownCard';
import {
  WrongReviewQuickModal,
  WrongReviewQuickPrefill,
} from './WrongReviewQuickModal';

interface MockExamsViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
}

type MockPresetMode = 'standard-lgs' | 'custom';
type ChartMetricMode = 'net' | 'successPct';

interface MockProgressionPoint {
  label: string;
  examName: string;
  dateFormatted: string;
  value: number;
  net: number;
  questionCount: number;
  successPct: number | null;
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

export const MockExamsView: React.FC<MockExamsViewProps> = ({ data, onUpdateData }) => {
  const isCoach = data.role === 'coach';
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingMockId, setEditingMockId] = useState<string | null>(null);
  const [chartBranchFilter, setChartBranchFilter] = useState<'Toplam' | MockBranch>('Toplam');
  const [chartMetric, setChartMetric] = useState<ChartMetricMode>('net');
  const formRef = useRef<HTMLFormElement | null>(null);

  // Form states
  const [presetMode, setPresetMode] = useState<MockPresetMode>('standard-lgs');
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
  const [notes, setNotes] = useState('');
  const [wrongModalOpen, setWrongModalOpen] = useState(false);
  const [wrongPrefill, setWrongPrefill] = useState<WrongReviewQuickPrefill | null>(null);
  const [wrongNotice, setWrongNotice] = useState<string | null>(null);

  const resetForm = () => {
    setEditingMockId(null);
    setPresetMode('standard-lgs');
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
    setNotes('');
  };

  const applyStandardLgsPreset = () => {
    setPresetMode('standard-lgs');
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
    setPresetMode('custom');
    setVerbalDurationDraft('');
    setNumericalDurationDraft('');
    setDurationDraft('');
    setCustomTotalQuestionsDraft('');
  };

  const handleZeroAllBranchQuestions = () => {
    setPresetMode('custom');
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

    const isStandardShape = mappedBranches.every(
      (b) => b.questionCount === STANDARD_LGS_BRANCH_QUESTIONS[b.branch]
    );
    setPresetMode(isStandardShape ? 'standard-lgs' : 'custom');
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

  // Live preview of form totals via unified `calculateMockSummary`
  const formSummary = useMemo(() => {
    const previewExam: MockExam = {
      id: 'preview',
      name: name || 'Önizleme',
      date,
      totalQuestions: formEffectiveTotalQuestions > 0 ? formEffectiveTotalQuestions : undefined,
      durationMinutes: formDurationParsed,
      verbalDurationMinutes: formVerbalParsed,
      numericalDurationMinutes: formNumericalParsed,
      branches,
      errorCauseCounts,
      applyThreeWrongPenalty,
    };
    return calculateMockSummary(previewExam);
  }, [
    name,
    date,
    formEffectiveTotalQuestions,
    formDurationParsed,
    formVerbalParsed,
    formNumericalParsed,
    branches,
    errorCauseCounts,
    applyThreeWrongPenalty,
  ]);

  // Overall Mock Comparison KPI Summary (only includes timed mocks in pace average!)
  const mockKpiSummary = useMemo(() => {
    if (sortedMocks.length === 0) return null;
    let pctSum = 0;
    let pctCount = 0;
    let timedMinutes = 0;
    let timedQuestions = 0;
    let timedCount = 0;

    for (const exam of sortedMocks) {
      const s = calculateMockSummary(exam);
      if (s.successPct !== null) {
        pctSum += s.successPct;
        pctCount += 1;
      }
      if (s.durationMinutes !== null && s.durationMinutes > 0 && s.totalQuestions > 0) {
        timedMinutes += s.durationMinutes;
        timedQuestions += s.totalQuestions;
        timedCount += 1;
      }
    }

    const latestExam = sortedMocks[sortedMocks.length - 1];
    const latestSummary = calculateMockSummary(latestExam);

    return {
      totalMocks: sortedMocks.length,
      avgSuccessPct: pctCount > 0 ? Math.round((pctSum / pctCount) * 10) / 10 : null,
      avgPaceMinPerQ:
        timedQuestions > 0 && timedMinutes > 0
          ? Math.round((timedMinutes / timedQuestions) * 100) / 100
          : null,
      timedCount,
      latestExam,
      latestSummary,
    };
  }, [sortedMocks]);

  // 1. Net & Success (%) Progression Line Chart Data (variable question counts handled fairly!)
  const netProgressionData = useMemo<MockProgressionPoint[]>(() => {
    const points: MockProgressionPoint[] = [];
    for (const exam of sortedMocks) {
      const summary = calculateMockSummary(exam);
      if (chartBranchFilter === 'Toplam') {
        const val =
          chartMetric === 'successPct'
            ? summary.successPct ?? 0
            : summary.totalNet;
        points.push({
          label: formatTurkishShortDate(exam.date),
          examName: exam.name,
          dateFormatted: formatTurkishDate(exam.date),
          value: val,
          net: summary.totalNet,
          questionCount: summary.totalQuestions,
          successPct: summary.successPct,
          durationMinutes: summary.durationMinutes,
          paceMinPerQ: summary.avgPaceMinPerQ,
        });
      } else {
        const b = exam.branches.find((row) => row.branch === chartBranchFilter);
        if (!b) continue;
        const qCount = getMockBranchQuestionCount(b);
        const entered = b.correct + b.wrong + b.blank;
        // Skip branches with 0 questions so they never distort branch averages/charts
        if (qCount === 0 && entered === 0) continue;
        const denom = qCount > 0 ? qCount : entered;
        const bNet = calculateBranchNet(b, summary.applyThreeWrongPenalty);
        const bPct = denom > 0 ? Math.round((bNet / denom) * 1000) / 10 : null;
        const bDur =
          typeof b.durationMinutes === 'number' && b.durationMinutes > 0
            ? Math.round(b.durationMinutes)
            : null;
        const bPace =
          bDur !== null && denom > 0 ? Math.round((bDur / denom) * 100) / 100 : null;
        points.push({
          label: formatTurkishShortDate(exam.date),
          examName: exam.name,
          dateFormatted: formatTurkishDate(exam.date),
          value: chartMetric === 'successPct' ? bPct ?? 0 : bNet,
          net: bNet,
          questionCount: denom,
          successPct: bPct,
          durationMinutes: bDur,
          paceMinPerQ: bPace,
        });
      }
    }
    return points;
  }, [sortedMocks, chartBranchFilter, chartMetric]);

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
    setBranches((prev) =>
      prev.map((row, i) => {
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
      })
    );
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

    const payload: MockExam = {
      id: editingMockId ?? `me-${Date.now()}`,
      name: name.trim(),
      date,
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
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      applyThreeWrongPenalty,
    };

    if (editingMockId) {
      onUpdateData((prev) => ({
        ...prev,
        mockExams: prev.mockExams.map((m) => (m.id === editingMockId ? payload : m)),
      }));
    } else {
      onUpdateData((prev) => ({
        ...prev,
        mockExams: [...prev.mockExams, payload],
      }));
    }

    resetForm();
    setShowAddForm(false);
  };

  const handleDeleteMock = (id: string) => {
    if (!isCoach) return;
    onUpdateData((prev) => ({
      ...prev,
      mockExams: prev.mockExams.filter((m) => m.id !== id),
    }));
    if (editingMockId === id) {
      resetForm();
      setShowAddForm(false);
    }
  };

  const barColors = ['#2563eb', '#0ea5e9', '#6366f1', '#14b8a6', '#d97706'];
  const manualTotalMismatch =
    Boolean(customTotalQuestionsDraft.trim()) &&
    formEffectiveTotalQuestions !== formBranchQuestionSum;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">
            Resmi 6 Branş LGS Yapısı · Değişken Soru &amp; Süre Destekli Net, Başarı (%) ve Hız Analizi
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
            Deneme Sınavı ve Analiz
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setWrongPrefill(null);
              setWrongModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-sm sm:text-base font-medium rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4 text-accent" />
            Yanlış Tekrara Ekle
          </button>
          <button
            type="button"
            onClick={handleOpenNewForm}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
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
              {editingMockId ? 'Deneme Sınavını Düzenle' : 'Yeni Deneme Sınavı Kaydı'}
            </div>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowAddForm(false);
              }}
              aria-label="Formu kapat"
              className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Quick Preset Bar */}
          <div className="p-3.5 rounded-xl bg-canvas border border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-secondary">Deneme Şablonu</div>
              <p className="text-xs text-muted">
                Standart 90 soruluk LGS veya değişken sorulu Branş / Tarama denemesi seçin.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={applyStandardLgsPreset}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap ${
                  presetMode === 'standard-lgs'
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
                  presetMode === 'custom'
                    ? 'bg-accent text-accent-fg border-accent'
                    : 'bg-surface border-subtle text-secondary hover:text-primary'
                }`}
              >
                Branş / Özel
              </button>
              {presetMode === 'custom' && (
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
                placeholder="Örn: 7. Sınıf Ocak Genel Deneme #3 veya Fen Branş Denemesi"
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
                  onChange={(e) => setCustomTotalQuestionsDraft(e.target.value)}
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

            <div className="pt-2 border-t border-subtle flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-mono tabular-nums text-secondary">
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
                  <th className="py-2 pl-2 font-semibold text-right">Net / %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {branches.map((b, idx) => {
                  const q = Math.max(0, b.questionCount ?? 0);
                  const excluded = q === 0;
                  const warn = formBranchWarnings[b.branch];
                  const bNet = excluded ? 0 : calculateBranchNet(b, applyThreeWrongPenalty);
                  const bPct = !excluded && q > 0 ? Math.round((bNet / q) * 1000) / 10 : null;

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
                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums whitespace-nowrap">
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

              return (
                <div
                  key={b.branch}
                  className={`p-3 rounded-xl bg-canvas border border-subtle space-y-2.5 ${
                    excluded ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-sm text-primary">
                      {b.branch}
                      {excluded && (
                        <span className="ml-1.5 text-xs font-normal text-muted">(Hariç)</span>
                      )}
                    </div>
                    <div className="font-mono text-xs tabular-nums">
                      {excluded ? (
                        <span className="text-muted">0 soru</span>
                      ) : (
                        <span className="font-semibold text-accent">
                          {formatTRNumber(bNet, 2)} Net
                          {bPct !== null ? ` · %${formatTRNumber(bPct, 1)}` : ''}
                        </span>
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

          {/* Error Root Cause Counts */}
          <div className="pt-4 border-t border-subtle space-y-3">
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

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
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
        </form>
      )}

      {/* Overall Mock Comparison Summary Strip */}
      {mockKpiSummary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-surface border border-subtle p-4">
            <div className="text-xs text-muted font-medium">Toplam Deneme</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-primary mt-1">
              {mockKpiSummary.totalMocks}
            </div>
            <div className="text-xs text-muted mt-0.5">
              {mockKpiSummary.timedCount} süreli kayıt
            </div>
          </div>

          <div className="rounded-xl bg-surface border border-subtle p-4">
            <div className="text-xs text-muted font-medium">Ortalama Başarı (%)</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-accent mt-1">
              {mockKpiSummary.avgSuccessPct !== null
                ? `%${formatTRNumber(mockKpiSummary.avgSuccessPct, 1)}`
                : '—'}
            </div>
            <div className="text-xs text-muted mt-0.5">
              Değişken soru sayılarına göre adil oran
            </div>
          </div>

          <div className="rounded-xl bg-surface border border-subtle p-4">
            <div className="text-xs text-muted font-medium">Ortalama Deneme Hızı</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-primary mt-1">
              {mockKpiSummary.avgPaceMinPerQ !== null
                ? `${formatTRNumber(mockKpiSummary.avgPaceMinPerQ, 2)}`
                : '—'}
            </div>
            <div className="text-xs text-muted mt-0.5">
              {mockKpiSummary.avgPaceMinPerQ !== null
                ? `dk/soru (${mockKpiSummary.timedCount} süreli deneme)`
                : 'Süre girilen deneme yok'}
            </div>
          </div>

          <div className="rounded-xl bg-surface border border-subtle p-4">
            <div className="text-xs text-muted font-medium">Son Deneme</div>
            <div className="text-xl font-bold font-mono tabular-nums text-primary mt-1">
              {formatTRNumber(mockKpiSummary.latestSummary.totalNet, 2)} /{' '}
              {mockKpiSummary.latestSummary.totalQuestions}
            </div>
            <div className="text-xs text-muted mt-0.5 truncate">
              {mockKpiSummary.latestSummary.successPct !== null
                ? `%${formatTRNumber(mockKpiSummary.latestSummary.successPct, 1)} · `
                : ''}
              {mockKpiSummary.latestExam.name}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Recharts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chart 1: Mock Net & Success (%) Progression */}
        <section className="lg:col-span-7 bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-primary">
                Deneme {chartMetric === 'successPct' ? 'Başarı (%)' : 'Net'} Gelişimi
              </h2>
              <p className="text-sm text-muted mt-0.5">
                Farklı soru sayılarındaki denemeleri adil kıyaslamak için Başarı (%) görünümünü
                kullanabilirsiniz
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-canvas border border-subtle">
                <button
                  type="button"
                  onClick={() => setChartMetric('net')}
                  className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    chartMetric === 'net'
                      ? 'bg-accent text-accent-fg'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  Net
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric('successPct')}
                  className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    chartMetric === 'successPct'
                      ? 'bg-accent text-accent-fg'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  Başarı (%)
                </button>
              </div>
              <select
                aria-label="Branş filtresi"
                value={chartBranchFilter}
                onChange={(e) =>
                  setChartBranchFilter(e.target.value as 'Toplam' | MockBranch)
                }
                className="min-h-[36px] px-3 py-1.5 text-sm font-medium rounded-lg border border-subtle bg-canvas text-primary"
              >
                <option value="Toplam">Genel Toplam</option>
                {MOCK_BRANCHES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {netProgressionData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-base text-muted text-center px-4">
              {sortedMocks.length === 0
                ? 'Grafik için en az bir deneme kaydı ekleyin.'
                : 'Seçili branş için soru içeren deneme kaydı bulunmuyor.'}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={netProgressionData}
                  margin={{ top: 10, right: 16, left: -6, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="label" stroke="var(--chart-axis)" fontSize={12} />
                  <YAxis
                    stroke="var(--chart-axis)"
                    fontSize={12}
                    domain={chartMetric === 'successPct' ? [0, 100] : ['auto', 'auto']}
                    unit={chartMetric === 'successPct' ? '%' : ''}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const pt = payload[0]?.payload as MockProgressionPoint | undefined;
                      if (!pt) return null;
                      return (
                        <div className="rounded-lg border border-subtle bg-surface px-3 py-2.5 shadow-md text-xs space-y-1">
                          <div className="font-bold text-primary">{pt.examName}</div>
                          <div className="text-muted font-mono">{pt.dateFormatted}</div>
                          <div className="font-mono text-primary">
                            Net:{' '}
                            <strong className="text-accent">
                              {formatTRNumber(pt.net, 2)}
                            </strong>{' '}
                            / {pt.questionCount} soru
                            {pt.successPct !== null
                              ? ` · %${formatTRNumber(pt.successPct, 1)}`
                              : ''}
                          </div>
                          <div className="font-mono text-secondary">
                            {pt.durationMinutes !== null
                              ? `${pt.durationMinutes} dk${
                                  pt.paceMinPerQ !== null
                                    ? ` · ${formatTRNumber(pt.paceMinPerQ, 2)} dk/soru`
                                    : ''
                                }`
                              : 'Süre girilmedi'}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    name={
                      chartMetric === 'successPct'
                        ? `${chartBranchFilter} Başarı (%)`
                        : `${chartBranchFilter} Net`
                    }
                    stroke="var(--accent)"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: 'var(--accent)' }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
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
      <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-primary">Kayıtlı Deneme Sınavları</h2>
          <span className="text-sm font-mono tabular-nums text-muted">
            {sortedMocks.length} deneme
          </span>
        </div>

        {sortedMocks.length === 0 ? (
          <p className="py-6 text-base text-muted text-center">
            Henüz deneme sınavı kaydı eklenmemiş.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {[...sortedMocks].reverse().map((exam) => {
              const summary = calculateMockSummary(exam);
              const visibleBranches = exam.branches.filter(
                (b) => getMockBranchQuestionCount(b) > 0 || b.correct + b.wrong + b.blank > 0
              );

              return (
                <div key={exam.id} className="py-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-primary">{exam.name}</span>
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
                        <div className="flex flex-wrap items-baseline justify-end gap-1.5">
                          <span className="text-xl font-bold text-accent">
                            {formatTRNumber(summary.totalNet, 2)} Net
                          </span>
                          <span className="text-xs sm:text-sm font-semibold text-primary">
                            ({formatTRNumber(summary.totalNet, 2)} / {summary.totalQuestions}{' '}
                            soru
                            {summary.successPct !== null
                              ? ` · %${formatTRNumber(summary.successPct, 1)}`
                              : ''}
                            )
                          </span>
                        </div>
                        <div className="text-xs sm:text-sm text-muted">
                          {summary.totalCorrect}D / {summary.totalWrong}Y / {summary.totalBlank}B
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
                            <div className="text-xs font-mono tabular-nums text-muted">
                              {b.correct}D {b.wrong}Y {b.blank}B
                              {bDur !== null ? ` · ${bDur} dk` : ''}
                              {bPace !== null ? ` (${formatTRNumber(bPace, 2)} dk/s)` : ''}
                            </div>
                          </div>
                        );
                      })}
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
