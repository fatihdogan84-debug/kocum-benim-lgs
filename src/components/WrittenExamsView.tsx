import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Edit3,
  Layers,
  Lightbulb,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  AiExamPlanResponse,
  AppData,
  ExamPriority,
  ExamTerm,
  PlannerTask,
  Subject,
  WrittenExam,
  WrittenExamStep,
} from '../types';
import {
  addDaysISO,
  computeTieredExamPriority,
  daysBetweenISO,
  formatTRNumber,
  formatTurkishDate,
  getDayOfWeekKey,
  getExamPrepProgress,
  getTodayISO,
  SCHOOL_EXAM_SUBJECTS,
  SUBJECTS,
} from '../utils/calculations';
import { getSubjectIdentity } from '../utils/subjectStyles';
import { aiService } from '../services/aiService';
import { SimpleMarkdown } from './SimpleMarkdown';

interface WrittenExamsViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  focusExamId?: string | null;
  focusExamNonce?: number;
}

const PRIORITIES: ExamPriority[] = ['Yüksek', 'Orta', 'Normal'];
const TERMS: ExamTerm[] = ['1. Dönem', '2. Dönem'];
const MAX_STRATEGY_NOTE_LENGTH = 1500;

const STRATEGY_QUICK_CHIPS: Array<{ label: string; snippet: string }> = [
  { label: '+ Süre yönetimi', snippet: '• Süre yönetimi: ' },
  { label: '+ Sık hata / tuzak', snippet: '• Sık hata / tuzak: ' },
  { label: '+ Çıkabilecek soru tipi', snippet: '• Çıkabilecek soru tipi: ' },
  { label: '+ Araç-gereç', snippet: '• Araç-gereç: ' },
];

function appendStrategyChip(current: string, snippet: string): string {
  const needsNewline = current.length > 0 && !current.endsWith('\n');
  const appended = `${current}${needsNewline ? '\n' : ''}${snippet}`;
  return appended.slice(0, MAX_STRATEGY_NOTE_LENGTH);
}

function isLongStrategyNote(text: string): boolean {
  const lines = text.split('\n');
  return lines.length > 4 || text.length > 260;
}

export const WrittenExamsView: React.FC<WrittenExamsViewProps> = ({
  data,
  onUpdateData,
  focusExamId = null,
  focusExamNonce = 0,
}) => {
  const isCoach = data.role === 'coach';
  const todayISO = getTodayISO();

  // Filter states
  const [termFilter, setTermFilter] = useState<'Tümü' | ExamTerm>('Tümü');
  const [statusFilter, setStatusFilter] = useState<'Tümü' | 'Yaklaşan' | 'Tamamlanan'>('Tümü');
  const [subjectFilter, setSubjectFilter] = useState<'Tümü' | Subject>('Tümü');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showBatchForm, setShowBatchForm] = useState(false);
  const [batchTerm, setBatchTerm] = useState<ExamTerm>('2. Dönem');

  // Add exam form states (targetGrade is permanently fixed at 100)
  const [subject, setSubject] = useState<Subject>('Matematik');
  const [examName, setExamName] = useState('1. Dönem 2. Yazılı');
  const [examDate, setExamDate] = useState(todayISO);
  const [term, setTerm] = useState<ExamTerm>('1. Dönem');
  const [topicsInput, setTopicsInput] = useState('');
  const [priority, setPriority] = useState<ExamPriority>('Yüksek');
  const [strategyNoteInput, setStrategyNoteInput] = useState('');

  const dynamicBatchCount = SCHOOL_EXAM_SUBJECTS.length * 2;

  // Inline step add state keyed by examId
  const [stepTitleByExam, setStepTitleByExam] = useState<Record<string, string>>({});
  const [stepDateByExam, setStepDateByExam] = useState<Record<string, string>>({});
  const [gradeDraftByExam, setGradeDraftByExam] = useState<Record<string, string>>({});

  // Per-exam Strategy & Attention Note UI state
  const [editingNoteExamId, setEditingNoteExamId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [confirmClearExamId, setConfirmClearExamId] = useState<string | null>(null);
  const [expandedNotesByExam, setExpandedNotesByExam] = useState<Record<string, boolean>>({});
  const [highlightedExamId, setHighlightedExamId] = useState<string | null>(null);
  const examCardRefs = useRef<Record<string, HTMLElement | null>>({});

  // AI exam planner state
  const [selectedForAi, setSelectedForAi] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPlanPreview, setAiPlanPreview] = useState<AiExamPlanResponse | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // Scroll & gently highlight a specific exam when navigated from Dashboard "Taktik notu var" badge
  useEffect(() => {
    if (!focusExamId || focusExamNonce === 0) return;
    setTermFilter('Tümü');
    setStatusFilter('Tümü');
    setSubjectFilter('Tümü');
    setExpandedNotesByExam((prev) => ({ ...prev, [focusExamId]: true }));
    setHighlightedExamId(focusExamId);
    const scrollTimer = window.setTimeout(() => {
      examCardRefs.current[focusExamId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 80);
    const clearTimer = window.setTimeout(() => {
      setHighlightedExamId((curr) => (curr === focusExamId ? null : curr));
    }, 2800);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusExamId, focusExamNonce]);

  const notify = (msg: string) => {
    setBannerMessage(msg);
    window.setTimeout(() => setBannerMessage(null), 4500);
  };

  const filteredExams = useMemo(() => {
    return data.writtenExams
      .filter((exam) => {
        if (termFilter !== 'Tümü' && exam.term !== termFilter) return false;
        if (subjectFilter !== 'Tümü' && exam.subject !== subjectFilter) return false;
        const isCompleted = exam.actualGrade !== null && exam.actualGrade !== undefined;
        if (statusFilter === 'Yaklaşan' && isCompleted) return false;
        if (statusFilter === 'Tamamlanan' && !isCompleted) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [data.writtenExams, termFilter, statusFilter, subjectFilter]);

  const completedSummary = useMemo(() => {
    const completed = data.writtenExams.filter(
      (e) => e.actualGrade !== null && e.actualGrade !== undefined
    );
    if (!completed.length) return null;
    const avg =
      completed.reduce((sum, e) => sum + (e.actualGrade || 0), 0) / completed.length;
    const bySubject: Record<string, number[]> = {};
    for (const e of completed) {
      if (!bySubject[e.subject]) bySubject[e.subject] = [];
      bySubject[e.subject].push(e.actualGrade || 0);
    }
    const subjectAverages = Object.entries(bySubject).map(([subj, grades]) => ({
      subject: subj,
      avg: Math.round((grades.reduce((a, b) => a + b, 0) / grades.length) * 10) / 10,
      count: grades.length,
    }));
    return {
      overallAvg: Math.round(avg * 10) / 10,
      count: completed.length,
      subjectAverages,
    };
  }, [data.writtenExams]);

  const upcomingExams = useMemo(
    () =>
      data.writtenExams.filter(
        (e) => e.actualGrade === null || e.actualGrade === undefined
      ),
    [data.writtenExams]
  );

  const handleAddExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!examName.trim()) return;
    const topics = topicsInput
      .split(/[,\n]/)
      .map((t) => t.trim())
      .filter(Boolean);

    const trimmedNote = strategyNoteInput.trim().slice(0, MAX_STRATEGY_NOTE_LENGTH);

    const newExam: WrittenExam = {
      id: `we-${Date.now()}`,
      subject,
      examName: examName.trim(),
      date: examDate,
      term,
      topics: topics.length ? topics : ['Genel Dönem Konuları'],
      priority,
      targetGrade: 100,
      actualGrade: null,
      steps: [],
      ...(trimmedNote ? { strategyNote: trimmedNote } : {}),
    };

    onUpdateData((prev) => ({
      ...prev,
      writtenExams: [...prev.writtenExams, newExam],
    }));

    setTopicsInput('');
    setStrategyNoteInput('');
    setShowAddForm(false);
    notify(`${subject} — ${examName.trim()} takvime eklendi (Hedef: 100).`);
  };

  const handleGenerateBatchTermExams = () => {
    const existingKeys = new Set(
      data.writtenExams.map(
        (e) => `${e.term}|${e.subject}|${e.examName.trim().toLowerCase()}`
      )
    );
    const now = Date.now();
    const created: WrittenExam[] = [];
    let skipped = 0;

    SCHOOL_EXAM_SUBJECTS.forEach((subj, subjIdx) => {
      [1, 2].forEach((examNo) => {
        const label = `${batchTerm} ${examNo}. Yazılı`;
        const key = `${batchTerm}|${subj}|${label.toLowerCase()}`;
        if (existingKeys.has(key)) {
          skipped++;
          return;
        }
        const dayOffset = examNo === 1 ? 10 + subjIdx * 2 : 45 + subjIdx * 2;
        const priorityVal: ExamPriority =
          subj === 'Matematik' || subj === 'Türkçe' || subj === 'Fen Bilimleri'
            ? 'Yüksek'
            : 'Orta';
        created.push({
          id: `we-batch-${now}-${subjIdx}-${examNo}`,
          subject: subj,
          examName: label,
          date: addDaysISO(todayISO, dayOffset),
          term: batchTerm,
          topics: [`${batchTerm} ${examNo}. Yazılı MEB Kazanımları`],
          priority: priorityVal,
          targetGrade: 100,
          actualGrade: null,
          steps: [],
        });
      });
    });

    if (created.length === 0) {
      setShowBatchForm(false);
      notify(`${batchTerm} için ${dynamicBatchCount} yazılı zaten takvimde mevcut.`);
      return;
    }

    onUpdateData((prev) => ({
      ...prev,
      writtenExams: [...prev.writtenExams, ...created],
    }));
    setShowBatchForm(false);
    setTermFilter(batchTerm);
    notify(
      skipped > 0
        ? `${batchTerm} için ${created.length} yeni yazılı eklendi (${skipped} mevcut yazılı atlandı). Tarihleri okul takvimine göre güncelleyebilirsin.`
        : `${batchTerm} için ${created.length}'lük yazılı programı (${SCHOOL_EXAM_SUBJECTS.length} ders × 2) oluşturuldu.`
    );
  };

  const handleDeleteExam = (id: string) => {
    onUpdateData((prev) => ({
      ...prev,
      writtenExams: prev.writtenExams.filter((e) => e.id !== id),
    }));
  };

  const handleSaveGrade = (examId: string) => {
    const raw = gradeDraftByExam[examId];
    if (raw === undefined || raw === '') return;
    const num = Math.min(100, Math.max(0, Number(raw)));
    if (Number.isNaN(num)) return;
    onUpdateData((prev) => ({
      ...prev,
      writtenExams: prev.writtenExams.map((e) =>
        e.id === examId ? { ...e, actualGrade: num } : e
      ),
    }));
    setGradeDraftByExam((prev) => {
      const next = { ...prev };
      delete next[examId];
      return next;
    });
    notify('Yazılı notu kaydedildi.');
  };

  const handleAddStep = (examId: string) => {
    const title = (stepTitleByExam[examId] || '').trim();
    if (!title) return;
    const stepDate = stepDateByExam[examId] || todayISO;
    const newStep: WrittenExamStep = {
      id: `wes-${Date.now()}`,
      date: stepDate,
      title,
      completed: false,
    };
    onUpdateData((prev) => ({
      ...prev,
      writtenExams: prev.writtenExams.map((e) =>
        e.id === examId
          ? {
              ...e,
              steps: [...e.steps, newStep].sort((a, b) => a.date.localeCompare(b.date)),
            }
          : e
      ),
    }));
    setStepTitleByExam((prev) => ({ ...prev, [examId]: '' }));
  };

  const handleToggleStep = (examId: string, stepId: string) => {
    onUpdateData((prev) => ({
      ...prev,
      writtenExams: prev.writtenExams.map((e) =>
        e.id === examId
          ? {
              ...e,
              steps: e.steps.map((s) =>
                s.id === stepId ? { ...s, completed: !s.completed } : s
              ),
            }
          : e
      ),
    }));
  };

  const handleDeleteStep = (examId: string, stepId: string) => {
    onUpdateData((prev) => ({
      ...prev,
      writtenExams: prev.writtenExams.map((e) =>
        e.id === examId
          ? { ...e, steps: e.steps.filter((s) => s.id !== stepId) }
          : e
      ),
    }));
  };

  const handleOpenNoteEditor = (exam: WrittenExam) => {
    setEditingNoteExamId(exam.id);
    setNoteDraft(exam.strategyNote ?? '');
    setConfirmClearExamId(null);
  };

  const handleCancelNoteEditor = () => {
    setEditingNoteExamId(null);
    setNoteDraft('');
    setConfirmClearExamId(null);
  };

  const handleSaveStrategyNote = (exam: WrittenExam) => {
    const trimmed = noteDraft.trim().slice(0, MAX_STRATEGY_NOTE_LENGTH);
    const hadExistingNote = Boolean(exam.strategyNote && exam.strategyNote.trim());
    // Complete clearing of an existing note is strictly reserved for unlocked Coach/Parent mode
    if (!trimmed && hadExistingNote && !isCoach) {
      return;
    }
    onUpdateData((prev) => ({
      ...prev,
      writtenExams: prev.writtenExams.map((e) => {
        if (e.id !== exam.id) return e;
        if (!trimmed) {
          return { ...e, strategyNote: undefined };
        }
        return { ...e, strategyNote: trimmed };
      }),
    }));
    setEditingNoteExamId(null);
    setNoteDraft('');
    setConfirmClearExamId(null);
    notify(trimmed ? 'Yazılı taktik ve dikkat notu kaydedildi.' : 'Yazılı taktik notu temizlendi.');
  };

  const handleConfirmClearStrategyNote = (examId: string) => {
    if (!isCoach) return;
    onUpdateData((prev) => ({
      ...prev,
      writtenExams: prev.writtenExams.map((e) =>
        e.id === examId ? { ...e, strategyNote: undefined } : e
      ),
    }));
    setEditingNoteExamId(null);
    setNoteDraft('');
    setConfirmClearExamId(null);
    notify('Yazılı taktik notu temizlendi.');
  };

  const handleTransferExamStepsToPlanner = (exam: WrittenExam) => {
    if (!exam.steps.length) return;
    const pendingSteps = exam.steps.filter((s) => !s.completed);
    if (!pendingSteps.length) {
      notify('Aktarılacak tamamlanmamış çalışma adımı bulunmuyor.');
      return;
    }

    const existingStepIds = new Set(
      data.plannerTasks.map((t) => t.linkedStepId).filter(Boolean) as string[]
    );
    const existingExamTitleKeys = new Set(
      data.plannerTasks
        .filter((t) => t.linkedExamId === exam.id)
        .map((t) => t.title.trim().toLowerCase())
    );

    const tasksToAdd: PlannerTask[] = [];
    let duplicateCount = 0;

    pendingSteps.forEach((step, idx) => {
      const candidateTitle = `${exam.subject} (${exam.examName}): ${step.title}`;
      const normalizedTitle = candidateTitle.trim().toLowerCase();
      if (existingStepIds.has(step.id) || existingExamTitleKeys.has(normalizedTitle)) {
        duplicateCount++;
        return;
      }
      existingStepIds.add(step.id);
      existingExamTitleKeys.add(normalizedTitle);
      tasksToAdd.push({
        id: `pt-we-${Date.now()}-${idx}`,
        title: candidateTitle,
        subject: exam.subject,
        day: getDayOfWeekKey(step.date),
        estimatedMinutes: 35,
        completed: false,
        isWrittenExamPrep: true,
        linkedExamId: exam.id,
        linkedStepId: step.id,
        createdBy: data.role,
      });
    });

    if (!tasksToAdd.length) {
      notify('Bu yazılıya ait tüm bekleyen adımlar zaten Haftalık Planlayıcıda bulunuyor.');
      return;
    }

    onUpdateData((prev) => ({
      ...prev,
      plannerTasks: [...prev.plannerTasks, ...tasksToAdd],
    }));
    notify(
      duplicateCount > 0
        ? `${tasksToAdd.length} yeni adım Haftalık Planlayıcıya aktarıldı (${duplicateCount} adım zaten planda).`
        : `${tasksToAdd.length} yazılı hazırlık adımı Haftalık Planlayıcıya aktarıldı.`
    );
  };

  const handleGenerateAiExamPlan = async (examIds: string[]) => {
    const targets = data.writtenExams.filter((e) => examIds.includes(e.id));
    if (!targets.length) {
      setAiError('Lütfen plan oluşturulacak en az bir yaklaşan yazılı seçin.');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    setAiPlanPreview(null);
    try {
      const response = await aiService.generateExamPlan(targets, data.mockExams);
      setAiPlanPreview(response);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Yazılı çalışma programı oluşturulurken bir hata oluştu.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyAiExamPlan = (alsoToPlanner: boolean) => {
    if (!aiPlanPreview) return;
    const now = Date.now();
    const newPlannerTasks: PlannerTask[] = [];

    onUpdateData((prev) => {
      const existingTitleKeys = new Set(
        prev.plannerTasks.map(
          (t) => `${t.linkedExamId || ''}|${t.title.trim().toLowerCase()}`
        )
      );

      const updatedExams = prev.writtenExams.map((exam) => {
        const matched = aiPlanPreview.examPlans.find((p) => p.examId === exam.id);
        if (!matched) return exam;

        const generatedSteps: WrittenExamStep[] = matched.steps.map((st, idx) => {
          const stepId = `wes-ai-${now}-${exam.id}-${idx}`;
          if (alsoToPlanner) {
            const plannerTitle = `${exam.subject} (${st.focusType}): ${st.title}`;
            const dedupeKey = `${exam.id}|${plannerTitle.trim().toLowerCase()}`;
            if (!existingTitleKeys.has(dedupeKey)) {
              existingTitleKeys.add(dedupeKey);
              newPlannerTasks.push({
                id: `pt-ai-we-${now}-${exam.id}-${idx}`,
                title: plannerTitle,
                subject: exam.subject,
                day: getDayOfWeekKey(st.date),
                estimatedMinutes: st.estimatedMinutes,
                completed: false,
                isWrittenExamPrep: true,
                linkedExamId: exam.id,
                linkedStepId: stepId,
                createdBy: prev.role,
              });
            }
          }
          return {
            id: stepId,
            date: st.date,
            title: `[${st.focusType}] ${st.title}`,
            completed: false,
          };
        });

        return {
          ...exam,
          steps: [...exam.steps, ...generatedSteps].sort((a, b) =>
            a.date.localeCompare(b.date)
          ),
        };
      });

      return {
        ...prev,
        writtenExams: updatedExams,
        plannerTasks: alsoToPlanner
          ? [...prev.plannerTasks, ...newPlannerTasks]
          : prev.plannerTasks,
      };
    });

    setAiPlanPreview(null);
    notify(
      alsoToPlanner
        ? 'YZ yazılı çalışma adımları hem yazılı kartlarına hem Haftalık Planlayıcıya aktarıldı.'
        : 'YZ yazılı çalışma adımları yazılı kartlarına eklendi.'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">MEB Açık Uçlu Sınav Formatı & Gün Gün Hazırlık</p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
            Okul Yazılıları ve Çalışma Programı
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {upcomingExams.length > 0 && (
            <button
              type="button"
              disabled={aiLoading}
              onClick={() =>
                handleGenerateAiExamPlan(
                  selectedForAi.length ? selectedForAi : upcomingExams.map((e) => e.id)
                )
              }
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-sm sm:text-base font-medium rounded-lg border border-accent bg-accent-soft text-accent hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              {aiLoading
                ? 'Program Üretiliyor...'
                : selectedForAi.length
                ? `Seçili (${selectedForAi.length}) İçin YZ Planı`
                : 'YZ ile Yazılı Programı Oluştur'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowAddForm(false);
              setShowBatchForm((v) => !v);
            }}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-sm sm:text-base font-medium rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
          >
            <Layers className="w-4 h-4 text-accent" />
            {dynamicBatchCount}&apos;lük Yazılı Programı Oluştur
          </button>
          <button
            type="button"
            onClick={() => {
              setShowBatchForm(false);
              setShowAddForm((v) => !v);
            }}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-sm sm:text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Yeni Yazılı Ekle
          </button>
        </div>
      </div>

      {/* Dynamic Batch Written Exam Generator Drawer (7 School Subjects × 2 = 14) */}
      {showBatchForm && (
        <section className="bg-surface border border-accent rounded-xl p-5 space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-primary">
                Toplu Dönem Yazılı Programı ({SCHOOL_EXAM_SUBJECTS.length} Ders × 2 = {dynamicBatchCount} Yazılı)
              </h2>
              <p className="text-sm text-secondary mt-0.5 leading-relaxed">
                {SCHOOL_EXAM_SUBJECTS.join(', ')} dersleri için 1. ve 2. yazılı kayıtlarını tek tıkla (Hedef: 100) oluşturur. Zaten ekli olan yazılılar tekrarlanmaz.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="inline-flex items-center gap-2">
              <span className="text-sm font-medium text-secondary">Dönem Seç:</span>
              <div className="inline-flex p-1 rounded-lg bg-surface-muted border border-subtle">
                {TERMS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setBatchTerm(t)}
                    className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                      batchTerm === t
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-secondary hover:text-primary'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowBatchForm(false)}
                className="px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={handleGenerateBatchTermExams}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
              >
                {batchTerm} İçin {dynamicBatchCount} Yazılıyı Oluştur
              </button>
            </div>
          </div>
        </section>
      )}

      {bannerMessage && (
        <div
          className="px-4 py-3 rounded-xl border text-base font-medium flex items-center gap-2"
          style={{
            backgroundColor: 'var(--success-soft)',
            color: 'var(--success)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Check className="w-4 h-4 shrink-0" />
          {bannerMessage}
        </div>
      )}

      {aiError && (
        <div
          className="px-4 py-3 rounded-xl border text-base flex items-start gap-2"
          style={{
            backgroundColor: 'var(--warning-soft)',
            color: 'var(--warning)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-1" />
          <span>{aiError}</span>
        </div>
      )}

      {/* AI Generated Written Exam Plan Preview */}
      {aiPlanPreview && (
        <section className="bg-surface border border-accent rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0 flex-1">
              <h2 className="text-lg font-bold text-primary">
                YZ Yazılı Çalışma Programı Önerisi
              </h2>
              <SimpleMarkdown
                content={aiPlanPreview.strategySummary}
                className="text-secondary"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAiPlanPreview(null)}
                className="px-3 py-1.5 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
              >
                Kapat
              </button>
              <button
                type="button"
                onClick={() => handleApplyAiExamPlan(false)}
                className="px-3 py-1.5 text-sm font-medium rounded-lg border border-accent text-accent hover:bg-accent-soft"
              >
                Sadece Yazılıya Ekle
              </button>
              <button
                type="button"
                onClick={() => handleApplyAiExamPlan(true)}
                className="px-3.5 py-1.5 text-sm font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
              >
                Yazılı + Haftalık Plana Aktar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {aiPlanPreview.examPlans.map((plan) => (
              <div
                key={plan.examId}
                className="p-4 rounded-lg bg-canvas border border-subtle space-y-2.5"
              >
                <div className="text-base font-bold text-primary">
                  <SimpleMarkdown content={plan.examLabel} inline />
                </div>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {plan.steps.map((st, idx) => (
                    <div key={idx} className="py-2.5 text-sm space-y-1">
                      <div className="font-mono tabular-nums text-muted">
                        {formatTurkishDate(st.date)} · {st.focusType} · {st.estimatedMinutes} dk
                      </div>
                      <div className="text-primary font-medium text-base">
                        <SimpleMarkdown content={st.title} inline />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add New Written Exam Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddExam}
          className="bg-surface border border-subtle rounded-xl p-6 space-y-4"
        >
          <div className="text-base font-bold text-primary">Yeni Okul Yazılısı Ekle</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">Ders</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value as Subject)}
                className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              >
                {SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Yazılı Adı
              </label>
              <input
                type="text"
                required
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
                placeholder="Örn: 1. Dönem 2. Yazılı"
                className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Yazılı Tarihi
              </label>
              <input
                type="date"
                required
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">Dönem</label>
              <select
                value={term}
                onChange={(e) => setTerm(e.target.value as ExamTerm)}
                className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              >
                {TERMS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-7">
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Sınav Kapsamı / Konular (virgülle ayırın)
              </label>
              <input
                type="text"
                value={topicsInput}
                onChange={(e) => setTopicsInput(e.target.value)}
                placeholder="Örn: Rasyonel Sayılar, Cebirsel İfadeler, Örüntüler"
                className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-sm font-medium text-secondary mb-1.5">Öncelik</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as ExamPriority)}
                className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Hedef Not
              </label>
              <div className="w-full px-3 py-2 text-base font-mono font-bold tabular-nums rounded-lg border border-subtle bg-surface-muted text-accent text-center">
                100 (Sabit)
              </div>
            </div>
          </div>

          {/* Optional Strategy & Attention Note inside Add Exam Form */}
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-sm font-medium text-secondary">
                <Lightbulb className="w-4 h-4 text-accent shrink-0" />
                <span>Taktik, Strateji ve Dikkat Edilecekler (opsiyonel)</span>
              </label>
              <span className="text-xs font-mono tabular-nums text-muted">
                {formatTRNumber(strategyNoteInput.length, 0)} / {formatTRNumber(MAX_STRATEGY_NOTE_LENGTH, 0)}
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={MAX_STRATEGY_NOTE_LENGTH}
              value={strategyNoteInput}
              onChange={(e) =>
                setStrategyNoteInput(e.target.value.slice(0, MAX_STRATEGY_NOTE_LENGTH))
              }
              placeholder="Örn: Açık uçlu sorularda ara işlem adımlarını mutlaka yaz; son 10 dakikayı kontrol için ayır."
              className="w-full px-3.5 py-2.5 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted resize-y"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              {STRATEGY_QUICK_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() =>
                    setStrategyNoteInput((prev) => appendStrategyChip(prev, chip.snippet))
                  }
                  className="min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-medium border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">
              Kişisel bilgi (okul, öğretmen adı, telefon) yazmayın.
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setStrategyNoteInput('');
                setShowAddForm(false);
              }}
              className="min-h-[42px] px-4 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
            >
              İptal
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 text-sm font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
            >
              Yazılıyı Kaydet
            </button>
          </div>
        </form>
      )}

      {/* Filters & Completed Average Summary */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex p-1 rounded-lg bg-surface-muted border border-subtle">
            {(['Tümü', '1. Dönem', '2. Dönem'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTermFilter(t)}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  termFilter === t
                    ? 'bg-surface text-primary shadow-xs'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="inline-flex p-1 rounded-lg bg-surface-muted border border-subtle">
            {(['Tümü', 'Yaklaşan', 'Tamamlanan'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-surface text-primary shadow-xs'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value as 'Tümü' | Subject)}
            aria-label="Ders filtresi"
            className="px-3 py-1.5 text-sm font-medium rounded-lg border border-subtle bg-surface text-primary"
          >
            <option value="Tümü">Tüm Dersler</option>
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {completedSummary && (
          <div className="text-sm text-secondary flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Tamamlanan Yazılı Ortalaması:{' '}
              <strong className="font-mono tabular-nums text-primary">
                {formatTRNumber(completedSummary.overallAvg, 1)}
              </strong>{' '}
              ({completedSummary.count} sınav)
            </span>
            {completedSummary.subjectAverages.map((sa) => (
              <span key={sa.subject} className="text-muted font-mono tabular-nums">
                · {sa.subject}: {formatTRNumber(sa.avg, 1)}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Written Exams List */}
      {filteredExams.length === 0 ? (
        <div className="bg-surface border border-subtle rounded-xl p-8 sm:p-10 text-center space-y-3">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
            <CalendarPlus className="w-6 h-6" />
          </div>
          <p className="text-base text-secondary max-w-md mx-auto">
            Seçili filtrede kayıtlı okul yazılısı görünmüyor. İlk yazılı tarihini ekleyerek hazırlık takvimini başlatabilirsin.
          </p>
          <button
            type="button"
            onClick={() => setShowAddForm(true)}
            className="min-h-[44px] px-5 py-2 text-sm font-semibold rounded-xl bg-accent hover:bg-accent-hover text-accent-fg transition-colors"
          >
            İlk Yazılıyı Ekle
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredExams.map((exam) => {
            const isCompleted = exam.actualGrade !== null && exam.actualGrade !== undefined;
            const daysLeft = daysBetweenISO(todayISO, exam.date);
            const progress = getExamPrepProgress(exam);
            const isCheckedForAi = selectedForAi.includes(exam.id);
            const subj = getSubjectIdentity(exam.subject);
            const SubjIcon = subj.icon;
            const tiered = !isCompleted
              ? computeTieredExamPriority(exam, data.mockExams, todayISO)
              : null;

            const trimmedStrategyNote = (exam.strategyNote || '').trim();
            const isEditingNote = editingNoteExamId === exam.id;
            const isExpandedNote = Boolean(expandedNotesByExam[exam.id]);
            const isLongNote = trimmedStrategyNote ? isLongStrategyNote(trimmedStrategyNote) : false;
            const isHighlighted = highlightedExamId === exam.id;
            const emptyDisallowedForStudent =
              isEditingNote && Boolean(trimmedStrategyNote) && !noteDraft.trim() && !isCoach;

            return (
              <article
                key={exam.id}
                ref={(el) => {
                  examCardRefs.current[exam.id] = el;
                }}
                className={`bg-surface border rounded-xl p-4 sm:p-6 space-y-4 transition-shadow ${
                  isHighlighted
                    ? 'border-accent ring-2 ring-[var(--accent)]/30'
                    : 'border-subtle'
                }`}
                style={{ borderLeftWidth: '4px', borderLeftColor: subj.accent }}
              >
                {/* Top Header Row */}
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                      {!isCompleted && (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-secondary">
                          <input
                            type="checkbox"
                            checked={isCheckedForAi}
                            onChange={() =>
                              setSelectedForAi((prev) =>
                                prev.includes(exam.id)
                                  ? prev.filter((id) => id !== exam.id)
                                  : [...prev, exam.id]
                              )
                            }
                            className="rounded accent-[var(--accent)]"
                          />
                          <span>YZ Planına Dahil Et</span>
                          <span>·</span>
                        </label>
                      )}
                      <span>{exam.term}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{formatTurkishDate(exam.date)}</span>
                      {tiered ? (
                        <span
                          title={tiered.reason}
                          className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold border"
                          style={{
                            backgroundColor: tiered.badgeStyle.bg,
                            color: tiered.badgeStyle.text,
                            borderColor: tiered.badgeStyle.border,
                          }}
                        >
                          Öncelik: {tiered.level}
                        </span>
                      ) : (
                        <>
                          <span>·</span>
                          <span>Öncelik: {exam.priority}</span>
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md font-semibold text-xs border"
                        style={{
                          backgroundColor: subj.bg,
                          color: subj.text,
                          borderColor: subj.border,
                        }}
                      >
                        <SubjIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{exam.subject}</span>
                      </span>
                      <h2 className="text-xl font-bold text-primary">
                        {exam.examName}
                      </h2>
                    </div>
                    <p className="text-sm text-secondary">
                      Kapsam: {exam.topics.join(' · ')}
                    </p>
                  </div>

                  {/* Right Status / Grade Area (Target grade permanently fixed at 100) */}
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {isCompleted ? (
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-sm text-muted">Alınan / Hedef Not</div>
                        <div className="text-xl font-bold text-primary">
                          <span style={{ color: 'var(--success)' }}>{exam.actualGrade}</span>
                          <span className="text-base font-normal text-muted"> / 100</span>
                        </div>
                      </div>
                    ) : (
                      <div className="text-right font-mono tabular-nums">
                        <div
                          className="text-base font-bold"
                          style={{
                            color: daysLeft <= 4 ? 'var(--warning)' : 'var(--accent-text)',
                          }}
                        >
                          {daysLeft > 0
                            ? `${daysLeft} gün kaldı`
                            : daysLeft === 0
                            ? 'Bugün'
                            : `${Math.abs(daysLeft)} gün geçti`}
                        </div>
                        <div className="text-sm text-muted">Hedef: 100</div>
                      </div>
                    )}

                    {isCoach && (
                      <button
                        type="button"
                        onClick={() => handleDeleteExam(exam.id)}
                        aria-label="Yazılıyı sil"
                        className="p-2 rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Bar & Actions */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="text-secondary font-medium">
                      Yazılı Hazırlık Programı ({exam.steps.filter((s) => s.completed).length}/
                      {exam.steps.length} adım)
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-primary">
                      %{progress}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-surface-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-accent transition-all"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>

                {/* Study Steps List */}
                <div className="pt-2 border-t border-subtle space-y-2">
                  {exam.steps.length === 0 ? (
                    <p className="text-sm text-muted py-2">
                      Bu yazılı için henüz çalışma adımı eklenmemiş. Aşağıdan manuel adım ekle veya YZ ile gün gün program oluştur.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {exam.steps.map((step) => (
                        <div
                          key={step.id}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleStep(exam.id, step.id)}
                            className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                          >
                            {step.completed ? (
                              <CheckCircle2
                                className="w-5 h-5 shrink-0 mt-0.5"
                                style={{ color: 'var(--success)' }}
                              />
                            ) : (
                              <Circle className="w-5 h-5 shrink-0 mt-0.5 text-muted" />
                            )}
                            <div className="min-w-0">
                              <span
                                className={`text-base ${
                                  step.completed ? 'line-through text-muted' : 'text-primary'
                                }`}
                              >
                                {step.title}
                              </span>
                              <span className="ml-2 text-sm font-mono tabular-nums text-muted">
                                {formatTurkishDate(step.date)}
                              </span>
                            </div>
                          </button>
                          {isCoach && (
                            <button
                              type="button"
                              onClick={() => handleDeleteStep(exam.id, step.id)}
                              aria-label="Adımı sil"
                              className="p-1 text-muted hover:text-primary shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add Manual Step Row */}
                  <div className="pt-3 flex flex-col sm:flex-row gap-2">
                    <input
                      type="date"
                      value={stepDateByExam[exam.id] || todayISO}
                      onChange={(e) =>
                        setStepDateByExam((prev) => ({
                          ...prev,
                          [exam.id]: e.target.value,
                        }))
                      }
                      className="sm:w-40 px-2.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
                    />
                    <input
                      type="text"
                      value={stepTitleByExam[exam.id] || ''}
                      onChange={(e) =>
                        setStepTitleByExam((prev) => ({
                          ...prev,
                          [exam.id]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddStep(exam.id);
                        }
                      }}
                      placeholder="Yeni hazırlık adımı (Örn: MEB örnek senaryo & açık uçlu soru çözümü)"
                      className="flex-1 min-w-0 px-3 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddStep(exam.id)}
                      className="px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle text-primary hover:bg-surface-hover whitespace-nowrap shrink-0"
                    >
                      Adım Ekle
                    </button>
                  </div>

                  {/* Per-Exam Strategy & Attention Note Block */}
                  <div className="mt-3 pt-3 border-t border-subtle">
                    <div className="rounded-xl bg-canvas border border-subtle p-3.5 sm:p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent-text)',
                            }}
                          >
                            <Lightbulb className="w-4 h-4" />
                          </span>
                          <span className="text-sm font-bold text-primary">
                            Taktik, Strateji ve Dikkat Edilecekler
                          </span>
                        </div>

                        {!isEditingNote && trimmedStrategyNote && (
                          <button
                            type="button"
                            onClick={() => handleOpenNoteEditor(exam)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-subtle bg-surface text-xs sm:text-sm font-medium text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Düzenle
                          </button>
                        )}
                      </div>

                      {isEditingNote ? (
                        <div className="space-y-2.5">
                          <div className="space-y-1.5">
                            <textarea
                              rows={4}
                              maxLength={MAX_STRATEGY_NOTE_LENGTH}
                              value={noteDraft}
                              onChange={(e) =>
                                setNoteDraft(e.target.value.slice(0, MAX_STRATEGY_NOTE_LENGTH))
                              }
                              placeholder="Bu yazılıya özel süre taktiği, sık yapılan hatalar, çıkabilecek soru tipleri veya araç-gereç notları..."
                              className="w-full px-3 py-2.5 text-sm sm:text-base rounded-lg border border-subtle bg-surface text-primary placeholder:text-muted resize-y"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                              <span>Kişisel bilgi (okul, öğretmen adı, telefon) yazmayın.</span>
                              <span className="font-mono tabular-nums shrink-0">
                                {formatTRNumber(noteDraft.length, 0)} /{' '}
                                {formatTRNumber(MAX_STRATEGY_NOTE_LENGTH, 0)}
                              </span>
                            </div>
                          </div>

                          {/* Quick-start chips (append on a new line without erasing existing text) */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {STRATEGY_QUICK_CHIPS.map((chip) => (
                              <button
                                key={chip.label}
                                type="button"
                                onClick={() =>
                                  setNoteDraft((prev) => appendStrategyChip(prev, chip.snippet))
                                }
                                className="min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-medium border border-subtle bg-surface text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
                              >
                                {chip.label}
                              </button>
                            ))}
                          </div>

                          {emptyDisallowedForStudent && (
                            <p
                              className="text-xs font-medium px-2.5 py-1.5 rounded-lg"
                              style={{
                                backgroundColor: 'var(--warning-soft)',
                                color: 'var(--warning)',
                              }}
                            >
                              Mevcut notu tamamen temizlemek için Ebeveyn/Koç modu (PIN açık) gereklidir.
                            </p>
                          )}

                          {/* Explicit Save / Cancel + Coach-only confirmed Clear */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div>
                              {trimmedStrategyNote && isCoach && (
                                confirmClearExamId === exam.id ? (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-medium text-secondary">
                                      Notu temizle?
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleConfirmClearStrategyNote(exam.id)}
                                      className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-subtle transition-colors"
                                      style={{
                                        backgroundColor: 'var(--warning-soft)',
                                        color: 'var(--warning)',
                                      }}
                                    >
                                      Evet, Temizle
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmClearExamId(null)}
                                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-medium border border-subtle bg-surface text-secondary hover:text-primary"
                                    >
                                      Vazgeç
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmClearExamId(exam.id)}
                                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-subtle bg-surface text-xs font-medium text-muted hover:text-primary hover:bg-surface-hover transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Notu Temizle
                                  </button>
                                )
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 ml-auto">
                              <button
                                type="button"
                                onClick={handleCancelNoteEditor}
                                className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-subtle bg-surface text-xs sm:text-sm font-medium text-secondary hover:bg-surface-hover transition-colors"
                              >
                                İptal
                              </button>
                              <button
                                type="button"
                                disabled={emptyDisallowedForStudent}
                                onClick={() => handleSaveStrategyNote(exam)}
                                className="min-h-[40px] px-4 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-fg text-xs sm:text-sm font-semibold disabled:opacity-50 transition-colors"
                              >
                                Kaydet
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : trimmedStrategyNote ? (
                        <div className="space-y-2">
                          <p
                            className={`text-sm sm:text-base text-primary whitespace-pre-wrap break-words leading-relaxed ${
                              isLongNote && !isExpandedNote ? 'line-clamp-4' : ''
                            }`}
                          >
                            {trimmedStrategyNote}
                          </p>
                          {isLongNote && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedNotesByExam((prev) => ({
                                  ...prev,
                                  [exam.id]: !prev[exam.id],
                                }))
                              }
                              className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs sm:text-sm font-semibold text-accent hover:bg-accent-soft transition-colors"
                            >
                              {isExpandedNote ? (
                                <>
                                  <ChevronUp className="w-4 h-4" />
                                  Daralt
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="w-4 h-4" />
                                  Devamını gör
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm text-muted">
                            Bu yazılı için henüz taktik veya dikkat notu eklenmemiş.
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenNoteEditor(exam)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-subtle bg-surface text-xs sm:text-sm font-medium text-accent hover:bg-accent-soft transition-colors whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Taktik / dikkat notu ekle
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Footer Utilities */}
                  <div className="pt-3 border-t border-subtle flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {!isCompleted && (
                        <>
                          <button
                            type="button"
                            disabled={aiLoading}
                            onClick={() => handleGenerateAiExamPlan([exam.id])}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border border-subtle text-accent hover:bg-accent-soft transition-colors"
                          >
                            <Sparkles className="w-4 h-4" />
                            Bu Yazılı İçin YZ Planı
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTransferExamStepsToPlanner(exam)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover transition-colors"
                          >
                            <CalendarPlus className="w-4 h-4" />
                            Adımları Haftalık Plana Aktar
                          </button>
                        </>
                      )}
                    </div>

                    {/* Enter or update Actual Grade */}
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-muted">
                        {isCompleted ? 'Notu Güncelle:' : 'Sınav Sonrası Not Gir:'}
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        placeholder="0-100"
                        value={
                          gradeDraftByExam[exam.id] ??
                          (isCompleted ? String(exam.actualGrade) : '')
                        }
                        onChange={(e) =>
                          setGradeDraftByExam((prev) => ({
                            ...prev,
                            [exam.id]: e.target.value,
                          }))
                        }
                        className="w-24 px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-md border border-subtle bg-canvas text-primary"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveGrade(exam.id)}
                        className="px-3 py-1.5 text-sm font-medium rounded-md bg-accent hover:bg-accent-hover text-accent-fg"
                      >
                        Kaydet
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
