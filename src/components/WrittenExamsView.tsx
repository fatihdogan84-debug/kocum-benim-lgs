import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarPlus,
  Check,
  CheckCircle2,
  Circle,
  Layers,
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
  daysBetweenISO,
  formatTRNumber,
  formatTurkishDate,
  getDayOfWeekKey,
  getExamPrepProgress,
  getSubjectBadgeStyle,
  getTodayISO,
  SCHOOL_EXAM_SUBJECTS,
  SUBJECTS,
} from '../utils/calculations';
import { aiService } from '../services/aiService';
import { SimpleMarkdown } from './SimpleMarkdown';

interface WrittenExamsViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
}

const PRIORITIES: ExamPriority[] = ['Yüksek', 'Orta', 'Normal'];
const TERMS: ExamTerm[] = ['1. Dönem', '2. Dönem'];

export const WrittenExamsView: React.FC<WrittenExamsViewProps> = ({
  data,
  onUpdateData,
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

  const dynamicBatchCount = SCHOOL_EXAM_SUBJECTS.length * 2;

  // Inline step add state keyed by examId
  const [stepTitleByExam, setStepTitleByExam] = useState<Record<string, string>>({});
  const [stepDateByExam, setStepDateByExam] = useState<Record<string, string>>({});
  const [gradeDraftByExam, setGradeDraftByExam] = useState<Record<string, string>>({});

  // AI exam planner state
  const [selectedForAi, setSelectedForAi] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPlanPreview, setAiPlanPreview] = useState<AiExamPlanResponse | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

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
    };

    onUpdateData((prev) => ({
      ...prev,
      writtenExams: [...prev.writtenExams, newExam],
    }));

    setTopicsInput('');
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
      const response = await aiService.generateExamPlan(targets);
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

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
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
        <div className="bg-surface border border-subtle rounded-xl p-10 text-center space-y-3">
          <p className="text-base text-secondary">
            Seçili filtrede kayıtlı okul yazılısı bulunmuyor.
          </p>
          <button
            type="button"
            onClick={() => setShowAddForm(true)}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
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

            return (
              <article
                key={exam.id}
                className="bg-surface border border-subtle rounded-xl p-6 space-y-4"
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
                      <span>·</span>
                      <span>Öncelik: {exam.priority}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {(() => {
                        const badge = getSubjectBadgeStyle(exam.subject);
                        return (
                          <span
                            className="px-2.5 py-0.5 rounded-md font-semibold text-xs border"
                            style={{
                              backgroundColor: badge.bg,
                              color: badge.text,
                              borderColor: badge.border,
                            }}
                          >
                            {exam.subject}
                          </span>
                        );
                      })()}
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
