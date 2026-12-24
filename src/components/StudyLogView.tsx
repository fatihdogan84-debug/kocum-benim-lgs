import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  Check,
  Clock,
  Edit3,
  Info,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppData,
  ErrorRootCause,
  ParsedQuickEntry,
  ReadingLog,
  StudyLog,
  StudyType,
  Subject,
} from '../types';
import {
  advanceWrongReviewRecord,
  createWrongReviewRecord,
  ERROR_ROOT_CAUSES,
  evaluatePace,
  formatTRNumber,
  formatTurkishDate,
  getStudyLogLessons,
  getSubjectBadgeStyle,
  getTodayISO,
  isPaceEligibleStudyLog,
  PRESET_LESSONS_LEARNED,
  SUBJECTS,
} from '../utils/calculations';
import { aiService } from '../services/aiService';
import { SubjectBreakdownCard } from './SubjectBreakdownCard';
import {
  WrongReviewItemRow,
  WrongReviewQuickModal,
  WrongReviewQuickPrefill,
} from './WrongReviewQuickModal';

interface StudyLogViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
}

const STUDY_TYPES: StudyType[] = [
  'Test / Soru Çözümü',
  'Yazılı Hazırlık / Açık Uçlu',
  'Konu Tekrarı',
];

type EntryTab = 'form' | 'ai-text' | 'reading';

export const StudyLogView: React.FC<StudyLogViewProps> = ({ data, onUpdateData }) => {
  const isCoach = data.role === 'coach';
  const [activeTab, setActiveTab] = useState<EntryTab>('form');

  // Stopwatch state
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [focusModeOpen, setFocusModeOpen] = useState(false);
  const [shortTimerPrompt, setShortTimerPrompt] = useState(false);

  // Manual study form state (supports both create and edit)
  const formRef = useRef<HTMLFormElement | null>(null);
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [date, setDate] = useState(getTodayISO());
  const [studyType, setStudyType] = useState<StudyType>('Test / Soru Çözümü');
  const [subject, setSubject] = useState<Subject>('Matematik');
  const [topic, setTopic] = useState('');
  const [durationMinutes, setDurationMinutes] = useState<number>(30);
  const [totalQuestions, setTotalQuestions] = useState<number>(20);
  const [correct, setCorrect] = useState<number>(17);
  const [wrong, setWrong] = useState<number>(3);
  const [blank, setBlank] = useState<number>(0);
  const [errorCauses, setErrorCauses] = useState<ErrorRootCause[]>([]);
  const [lessonsLearned, setLessonsLearned] = useState<string[]>([]);
  const [customLessonInput, setCustomLessonInput] = useState('');
  const [studyNote, setStudyNote] = useState('');
  const [formFeedback, setFormFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const isQuestionStudy = studyType === 'Test / Soru Çözümü';

  // AI Quick Text state
  const [quickText, setQuickText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [parsedPreview, setParsedPreview] = useState<ParsedQuickEntry | null>(null);

  // Reading form state
  const [readDate, setReadDate] = useState(getTodayISO());
  const [bookTitle, setBookTitle] = useState('');
  const [pages, setPages] = useState<number>(25);
  const [readMinutes, setReadMinutes] = useState<number>(25);
  const [readNotes, setReadNotes] = useState('');
  const [readFeedback, setReadFeedback] = useState<string | null>(null);

  // Filter state for history list
  const [historyFilterSubject, setHistoryFilterSubject] = useState<string>('Tümü');
  const [historySearch, setHistorySearch] = useState('');

  // Lightweight Wrong Review quick-add & tracker state
  const [wrongModalOpen, setWrongModalOpen] = useState(false);
  const [wrongPrefill, setWrongPrefill] = useState<WrongReviewQuickPrefill | null>(null);
  const [wrongFilter, setWrongFilter] = useState<'active' | 'done'>('active');

  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => {
      setTimerSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning]);

  useEffect(() => {
    if (!focusModeOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [focusModeOpen]);

  const formatTimer = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  };

  const handleStartFocusTimer = () => {
    setShortTimerPrompt(false);
    setTimerRunning(true);
    setFocusModeOpen(true);
  };

  const completeTimerTransfer = (mins: number) => {
    setDurationMinutes(mins);
    setTimerRunning(false);
    setFocusModeOpen(false);
    setShortTimerPrompt(false);
    setFormFeedback(`Kronometre tamamlandı: ${mins} dk süre alanına aktarıldı.`);
    window.setTimeout(() => setFormFeedback(null), 3500);
  };

  const handleFinishAndTransferTimer = () => {
    if (timerSeconds < 60) {
      setTimerRunning(false);
      setShortTimerPrompt(true);
      return;
    }
    const mins = Math.max(1, Math.round(timerSeconds / 60));
    completeTimerTransfer(mins);
  };

  const toggleLessonLearned = (lesson: string) => {
    setLessonsLearned((prev) =>
      prev.includes(lesson) ? prev.filter((item) => item !== lesson) : [...prev, lesson]
    );
  };

  const handleAddCustomLesson = () => {
    const trimmed = customLessonInput.trim();
    if (!trimmed) return;
    setLessonsLearned((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setCustomLessonInput('');
  };

  const editingLog = useMemo(
    () => (editingLogId ? data.studyLogs.find((l) => l.id === editingLogId) || null : null),
    [editingLogId, data.studyLogs]
  );

  const livePace = useMemo(() => {
    if (!isQuestionStudy) return null;
    return evaluatePace(
      durationMinutes,
      totalQuestions,
      subject,
      data.settings.paceTargets
    );
  }, [isQuestionStudy, durationMinutes, totalQuestions, subject, data.settings.paceTargets]);

  const hasEnteredScores = correct > 0 || wrong > 0 || blank > 0;
  const questionSumMismatch =
    isQuestionStudy &&
    totalQuestions > 0 &&
    (!editingLog?.sourceTestId || hasEnteredScores) &&
    correct + wrong + blank !== totalQuestions;

  const toggleErrorCause = (cause: ErrorRootCause) => {
    setErrorCauses((prev) =>
      prev.includes(cause) ? prev.filter((c) => c !== cause) : [...prev, cause]
    );
  };

  const handleTotalQuestionsChange = (val: number) => {
    const safeTotal = Math.max(0, val);
    setTotalQuestions(safeTotal);
    const nextWrong = Math.min(wrong, safeTotal);
    const nextBlank = Math.min(blank, safeTotal - nextWrong);
    setWrong(nextWrong);
    setBlank(nextBlank);
    setCorrect(Math.max(0, safeTotal - nextWrong - nextBlank));
    setFormError(null);
  };

  const handleWrongChange = (val: number) => {
    const safeWrong = Math.max(0, Math.min(val, totalQuestions));
    setWrong(safeWrong);
    const safeBlank = Math.min(blank, totalQuestions - safeWrong);
    setBlank(safeBlank);
    setCorrect(Math.max(0, totalQuestions - safeWrong - safeBlank));
    setFormError(null);
  };

  const handleBlankChange = (val: number) => {
    const safeBlank = Math.max(0, Math.min(val, totalQuestions - wrong));
    setBlank(safeBlank);
    setCorrect(Math.max(0, totalQuestions - wrong - safeBlank));
    setFormError(null);
  };

  const resetFormState = () => {
    setEditingLogId(null);
    setTopic('');
    setStudyNote('');
    setLessonsLearned([]);
    setCustomLessonInput('');
    setErrorCauses([]);
    setFormError(null);
  };

  const handleStartEditStudyLog = (log: StudyLog) => {
    setActiveTab('form');
    setEditingLogId(log.id);
    setDate(log.date);
    setStudyType(log.studyType);
    setSubject(log.subject);
    setTopic(log.topic);
    setDurationMinutes(log.durationMinutes);
    setTotalQuestions(log.totalQuestions);
    setCorrect(log.correct);
    setWrong(log.wrong);
    setBlank(log.blank);
    setErrorCauses(log.errorCauses || []);
    setLessonsLearned(getStudyLogLessons(log));
    setStudyNote(log.note || '');
    setFormError(null);
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleSaveManualStudy = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!topic.trim()) {
      setFormError('Lütfen çalışılan konuyu kısaca belirtin.');
      return;
    }

    const isLinkedEdit = Boolean(editingLog?.sourceTestId);
    const rawDuration = Number(durationMinutes);
    const safeDuration = isLinkedEdit
      ? Number.isFinite(rawDuration) && rawDuration > 0
        ? Math.round(rawDuration)
        : 0
      : Math.max(1, Number.isFinite(rawDuration) ? rawDuration : 1);
    const safeTotal = isQuestionStudy ? Math.max(0, Number(totalQuestions) || 0) : 0;
    const safeCorrect = isQuestionStudy ? Math.max(0, Number(correct) || 0) : 0;
    const safeWrong = isQuestionStudy ? Math.max(0, Number(wrong) || 0) : 0;
    const safeBlank = isQuestionStudy ? Math.max(0, Number(blank) || 0) : 0;
    const anyScore = safeCorrect > 0 || safeWrong > 0 || safeBlank > 0;

    if (
      isQuestionStudy &&
      safeTotal > 0 &&
      (!isLinkedEdit || anyScore) &&
      safeCorrect + safeWrong + safeBlank !== safeTotal
    ) {
      setFormError(
        `Doğru (${safeCorrect}) + Yanlış (${safeWrong}) + Boş (${safeBlank}) toplamı ${
          safeCorrect + safeWrong + safeBlank
        } ediyor; Toplam Soru sayısıyla (${safeTotal}) eşleşmelidir.`
      );
      return;
    }

    const cleanNote = studyNote.trim() || undefined;

    if (editingLogId) {
      onUpdateData((prev) => {
        const targetLog = prev.studyLogs.find((item) => item.id === editingLogId);
        const nextStudyLogs = prev.studyLogs.map((item) =>
          item.id === editingLogId
            ? {
                ...item,
                date,
                studyType,
                subject,
                topic: topic.trim(),
                durationMinutes: safeDuration,
                totalQuestions: safeTotal,
                correct: safeCorrect,
                wrong: safeWrong,
                blank: safeBlank,
                errorCauses: isQuestionStudy && safeWrong > 0 ? errorCauses : [],
                lessonsLearned: isQuestionStudy && safeWrong > 0 ? lessonsLearned : [],
                note: cleanNote,
              }
            : item
        );

        // Reverse sync back into questionBankProgress if linked via sourceTestId
        if (targetLog?.sourceTestId) {
          const testId = targetLog.sourceTestId;
          const existingQb = prev.questionBankProgress?.[testId];
          const updatedQb = {
            ...(existingQb || { s: 'solved' as const, u: Date.now() }),
            s: existingQb?.s === 'review_needed' ? ('review_needed' as const) : ('solved' as const),
            cd: date,
            dur: safeDuration > 0 ? safeDuration : undefined,
            ...(anyScore ? { c: safeCorrect, w: safeWrong, b: safeBlank } : {}),
            m: isQuestionStudy && safeWrong > 0 && errorCauses[0] ? errorCauses[0] : undefined,
            note: cleanNote,
            u: Date.now(),
          };
          return {
            ...prev,
            studyLogs: nextStudyLogs,
            questionBankProgress: {
              ...(prev.questionBankProgress || {}),
              [testId]: updatedQb,
            },
          };
        }

        return {
          ...prev,
          studyLogs: nextStudyLogs,
        };
      });
      resetFormState();
      setFormFeedback('Çalışma kaydı güncellendi.');
      window.setTimeout(() => setFormFeedback(null), 3500);
      return;
    }

    const newLog: StudyLog = {
      id: `sl-${Date.now()}`,
      date,
      studyType,
      subject,
      topic: topic.trim(),
      durationMinutes: safeDuration,
      totalQuestions: safeTotal,
      correct: safeCorrect,
      wrong: safeWrong,
      blank: safeBlank,
      errorCauses: isQuestionStudy && safeWrong > 0 ? errorCauses : [],
      lessonsLearned: isQuestionStudy && safeWrong > 0 ? lessonsLearned : [],
      ...(cleanNote ? { note: cleanNote } : {}),
      createdBy: data.role,
      createdAt: new Date().toISOString(),
    };

    onUpdateData((prev) => ({
      ...prev,
      studyLogs: [newLog, ...prev.studyLogs],
    }));

    resetFormState();
    setTimerSeconds(0);
    setTimerRunning(false);
    setFormFeedback('Çalışma kaydı başarıyla eklendi.');
    window.setTimeout(() => setFormFeedback(null), 3500);
  };

  const handleParseAiQuickText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickText.trim()) return;
    setAiLoading(true);
    setAiError(null);
    setParsedPreview(null);
    try {
      const result = await aiService.parseQuickEntry(quickText.trim());
      setParsedPreview(result);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Metin ayrıştırılırken bir hata oluştu.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleConfirmParsedEntries = () => {
    if (!parsedPreview) return;
    const today = getTodayISO();
    const nowISO = new Date().toISOString();

    const newStudies: StudyLog[] = parsedPreview.studyEntries.map((item, idx) => {
      const isTest = item.studyType === 'Test / Soru Çözümü';
      return {
        id: `sl-ai-${Date.now()}-${idx}`,
        date: today,
        studyType: item.studyType,
        subject: item.subject,
        topic: item.topic || 'Genel Çalışma',
        durationMinutes: Math.max(1, item.durationMinutes || 15),
        totalQuestions: isTest ? Math.max(0, item.totalQuestions || 0) : 0,
        correct: isTest ? Math.max(0, item.correct || 0) : 0,
        wrong: isTest ? Math.max(0, item.wrong || 0) : 0,
        blank: isTest ? Math.max(0, item.blank || 0) : 0,
        errorCauses: isTest ? item.errorCauses || [] : [],
        lessonsLearned: isTest ? getStudyLogLessons(item) : [],
        createdBy: data.role,
        createdAt: nowISO,
      };
    });

    const newReadings: ReadingLog[] = parsedPreview.readingEntries.map((item, idx) => ({
      id: `rl-ai-${Date.now()}-${idx}`,
      date: today,
      bookTitle: item.bookTitle || 'Genel Okuma',
      pages: Math.max(1, item.pages || 10),
      durationMinutes: Math.max(1, item.durationMinutes || item.pages || 15),
      notes: item.notes,
      createdAt: nowISO,
    }));

    onUpdateData((prev) => ({
      ...prev,
      studyLogs: [...newStudies, ...prev.studyLogs],
      readingLogs: [...newReadings, ...prev.readingLogs],
    }));

    setParsedPreview(null);
    setQuickText('');
    setFormFeedback(
      `${newStudies.length} çalışma ve ${newReadings.length} okuma kaydı eklendi.`
    );
    window.setTimeout(() => setFormFeedback(null), 4000);
  };

  const handleSaveReading = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookTitle.trim()) return;

    const newReading: ReadingLog = {
      id: `rl-${Date.now()}`,
      date: readDate,
      bookTitle: bookTitle.trim(),
      pages: Math.max(1, Number(pages) || 1),
      durationMinutes: Math.max(1, Number(readMinutes) || 1),
      notes: readNotes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    onUpdateData((prev) => ({
      ...prev,
      readingLogs: [newReading, ...prev.readingLogs],
    }));

    setBookTitle('');
    setReadNotes('');
    setReadFeedback('Okuma rutini kaydedildi.');
    window.setTimeout(() => setReadFeedback(null), 3500);
  };

  const handleDeleteStudyLog = (id: string) => {
    onUpdateData((prev) => ({
      ...prev,
      studyLogs: prev.studyLogs.filter((l) => l.id !== id),
    }));
  };

  const handleDeleteReadingLog = (id: string) => {
    onUpdateData((prev) => ({
      ...prev,
      readingLogs: prev.readingLogs.filter((r) => r.id !== id),
    }));
  };

  const filteredStudyLogs = useMemo(() => {
    return data.studyLogs.filter((log) => {
      if (historyFilterSubject !== 'Tümü' && log.subject !== historyFilterSubject) {
        return false;
      }
      if (historySearch.trim()) {
        const q = historySearch.toLowerCase();
        const lessonsText = getStudyLogLessons(log).join(' ').toLowerCase();
        return (
          log.topic.toLowerCase().includes(q) ||
          log.subject.toLowerCase().includes(q) ||
          (log.note || '').toLowerCase().includes(q) ||
          lessonsText.includes(q)
        );
      }
      return true;
    });
  }, [data.studyLogs, historyFilterSubject, historySearch]);

  const paceColorStyle = (status: 'target' | 'slow' | 'fast') => {
    if (status === 'target') {
      return { color: 'var(--success)', backgroundColor: 'var(--success-soft)' };
    }
    if (status === 'slow') {
      return { color: 'var(--warning)', backgroundColor: 'var(--warning-soft)' };
    }
    return { color: 'var(--info)', backgroundColor: 'var(--info-soft)' };
  };

  return (
    <div className="space-y-6">
      {/* Header & Entry Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">Hız (Pace) & Hata Kök Nedeni Takibi</p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
            Çalışma ve Okuma Kaydı
          </h1>
        </div>

        {/* Interactive segmented tabs */}
        <div className="inline-flex items-center p-1 rounded-xl bg-surface-muted border border-subtle self-start max-w-full overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('form')}
            className={`px-3.5 py-2 text-sm sm:text-base font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'form'
                ? 'bg-surface text-primary shadow-xs'
                : 'text-secondary hover:text-primary'
            }`}
          >
            Hızlı Form & Kronometre
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ai-text')}
            className={`px-3.5 py-2 text-sm sm:text-base font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              activeTab === 'ai-text'
                ? 'bg-surface text-primary shadow-xs'
                : 'text-secondary hover:text-primary'
            }`}
          >
            <Sparkles className="w-4 h-4 text-accent" />
            YZ Hızlı Metin
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reading')}
            className={`px-3.5 py-2 text-sm sm:text-base font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              activeTab === 'reading'
                ? 'bg-surface text-primary shadow-xs'
                : 'text-secondary hover:text-primary'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Okuma Rutini
          </button>
        </div>
      </div>

      {formFeedback && (
        <div
          className="px-4 py-3 rounded-xl border text-base font-medium flex items-center gap-2"
          style={{
            backgroundColor: 'var(--success-soft)',
            color: 'var(--success)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Check className="w-4 h-4 shrink-0" />
          {formFeedback}
        </div>
      )}

      {/* TAB 1: Manual Form & Built-in Stopwatch */}
      {activeTab === 'form' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            ref={formRef}
            onSubmit={handleSaveManualStudy}
            className="lg:col-span-8 bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-5"
          >
            {editingLogId && (
              <div className="px-3.5 py-2.5 rounded-lg bg-accent-soft border border-accent flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-accent">
                  Mevcut çalışma kaydını düzenliyorsun
                </span>
                <button
                  type="button"
                  onClick={resetFormState}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  Düzenlemeyi İptal Et
                </button>
              </div>
            )}

            {formError && (
              <div
                className="px-3.5 py-3 rounded-xl border text-sm font-medium flex items-start gap-2"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  color: 'var(--warning)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-secondary mb-1.5">
                  Tarih
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-secondary mb-1.5">
                  Çalışma Türü
                </label>
                <select
                  value={studyType}
                  onChange={(e) => {
                    const nextType = e.target.value as StudyType;
                    setStudyType(nextType);
                    setFormError(null);
                  }}
                  className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                >
                  {STUDY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-secondary mb-1.5">
                  Ders
                </label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value as Subject)}
                  className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                >
                  {SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Konu / Alt Başlık
              </label>
              <input
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Örn: Rasyonel Sayılarla Çok Adımlı İşlemler veya Hücre Bölünmeleri"
                className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
              />
            </div>

            {/* Duration & Conditional Question Counts (Hidden for Yazılı Hazırlık / Konu Tekrarı) */}
            {isQuestionStudy ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Süre (dk)
                    </label>
                    <input
                      type="number"
                      min={editingLog?.sourceTestId ? 0 : 1}
                      value={durationMinutes}
                      onChange={(e) =>
                        setDurationMinutes(
                          Math.max(editingLog?.sourceTestId ? 0 : 1, Number(e.target.value) || 0)
                        )
                      }
                      className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Toplam Soru
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={totalQuestions}
                      onChange={(e) => handleTotalQuestionsChange(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Doğru
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalQuestions}
                      value={correct}
                      onChange={(e) => {
                        setCorrect(Math.max(0, Number(e.target.value) || 0));
                        setFormError(null);
                      }}
                      className={`w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border bg-canvas text-primary focus:outline-none focus:border-accent ${
                        questionSumMismatch ? 'border-amber-500' : 'border-subtle'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Yanlış
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalQuestions}
                      value={wrong}
                      onChange={(e) => handleWrongChange(Number(e.target.value) || 0)}
                      className={`w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border bg-canvas text-primary focus:outline-none focus:border-accent ${
                        questionSumMismatch ? 'border-amber-500' : 'border-subtle'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Boş
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalQuestions}
                      value={blank}
                      onChange={(e) => handleBlankChange(Number(e.target.value) || 0)}
                      className={`w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border bg-canvas text-primary focus:outline-none focus:border-accent ${
                        questionSumMismatch ? 'border-amber-500' : 'border-subtle'
                      }`}
                    />
                  </div>
                </div>

                {questionSumMismatch && (
                  <div
                    className="px-3 py-2 rounded-lg text-xs sm:text-sm font-medium flex items-center gap-2"
                    style={{
                      backgroundColor: 'var(--warning-soft)',
                      color: 'var(--warning)',
                    }}
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      Doğru + Yanlış + Boş ({correct + wrong + blank}) toplam soru sayısıyla ({totalQuestions}) eşleşmiyor.
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                  <div>
                    <label className="block text-sm font-medium text-secondary mb-1.5">
                      Süre (dk)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div className="sm:col-span-2 text-xs sm:text-sm text-muted px-3 py-2.5 rounded-lg bg-canvas border border-subtle leading-relaxed">
                    <strong>{studyType}</strong> kayıtları toplam çalışma süresine eklenir; ortalama soru hızı (dk/soru) hesabına ve hız uyarılarına dahil edilmez.
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-secondary mb-1.5">
                    Çalışma Notu (Opsiyonel)
                  </label>
                  <textarea
                    rows={2}
                    value={studyNote}
                    onChange={(e) => setStudyNote(e.target.value)}
                    placeholder="Örn: Defter özeti çıkarıldı, MEB açık uçlu senaryo soruları gözden geçirildi..."
                    className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                  />
                </div>
              </div>
            )}

            {/* Live Pace Evaluation Strip (Test / Soru Çözümü only) */}
            {livePace && (
              <div className="pt-4 border-t border-subtle space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-base text-secondary">
                    Soru Başına Hız:{' '}
                    <span className="font-mono font-bold tabular-nums text-primary">
                      {formatTRNumber(livePace.minPerQ, 2)} dk/soru
                    </span>{' '}
                    <span className="text-sm text-muted font-mono tabular-nums">
                      ({livePace.secPerQ} sn/soru · {subject} hedefi ~{formatTRNumber(livePace.targetMinPerQ, 1)} dk)
                    </span>
                  </div>
                  <span
                    className="px-2.5 py-1 rounded-md text-sm font-semibold whitespace-nowrap"
                    style={paceColorStyle(livePace.status)}
                  >
                    {livePace.label}
                  </span>
                </div>
                <div className="flex items-start gap-1.5 text-xs text-muted">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Hız bandı: Hedefin %70–%120&apos;si <strong className="text-secondary">Hedef Hızda</strong> (yeşil) · %120 üzeri <strong className="text-secondary">Yavaş</strong> (amber) · %70 altı <strong className="text-secondary">Çok Hızlı</strong> (mavi).
                  </span>
                </div>
              </div>
            )}

            {/* Error Root Cause Tagging when Test mode and wrong > 0 */}
            {isQuestionStudy && wrong > 0 && (
              <div className="pt-4 border-t border-subtle space-y-3">
                <div>
                  <div className="text-base font-semibold text-primary">
                    Hata Kök Nedeni Etiketleme
                  </div>
                  <p className="text-sm text-muted mt-0.5">
                    Yanlışların asıl sebebini işaretlemek hız ve doğruluk stratejisini netleştirir.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ERROR_ROOT_CAUSES.map((cause) => {
                    const selected = errorCauses.includes(cause);
                    return (
                      <button
                        key={cause}
                        type="button"
                        onClick={() => toggleErrorCause(cause)}
                        className={`px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors ${
                          selected
                            ? 'bg-accent text-accent-fg border-accent'
                            : 'bg-canvas text-secondary border-subtle hover:bg-surface-hover'
                        }`}
                      >
                        {cause}
                      </button>
                    );
                  })}
                </div>
                {/* Multi-select Lessons Learned */}
                <div className="pt-3 border-t border-subtle space-y-3">
                  <div>
                    <div className="text-base font-semibold text-primary">
                      Yanlıştan Çıkarılan Dersler (Çoklu Seçim)
                    </div>
                    <p className="text-sm text-muted mt-0.5">
                      Hazır maddelerden birden fazla seçebilir veya aşağıdan kendi özel notlarını art arda ekleyebilirsin.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {PRESET_LESSONS_LEARNED.map((preset) => {
                      const selected = lessonsLearned.includes(preset);
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => toggleLessonLearned(preset)}
                          className={`px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors text-left ${
                            selected
                              ? 'bg-accent text-accent-fg border-accent'
                              : 'bg-canvas text-secondary border-subtle hover:bg-surface-hover'
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom lesson adder */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customLessonInput}
                      onChange={(e) => setCustomLessonInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomLesson();
                        }
                      }}
                      placeholder="Özel ders maddesi yazıp Ekle'ye bas (Örn: Eksi işaretini dağıtırken kontrol et)"
                      className="flex-1 min-w-0 px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomLesson}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm sm:text-base font-medium rounded-lg border border-subtle bg-canvas text-primary hover:bg-surface-hover transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      Madde Ekle
                    </button>
                  </div>

                  {/* Custom added items list */}
                  {lessonsLearned.some((item) => !PRESET_LESSONS_LEARNED.includes(item)) && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-sm font-medium text-muted">
                        Eklenen Özel Maddeler:
                      </div>
                      <div className="divide-y divide-[var(--border-subtle)] border border-subtle rounded-lg bg-canvas px-3">
                        {lessonsLearned
                          .filter((item) => !PRESET_LESSONS_LEARNED.includes(item))
                          .map((customItem) => (
                            <div
                              key={customItem}
                              className="py-2 flex items-center justify-between gap-2 text-sm text-primary"
                            >
                              <span>{customItem}</span>
                              <button
                                type="button"
                                onClick={() => toggleLessonLearned(customItem)}
                                aria-label="Özel maddeyi kaldır"
                                className="p-1 text-muted hover:text-primary rounded"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  {lessonsLearned.length > 0 && (
                    <div className="text-sm text-muted font-mono tabular-nums">
                      Seçili toplam {lessonsLearned.length} ders maddesi kaydedilecek.
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-wrap justify-end gap-2">
              {editingLogId && (
                <button
                  type="button"
                  onClick={resetFormState}
                  className="min-h-[44px] px-4 py-2.5 text-base font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover transition-colors whitespace-nowrap"
                >
                  Vazgeç
                </button>
              )}
              <button
                type="submit"
                disabled={questionSumMismatch}
                className="min-h-[44px] px-5 py-2.5 text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {editingLogId ? 'Kaydı Güncelle' : 'Çalışmayı Kaydet'}
              </button>
            </div>
          </form>

          {/* Built-in Stopwatch Card */}
          <aside className="lg:col-span-4 bg-surface border border-subtle rounded-xl p-6 space-y-5">
            <div>
              <div className="text-sm text-muted">Dahili Süre Ölçer &amp; Tam Ekran Odak</div>
              <h2 className="text-lg font-bold text-primary mt-0.5">Çalışma Kronometresi</h2>
              <p className="text-sm text-secondary mt-1 leading-relaxed">
                Başlat dediğinde dikkat dağıtıcı tüm menüler gizlenir ve tam ekran Odak Modu açılır. Bitirdiğinde süre otomatik forma aktarılır.
              </p>
            </div>

            <div className="py-6 text-center rounded-xl bg-canvas border border-subtle">
              <div className="text-4xl sm:text-5xl font-bold font-mono tabular-nums tracking-tight text-primary">
                {formatTimer(timerSeconds)}
              </div>
              <div className="text-sm text-muted mt-1.5">
                {timerRunning ? 'Odak Modu aktif' : timerSeconds > 0 ? 'Duraklatıldı' : 'Hazır'}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleStartFocusTimer}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors"
              >
                <Play className="w-4 h-4" />
                {timerSeconds > 0 ? 'Odak Moduna Dön' : 'Başlat'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerSeconds(0);
                  setShortTimerPrompt(false);
                }}
                aria-label="Kronometreyi sıfırla"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-subtle text-secondary hover:bg-surface-hover transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={timerSeconds === 0}
              onClick={handleFinishAndTransferTimer}
              className="w-full min-h-[44px] py-2.5 text-sm font-medium rounded-lg border border-subtle text-primary hover:bg-surface-hover disabled:opacity-45 transition-colors"
            >
              Bitir &amp; Süreyi Forma Aktar (
              {timerSeconds < 60 ? `${timerSeconds} sn` : `${Math.round(timerSeconds / 60)} dk`})
            </button>

            {shortTimerPrompt && !focusModeOpen && (
              <div
                className="p-3.5 rounded-xl border text-sm space-y-2.5"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--warning)',
                }}
              >
                <p className="leading-relaxed">
                  Kronometrede henüz 1 dakikadan az süre ({timerSeconds} sn) geçti. En az 1 dk ölçüm yapman önerilir; 0 dk aktarılmaz.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShortTimerPrompt(false);
                      setTimerRunning(true);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-current"
                  >
                    Ölçüme Devam Et
                  </button>
                  <button
                    type="button"
                    onClick={() => completeTimerTransfer(1)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-accent text-accent-fg"
                  >
                    1 dk Olarak Aktar
                  </button>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* TAB 2: AI Quick Natural Language Text Entry */}
      {activeTab === 'ai-text' && (
        <section className="bg-surface border border-subtle rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-primary">YZ Hızlı Metin Girişi</h2>
            <p className="text-sm text-secondary mt-1">
              Yaptığın çalışmayı ve kitap okumanı tek cümlede yaz; Gemini verileri otomatik ayrıştırsın, onayladıktan sonra kayıtlara işlensin.
            </p>
          </div>

          <form onSubmit={handleParseAiQuickText} className="space-y-3">
            <textarea
              rows={3}
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder="Örn: Bugün 45 dk matematik rasyonel sayılar 25 soru 3 yanlış işlem hatası, 30 sayfa Martı okudum."
              className="w-full px-4 py-3 text-base rounded-xl border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  setQuickText(
                    'Bugün 45 dk matematik rasyonel sayılar 25 soru 3 yanlış işlem hatası, 30 sayfa kitap okudum.'
                  )
                }
                className="text-sm text-accent hover:underline"
              >
                Örnek metin doldur
              </button>
              <button
                type="submit"
                disabled={aiLoading || quickText.trim().length < 5}
                className="inline-flex items-center gap-2 px-4 py-2 text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-50 transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                {aiLoading ? 'Ayrıştırılıyor...' : 'Metni Ayrıştır'}
              </button>
            </div>
          </form>

          {aiError && (
            <div
              className="p-4 rounded-xl border text-base flex items-start gap-2.5"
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

          {parsedPreview && (
            <div className="pt-5 border-t border-subtle space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold text-primary">
                  Onay Önizlemesi
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setParsedPreview(null)}
                    className="px-3.5 py-1.5 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
                  >
                    İptal
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmParsedEntries}
                    className="px-4 py-1.5 text-sm font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
                  >
                    Onayla ve Kaydet
                  </button>
                </div>
              </div>

              {parsedPreview.studyEntries.map((entry, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-lg bg-canvas border border-subtle space-y-1.5"
                >
                  <div className="text-base font-semibold text-primary">
                    {entry.subject} — {entry.topic}
                  </div>
                  <div className="text-sm text-secondary font-mono tabular-nums">
                    {entry.studyType} · {entry.durationMinutes} dk · {entry.totalQuestions} soru (
                    {entry.correct}D / {entry.wrong}Y / {entry.blank}B)
                  </div>
                  {entry.errorCauses.length > 0 && (
                    <div className="text-sm text-muted">
                      Hata kök nedeni: {entry.errorCauses.join(', ')}
                    </div>
                  )}
                  {getStudyLogLessons(entry).length > 0 && (
                    <div className="text-sm text-secondary">
                      Çıkarılan dersler: {getStudyLogLessons(entry).join(' · ')}
                    </div>
                  )}
                </div>
              ))}

              {parsedPreview.readingEntries.map((entry, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-lg bg-canvas border border-subtle space-y-1"
                >
                  <div className="text-base font-semibold text-primary">
                    Okuma: {entry.bookTitle}
                  </div>
                  <div className="text-sm text-secondary font-mono tabular-nums">
                    {entry.pages} sayfa · {entry.durationMinutes} dk
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Reading & Mind Routine */}
      {activeTab === 'reading' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveReading}
            className="lg:col-span-6 bg-surface border border-subtle rounded-xl p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-bold text-primary">Okuma ve Zihin Rutini</h2>
              <p className="text-sm text-muted mt-0.5">
                Düzenli kitap okuma paragraf anlama hızını ve yeni nesil soru yorum gücünü doğrudan artırır.
              </p>
            </div>

            {readFeedback && (
              <div
                className="px-3.5 py-2.5 rounded-lg text-sm font-medium"
                style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)' }}
              >
                {readFeedback}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-secondary mb-1.5">
                  Tarih
                </label>
                <input
                  type="date"
                  value={readDate}
                  onChange={(e) => setReadDate(e.target.value)}
                  className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-secondary mb-1.5">
                  Kitap / Metin Adı
                </label>
                <input
                  type="text"
                  required
                  value={bookTitle}
                  onChange={(e) => setBookTitle(e.target.value)}
                  placeholder="Örn: Martı Jonathan Livingston"
                  className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-secondary mb-1.5">
                  Okunan Sayfa
                </label>
                <input
                  type="number"
                  min={1}
                  value={pages}
                  onChange={(e) => setPages(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-secondary mb-1.5">
                  Süre (dk)
                </label>
                <input
                  type="number"
                  min={1}
                  value={readMinutes}
                  onChange={(e) => setReadMinutes(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Kısa Not (Opsiyonel)
              </label>
              <input
                type="text"
                value={readNotes}
                onChange={(e) => setReadNotes(e.target.value)}
                placeholder="Örn: Dikkatimi dağıtmadan tek oturuşta okudum."
                className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                className="px-4 py-2 text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors"
              >
                Okuma Kaydını Ekle
              </button>
            </div>
          </form>

          {/* Recent Reading History */}
          <div className="lg:col-span-6 bg-surface border border-subtle rounded-xl p-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-bold text-primary">Son Okuma Kayıtları</h3>
              <span className="text-sm font-mono tabular-nums text-muted">
                Toplam {data.readingLogs.reduce((a, b) => a + b.pages, 0)} sayfa
              </span>
            </div>
            {data.readingLogs.length === 0 ? (
              <p className="py-6 text-base text-muted text-center">
                Henüz okuma kaydı yok. Soldaki formdan ilk kaydını ekle.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {data.readingLogs.map((r) => (
                  <div key={r.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-base font-semibold text-primary truncate">
                        {r.bookTitle}
                      </div>
                      <div className="text-sm text-muted mt-0.5 font-mono tabular-nums">
                        {formatTurkishDate(r.date)} · {r.pages} sayfa · {r.durationMinutes} dk
                      </div>
                      {r.notes && (
                        <p className="text-sm text-secondary mt-1">{r.notes}</p>
                      )}
                    </div>
                    {isCoach && (
                      <button
                        type="button"
                        onClick={() => handleDeleteReadingLog(r.id)}
                        aria-label="Okuma kaydını sil"
                        className="p-1.5 rounded-md text-muted hover:text-primary hover:bg-surface-hover shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subject Pace & Volume Breakdown */}
      <SubjectBreakdownCard
        data={data}
        defaultRange="30d"
        title="Ders Bazlı Hız & Hacim Kırılımı"
      />

      {/* Lightweight Wrong Review Tracker (Without Crowding Sidebar) */}
      {(() => {
        const todayISO = getTodayISO();
        const allReviews = data.wrongReviews || [];
        const activeReviews = allReviews
          .filter((r) => r.stage !== 'done')
          .sort((a, b) => a.nextReviewDate.localeCompare(b.nextReviewDate));
        const doneReviews = allReviews
          .filter((r) => r.stage === 'done')
          .sort((a, b) => (b.updatedAt || b.addedDate).localeCompare(a.updatedAt || a.addedDate));
        const displayed = wrongFilter === 'active' ? activeReviews : doneReviews;

        return (
          <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-primary">Yanlış Tekrar Takibi</h2>
                <p className="text-sm text-muted mt-0.5">
                  Aşama 1 (+3 gün) → Aşama 2 (+7 gün) → Tamamlandı aralıklı tekrar listesi
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-muted border border-subtle">
                  <button
                    type="button"
                    onClick={() => setWrongFilter('active')}
                    className={`px-3 py-1.5 min-h-[36px] text-xs sm:text-sm font-medium rounded-md transition-colors ${
                      wrongFilter === 'active'
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-secondary hover:text-primary'
                    }`}
                  >
                    Aktif ({activeReviews.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setWrongFilter('done')}
                    className={`px-3 py-1.5 min-h-[36px] text-xs sm:text-sm font-medium rounded-md transition-colors ${
                      wrongFilter === 'done'
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-secondary hover:text-primary'
                    }`}
                  >
                    Tamamlanan ({doneReviews.length})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setWrongPrefill({
                      lesson: subject,
                      topic: topic.trim() || undefined,
                      rootCause: errorCauses[0] || 'İşlem / Dikkat Hatası',
                    });
                    setWrongModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Yanlış Tekrar Ekle
                </button>
              </div>
            </div>

            {displayed.length === 0 ? (
              <p className="py-4 text-sm text-muted text-center border-t border-subtle">
                {wrongFilter === 'active'
                  ? 'Aktif yanlış tekrar kaydı yok. Yukarıdan veya çalışma geçmişindeki yanlışlı kayıtlardan tek tıkla ekleyebilirsin.'
                  : 'Henüz tamamlanmış yanlış tekrar kaydı bulunmuyor.'}
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] border-t border-subtle pt-1">
                {displayed.map((review) => (
                  <WrongReviewItemRow
                    key={review.id}
                    review={review}
                    todayISO={todayISO}
                    isCoach={isCoach}
                    onAdvance={(id) =>
                      onUpdateData((prev) => ({
                        ...prev,
                        wrongReviews: (prev.wrongReviews || []).map((r) =>
                          r.id === id ? advanceWrongReviewRecord(r, todayISO) : r
                        ),
                      }))
                    }
                    onDelete={(id) =>
                      onUpdateData((prev) => ({
                        ...prev,
                        wrongReviews: (prev.wrongReviews || []).filter((r) => r.id !== id),
                      }))
                    }
                  />
                ))}
              </div>
            )}
          </section>
        );
      })()}

      {/* Study Log History Table/List */}
      <section className="bg-surface border border-subtle rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-subtle">
          <div>
            <h2 className="text-lg font-bold text-primary">Çalışma Geçmişi ve Hız Kayıtları</h2>
            <p className="text-sm text-muted mt-0.5 font-mono tabular-nums">
              {filteredStudyLogs.length} kayıt gösteriliyor
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Konu veya not ara..."
                className="pl-9 pr-3 py-1.5 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
              />
            </div>
            <select
              value={historyFilterSubject}
              onChange={(e) => setHistoryFilterSubject(e.target.value)}
              className="px-3 py-1.5 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
            >
              <option value="Tümü">Tüm Dersler</option>
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredStudyLogs.length === 0 ? (
          <div className="py-10 text-center text-base text-muted">
            Seçilen filtreye uygun çalışma kaydı bulunamadı.
          </div>
        ) : (
          <div className="mt-4 md:mt-0 space-y-3 md:space-y-0 md:divide-y md:divide-[var(--border-subtle)]">
            {filteredStudyLogs.map((log) => {
              const pace = isPaceEligibleStudyLog(log)
                ? evaluatePace(
                    log.durationMinutes,
                    log.totalQuestions,
                    log.subject,
                    data.settings.paceTargets
                  )
                : null;
              const badgeStyle = getSubjectBadgeStyle(log.subject);
              return (
                <div
                  key={log.id}
                  className="p-4 rounded-xl bg-canvas border border-subtle md:p-0 md:py-4 md:rounded-none md:bg-transparent md:border-0 flex flex-col md:flex-row md:items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-muted">
                      <span
                        className="px-2 py-0.5 rounded-md font-semibold text-xs border"
                        style={{
                          backgroundColor: badgeStyle.bg,
                          color: badgeStyle.text,
                          borderColor: badgeStyle.border,
                        }}
                      >
                        {log.subject}
                      </span>
                      {log.sourceTestId && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-accent-soft text-accent border border-accent/25">
                          <BookMarked className="w-3 h-3 shrink-0" />
                          <span>Soru Bankası</span>
                        </span>
                      )}
                      <span className="font-mono tabular-nums">{formatTurkishDate(log.date)}</span>
                      <span>·</span>
                      <span>{log.studyType}</span>
                    </div>
                    <div className="text-base font-semibold text-primary break-words">
                      {log.topic}
                    </div>
                    {log.note && (
                      <p className="text-sm text-secondary leading-relaxed break-words">
                        Not: {log.note}
                      </p>
                    )}
                    {log.errorCauses.length > 0 && (
                      <div className="text-sm text-secondary">
                        Hata kök nedeni: <span className="font-medium">{log.errorCauses.join(' / ')}</span>
                      </div>
                    )}
                    {getStudyLogLessons(log).length > 0 && (
                      <p className="text-sm text-muted leading-relaxed">
                        Çıkarılan dersler: {getStudyLogLessons(log).join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap md:flex-col items-center md:items-end justify-between md:justify-start gap-2 shrink-0 pt-2 md:pt-0 border-t border-subtle md:border-0">
                    <div className="flex flex-wrap items-center gap-3 text-sm font-mono tabular-nums text-secondary">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-4 h-4 text-muted" />
                        {log.durationMinutes > 0 ? `${log.durationMinutes} dk` : 'Süre girilmedi'}
                      </span>
                      {log.studyType === 'Test / Soru Çözümü' && log.totalQuestions > 0 && (
                        <span>
                          {log.totalQuestions}S
                          {log.correct + log.wrong + log.blank > 0
                            ? ` (${log.correct}D / ${log.wrong}Y / ${log.blank}B)`
                            : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {pace && (
                        <span
                          className="px-2.5 py-0.5 rounded-md text-xs sm:text-sm font-medium font-mono tabular-nums"
                          style={paceColorStyle(pace.status)}
                        >
                          {formatTRNumber(pace.minPerQ, 2)} dk/soru · {pace.label}
                        </span>
                      )}
                      {log.wrong > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setWrongPrefill({
                              lesson: log.subject,
                              topic: log.topic,
                              rootCause: log.errorCauses[0] || 'İşlem / Dikkat Hatası',
                              note: getStudyLogLessons(log).slice(0, 2).join(' · ') || log.note,
                              sourceTestId: log.sourceTestId,
                            });
                            setWrongModalOpen(true);
                          }}
                          title="Bu çalışmadaki yanlışı tekrar listesine ekle"
                          className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md border border-subtle text-xs font-medium text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-accent" />
                          <span>Tekrara Ekle</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleStartEditStudyLog(log)}
                        aria-label="Kaydı düzenle"
                        title="Düzenle"
                        className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
                      >
                        <Edit3 className="w-4 h-4" />
                        <span className="sm:hidden">Düzenle</span>
                      </button>
                      {isCoach && (
                        <button
                          type="button"
                          onClick={() => handleDeleteStudyLog(log.id)}
                          aria-label="Kaydı sil"
                          title="Sil"
                          className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center p-1.5 rounded-md text-muted hover:text-primary hover:bg-surface-hover transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Full-Screen Focus Mode Stopwatch Overlay */}
      {focusModeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Odak Modu Kronometresi"
          className="fixed inset-0 z-50 bg-canvas text-primary flex flex-col justify-between items-center px-6 py-10 sm:py-14 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-[calc(2.5rem+env(safe-area-inset-bottom))]"
        >
          {/* Top: Subject & Topic */}
          <div className="text-center max-w-2xl space-y-1.5">
            <div className="text-sm sm:text-base font-medium text-muted">
              Odak Modu · {studyType}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-primary">
              {subject}
              {topic.trim() ? ` — ${topic.trim()}` : ''}
            </h2>
          </div>

          {/* Center: Giant Theme-Adaptive Tabular Timer */}
          <div className="flex flex-col items-center justify-center select-none space-y-4">
            <div className="text-7xl sm:text-8xl md:text-9xl font-bold font-mono tabular-nums tracking-tight text-primary">
              {formatTimer(timerSeconds)}
            </div>
            <div className="text-base text-secondary">
              {timerRunning ? 'Süre işliyor' : 'Duraklatıldı'}
            </div>

            {shortTimerPrompt && (
              <div
                className="max-w-md p-4 rounded-xl border text-sm text-center space-y-3"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--warning)',
                }}
              >
                <p>
                  Henüz 1 dakikadan az süre ({timerSeconds} sn) geçti. En az 1 dk ölçüm yapman önerilir; 0 dk aktarılmaz.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShortTimerPrompt(false);
                      setTimerRunning(true);
                    }}
                    className="min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg border border-current"
                  >
                    Devam Et
                  </button>
                  <button
                    type="button"
                    onClick={() => completeTimerTransfer(1)}
                    className="min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg bg-accent text-accent-fg"
                  >
                    Yine de 1 dk Aktar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Bottom: Only the 3 Essential Focus Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3 w-full max-w-xl">
            <button
              type="button"
              onClick={() => {
                setShortTimerPrompt(false);
                setTimerRunning((r) => !r);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-medium rounded-xl border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {timerRunning ? 'Duraklat' : 'Devam Et'}
            </button>

            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setTimerSeconds(0);
                setShortTimerPrompt(false);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-medium rounded-xl border border-subtle bg-surface text-secondary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Sıfırla
            </button>

            <button
              type="button"
              onClick={handleFinishAndTransferTimer}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-3 text-base font-semibold rounded-xl bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              Bitir &amp; Süreyi Forma Aktar
            </button>
          </div>
        </div>
      )}

      <WrongReviewQuickModal
        isOpen={wrongModalOpen}
        prefill={wrongPrefill}
        onClose={() => setWrongModalOpen(false)}
        onSave={(payload) => {
          const hasOpenForSource = Boolean(
            payload.sourceTestId &&
              (data.wrongReviews || []).some(
                (item) => item.sourceTestId === payload.sourceTestId && item.stage !== 'done'
              )
          );
          if (hasOpenForSource) {
            setFormFeedback('Bu test zaten açık yanlış tekrar listesinde yer alıyor.');
            window.setTimeout(() => setFormFeedback(null), 4000);
            return;
          }
          const created = createWrongReviewRecord(payload);
          onUpdateData((prev) => {
            if (
              payload.sourceTestId &&
              (prev.wrongReviews || []).some(
                (item) => item.sourceTestId === payload.sourceTestId && item.stage !== 'done'
              )
            ) {
              return prev;
            }
            return {
              ...prev,
              wrongReviews: [created, ...(prev.wrongReviews || [])],
            };
          });
          setFormFeedback(
            `"${created.topic}" yanlış tekrar listesine eklendi (1. tekrar: ${formatTurkishDate(
              created.nextReviewDate
            )}).`
          );
          window.setTimeout(() => setFormFeedback(null), 4000);
        }}
      />
    </div>
  );
};
