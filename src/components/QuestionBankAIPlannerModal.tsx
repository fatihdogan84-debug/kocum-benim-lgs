import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookMarked,
  CalendarDays,
  Check,
  CheckSquare,
  Coffee,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppData,
  NavTab,
  QuestionBankBook,
  QuestionBankLevel,
  Subject,
} from '../types';
import {
  DAY_SHORT_LABELS,
  DayCapacityLevel,
  formatDensityPct,
  formatTRNumber,
  formatTurkishShortDate,
  getDailyTargetMinutes,
  getDayOfWeekKey,
  getDensityVisualStyle,
  getEffectiveCapacityThresholds,
  getSubjectBadgeStyle,
  getTodayISO,
} from '../utils/calculations';
import { aiService } from '../services/aiService';
import {
  buildTestLookup,
  estimateTestMinutesExact,
  QuestionBankTestMeta,
} from '../services/questionBankSync';
import {
  AiRestDayPolicy,
  AiTargetIntensity,
  AiWindowMode,
  buildAiCompactAnonymousContext,
  buildAiSevenDayPromptSummary,
  buildQuestionBankAiCandidates,
  buildSevenDayWindowDates,
  clearQbAiDraftLocal,
  getAvailableCandidateSubjects,
  loadQbAiDraftLocal,
  QuestionBankAiDraft,
  reconcileDraftWithLiveData,
  saveQbAiDraftLocal,
  simulateDraftSevenDayLoads,
  syncAssignBatchByDateInAppData,
  validateAiDistributionResponse,
} from '../services/questionBankAiPlanner';

const LEVELS: QuestionBankLevel[] = ['Temel', 'Orta', 'Yeni Nesil'];

export interface QuestionBankAIPlannerPanelProps {
  data: AppData;
  books: QuestionBankBook[];
  catalogLoading?: boolean;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  onNavigate?: (tab: NavTab) => void;
  onRequestCoachUnlock?: () => void;
  initialWindowMode?: AiWindowMode;
  initialStartDate?: string;
  onAssignedSuccess?: (assignedCount: number, totalMinutes: number) => void;
  compactHeader?: boolean;
}

function renderCapacityBadgeStyle(level: DayCapacityLevel): string {
  if (level === 'yogun') {
    return 'text-rose-700 dark:text-rose-300';
  }
  if (level === 'dengeli') {
    return 'text-amber-700 dark:text-amber-300';
  }
  return 'text-emerald-700 dark:text-emerald-300';
}

function renderCapacityCardBorder(level: DayCapacityLevel, isRest: boolean): string {
  const dashed = isRest ? 'border-dashed' : '';
  if (level === 'yogun') {
    return `border-rose-500/55 bg-rose-500/10 ${dashed}`;
  }
  if (level === 'dengeli') {
    return `border-amber-500/55 bg-amber-500/10 ${dashed}`;
  }
  return `border-emerald-500/45 bg-emerald-500/8 ${dashed}`;
}

export const QuestionBankAIPlannerPanel: React.FC<QuestionBankAIPlannerPanelProps> = ({
  data,
  books,
  catalogLoading = false,
  onUpdateData,
  onNavigate,
  onRequestCoachUnlock,
  initialWindowMode = 'rolling7',
  initialStartDate,
  onAssignedSuccess,
  compactHeader = false,
}) => {
  const isCoach = data.role === 'coach';
  const todayISO = getTodayISO();
  const hasApiKey = aiService.hasApiKey();

  const archivedSet = useMemo(
    () => new Set(data.archivedBookIds || []),
    [data.archivedBookIds]
  );
  const testLookup = useMemo(() => buildTestLookup(books), [books]);
  const thresholds = useMemo(
    () => getEffectiveCapacityThresholds(data.settings),
    [data.settings]
  );
  const dailyTargetMinutes = useMemo(
    () => getDailyTargetMinutes(data.settings),
    [data.settings]
  );

  // Available subjects with unsolved/review_needed tests in non-archived books
  const availableSubjects = useMemo(
    () => getAvailableCandidateSubjects(books, data, archivedSet),
    [books, data, archivedSet]
  );

  // Form parameters
  const [windowMode, setWindowMode] = useState<AiWindowMode>(initialWindowMode);
  const [customStartDate, setCustomStartDate] = useState<string>(
    initialStartDate && /^\d{4}-\d{2}-\d{2}$/.test(initialStartDate)
      ? initialStartDate
      : todayISO
  );
  const [selectedSubjects, setSelectedSubjects] = useState<Subject[]>([]);
  const [subjectsInitialized, setSubjectsInitialized] = useState(false);
  const [gradeFilter, setGradeFilter] = useState<7 | 8 | 'ALL'>('ALL');
  const [levelFilter, setLevelFilter] = useState<QuestionBankLevel | 'ALL'>('ALL');
  const [targetIntensity, setTargetIntensity] = useState<AiTargetIntensity>('dengeli');
  const [restDayPolicy, setRestDayPolicy] = useState<AiRestDayPolicy>('skip');
  const [maxNewTestsPerDay, setMaxNewTestsPerDay] = useState<number>(2);
  const [parentNote, setParentNote] = useState<string>('');

  // Draft & status state
  const [draft, setDraft] = useState<QuestionBankAiDraft | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isApiKeyError, setIsApiKeyError] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Initialize selectedSubjects once availableSubjects load
  useEffect(() => {
    if (!subjectsInitialized && availableSubjects.length > 0) {
      setSelectedSubjects(availableSubjects);
      setSubjectsInitialized(true);
    } else if (subjectsInitialized && availableSubjects.length > 0) {
      // Keep only subjects that still exist; if none left, reset to all available
      setSelectedSubjects((prev) => {
        const filtered = prev.filter((s) => availableSubjects.includes(s));
        return filtered.length > 0 ? filtered : availableSubjects;
      });
    }
  }, [availableSubjects, subjectsInitialized]);

  // Restore draft from localStorage once catalog is loaded (never stored in Firestore)
  useEffect(() => {
    if (draftRestored || catalogLoading || books.length === 0) return;
    const saved = loadQbAiDraftLocal();
    if (saved) {
      const live = reconcileDraftWithLiveData(saved, data, testLookup, archivedSet);
      if (live) {
        setDraft(live);
        setTargetIntensity(live.targetIntensity);
        setRestDayPolicy(live.restDayPolicy);
        setMaxNewTestsPerDay(live.maxNewTestsPerDay);
      } else {
        clearQbAiDraftLocal();
      }
    }
    setDraftRestored(true);
  }, [draftRestored, catalogLoading, books.length, data, testLookup, archivedSet]);

  const activeWindowDates = useMemo(
    () => buildSevenDayWindowDates(windowMode, customStartDate, todayISO),
    [windowMode, customStartDate, todayISO]
  );

  // Live candidate pool (max 30 tests, round-robin, review_needed prioritized)
  const { candidates, totalEligibleCount } = useMemo(
    () =>
      buildQuestionBankAiCandidates({
        books,
        data,
        archivedSet,
        selectedSubjects,
        gradeFilter,
        levelFilter,
      }),
    [books, data, archivedSet, selectedSubjects, gradeFilter, levelFilter]
  );

  // Draft's live window dates (uses draft.windowDates when a draft is open, else activeWindowDates)
  const previewWindowDates = draft?.windowDates?.length === 7 ? draft.windowDates : activeWindowDates;

  // Live client-recalculated Before -> After loads (NEVER trusts AI math)
  const simulatedDayLoads = useMemo(() => {
    if (!draft) return [];
    return simulateDraftSevenDayLoads({
      data,
      windowDates: previewWindowDates,
      draftItems: draft.items,
      testLookup,
      archivedSet,
      todayISO,
    });
  }, [draft, data, previewWindowDates, testLookup, archivedSet, todayISO]);

  const simulatedByDate = useMemo(() => {
    const map = new Map<string, (typeof simulatedDayLoads)[number]>();
    for (const d of simulatedDayLoads) {
      map.set(d.dateISO, d);
    }
    return map;
  }, [simulatedDayLoads]);

  // Selected summary for approval CTA
  const approvalTotals = useMemo(() => {
    if (!draft) return { count: 0, questions: 0, minutes: 0 };
    let count = 0;
    let questions = 0;
    let minutes = 0;
    for (const item of draft.items) {
      if (!item.selected) continue;
      const meta = testLookup.get(item.testId);
      if (!meta || archivedSet.has(meta.book.id)) continue;
      count += 1;
      questions += meta.test.questionCount;
      minutes += estimateTestMinutesExact(
        meta.book.lesson,
        meta.test.questionCount,
        data.settings.paceTargets
      );
    }
    return { count, questions, minutes };
  }, [draft, testLookup, archivedSet, data.settings.paceTargets]);

  const updateDraft = (next: QuestionBankAiDraft | null) => {
    setDraft(next);
    saveQbAiDraftLocal(next);
  };

  const handleToggleSubject = (subj: Subject) => {
    setSelectedSubjects((prev) =>
      prev.includes(subj) ? prev.filter((s) => s !== subj) : [...prev, subj]
    );
  };

  const handleGenerate = async () => {
    if (!isCoach || loading) return;
    setErrorMsg(null);
    setIsApiKeyError(false);
    setSuccessMsg(null);

    if (candidates.length === 0) {
      setErrorMsg('Seçili filtrelere uyan çözülmemiş aday test bulunamadı.');
      return;
    }

    setLoading(true);
    try {
      const daysPayload = buildAiSevenDayPromptSummary({
        data,
        windowDates: activeWindowDates,
        targetIntensity,
        testLookup,
        archivedSet,
        todayISO,
      });
      const contextPayload = buildAiCompactAnonymousContext(data, todayISO);

      const rawResponse = await aiService.suggestQuestionBankDistribution({
        days: daysPayload,
        candidates,
        preferences: {
          targetIntensity,
          restDayPolicy,
          maxNewTestsPerDay,
          ...(parentNote.trim() ? { parentNote: parentNote.trim().slice(0, 260) } : {}),
        },
        context: contextPayload,
      });

      const validated = validateAiDistributionResponse({
        raw: rawResponse,
        candidates,
        windowDates: activeWindowDates,
        data,
        targetIntensity,
        restDayPolicy,
        maxNewTestsPerDay,
      });

      updateDraft(validated);
      if (validated.items.length === 0) {
        setErrorMsg(
          'YZ önerisinden geçerli bir test ataması çıkmadı (aday listesi veya gün sınırları dışında kalmış olabilir). Filtreleri kontrol edip "Yeniden Öner" diyebilirsiniz.'
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Dağıtım önerisi şu an oluşturulamadı. Lütfen tekrar deneyin.';
      setErrorMsg(msg);
      const lower = msg.toLowerCase();
      if (
        lower.includes('api anahtar') ||
        lower.includes('yetkisiz') ||
        lower.includes('doğrulanamadı') ||
        lower.includes('ayarlar')
      ) {
        setIsApiKeyError(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleToggleDraftItem = (testId: string) => {
    if (!draft) return;
    updateDraft({
      ...draft,
      items: draft.items.map((it) =>
        it.testId === testId ? { ...it, selected: !it.selected } : it
      ),
    });
  };

  const handleChangeDraftItemDate = (testId: string, nextDate: string) => {
    if (!draft) return;
    updateDraft({
      ...draft,
      items: draft.items.map((it) =>
        it.testId === testId ? { ...it, date: nextDate } : it
      ),
    });
  };

  const handleRemoveDraftItem = (testId: string) => {
    if (!draft) return;
    updateDraft({
      ...draft,
      items: draft.items.filter((it) => it.testId !== testId),
    });
  };

  const handleSelectAllDraft = (selected: boolean) => {
    if (!draft) return;
    updateDraft({
      ...draft,
      items: draft.items.map((it) => ({ ...it, selected })),
    });
  };

  const handleApproveAndAssign = () => {
    if (!isCoach || !draft) return;
    const toAssign: Array<{ meta: QuestionBankTestMeta; dateISO: string }> = [];
    for (const item of draft.items) {
      if (!item.selected) continue;
      const meta = testLookup.get(item.testId);
      if (!meta || archivedSet.has(meta.book.id)) continue;
      toAssign.push({ meta, dateISO: item.date });
    }
    if (toAssign.length === 0) return;

    const totalMinRounded = Math.round(approvalTotals.minutes);
    // Single atomic mutation -> single Firestore runTransaction + Phase B PlannerTask sync
    onUpdateData((prev) => syncAssignBatchByDateInAppData(prev, toAssign));
    clearQbAiDraftLocal();
    setDraft(null);
    setSuccessMsg(
      `${toAssign.length} test (${formatTRNumber(
        totalMinRounded,
        0
      )} dk) Soru Bankaları ve Haftalık Plan'a tek seferde atandı.`
    );
    if (onAssignedSuccess) {
      onAssignedSuccess(toAssign.length, totalMinRounded);
    }
  };

  // STRICT ROLE / PIN GUARD: Student view cannot generate or approve
  if (!isCoach) {
    return (
      <div className="rounded-xl bg-surface border border-subtle p-6 text-center space-y-3">
        <div className="w-11 h-11 rounded-full bg-surface-muted border border-subtle mx-auto flex items-center justify-center text-muted">
          <Lock className="w-5 h-5" />
        </div>
        <div className="text-base font-bold text-primary">
          Ebeveyn / Koç Kilidi Gerekli
        </div>
        <p className="text-sm text-secondary max-w-md mx-auto leading-relaxed">
          Haftalık Test Dağıtım Önerici yalnızca Ebeveyn/Koç kilidi açıldığında
          kullanılabilir. Öğrenci görünümünde otomatik ödev üretimi ve onayı kapalıdır.
        </p>
        {onRequestCoachUnlock && (
          <button
            type="button"
            onClick={onRequestCoachUnlock}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold transition-colors"
          >
            Ebeveyn / Koç Kilidini Aç
          </button>
        )}
      </div>
    );
  }

  const noBooks = !catalogLoading && books.length === 0;
  const noCandidates = !catalogLoading && candidates.length === 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      {!compactHeader && (
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-primary flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-accent shrink-0" />
              <span>Haftalık Test Dağıtım Önerici (YZ Taslak)</span>
            </h2>
            <p className="text-sm text-secondary mt-1">
              Soru bankalarındaki sıradaki çözülmemiş ve tekrar gereken testleri (en fazla 30
              aday) mevcut 7 günlük yüküne, yazılı takvimine ve hata kök nedenlerine göre
              dengeler. Hiçbir öneri siz onaylamadan kaydedilmez.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-mono text-muted shrink-0">
            <CalendarDays className="w-3.5 h-3.5 text-accent" />
            <span>
              Günlük hedef ~{dailyTargetMinutes} dk · Rahat ≤{thresholds.rahatMaxMin} · Dengeli
              ≤{thresholds.dengeliMaxMin}
            </span>
          </div>
        </div>
      )}

      {/* Missing API Key Banner */}
      {!hasApiKey && (
        <div className="rounded-xl bg-canvas border border-subtle p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm text-secondary">
            <KeyRound className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <span>
              Bu aracı çalıştırmak için Ayarlar ekranının en altındaki{' '}
              <strong className="text-primary">
                Gelişmiş / Yerel Yapay Zeka Bağlantısı
              </strong>{' '}
              bölümünden Gemini API anahtarını ekleyin.
            </span>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover text-accent-fg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
            >
              Ayarlar&apos;a Git
            </button>
          )}
        </div>
      )}

      {successMsg && (
        <div
          className="rounded-xl border px-4 py-3 text-sm font-medium flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--success-soft)',
            borderColor: 'var(--success)',
            color: 'var(--success)',
          }}
        >
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-xs underline shrink-0"
          >
            Kapat
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          className="rounded-xl border px-4 py-3 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--warning-soft)',
            borderColor: 'var(--warning)',
            color: 'var(--warning)',
          }}
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          {isApiKeyError && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-surface text-primary border border-subtle text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Ayarlar&apos;a Git
            </button>
          )}
        </div>
      )}

      {/* Catalog loading / empty state */}
      {catalogLoading ? (
        <div className="rounded-xl bg-canvas border border-subtle p-8 text-center space-y-2">
          <Loader2 className="w-6 h-6 mx-auto text-accent animate-spin" />
          <div className="text-sm text-secondary">Soru bankası kataloğu yükleniyor...</div>
        </div>
      ) : noBooks ? (
        <div className="rounded-xl bg-canvas border border-subtle p-6 text-center space-y-2">
          <BookMarked className="w-7 h-7 mx-auto text-muted" />
          <div className="text-base font-semibold text-primary">
            Katalogda henüz soru bankası bulunmuyor
          </div>
          <p className="text-sm text-secondary max-w-md mx-auto">
            YZ ödev dağıtımı yapabilmek için önce Soru Bankaları sekmesinden kitap kataloğu
            yükleyin veya JSON içe aktarın.
          </p>
        </div>
      ) : (
        <>
          {/* Parameters Card */}
          <div className="rounded-xl bg-canvas border border-subtle p-4 space-y-4">
            {/* Row 1: 7-day Window + Intensity + Rest Day Policy + Max Tests/Day */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* 7-day window */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-secondary">
                  7 Günlük Dağıtım Penceresi
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'rolling7', label: 'Bugün + 6 Gün' },
                      { id: 'currentWeek', label: 'Bu Hafta (Pzt–Paz)' },
                      { id: 'custom', label: 'Özel Başlangıç' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setWindowMode(opt.id)}
                      className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        windowMode === opt.id
                          ? 'bg-accent-soft border-accent text-accent'
                          : 'bg-surface border-subtle text-secondary hover:text-primary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {windowMode === 'custom' && (
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    aria-label="Başlangıç tarihi"
                    className="mt-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-subtle bg-surface text-sm font-mono text-primary"
                  />
                )}
                <div className="text-[11px] font-mono text-muted">
                  Pencere: {formatTurkishShortDate(activeWindowDates[0])} –{' '}
                  {formatTurkishShortDate(activeWindowDates[6])}
                </div>
              </div>

              {/* Target intensity */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-secondary">
                  Hedef Günlük Yoğunluk Tavanı
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTargetIntensity('rahat')}
                    className={`min-h-[42px] px-3 py-2 rounded-lg border text-left text-xs font-semibold transition-colors ${
                      targetIntensity === 'rahat'
                        ? 'border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : 'bg-surface border-subtle text-secondary hover:text-primary'
                    }`}
                  >
                    <div>Rahat Sınırına Kadar</div>
                    <div className="text-[11px] font-mono opacity-80">
                      ≤ {thresholds.rahatMaxMin} dk / gün
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetIntensity('dengeli')}
                    className={`min-h-[42px] px-3 py-2 rounded-lg border text-left text-xs font-semibold transition-colors ${
                      targetIntensity === 'dengeli'
                        ? 'border-amber-500 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                        : 'bg-surface border-subtle text-secondary hover:text-primary'
                    }`}
                  >
                    <div>Dengeli (Varsayılan)</div>
                    <div className="text-[11px] font-mono opacity-80">
                      ≤ {thresholds.dengeliMaxMin} dk / gün
                    </div>
                  </button>
                </div>
              </div>
            </div>

            {/* Row 2: Mola Policy + Max Extra Tests/Day + Grade + Level */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="ai-rest-policy"
                  className="block text-xs font-semibold text-secondary"
                >
                  Mola (Hafif Gün) Tercihi
                </label>
                <select
                  id="ai-rest-policy"
                  value={restDayPolicy}
                  onChange={(e) => setRestDayPolicy(e.target.value as AiRestDayPolicy)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-subtle bg-surface text-xs sm:text-sm text-primary"
                >
                  <option value="skip">Mola gününü atla (Varsayılan)</option>
                  <option value="max1_light">Mola gününe en fazla 1 hafif test koy</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-secondary">
                  Günde En Fazla Ek Test
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setMaxNewTestsPerDay(num)}
                      className={`min-h-[42px] rounded-lg border text-sm font-mono font-bold transition-colors ${
                        maxNewTestsPerDay === num
                          ? 'bg-accent text-accent-fg border-accent'
                          : 'bg-surface border-subtle text-secondary hover:text-primary'
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ai-grade-filter"
                  className="block text-xs font-semibold text-secondary"
                >
                  Sınıf Filtresi
                </label>
                <select
                  id="ai-grade-filter"
                  value={gradeFilter}
                  onChange={(e) =>
                    setGradeFilter(
                      e.target.value === 'ALL'
                        ? 'ALL'
                        : (Number(e.target.value) as 7 | 8)
                    )
                  }
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-subtle bg-surface text-xs sm:text-sm text-primary"
                >
                  <option value="ALL">Tüm Sınıflar</option>
                  <option value={7}>7. Sınıf</option>
                  <option value={8}>8. Sınıf</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ai-level-filter"
                  className="block text-xs font-semibold text-secondary"
                >
                  Seviye Filtresi
                </label>
                <select
                  id="ai-level-filter"
                  value={levelFilter}
                  onChange={(e) =>
                    setLevelFilter(e.target.value as QuestionBankLevel | 'ALL')
                  }
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-subtle bg-surface text-xs sm:text-sm text-primary"
                >
                  <option value="ALL">Tüm Seviyeler</option>
                  {LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Row 3: Subject Multi-Select */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-secondary">
                  Ders Filtresi (Çözülmemiş testi olan dersler)
                </span>
                {availableSubjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedSubjects(
                        selectedSubjects.length === availableSubjects.length
                          ? []
                          : availableSubjects
                      )
                    }
                    className="text-xs text-accent hover:underline"
                  >
                    {selectedSubjects.length === availableSubjects.length
                      ? 'Tümünü Kaldır'
                      : 'Tümünü Seç'}
                  </button>
                )}
              </div>
              {availableSubjects.length === 0 ? (
                <p className="text-xs text-muted">
                  Aktif kitaplarda atanabilir çözülmemiş veya tekrar gereken test kalmadı.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {availableSubjects.map((subj) => {
                    const active = selectedSubjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => handleToggleSubject(subj)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          active
                            ? 'bg-accent-soft border-accent text-accent'
                            : 'bg-surface border-subtle text-secondary hover:text-primary'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {subj}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Row 4: Optional Parent Note + Privacy Notice */}
            <div className="space-y-1">
              <label
                htmlFor="ai-parent-note"
                className="block text-xs font-semibold text-secondary"
              >
                İsteğe Bağlı Ebeveyn / Koç Notu
              </label>
              <input
                id="ai-parent-note"
                type="text"
                maxLength={260}
                value={parentNote}
                onChange={(e) => setParentNote(e.target.value)}
                placeholder="Örn: Çarşamba Fen ağırlıklı olsun, Matematikte 1. ünite bitsin"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-lg border border-subtle bg-surface text-sm text-primary placeholder:text-muted focus:outline-none focus:border-accent"
              />
              <div className="flex items-center gap-1.5 text-[11px] text-muted">
                <ShieldCheck className="w-3.5 h-3.5 text-accent shrink-0" />
                <span>Kişisel bilgi (ad, okul, telefon) yazmayın.</span>
              </div>
            </div>

            {/* Candidate count + Generate Action */}
            <div className="pt-2 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-secondary">
                {noCandidates ? (
                  <span style={{ color: 'var(--warning)' }} className="font-medium">
                    Seçili filtrelere uyan çözülmemiş veya tekrar gereken aday test yok.
                  </span>
                ) : (
                  <span>
                    Dar aday havuzu hazır:{' '}
                    <strong className="font-mono text-primary">
                      {candidates.length} test
                    </strong>
                    {totalEligibleCount > candidates.length
                      ? ` (toplam ${totalEligibleCount} uygun testten kitaplar arası dönüşümlü ilk ${candidates.length} test seçildi)`
                      : ''}
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={loading || noCandidates || !hasApiKey}
                onClick={handleGenerate}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>YZ Taslak Hazırlıyor...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{draft ? 'Yeniden Öner' : 'YZ Dağıtım Taslağı Üret'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Draft Preview, Interactive Editing & Parent Approval */}
          {draft && (
            <div className="rounded-xl bg-surface border border-accent/40 p-4 sm:p-5 space-y-5">
              {/* Draft Top Header & Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-subtle">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base sm:text-lg font-bold text-primary">
                      Önerilen Ödev Taslağı
                    </h3>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-accent-soft text-accent">
                      Onay Bekliyor · Yerel Taslak
                    </span>
                  </div>
                  <p className="text-xs text-muted mt-0.5">
                    Testlerin gününü değiştirebilir veya onay kutusunu kaldırabilirsiniz;
                    tüm günlük süre ve yoğunluklar anlık yeniden hesaplanır.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      handleSelectAllDraft(approvalTotals.count < draft.items.length)
                    }
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-subtle bg-canvas text-xs font-semibold text-secondary hover:text-primary inline-flex items-center gap-1.5"
                  >
                    {approvalTotals.count < draft.items.length ? (
                      <>
                        <CheckSquare className="w-3.5 h-3.5 text-accent" />
                        <span>Tümünü Seç</span>
                      </>
                    ) : (
                      <>
                        <Square className="w-3.5 h-3.5" />
                        <span>Seçimi Temizle</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={loading || noCandidates || !hasApiKey}
                    onClick={handleGenerate}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-subtle bg-canvas text-xs font-semibold text-secondary hover:text-primary disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>Yeniden Öner</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDraft(null)}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-subtle bg-canvas text-xs font-semibold text-muted hover:text-primary inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Taslağı Sil</span>
                  </button>
                </div>
              </div>

              {/* 7-Day "Mevcut -> Taslakla Birlikte" Mini Load Cards */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-secondary">
                  7 Günlük Yük Önizlemesi (Mevcut → Taslakla Birlikte)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
                  {simulatedDayLoads.map((day) => {
                    const dStyle = getDensityVisualStyle(
                      day.afterDensity.densityLevel,
                      data.settings.theme
                    );
                    return (
                      <div
                        key={day.dateISO}
                        className={`rounded-xl border p-2.5 flex flex-col justify-between gap-1.5 ${
                          day.beforeLoad.isRest ? 'border-dashed' : ''
                        }`}
                        style={{
                          backgroundColor: dStyle.bg,
                          borderColor: dStyle.border,
                        }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-primary truncate">
                            {day.shortLabel}
                            {day.isToday ? ' · Bugün' : ''}
                          </span>
                          <span
                            className="text-[11px] font-mono tabular-nums font-bold shrink-0"
                            style={{ color: dStyle.text }}
                          >
                            {formatDensityPct(day.afterDensity.utilizationPct)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-mono text-muted">
                            {formatTurkishShortDate(day.dateISO)}
                          </span>
                          <span
                            className="text-[10px] font-semibold truncate"
                            style={{ color: dStyle.text }}
                          >
                            {day.afterDensity.densityLabel}
                          </span>
                        </div>

                        <div className="text-[11px] font-mono tabular-nums text-primary leading-snug">
                          <div>
                            {formatTRNumber(Math.round(day.beforeLoad.totalMinutes), 0)} →{' '}
                            <strong>{formatTRNumber(Math.round(day.afterMinutes), 0)} dk</strong>
                            <span className="text-muted">/{day.beforeLoad.freeTimeMinutes}</span>
                          </div>
                          <div className="text-[10px] text-secondary">
                            {day.addedTestCount > 0 ? `+${day.addedTestCount} test` : 'Ek test yok'}
                            {day.beforeLoad.isRest ? ' · Mola' : ''}
                          </div>
                          {day.beforeLoad.untimedPlannerTaskCount > 0 && (
                            <div className="text-[10px] text-muted">
                              +{day.beforeLoad.untimedPlannerTaskCount} süresiz
                            </div>
                          )}
                        </div>

                        {(day.exceedsDengeli || day.hasRestDayAdditions) && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {day.exceedsDengeli && (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  borderColor: dStyle.border,
                                  color: dStyle.text,
                                }}
                              >
                                <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                <span>{day.afterDensity.densityLabel}</span>
                              </span>
                            )}
                            {day.hasRestDayAdditions && (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--warning-soft)',
                                  color: 'var(--warning)',
                                }}
                              >
                                <Coffee className="w-2.5 h-2.5 shrink-0" />
                                <span>Mola</span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* AI Summary, Warnings & Client Validation Transparency Note */}
              {(draft.summary || draft.warnings.length > 0 || draft.rejectedCount > 0) && (
                <div className="rounded-xl bg-canvas border border-subtle p-3.5 space-y-2 text-sm">
                  {draft.summary && (
                    <p className="text-primary leading-relaxed">{draft.summary}</p>
                  )}
                  {draft.warnings.length > 0 && (
                    <ul className="space-y-1 text-xs text-secondary">
                      {draft.warnings.map((w, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {draft.rejectedCount > 0 && (
                    <div className="text-xs text-muted pt-1 border-t border-subtle">
                      İstemci doğrulaması: Aday listesi dışı, tekrar eden veya geçersiz tarihli{' '}
                      <strong className="font-mono">{draft.rejectedCount}</strong> öneri
                      otomatik elendi.
                    </div>
                  )}
                </div>
              )}

              {/* Day-by-Day Editable Draft List */}
              {draft.items.length === 0 ? (
                <div className="rounded-xl bg-canvas border border-subtle p-6 text-center text-sm text-muted">
                  Taslakta test kalmadı. Yukarıdaki &ldquo;Yeniden Öner&rdquo; butonuyla yeni
                  bir taslak oluşturabilirsiniz.
                </div>
              ) : (
                <div className="space-y-3">
                  {previewWindowDates.map((dateISO) => {
                    const dayItems = draft.items.filter((it) => it.date === dateISO);
                    if (dayItems.length === 0) return null;
                    const sim = simulatedByDate.get(dateISO);
                    const dayKey = getDayOfWeekKey(dateISO);

                    return (
                      <div
                        key={dateISO}
                        className="rounded-xl border border-subtle bg-canvas overflow-hidden"
                      >
                        <div className="px-3.5 py-2.5 bg-surface-muted/50 border-b border-subtle flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-bold text-primary">
                            <span>
                              {dayKey} ({formatTurkishShortDate(dateISO)})
                            </span>
                            {sim?.beforeLoad.isRest && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                                <Coffee className="w-3 h-3" />
                                <span>Mola (Hafif Gün)</span>
                              </span>
                            )}
                            {sim?.exceedsDengeli && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[11px] font-semibold">
                                <AlertTriangle className="w-3 h-3" />
                                <span>Yoğun Sınırını Aşıyor</span>
                              </span>
                            )}
                          </div>
                          {sim && (
                            <span className="text-xs font-mono tabular-nums text-secondary">
                              {formatTRNumber(Math.round(sim.beforeLoad.totalMinutes), 0)} →{' '}
                              <strong className="text-primary">
                                {formatTRNumber(Math.round(sim.afterMinutes), 0)} dk
                              </strong>{' '}
                              ({formatDensityPct(sim.afterDensity.utilizationPct)} ·{' '}
                              {sim.afterDensity.densityLabel})
                            </span>
                          )}
                        </div>

                        <div className="divide-y divide-[var(--border-subtle)]">
                          {dayItems.map((item) => {
                            const meta = testLookup.get(item.testId);
                            if (!meta) return null;
                            const estMin = estimateTestMinutesExact(
                              meta.book.lesson,
                              meta.test.questionCount,
                              data.settings.paceTargets
                            );
                            const badgeStyle = getSubjectBadgeStyle(meta.book.lesson);
                            const liveStatus =
                              data.questionBankProgress?.[item.testId]?.s || 'unsolved';

                            return (
                              <div
                                key={item.testId}
                                className={`p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-opacity ${
                                  item.selected ? 'opacity-100' : 'opacity-55'
                                }`}
                              >
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                  <label className="min-w-[36px] min-h-[36px] -m-1.5 p-1.5 flex items-center justify-center cursor-pointer shrink-0">
                                    <input
                                      type="checkbox"
                                      checked={item.selected}
                                      onChange={() => handleToggleDraftItem(item.testId)}
                                      aria-label={`${meta.test.name} seç`}
                                      className="w-4 h-4 rounded accent-[var(--accent)]"
                                    />
                                  </label>

                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className="px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap"
                                        style={{
                                          backgroundColor: badgeStyle.bg,
                                          color: badgeStyle.text,
                                          borderColor: badgeStyle.border,
                                        }}
                                      >
                                        {meta.book.lesson}
                                      </span>
                                      <span className="text-xs sm:text-sm font-semibold text-primary break-words">
                                        {meta.book.name} · {meta.unitName} · {meta.test.name}
                                      </span>
                                      {liveStatus === 'review_needed' && (
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                          Tekrar Gerekli
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-secondary">
                                      <span>{meta.test.questionCount} soru</span>
                                      <span>·</span>
                                      <span>~{formatTRNumber(estMin, 1)} dk</span>
                                      <span>·</span>
                                      <span>{meta.book.level}</span>
                                    </div>

                                    {item.reason && (
                                      <p className="text-xs text-secondary leading-relaxed">
                                        {item.reason}
                                      </p>
                                    )}

                                    {(sim?.beforeLoad.isRest || sim?.exceedsDengeli) &&
                                      item.selected && (
                                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                          {sim.beforeLoad.isRest && (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/12 text-amber-700 dark:text-amber-300">
                                              <Coffee className="w-3 h-3 shrink-0" />
                                              <span>Mola (Hafif Gün) üzerinde</span>
                                            </span>
                                          )}
                                          {sim.exceedsDengeli && (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-500/12 text-rose-700 dark:text-rose-300">
                                              <AlertTriangle className="w-3 h-3 shrink-0" />
                                              <span>Günlük Yoğun sınırını aşıyor</span>
                                            </span>
                                          )}
                                        </div>
                                      )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0 pl-8 md:pl-0">
                                  <select
                                    aria-label={`${meta.test.name} günü`}
                                    value={item.date}
                                    onChange={(e) =>
                                      handleChangeDraftItemDate(item.testId, e.target.value)
                                    }
                                    className="flex-1 md:flex-none min-h-[40px] px-2.5 py-1.5 rounded-lg border border-subtle bg-surface text-xs font-medium text-primary"
                                  >
                                    {previewWindowDates.map((dIso) => {
                                      const dKey = getDayOfWeekKey(dIso);
                                      const dSim = simulatedByDate.get(dIso);
                                      return (
                                        <option key={dIso} value={dIso}>
                                          {DAY_SHORT_LABELS[dKey]} {formatTurkishShortDate(dIso)}
                                          {dSim?.beforeLoad.isRest ? ' (Hafif)' : ''}
                                        </option>
                                      );
                                    })}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveDraftItem(item.testId)}
                                    title="Taslaktan çıkar"
                                    aria-label={`${meta.test.name} taslaktan çıkar`}
                                    className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-subtle bg-surface text-muted hover:text-primary hover:bg-surface-hover transition-colors"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Bottom Parent Approval CTA */}
              <div className="pt-3 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs sm:text-sm text-secondary">
                  Onaylandığında seçili testler hem{' '}
                  <strong className="text-primary">Soru Bankaları</strong> hem{' '}
                  <strong className="text-primary">Haftalık Plan</strong> içine tek kaynak
                  bağlantısıyla (mükerrer görev olmadan) atanır.
                </div>
                <button
                  type="button"
                  disabled={approvalTotals.count === 0}
                  onClick={handleApproveAndAssign}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    Seçili Ödevleri Onayla ve Ata ({approvalTotals.count} test ·{' '}
                    {formatTRNumber(Math.round(approvalTotals.minutes), 0)} dk)
                  </span>
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export interface QuestionBankAIPlannerModalProps
  extends Omit<QuestionBankAIPlannerPanelProps, 'compactHeader'> {
  isOpen: boolean;
  onClose: () => void;
}

export const QuestionBankAIPlannerModal: React.FC<QuestionBankAIPlannerModalProps> = ({
  isOpen,
  onClose,
  ...panelProps
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="YZ Haftalık Test Dağıtım Önerici"
    >
      <div className="w-full max-w-5xl max-h-[92vh] bg-surface border border-subtle rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-primary truncate">
                YZ Ödev Öner · Haftalık Test Dağıtım Taslağı
              </h2>
              <p className="text-xs text-muted truncate">
                Dar aday listesi · İstemci doğrulamalı · Ebeveyn onaylı atama
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Pencereyi kapat"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <QuestionBankAIPlannerPanel
            {...panelProps}
            compactHeader
            onAssignedSuccess={(count, mins) => {
              if (panelProps.onAssignedSuccess) {
                panelProps.onAssignedSuccess(count, mins);
              }
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
};
