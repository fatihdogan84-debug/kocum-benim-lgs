import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  BookCheck,
  BookMarked,
  BookOpen,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Filter,
  Info,
  LogOut,
  Maximize2,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppData,
  CompletedBook,
  ErrorRootCause,
  ParsedQuickEntry,
  ReadingLog,
  StudyLog,
  StudyType,
  Subject,
} from '../types';
import {
  addDaysISO,
  advanceWrongReviewRecord,
  createWrongReviewRecord,
  ERROR_ROOT_CAUSES,
  evaluatePace,
  formatMinutesReadable,
  formatTRNumber,
  formatTurkishDate,
  getActiveSeasonInfo,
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
  FocusTimerDisplay,
  TimerAppearanceControls,
  useTimerDisplayPrefs,
} from './FocusTimerDisplay';
import {
  WrongReviewItemRow,
  WrongReviewQuickModal,
  WrongReviewQuickPrefill,
} from './WrongReviewQuickModal';
import { FocusTimerState, formatFocusTimer } from './FocusTimerOverlay';
import {
  CompletedBookDraft,
  CompletedBookModal,
  normalizeBookTitle,
} from './CompletedBookModal';

interface StudyLogViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  focusTimer: FocusTimerState;
  onOpenFocusTimer: (ctx: {
    subject: Subject;
    studyType: StudyType;
    topic: string;
    startRunning?: boolean;
  }) => void;
  onPauseFocusTimer: () => void;
  onResetFocusTimer: () => void;
  onDiscardFocusTimer: () => void;
  onFinishFocusTimer: (minutes: number) => void;
  transferredDuration: { minutes: number; nonce: number } | null;
  focusReadingArchiveNonce?: number;
  onCelebrate?: (message: string, subtitle?: string) => void;
}

const STUDY_TYPES: StudyType[] = [
  'Test / Soru Çözümü',
  'Yazılı Hazırlık / Açık Uçlu',
  'Konu Tekrarı',
];

type EntryTab = 'form' | 'ai-text' | 'reading';
type HistoryDateMode = 'all' | 'day' | 'range' | '7d' | '30d';
type HistorySourceFilter = 'all' | 'question_bank' | 'free_questions' | 'reading' | 'other_study';

type HistoryTimelineItem =
  | {
      kind: 'study';
      id: string;
      date: string;
      sortTime: string;
      log: StudyLog;
    }
  | {
      kind: 'reading';
      id: string;
      date: string;
      sortTime: string;
      log: ReadingLog;
    };

export const StudyLogView: React.FC<StudyLogViewProps> = ({
  data,
  onUpdateData,
  focusTimer,
  onOpenFocusTimer,
  onPauseFocusTimer,
  onResetFocusTimer,
  onDiscardFocusTimer,
  onFinishFocusTimer,
  transferredDuration,
  focusReadingArchiveNonce = 0,
  onCelebrate,
}) => {
  const isCoach = data.role === 'coach';
  const [activeTab, setActiveTab] = useState<EntryTab>('form');
  const readingArchiveRef = useRef<HTMLElement | null>(null);
  const lastHandledArchiveNonceRef = useRef<number>(0);

  // Inline stopwatch card local prompt states
  const [timerPrefs, updateTimerPrefs] = useTimerDisplayPrefs();
  const [timerAppearanceOpen, setTimerAppearanceOpen] = useState(false);
  const [shortTimerPrompt, setShortTimerPrompt] = useState(false);
  const [inlineDiscardPrompt, setInlineDiscardPrompt] = useState(false);
  const lastHandledTransferNonceRef = useRef<number>(0);

  const timerSeconds = focusTimer.seconds;
  const timerRunning = focusTimer.running;
  const focusModeOpen = focusTimer.viewMode === 'fullscreen';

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

  // Completed Books Archive state
  const [archiveSeasonFilter, setArchiveSeasonFilter] = useState<'all' | 'active-season'>('all');
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [bookModalMode, setBookModalMode] = useState<'complete' | 'manual' | 'edit'>('complete');
  const [bookModalInitial, setBookModalInitial] = useState<CompletedBookDraft | null>(null);
  const [editingBookOriginalTitleNorm, setEditingBookOriginalTitleNorm] = useState<
    string | undefined
  >(undefined);
  const [pendingDeleteBookId, setPendingDeleteBookId] = useState<string | null>(null);

  // Filter state for unified study & reading history list
  const [historyDateMode, setHistoryDateMode] = useState<HistoryDateMode>('all');
  const [historySelectedDate, setHistorySelectedDate] = useState<string>(() => getTodayISO());
  const [historyRangeStart, setHistoryRangeStart] = useState<string>(() =>
    addDaysISO(getTodayISO(), -6)
  );
  const [historyRangeEnd, setHistoryRangeEnd] = useState<string>(() => getTodayISO());
  const [historyFilterSubject, setHistoryFilterSubject] = useState<string>('Tümü');
  const [historyFilterSource, setHistoryFilterSource] = useState<HistorySourceFilter>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [historyOnlyTimed, setHistoryOnlyTimed] = useState(false);
  const [historyOnlyWithWrong, setHistoryOnlyWithWrong] = useState(false);

  // Lightweight Wrong Review quick-add & tracker state
  const [wrongModalOpen, setWrongModalOpen] = useState(false);
  const [wrongPrefill, setWrongPrefill] = useState<WrongReviewQuickPrefill | null>(null);
  const [wrongFilter, setWrongFilter] = useState<'active' | 'done'>('active');

  // Switch to Reading tab and scroll smoothly to Completed Books Archive when triggered from Dashboard
  useEffect(() => {
    if (!focusReadingArchiveNonce) return;
    if (focusReadingArchiveNonce === lastHandledArchiveNonceRef.current) return;
    lastHandledArchiveNonceRef.current = focusReadingArchiveNonce;
    setActiveTab('reading');
    window.setTimeout(() => {
      readingArchiveRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 90);
  }, [focusReadingArchiveNonce]);

  // Receive completed timer duration transferred from FocusTimerOverlay
  useEffect(() => {
    if (!transferredDuration) return;
    if (transferredDuration.nonce === lastHandledTransferNonceRef.current) return;
    lastHandledTransferNonceRef.current = transferredDuration.nonce;
    setActiveTab('form');
    setDurationMinutes(transferredDuration.minutes);
    setShortTimerPrompt(false);
    setInlineDiscardPrompt(false);
    setFormFeedback(
      `Kronometre tamamlandı: ${transferredDuration.minutes} dk süre alanına aktarıldı.`
    );
    window.setTimeout(() => setFormFeedback(null), 3500);
  }, [transferredDuration]);

  const handleStartFocusTimer = () => {
    setShortTimerPrompt(false);
    setInlineDiscardPrompt(false);
    onOpenFocusTimer({
      subject,
      studyType,
      topic,
      startRunning: true,
    });
  };

  const completeTimerTransfer = (mins: number) => {
    setShortTimerPrompt(false);
    setInlineDiscardPrompt(false);
    onFinishFocusTimer(mins);
  };

  const handleFinishAndTransferTimer = () => {
    setInlineDiscardPrompt(false);
    if (timerSeconds < 60) {
      onPauseFocusTimer();
      setShortTimerPrompt(true);
      return;
    }
    const mins = Math.max(1, Math.round(timerSeconds / 60));
    completeTimerTransfer(mins);
  };

  const handleInlineDiscardRequest = () => {
    setShortTimerPrompt(false);
    if (timerSeconds < 10) {
      setInlineDiscardPrompt(false);
      onDiscardFocusTimer();
      return;
    }
    onPauseFocusTimer();
    setInlineDiscardPrompt(true);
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
    onDiscardFocusTimer();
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

  // Completed Books Archive computations & handlers (never mutates readingLogs)
  const activeSeasonInfo = useMemo(
    () => getActiveSeasonInfo(data.settings.seasons),
    [data.settings.seasons]
  );

  const completedBooks = useMemo(() => {
    return [...(data.completedBooks || [])].sort(
      (a, b) =>
        b.completedAt.localeCompare(a.completedAt) ||
        (b.updatedAt || '').localeCompare(a.updatedAt || '')
    );
  }, [data.completedBooks]);

  const completedTitleSet = useMemo(
    () => new Set(completedBooks.map((b) => normalizeBookTitle(b.title))),
    [completedBooks]
  );

  const ongoingBooks = useMemo(() => {
    const map = new Map<
      string,
      {
        normKey: string;
        title: string;
        totalPages: number;
        totalMinutes: number;
        sessionCount: number;
        startedAt: string;
        lastReadAt: string;
      }
    >();

    for (const log of data.readingLogs) {
      const cleaned = log.bookTitle.trim().replace(/\s+/g, ' ');
      if (!cleaned) continue;
      const key = normalizeBookTitle(cleaned);
      if (completedTitleSet.has(key)) continue;

      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          normKey: key,
          title: cleaned,
          totalPages: log.pages,
          totalMinutes: log.durationMinutes,
          sessionCount: 1,
          startedAt: log.date,
          lastReadAt: log.date,
        });
      } else {
        existing.totalPages += log.pages;
        existing.totalMinutes += log.durationMinutes;
        existing.sessionCount += 1;
        if (log.date < existing.startedAt) existing.startedAt = log.date;
        if (log.date >= existing.lastReadAt) {
          existing.lastReadAt = log.date;
          existing.title = cleaned;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.lastReadAt.localeCompare(a.lastReadAt));
  }, [data.readingLogs, completedTitleSet]);

  const filteredCompletedBooks = useMemo(() => {
    if (archiveSeasonFilter === 'active-season' && activeSeasonInfo) {
      const { season } = activeSeasonInfo;
      return completedBooks.filter(
        (b) =>
          b.seasonId === season.id ||
          (b.completedAt >= season.startDate && b.completedAt <= season.endDate)
      );
    }
    return completedBooks;
  }, [completedBooks, archiveSeasonFilter, activeSeasonInfo]);

  const archiveTotals = useMemo(() => {
    let totalPages = 0;
    let totalMinutes = 0;
    for (const b of filteredCompletedBooks) {
      if (typeof b.totalPages === 'number' && b.totalPages > 0) totalPages += b.totalPages;
      if (typeof b.totalMinutes === 'number' && b.totalMinutes > 0) totalMinutes += b.totalMinutes;
    }
    return { totalPages, totalMinutes };
  }, [filteredCompletedBooks]);

  const handleOpenCompleteOngoingBook = (item: {
    title: string;
    totalPages: number;
    totalMinutes: number;
    sessionCount: number;
    startedAt: string;
  }) => {
    setBookModalMode('complete');
    setEditingBookOriginalTitleNorm(undefined);
    setBookModalInitial({
      title: item.title,
      totalPages: item.totalPages,
      totalMinutes: item.totalMinutes,
      sessionCount: item.sessionCount,
      startedAt: item.startedAt,
      completedAt: getTodayISO(),
    });
    setBookModalOpen(true);
  };

  const handleOpenManualCompletedBook = () => {
    setBookModalMode('manual');
    setEditingBookOriginalTitleNorm(undefined);
    setBookModalInitial({
      title: '',
      completedAt: getTodayISO(),
    });
    setBookModalOpen(true);
  };

  const handleOpenEditCompletedBook = (book: CompletedBook) => {
    setBookModalMode('edit');
    setEditingBookOriginalTitleNorm(normalizeBookTitle(book.title));
    setBookModalInitial({
      id: book.id,
      title: book.title,
      author: book.author,
      totalPages: book.totalPages,
      totalMinutes: book.totalMinutes,
      sessionCount: book.sessionCount,
      startedAt: book.startedAt,
      completedAt: book.completedAt,
      rating: book.rating,
      note: book.note,
    });
    setBookModalOpen(true);
  };

  const handleSaveCompletedBook = (savedBook: CompletedBook) => {
    const isNewCompletion = bookModalMode !== 'edit';
    const savedNorm = normalizeBookTitle(savedBook.title);

    onUpdateData((prev) => {
      const existingList = prev.completedBooks || [];
      if (bookModalMode === 'edit') {
        return {
          ...prev,
          completedBooks: existingList.map((item) =>
            item.id === savedBook.id ? savedBook : item
          ),
        };
      }
      // Prevent duplicate normalized title entries
      const dupIdx = existingList.findIndex(
        (item) => normalizeBookTitle(item.title) === savedNorm
      );
      if (dupIdx >= 0) {
        const nextList = [...existingList];
        nextList[dupIdx] = { ...savedBook, id: existingList[dupIdx].id };
        return {
          ...prev,
          completedBooks: nextList,
        };
      }
      return {
        ...prev,
        completedBooks: [savedBook, ...existingList],
      };
    });

    setBookModalOpen(false);
    setPendingDeleteBookId(null);
    setReadFeedback(
      isNewCompletion
        ? `"${savedBook.title}" bitirilen kitaplar arşivine eklendi.`
        : `"${savedBook.title}" güncellendi.`
    );
    window.setTimeout(() => setReadFeedback(null), 4000);

    if (isNewCompletion) {
      onCelebrate?.('Tebrikler! Bir kitap daha bitirdin!', savedBook.title);
    }
  };

  const handleUndoCompletedBook = (book: CompletedBook) => {
    setPendingDeleteBookId(null);
    onUpdateData((prev) => ({
      ...prev,
      completedBooks: (prev.completedBooks || []).filter((item) => item.id !== book.id),
    }));
    setReadFeedback(`"${book.title}" arşivden geri alındı; okuma kayıtların korundu.`);
    window.setTimeout(() => setReadFeedback(null), 4000);
  };

  const handleDeleteCompletedBook = (id: string) => {
    if (!isCoach) return;
    setPendingDeleteBookId(null);
    onUpdateData((prev) => ({
      ...prev,
      completedBooks: (prev.completedBooks || []).filter((item) => item.id !== id),
    }));
    setReadFeedback('Kitap kaydı arşivden silindi; okuma oturumu kayıtların korundu.');
    window.setTimeout(() => setReadFeedback(null), 4000);
  };

  const todayISOForHistory = getTodayISO();

  const isHistoryRangeInvalid =
    historyDateMode === 'range' &&
    Boolean(historyRangeStart && historyRangeEnd && historyRangeStart > historyRangeEnd);

  const activeHistoryFilterCount = useMemo(() => {
    let count = 0;
    if (historyDateMode !== 'all') count += 1;
    if (historyFilterSubject !== 'Tümü') count += 1;
    if (historyFilterSource !== 'all') count += 1;
    if (historySearch.trim().length > 0) count += 1;
    if (historyOnlyTimed) count += 1;
    if (historyOnlyWithWrong) count += 1;
    return count;
  }, [
    historyDateMode,
    historyFilterSubject,
    historyFilterSource,
    historySearch,
    historyOnlyTimed,
    historyOnlyWithWrong,
  ]);

  const handleResetHistoryFilters = () => {
    setHistoryDateMode('all');
    setHistoryFilterSubject('Tümü');
    setHistoryFilterSource('all');
    setHistorySearch('');
    setHistoryOnlyTimed(false);
    setHistoryOnlyWithWrong(false);
  };

  const handleSwapHistoryRange = () => {
    setHistoryRangeStart(historyRangeEnd);
    setHistoryRangeEnd(historyRangeStart);
  };

  const unifiedHistoryItems = useMemo<HistoryTimelineItem[]>(() => {
    const studyItems: HistoryTimelineItem[] = data.studyLogs.map((log) => ({
      kind: 'study',
      id: `study-${log.id}`,
      date: log.date,
      sortTime: log.createdAt || log.updatedAt || '',
      log,
    }));
    const readingItems: HistoryTimelineItem[] = data.readingLogs.map((log) => ({
      kind: 'reading',
      id: `reading-${log.id}`,
      date: log.date,
      sortTime: log.createdAt || log.updatedAt || '',
      log,
    }));
    return [...studyItems, ...readingItems].sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return b.sortTime.localeCompare(a.sortTime);
    });
  }, [data.studyLogs, data.readingLogs]);

  const filteredHistoryItems = useMemo(() => {
    if (isHistoryRangeInvalid) return [];

    const sevenDaysStart = addDaysISO(todayISOForHistory, -6);
    const thirtyDaysStart = addDaysISO(todayISOForHistory, -29);
    const normalizedSearch = historySearch.trim().toLocaleLowerCase('tr-TR');

    return unifiedHistoryItems.filter((item) => {
      // 1. Date filter (Europe/Istanbul YYYY-MM-DD, inclusive)
      if (historyDateMode === 'day') {
        if (!historySelectedDate || item.date !== historySelectedDate) return false;
      } else if (historyDateMode === 'range') {
        if (historyRangeStart && item.date < historyRangeStart) return false;
        if (historyRangeEnd && item.date > historyRangeEnd) return false;
      } else if (historyDateMode === '7d') {
        if (item.date < sevenDaysStart || item.date > todayISOForHistory) return false;
      } else if (historyDateMode === '30d') {
        if (item.date < thirtyDaysStart || item.date > todayISOForHistory) return false;
      }

      // 2. Subject filter
      if (historyFilterSubject !== 'Tümü') {
        if (historyFilterSubject === 'Kitap Okuma') {
          if (item.kind !== 'reading') return false;
        } else {
          if (item.kind !== 'study' || item.log.subject !== historyFilterSubject) return false;
        }
      }

      // 3. Record type / source filter
      if (historyFilterSource !== 'all') {
        if (historyFilterSource === 'reading') {
          if (item.kind !== 'reading') return false;
        } else if (historyFilterSource === 'question_bank') {
          if (item.kind !== 'study' || !item.log.sourceTestId) return false;
        } else if (historyFilterSource === 'free_questions') {
          if (
            item.kind !== 'study' ||
            Boolean(item.log.sourceTestId) ||
            item.log.studyType !== 'Test / Soru Çözümü'
          ) {
            return false;
          }
        } else if (historyFilterSource === 'other_study') {
          if (item.kind !== 'study' || item.log.studyType === 'Test / Soru Çözümü') return false;
        }
      }

      // 4. Quick toggles
      if (historyOnlyTimed) {
        if (item.log.durationMinutes <= 0) return false;
      }
      if (historyOnlyWithWrong) {
        if (item.kind !== 'study' || item.log.wrong <= 0) return false;
      }

      // 5. Instant search
      if (normalizedSearch) {
        if (item.kind === 'study') {
          const lessonsText = getStudyLogLessons(item.log)
            .join(' ')
            .toLocaleLowerCase('tr-TR');
          const matches =
            item.log.topic.toLocaleLowerCase('tr-TR').includes(normalizedSearch) ||
            item.log.subject.toLocaleLowerCase('tr-TR').includes(normalizedSearch) ||
            item.log.studyType.toLocaleLowerCase('tr-TR').includes(normalizedSearch) ||
            (item.log.note || '').toLocaleLowerCase('tr-TR').includes(normalizedSearch) ||
            lessonsText.includes(normalizedSearch);
          if (!matches) return false;
        } else {
          const matches =
            item.log.bookTitle.toLocaleLowerCase('tr-TR').includes(normalizedSearch) ||
            (item.log.notes || '').toLocaleLowerCase('tr-TR').includes(normalizedSearch) ||
            'kitap okuma'.includes(normalizedSearch);
          if (!matches) return false;
        }
      }

      return true;
    });
  }, [
    unifiedHistoryItems,
    isHistoryRangeInvalid,
    todayISOForHistory,
    historyDateMode,
    historySelectedDate,
    historyRangeStart,
    historyRangeEnd,
    historyFilterSubject,
    historyFilterSource,
    historyOnlyTimed,
    historyOnlyWithWrong,
    historySearch,
  ]);

  const historySummary = useMemo(() => {
    let totalMinutes = 0;
    let totalQuestions = 0;
    let totalCorrect = 0;
    let totalCounted = 0;
    let totalPages = 0;

    for (const item of filteredHistoryItems) {
      totalMinutes += item.log.durationMinutes || 0;
      if (item.kind === 'study') {
        totalQuestions += item.log.totalQuestions || 0;
        const counted =
          (item.log.correct || 0) + (item.log.wrong || 0) + (item.log.blank || 0);
        if (counted > 0) {
          totalCorrect += item.log.correct || 0;
          totalCounted += counted;
        }
      } else {
        totalPages += item.log.pages || 0;
      }
    }

    const accuracyPct = totalCounted > 0 ? (totalCorrect / totalCounted) * 100 : null;
    return {
      count: filteredHistoryItems.length,
      totalMinutes,
      totalQuestions,
      accuracyPct,
      totalPages,
    };
  }, [filteredHistoryItems]);

  const historyDateScopeLabel = useMemo(() => {
    if (historyDateMode === 'day' && historySelectedDate) {
      return formatTurkishDate(historySelectedDate);
    }
    if (historyDateMode === 'range' && historyRangeStart && historyRangeEnd) {
      return `${formatTurkishDate(historyRangeStart)} – ${formatTurkishDate(historyRangeEnd)}`;
    }
    if (historyDateMode === '7d') return 'Son 7 Gün';
    if (historyDateMode === '30d') return 'Son 30 Gün';
    return 'Tüm Tarihler';
  }, [historyDateMode, historySelectedDate, historyRangeStart, historyRangeEnd]);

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
    <div className="space-y-6 min-w-0">
      {/* Header & Entry Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <p className="text-sm text-muted">Hız (Pace) &amp; Hata Kök Nedeni Takibi</p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
            Çalışma ve Okuma Kaydı
          </h1>
        </div>

        {/* Interactive segmented tabs */}
        <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-surface-muted border border-subtle self-start max-w-full">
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
          <aside className="lg:col-span-4 bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm text-muted">Dahili Süre Ölçer &amp; Tam Ekran Odak</div>
                <h2 className="text-lg font-bold text-primary mt-0.5">Çalışma Kronometresi</h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setTimerAppearanceOpen((prev) => !prev)}
                  aria-expanded={timerAppearanceOpen}
                  title="Sayaç görünümünü özelleştir"
                  className={`min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                    timerAppearanceOpen
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>Görünüm</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartFocusTimer}
                  title="Tam ekran odak modunu aç"
                  aria-label="Tam ekran odak modunu aç"
                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <p className="text-sm text-secondary leading-relaxed">
              Başlat dediğinde tam ekran Odak Modu açılır; dilediğinde küçültüp diğer sekmelere
              geçebilir veya kaydetmeden çıkabilirsin.
            </p>

            {timerAppearanceOpen && (
              <div className="p-3.5 rounded-xl bg-canvas border border-strong space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-primary">Sayaç Görünümü</span>
                  <button
                    type="button"
                    onClick={() => setTimerAppearanceOpen(false)}
                    aria-label="Görünüm ayarlarını kapat"
                    className="p-1 rounded-md text-muted hover:text-primary"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <TimerAppearanceControls
                  prefs={timerPrefs}
                  onChange={updateTimerPrefs}
                  layout="popover"
                />
              </div>
            )}

            <div className="py-5 px-3 text-center rounded-xl bg-canvas border border-subtle">
              <FocusTimerDisplay
                seconds={timerSeconds}
                running={timerRunning}
                phaseLabel="Odak"
                style={timerPrefs.timerStyle}
                size={timerPrefs.timerSize}
                hideSeconds={timerPrefs.timerHideSeconds}
                compact
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleStartFocusTimer}
                className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-base font-semibold rounded-xl bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
              >
                <Play className="w-4 h-4" />
                {timerSeconds > 0 ? 'Odak Moduna Dön' : 'Başlat'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShortTimerPrompt(false);
                  setInlineDiscardPrompt(false);
                  onResetFocusTimer();
                }}
                aria-label="Kronometreyi sıfırla"
                title="Sıfırla"
                className="min-w-[46px] min-h-[46px] inline-flex items-center justify-center rounded-xl border border-subtle text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={timerSeconds === 0}
              onClick={handleFinishAndTransferTimer}
              className="w-full min-h-[46px] py-2.5 px-3 text-sm sm:text-base font-semibold rounded-xl border border-strong bg-canvas text-primary hover:bg-surface-hover disabled:opacity-45 transition-colors"
            >
              Kaydet ve Bitir (
              {timerSeconds < 60 ? `${timerSeconds} sn` : `${Math.round(timerSeconds / 60)} dk`})
            </button>

            {timerSeconds > 0 && (
              <button
                type="button"
                onClick={handleInlineDiscardRequest}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2 px-3 text-sm font-medium rounded-xl border border-subtle text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Kaydetmeden Çık
              </button>
            )}

            {inlineDiscardPrompt && !focusModeOpen && (
              <div className="p-3.5 rounded-xl bg-canvas border border-strong text-sm space-y-2.5">
                <p className="text-secondary leading-relaxed">
                  Sayaçta{' '}
                  <strong className="font-mono text-primary">
                    {formatFocusTimer(timerSeconds)}
                  </strong>{' '}
                  geçti. Kaydetmeden çıkarsan hiçbir kayıt oluşturulmaz.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setInlineDiscardPrompt(false)}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover"
                  >
                    Devam Et
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInlineDiscardPrompt(false);
                      onDiscardFocusTimer();
                    }}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-subtle bg-surface hover:bg-surface-hover"
                    style={{ color: 'var(--warning)' }}
                  >
                    Kaydetmeden Çık
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      completeTimerTransfer(Math.max(1, Math.round(timerSeconds / 60)))
                    }
                    className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-accent text-accent-fg"
                  >
                    Kaydet ve Bitir
                  </button>
                </div>
              </div>
            )}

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
                  Kronometrede henüz 1 dakikadan az süre ({timerSeconds} sn) geçti. En az 1 dk
                  ölçüm yapman önerilir; 0 dk aktarılmaz.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleStartFocusTimer}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-current"
                  >
                    Devam Et
                  </button>
                  <button
                    type="button"
                    onClick={() => completeTimerTransfer(1)}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-accent text-accent-fg"
                  >
                    1 dk Olarak Aktar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShortTimerPrompt(false);
                      onDiscardFocusTimer();
                    }}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-subtle bg-surface text-secondary hover:text-primary"
                  >
                    Kaydetmeden Çık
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
        <div className="space-y-6">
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
                  className="min-h-[44px] px-4 py-2 text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors"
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
                <div className="divide-y divide-[var(--border-subtle)] max-h-[360px] overflow-y-auto pr-1">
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
                          <p className="text-sm text-secondary mt-1 break-words">{r.notes}</p>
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

          {/* Ongoing Books derived from readingLogs (excluding archived completed books) */}
          {ongoingBooks.length > 0 && (
            <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-primary">
                    Devam Eden Kitaplar
                  </h3>
                  <p className="text-xs sm:text-sm text-muted mt-0.5">
                    Okuma kayıtlarından otomatik özetlenir — bitirdiğin kitabı tek dokunuşla arşive alabilirsin.
                  </p>
                </div>
                <span className="text-xs sm:text-sm font-mono tabular-nums text-muted">
                  {ongoingBooks.length} aktif kitap
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {ongoingBooks.map((item) => (
                  <div
                    key={item.normKey}
                    className="p-3.5 rounded-xl bg-canvas border border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-sm sm:text-base font-bold text-primary break-words">
                        {item.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-mono tabular-nums text-muted">
                        <span>{item.totalPages} sayfa</span>
                        <span>·</span>
                        <span>{item.totalMinutes} dk</span>
                        <span>·</span>
                        <span>{item.sessionCount} oturum</span>
                        <span>·</span>
                        <span>Başlangıç: {formatTurkishDate(item.startedAt)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenCompleteOngoingBook(item)}
                      className="min-h-[40px] px-3.5 py-2 rounded-lg bg-accent hover:bg-accent-hover text-accent-fg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <BookCheck className="w-4 h-4 shrink-0" />
                      <span>Tamamlandı</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Completed Books Archive */}
          <section
            ref={readingArchiveRef}
            id="completed-books-archive"
            className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-4 scroll-mt-20"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <BookCheck className="w-5 h-5 text-accent shrink-0" />
                  <h3 className="text-lg font-bold text-primary">
                    Bitirilen Kitaplar Arşivi
                  </h3>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="font-bold text-accent font-mono tabular-nums">
                    Toplam {completedBooks.length} kitap tamamlandı
                  </span>
                  {filteredCompletedBooks.length > 0 && (
                    <span className="text-xs sm:text-sm text-muted font-mono tabular-nums">
                      {archiveTotals.totalPages > 0 ? `${archiveTotals.totalPages} sayfa` : ''}
                      {archiveTotals.totalPages > 0 && archiveTotals.totalMinutes > 0 ? ' · ' : ''}
                      {archiveTotals.totalMinutes > 0 ? `${archiveTotals.totalMinutes} dk` : ''}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeSeasonInfo && (
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-muted border border-subtle">
                    <button
                      type="button"
                      onClick={() => setArchiveSeasonFilter('all')}
                      className={`px-3 py-1.5 min-h-[36px] text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                        archiveSeasonFilter === 'all'
                          ? 'bg-surface text-primary shadow-xs'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      Tümü ({completedBooks.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setArchiveSeasonFilter('active-season')}
                      className={`px-3 py-1.5 min-h-[36px] text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                        archiveSeasonFilter === 'active-season'
                          ? 'bg-surface text-primary shadow-xs'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      {activeSeasonInfo.season.name}
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleOpenManualCompletedBook}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-accent bg-accent-soft text-accent hover:opacity-90 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-opacity"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Arşive Kitap Ekle</span>
                </button>
              </div>
            </div>

            {filteredCompletedBooks.length === 0 ? (
              <div className="py-8 px-4 rounded-xl bg-canvas border border-dashed border-subtle text-center space-y-2">
                <p className="text-sm sm:text-base text-muted">
                  {completedBooks.length === 0
                    ? 'Henüz arşive alınmış bitirilen kitap bulunmuyor. Devam eden bir kitabı tamamlayabilir veya geçmişte bitirdiğin bir kitabı manuel ekleyebilirsin.'
                    : 'Seçili sezonda tamamlanan kitap bulunmuyor.'}
                </p>
                {archiveSeasonFilter === 'active-season' && completedBooks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setArchiveSeasonFilter('all')}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-subtle bg-surface text-xs sm:text-sm font-semibold text-primary hover:bg-surface-hover"
                  >
                    Tüm Kitapları Göster ({completedBooks.length})
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredCompletedBooks.map((book) => {
                  const isConfirmingDelete = pendingDeleteBookId === book.id;
                  return (
                    <article
                      key={book.id}
                      className="p-4 rounded-xl bg-canvas border border-subtle flex flex-col justify-between gap-3 min-w-0"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="text-base font-bold text-primary break-words leading-snug">
                              {book.title}
                            </h4>
                            {book.author && (
                              <div className="text-xs sm:text-sm text-secondary mt-0.5 truncate">
                                {book.author}
                              </div>
                            )}
                          </div>
                          {typeof book.rating === 'number' && book.rating >= 1 && (
                            <div
                              className="inline-flex items-center gap-0.5 shrink-0 pt-0.5"
                              aria-label={`${book.rating} / 5 yıldız`}
                            >
                              {[1, 2, 3, 4, 5].map((starVal) => (
                                <Star
                                  key={starVal}
                                  className="w-3.5 h-3.5"
                                  style={{
                                    color:
                                      starVal <= (book.rating || 0)
                                        ? 'var(--warning)'
                                        : 'var(--border-strong)',
                                  }}
                                  fill={
                                    starVal <= (book.rating || 0)
                                      ? 'var(--warning)'
                                      : 'none'
                                  }
                                />
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-muted">
                          <span>Bitiş: {formatTurkishDate(book.completedAt)}</span>
                          {typeof book.totalPages === 'number' && book.totalPages > 0 && (
                            <>
                              <span>·</span>
                              <span>{book.totalPages} sayfa</span>
                            </>
                          )}
                          {typeof book.totalMinutes === 'number' && book.totalMinutes > 0 && (
                            <>
                              <span>·</span>
                              <span>{book.totalMinutes} dk</span>
                            </>
                          )}
                          {typeof book.sessionCount === 'number' && book.sessionCount > 0 && (
                            <>
                              <span>·</span>
                              <span>{book.sessionCount} oturum</span>
                            </>
                          )}
                        </div>

                        {book.seasonName && (
                          <div className="text-[11px] font-semibold text-accent">
                            {book.seasonName}
                          </div>
                        )}

                        {book.note && (
                          <p className="text-xs sm:text-sm text-secondary leading-relaxed break-words pt-1 border-t border-subtle">
                            {book.note}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-subtle flex flex-wrap items-center justify-between gap-2">
                        {isConfirmingDelete ? (
                          <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                            <span className="text-xs font-medium" style={{ color: 'var(--warning)' }}>
                              Arşivden silinsin mi?
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPendingDeleteBookId(null)}
                                className="min-h-[36px] px-2.5 py-1 rounded-lg border border-subtle bg-surface text-xs font-medium text-secondary hover:text-primary"
                              >
                                Vazgeç
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCompletedBook(book.id)}
                                className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold border border-subtle bg-surface hover:bg-surface-hover"
                                style={{ color: 'var(--warning)' }}
                              >
                                Evet, Sil
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditCompletedBook(book)}
                                className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-subtle bg-surface text-xs font-medium text-secondary hover:text-primary hover:bg-surface-hover inline-flex items-center gap-1 transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Düzenle</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUndoCompletedBook(book)}
                                className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-subtle bg-surface text-xs font-medium text-secondary hover:text-primary hover:bg-surface-hover inline-flex items-center gap-1 transition-colors"
                                title="Arşivden geri al (okuma kayıtları korunur)"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Geri Al</span>
                              </button>
                            </div>
                            {isCoach && (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteBookId(book.id)}
                                aria-label="Bitirilen kitabı arşivden sil"
                                className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-muted hover:text-primary hover:bg-surface-hover inline-flex items-center gap-1 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Sil</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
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

      {/* Study & Reading Log History Table/List */}
      <section className="bg-surface border border-subtle rounded-xl p-4 sm:p-6 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-subtle">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-primary">Çalışma Geçmişi ve Hız Kayıtları</h2>
              {activeHistoryFilterCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-accent-soft text-accent border border-accent/25">
                  <Filter className="w-3 h-3 shrink-0" />
                  <span>Filtreler ({activeHistoryFilterCount})</span>
                </span>
              )}
            </div>
            <p className="text-sm text-muted mt-0.5 font-mono tabular-nums">
              {filteredHistoryItems.length} kayıt gösteriliyor
              {unifiedHistoryItems.length !== filteredHistoryItems.length
                ? ` / toplam ${unifiedHistoryItems.length}`
                : ''}
            </p>
          </div>
          {activeHistoryFilterCount > 0 && (
            <button
              type="button"
              onClick={handleResetHistoryFilters}
              className="min-h-[40px] self-start sm:self-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-subtle bg-canvas text-xs sm:text-sm font-medium text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              <X className="w-4 h-4" />
              <span>Filtreleri Temizle</span>
            </button>
          )}
        </div>

        {/* Expanded Filter Bar */}
        <div className="mt-4 space-y-3 pb-4 border-b border-subtle min-w-0">
          {/* Date Mode Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Tüm Tarihler' },
                { id: 'day', label: 'Belirli Gün' },
                { id: 'range', label: 'Tarih Aralığı' },
                { id: '7d', label: 'Son 7 Gün' },
                { id: '30d', label: 'Son 30 Gün' },
              ] as { id: HistoryDateMode; label: string }[]
            ).map((mode) => {
              const active = historyDateMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setHistoryDateMode(mode.id)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-accent text-accent-fg border-accent shadow-xs'
                      : 'bg-canvas text-secondary border-subtle hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          {/* Specific Day Picker & 1-click Shortcuts */}
          {historyDateMode === 'day' && (
            <div className="p-3 rounded-xl bg-canvas border border-subtle flex flex-wrap items-center gap-2 min-w-0">
              <div className="inline-flex items-center gap-2 min-w-0">
                <Calendar className="w-4 h-4 text-accent shrink-0" />
                <input
                  type="date"
                  value={historySelectedDate}
                  onChange={(e) => {
                    if (e.target.value) setHistorySelectedDate(e.target.value);
                  }}
                  aria-label="Belirli gün seç"
                  className="min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-surface text-primary focus:outline-none focus:border-accent"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setHistorySelectedDate((prev) =>
                      addDaysISO(prev || todayISOForHistory, -1)
                    )
                  }
                  className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-subtle bg-surface text-xs sm:text-sm font-medium text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Önceki Gün</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistorySelectedDate(todayISOForHistory)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                    historySelectedDate === todayISOForHistory
                      ? 'bg-accent-soft text-accent border-accent/35'
                      : 'border-subtle bg-surface text-secondary hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  Bugün
                </button>
                <button
                  type="button"
                  onClick={() => setHistorySelectedDate(addDaysISO(todayISOForHistory, -1))}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                    historySelectedDate === addDaysISO(todayISOForHistory, -1)
                      ? 'bg-accent-soft text-accent border-accent/35'
                      : 'border-subtle bg-surface text-secondary hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  Dün
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setHistorySelectedDate((prev) =>
                      addDaysISO(prev || todayISOForHistory, 1)
                    )
                  }
                  className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-subtle bg-surface text-xs sm:text-sm font-medium text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
                >
                  <span>Sonraki Gün</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Date Range Picker */}
          {historyDateMode === 'range' && (
            <div className="p-3 rounded-xl bg-canvas border border-subtle space-y-2.5 min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs sm:text-sm text-secondary min-w-0">
                  <span className="font-medium whitespace-nowrap">Başlangıç</span>
                  <input
                    type="date"
                    value={historyRangeStart}
                    onChange={(e) => setHistoryRangeStart(e.target.value)}
                    className="min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-surface text-primary focus:outline-none focus:border-accent"
                  />
                </label>
                <label className="flex items-center gap-2 text-xs sm:text-sm text-secondary min-w-0">
                  <span className="font-medium whitespace-nowrap">Bitiş</span>
                  <input
                    type="date"
                    value={historyRangeEnd}
                    onChange={(e) => setHistoryRangeEnd(e.target.value)}
                    className="min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-surface text-primary focus:outline-none focus:border-accent"
                  />
                </label>
              </div>
              {isHistoryRangeInvalid && (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg text-xs sm:text-sm"
                  style={{
                    backgroundColor: 'var(--warning-soft)',
                    color: 'var(--warning)',
                  }}
                >
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    Başlangıç tarihi bitiş tarihinden sonra olamaz.
                  </span>
                  <button
                    type="button"
                    onClick={handleSwapHistoryRange}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-surface text-primary border border-subtle text-xs font-semibold hover:bg-surface-hover transition-colors whitespace-nowrap"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>Tarihleri Yer Değiştir</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Subject, Source, Search & Quick Toggles */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 min-w-0">
            <div className="relative md:col-span-5 min-w-0">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Konu, kitap adı, ders veya not ara..."
                className="w-full min-h-[40px] pl-9 pr-8 py-1.5 text-sm rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
              />
              {historySearch && (
                <button
                  type="button"
                  onClick={() => setHistorySearch('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-primary"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <select
              value={historyFilterSubject}
              onChange={(e) => setHistoryFilterSubject(e.target.value)}
              aria-label="Ders filtresi"
              className="md:col-span-3 min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent min-w-0"
            >
              <option value="Tümü">Tüm Dersler</option>
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              <option value="Kitap Okuma">Kitap Okuma</option>
            </select>
            <select
              value={historyFilterSource}
              onChange={(e) => setHistoryFilterSource(e.target.value as HistorySourceFilter)}
              aria-label="Kayıt türü filtresi"
              className="md:col-span-4 min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent min-w-0"
            >
              <option value="all">Tüm Kayıt Türleri</option>
              <option value="question_bank">Soru Bankası Testi</option>
              <option value="free_questions">Serbest Soru Çözümü</option>
              <option value="reading">Kitap Okuma</option>
              <option value="other_study">Konu Tekrarı / Diğer</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setHistoryOnlyTimed((prev) => !prev)}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                historyOnlyTimed
                  ? 'bg-accent-soft text-accent border-accent/35'
                  : 'bg-canvas text-secondary border-subtle hover:text-primary hover:bg-surface-hover'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Yalnızca Süreli Kayıtlar</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryOnlyWithWrong((prev) => !prev)}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                historyOnlyWithWrong
                  ? 'bg-accent-soft text-accent border-accent/35'
                  : 'bg-canvas text-secondary border-subtle hover:text-primary hover:bg-surface-hover'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Yanlışı Olanlar</span>
            </button>
          </div>

          {/* Live Filtered Summary Strip */}
          {activeHistoryFilterCount > 0 && !isHistoryRangeInvalid && (
            <div className="px-3.5 py-2.5 rounded-xl bg-accent-soft/60 border border-accent/25 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-primary">
              <span className="font-bold text-accent">{historyDateScopeLabel}</span>
              <span className="text-muted">·</span>
              <span className="font-mono tabular-nums font-semibold">
                {historySummary.count} kayıt
              </span>
              {historySummary.totalMinutes > 0 && (
                <>
                  <span className="text-muted">·</span>
                  <span className="font-mono tabular-nums">
                    Toplam {historySummary.totalMinutes} dk
                    {historySummary.totalMinutes >= 60
                      ? ` (${formatMinutesReadable(historySummary.totalMinutes)})`
                      : ''}
                  </span>
                </>
              )}
              {historySummary.totalQuestions > 0 && (
                <>
                  <span className="text-muted">·</span>
                  <span className="font-mono tabular-nums">
                    {historySummary.totalQuestions} soru
                    {historySummary.accuracyPct !== null
                      ? ` (%${formatTRNumber(historySummary.accuracyPct, 1)} doğruluk)`
                      : ''}
                  </span>
                </>
              )}
              {historySummary.totalPages > 0 && (
                <>
                  <span className="text-muted">·</span>
                  <span className="font-mono tabular-nums">
                    {historySummary.totalPages} sayfa okuma
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Filtered Results or Smart Empty State */}
        {isHistoryRangeInvalid ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-base text-muted">
              Tarih aralığı geçersiz. Başlangıç tarihini bitiş tarihinden önce olacak şekilde düzelt.
            </p>
            <button
              type="button"
              onClick={handleSwapHistoryRange}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-accent-fg text-sm font-semibold hover:opacity-95 transition-opacity"
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>Tarihleri Yer Değiştir</span>
            </button>
          </div>
        ) : filteredHistoryItems.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-base text-muted">
              {historyDateMode === 'day' && historySelectedDate
                ? `${formatTurkishDate(historySelectedDate)} tarihinde ${
                    activeHistoryFilterCount > 1
                      ? 'seçili filtrelere uygun çalışma kaydı'
                      : 'kayıtlı çalışma'
                  } bulunmuyor.`
                : 'Seçilen filtrelere uygun çalışma veya okuma kaydı bulunamadı.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {historyDateMode === 'day' && (
                <button
                  type="button"
                  onClick={() =>
                    setHistorySelectedDate((prev) =>
                      addDaysISO(prev || todayISOForHistory, -1)
                    )
                  }
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-subtle bg-canvas text-sm font-medium text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Önceki Gün</span>
                </button>
              )}
              {activeHistoryFilterCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetHistoryFilters}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-accent text-accent-fg text-sm font-semibold hover:opacity-95 transition-opacity"
                >
                  <span>
                    {historyDateMode === 'day'
                      ? 'Tüm Tarihleri Göster'
                      : 'Filtreleri Temizle'}
                  </span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4 md:mt-0 space-y-3 md:space-y-0 md:divide-y md:divide-[var(--border-subtle)]">
            {filteredHistoryItems.map((item) => {
              if (item.kind === 'reading') {
                const rLog = item.log;
                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-canvas border border-subtle md:p-0 md:py-4 md:rounded-none md:bg-transparent md:border-0 flex flex-col md:flex-row md:items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-muted">
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-xs border"
                          style={{
                            backgroundColor: 'var(--info-soft)',
                            color: 'var(--info)',
                            borderColor: 'color-mix(in srgb, var(--info) 28%, transparent)',
                          }}
                        >
                          <BookOpen className="w-3 h-3 shrink-0" />
                          <span>Kitap Okuma</span>
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatTurkishDate(rLog.date)}
                        </span>
                      </div>
                      <div className="text-base font-semibold text-primary break-words">
                        {rLog.bookTitle}
                      </div>
                      {rLog.notes && (
                        <p className="text-sm text-secondary leading-relaxed break-words">
                          Not: {rLog.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap md:flex-col items-center md:items-end justify-between md:justify-start gap-2 shrink-0 pt-2 md:pt-0 border-t border-subtle md:border-0">
                      <div className="flex flex-wrap items-center gap-3 text-sm font-mono tabular-nums text-secondary">
                        <span className="inline-flex items-center gap-1">
                          <BookOpen className="w-4 h-4 text-muted" />
                          {rLog.pages} sayfa
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-4 h-4 text-muted" />
                          {rLog.durationMinutes > 0 ? `${rLog.durationMinutes} dk` : 'Süre girilmedi'}
                        </span>
                      </div>
                      {isCoach && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteReadingLog(rLog.id)}
                            aria-label="Okuma kaydını sil"
                            title="Sil"
                            className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center p-1.5 rounded-md text-muted hover:text-primary hover:bg-surface-hover transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              const log = item.log;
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
                  key={item.id}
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
                        Hata kök nedeni:{' '}
                        <span className="font-medium">{log.errorCauses.join(' / ')}</span>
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

      {/* Full-Screen Focus Mode Overlay & Minimized Bar are rendered globally by FocusTimerOverlay in App.tsx */}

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
      <CompletedBookModal
        isOpen={bookModalOpen}
        mode={bookModalMode}
        initial={bookModalInitial}
        seasons={data.settings.seasons}
        existingTitlesNormalized={completedTitleSet}
        editingOriginalTitleNormalized={editingBookOriginalTitleNorm}
        onClose={() => setBookModalOpen(false)}
        onSave={handleSaveCompletedBook}
      />
    </div>
  );
};
