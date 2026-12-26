import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Edit3,
  Eye,
  HelpCircle,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import {
  AppData,
  ArsenalCard,
  ArsenalCardStatus,
  ArsenalCategory,
  DayOfWeekKey,
} from '../types';
import {
  ARSENAL_CATEGORIES,
  ARSENAL_CATEGORY_META,
} from '../data/arsenalSeed';
import {
  formatTurkishDate,
  getDayOfWeekKey,
  getTodayISO,
} from '../utils/calculations';
import { getSubjectIdentity } from '../utils/subjectStyles';
import { playSuccessDing } from '../utils/personalization';
import { aiService } from '../services/aiService';
import { NtfyPendingIntent } from '../utils/ntfyService';

interface ArsenalViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  onCelebrate?: (message: string, subtitle?: string) => void;
  soundEnabled?: boolean;
  onNotifyImmediate?: (intent: NtfyPendingIntent) => void;
}

type ArsenalViewMode = 'cards' | 'list';
type LocalPracticeMark = 'known' | 'review';

interface MiniQuizQuestion {
  card: ArsenalCard;
  options: Array<{ text: string; isCorrect: boolean }>;
}

const LOCAL_PRACTICE_STORAGE_KEY = 'kocum_benim_arsenal_local_practice_v1';
const MINI_QUIZ_COUNT = 5;

function loadLocalPracticeMarks(): Record<string, LocalPracticeMark> {
  try {
    const raw = window.localStorage.getItem(LOCAL_PRACTICE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, LocalPracticeMark>;
  } catch {
    return {};
  }
}

function saveLocalPracticeMarks(marks: Record<string, LocalPracticeMark>) {
  try {
    window.localStorage.setItem(LOCAL_PRACTICE_STORAGE_KEY, JSON.stringify(marks));
  } catch {
    // Ignore storage quota or private mode errors safely
  }
}

function getCategorySubjectKey(category: ArsenalCategory): string {
  if (category === 'ingilizce') return 'İngilizce';
  if (category === 'almanca') return 'Almanca';
  if (category === 'mat-fen') return 'Matematik';
  return 'Türkçe';
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatQuizSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const ALL_STATUSES: ArsenalCardStatus[] = [
  'Yeni',
  'Tekrar Gerekli',
  'Öğrenildi',
  'Pekiştirildi',
];

const AUDIT_CARD_COUNT = 3;

const BONUS_CATEGORY_BY_DAY: Record<DayOfWeekKey, ArsenalCategory> = {
  Pazartesi: 'tdk',
  Salı: 'ingilizce',
  Çarşamba: 'kavramlar',
  Perşembe: 'mat-fen',
  Cuma: 'tdk',
  Cumartesi: 'ingilizce',
  Pazar: 'mat-fen',
};

function dateHash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

function statusStyle(status: ArsenalCardStatus): React.CSSProperties {
  if (status === 'Pekiştirildi') {
    return { backgroundColor: 'var(--success-soft)', color: 'var(--success)' };
  }
  if (status === 'Öğrenildi') {
    return { backgroundColor: 'var(--info-soft)', color: 'var(--info)' };
  }
  if (status === 'Tekrar Gerekli') {
    return { backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' };
  }
  return { backgroundColor: 'var(--bg-surface-muted)', color: 'var(--text-secondary)' };
}

export const ArsenalView: React.FC<ArsenalViewProps> = ({
  data,
  onUpdateData,
  onCelebrate,
  soundEnabled = false,
  onNotifyImmediate,
}) => {
  const isCoach = data.role === 'coach';
  const todayISO = getTodayISO();
  const todayDayKey = getDayOfWeekKey(todayISO);
  const bonusCategory = BONUS_CATEGORY_BY_DAY[todayDayKey];

  // View mode: default Flip Cards ("Kart Modu (Çevirmeli)") vs open list ("Liste Modu (Açık)")
  const [viewMode, setViewMode] = useState<ArsenalViewMode>('cards');
  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});
  const [localPractice, setLocalPractice] = useState<Record<string, LocalPracticeMark>>(() =>
    loadLocalPracticeMarks()
  );

  // 5-Question Mini Quiz (100% client-side, zero API)
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizScopeLabel, setQuizScopeLabel] = useState('');
  const [quizQuestions, setQuizQuestions] = useState<MiniQuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizSelectedIdx, setQuizSelectedIdx] = useState<number | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<
    Array<{ card: ArsenalCard; isCorrect: boolean }>
  >([]);
  const [quizFinished, setQuizFinished] = useState(false);
  const [quizElapsedSec, setQuizElapsedSec] = useState(0);
  const [quizShowTimer, setQuizShowTimer] = useState(true);

  useEffect(() => {
    if (!quizOpen || quizFinished) return;
    const id = window.setInterval(() => {
      setQuizElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [quizOpen, quizFinished]);

  const toggleCardFlip = (key: string) => {
    setFlippedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSetLocalPractice = (cardId: string, mark: LocalPracticeMark) => {
    setLocalPractice((prev) => {
      const next = { ...prev };
      if (next[cardId] === mark) {
        delete next[cardId];
      } else {
        next[cardId] = mark;
      }
      saveLocalPracticeMarks(next);
      return next;
    });
  };

  // Daily card offsets so user can click "Sıradaki Kartı Getir" to study extra cards
  const [idiomOffset, setIdiomOffset] = useState(0);
  const [bonusOffset, setBonusOffset] = useState(0);

  // Manual New Card modal/panel state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newCategory, setNewCategory] = useState<ArsenalCategory>('deyimler');
  const [newTitle, setNewTitle] = useState('');
  const [newMeaning, setNewMeaning] = useState('');
  const [newExample, setNewExample] = useState('');
  const [newTip, setNewTip] = useState('');
  const [newSynonyms, setNewSynonyms] = useState('');

  // Inline Edit state for custom cards
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState<ArsenalCategory>('deyimler');
  const [editTitle, setEditTitle] = useState('');
  const [editMeaning, setEditMeaning] = useState('');
  const [editExample, setEditExample] = useState('');
  const [editTip, setEditTip] = useState('');
  const [editSynonyms, setEditSynonyms] = useState('');

  // AI 5-Card Generator state
  const [showAiGenerator, setShowAiGenerator] = useState(false);
  const [aiGenCategory, setAiGenCategory] = useState<ArsenalCategory>('deyimler');
  const [aiGenLoading, setAiGenLoading] = useState(false);
  const [aiGenError, setAiGenError] = useState<string | null>(null);
  const [aiGenPreview, setAiGenPreview] = useState<
    Array<{
      title: string;
      meaning: string;
      example: string;
      tip?: string;
      synonyms?: string;
    }>
  | null>(null);

  // Control Table filters & expanded row
  const [tableCategoryFilter, setTableCategoryFilter] = useState<'Tümü' | ArsenalCategory>('Tümü');
  const [tableStatusFilter, setTableStatusFilter] = useState<'Tümü' | ArsenalCardStatus>('Tümü');
  const [tableSearch, setTableSearch] = useState('');
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);

  // 3-Card Oral/Self Audit (Flashcard) Modal state
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditCards, setAuditCards] = useState<ArsenalCard[]>([]);
  const [auditUsingSampleNotice, setAuditUsingSampleNotice] = useState(false);
  const [auditIndex, setAuditIndex] = useState(0);
  const [auditRevealed, setAuditRevealed] = useState(false);
  const [auditSummary, setAuditSummary] = useState<{
    mastered: number;
    needsReview: number;
  } | null>(null);

  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const notify = (msg: string) => {
    setBannerMessage(msg);
    window.setTimeout(() => setBannerMessage(null), 4000);
  };

  // Daily 2-card selection
  const idiomPool = useMemo(
    () => data.arsenalCards.filter((c) => c.category === 'deyimler'),
    [data.arsenalCards]
  );
  const bonusPool = useMemo(
    () => data.arsenalCards.filter((c) => c.category === bonusCategory),
    [data.arsenalCards, bonusCategory]
  );

  const dailyIdiomCard = useMemo(() => {
    if (!idiomPool.length) return null;
    const baseIdx = dateHash(`${todayISO}-deyimler`) % idiomPool.length;
    return idiomPool[(baseIdx + idiomOffset) % idiomPool.length];
  }, [idiomPool, todayISO, idiomOffset]);

  const dailyBonusCard = useMemo(() => {
    if (!bonusPool.length) return null;
    const baseIdx = dateHash(`${todayISO}-${bonusCategory}`) % bonusPool.length;
    return bonusPool[(baseIdx + bonusOffset) % bonusPool.length];
  }, [bonusPool, todayISO, bonusCategory, bonusOffset]);

  // Summary counts for Control Table
  const counts = useMemo(() => {
    let fresh = 0;
    let learned = 0;
    let mastered = 0;
    let needsReview = 0;
    for (const c of data.arsenalCards) {
      if (c.status === 'Yeni') fresh++;
      else if (c.status === 'Öğrenildi') learned++;
      else if (c.status === 'Pekiştirildi') mastered++;
      else if (c.status === 'Tekrar Gerekli') needsReview++;
    }
    return {
      total: data.arsenalCards.length,
      fresh,
      learned,
      mastered,
      needsReview,
    };
  }, [data.arsenalCards]);

  // Filtered Control Table rows
  const filteredTableCards = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return data.arsenalCards.filter((c) => {
      if (tableCategoryFilter !== 'Tümü' && c.category !== tableCategoryFilter) return false;
      if (tableStatusFilter !== 'Tümü' && c.status !== tableStatusFilter) return false;
      if (q) {
        return (
          c.title.toLowerCase().includes(q) ||
          c.meaning.toLowerCase().includes(q) ||
          c.example.toLowerCase().includes(q) ||
          (c.synonyms || '').toLowerCase().includes(q) ||
          (c.tip || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.arsenalCards, tableCategoryFilter, tableStatusFilter, tableSearch]);

  // Status update helper (explicitly clears study/audit timestamps when reset to 'Yeni')
  const handleUpdateCardStatus = (cardId: string, nextStatus: ArsenalCardStatus) => {
    onUpdateData((prev) => ({
      ...prev,
      arsenalCards: prev.arsenalCards.map((c) => {
        if (c.id !== cardId) return c;
        if (nextStatus === 'Yeni') {
          return {
            ...c,
            status: 'Yeni',
            firstStudiedAt: undefined,
            lastAuditedAt: undefined,
          };
        }
        return {
          ...c,
          status: nextStatus,
          firstStudiedAt: c.firstStudiedAt || todayISO,
          lastAuditedAt:
            nextStatus === 'Pekiştirildi' || nextStatus === 'Tekrar Gerekli'
              ? todayISO
              : c.lastAuditedAt,
        };
      }),
    }));
  };

  // Toggle-off helper: clicking an already-active status resets the card back to neutral 'Yeni'
  const handleToggleCardStatus = (cardId: string, targetStatus: ArsenalCardStatus) => {
    onUpdateData((prev) => ({
      ...prev,
      arsenalCards: prev.arsenalCards.map((c) => {
        if (c.id !== cardId) return c;
        const isSameActive =
          c.status === targetStatus ||
          (targetStatus === 'Öğrenildi' && c.status === 'Pekiştirildi');
        if (isSameActive) {
          return {
            ...c,
            status: 'Yeni',
            firstStudiedAt: undefined,
            lastAuditedAt: undefined,
          };
        }
        return {
          ...c,
          status: targetStatus,
          firstStudiedAt: c.firstStudiedAt || todayISO,
          lastAuditedAt:
            targetStatus === 'Pekiştirildi' || targetStatus === 'Tekrar Gerekli'
              ? todayISO
              : c.lastAuditedAt,
        };
      }),
    }));
  };

  const handleStartEditCustomCard = (card: ArsenalCard) => {
    setEditingCardId(card.id);
    setEditCategory(card.category);
    setEditTitle(card.title);
    setEditMeaning(card.meaning);
    setEditExample(card.example);
    setEditTip(card.tip || '');
    setEditSynonyms(card.synonyms || '');
    setExpandedCardId(card.id);
  };

  const handleCancelEditCustomCard = () => {
    setEditingCardId(null);
  };

  const handleSaveEditCustomCard = (cardId: string) => {
    if (!editTitle.trim() || !editMeaning.trim()) return;
    onUpdateData((prev) => ({
      ...prev,
      arsenalCards: prev.arsenalCards.map((c) => {
        if (c.id !== cardId) return c;
        return {
          ...c,
          category: editCategory,
          title: editTitle.trim(),
          meaning: editMeaning.trim(),
          example: editExample.trim() || 'Örnek cümle eklenmedi.',
          tip: editTip.trim() || undefined,
          synonyms:
            (editCategory === 'ingilizce' || editCategory === 'almanca') &&
            editSynonyms.trim()
              ? editSynonyms.trim()
              : undefined,
        };
      }),
    }));
    setEditingCardId(null);
    notify(`"${editTitle.trim()}" kartı güncellendi.`);
  };

  const handleDeleteCustomCard = (cardId: string) => {
    onUpdateData((prev) => ({
      ...prev,
      arsenalCards: prev.arsenalCards.filter((c) => c.id !== cardId),
    }));
    if (expandedCardId === cardId) setExpandedCardId(null);
    if (editingCardId === cardId) setEditingCardId(null);
  };

  const handleAddManualCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newMeaning.trim()) return;

    const created: ArsenalCard = {
      id: `ars-custom-${Date.now()}`,
      category: newCategory,
      title: newTitle.trim(),
      meaning: newMeaning.trim(),
      example: newExample.trim() || 'Örnek cümle eklenmedi.',
      tip: newTip.trim() || undefined,
      synonyms:
        (newCategory === 'ingilizce' || newCategory === 'almanca') && newSynonyms.trim()
          ? newSynonyms.trim()
          : undefined,
      status: 'Yeni',
      correctAuditCount: 0,
      isCustom: true,
    };

    onUpdateData((prev) => ({
      ...prev,
      arsenalCards: [created, ...prev.arsenalCards],
    }));

    setNewTitle('');
    setNewMeaning('');
    setNewExample('');
    setNewTip('');
    setNewSynonyms('');
    setShowAddForm(false);
    notify(`"${created.title}" kartı LGS Cephaneliğine eklendi.`);
  };

  const handleGenerateAiCards = async () => {
    setAiGenLoading(true);
    setAiGenError(null);
    setAiGenPreview(null);
    try {
      const existingTitles = data.arsenalCards
        .filter((c) => c.category === aiGenCategory)
        .map((c) => c.title);
      const res = await aiService.generateArsenalCards(
        aiGenCategory,
        ARSENAL_CATEGORY_META[aiGenCategory].label,
        existingTitles
      );
      if (!res.cards || !res.cards.length) {
        throw new Error('YZ yeni kart üretemedi, lütfen tekrar deneyin.');
      }
      setAiGenPreview(res.cards);
    } catch (err) {
      setAiGenError(
        err instanceof Error ? err.message : 'Kartlar üretilirken bir hata oluştu.'
      );
    } finally {
      setAiGenLoading(false);
    }
  };

  const handleConfirmAiCards = () => {
    if (!aiGenPreview) return;
    const now = Date.now();
    const newCards: ArsenalCard[] = aiGenPreview.map((item, idx) => ({
      id: `ars-ai-${now}-${idx}`,
      category: aiGenCategory,
      title: item.title,
      meaning: item.meaning,
      example: item.example,
      tip: item.tip || undefined,
      synonyms:
        (aiGenCategory === 'ingilizce' || aiGenCategory === 'almanca') && item.synonyms
          ? item.synonyms
          : undefined,
      status: 'Yeni',
      correctAuditCount: 0,
      isCustom: true,
    }));

    onUpdateData((prev) => ({
      ...prev,
      arsenalCards: [...newCards, ...prev.arsenalCards],
    }));

    setAiGenPreview(null);
    setShowAiGenerator(false);
    notify(
      `${newCards.length} yeni ${ARSENAL_CATEGORY_META[aiGenCategory].shortLabel} kartı havuza eklendi.`
    );
  };

  // Start 3-Card Oral/Self Audit
  const handleStartAudit = () => {
    const needsReview = data.arsenalCards
      .filter((c) => c.status === 'Tekrar Gerekli')
      .sort((a, b) => (a.lastAuditedAt || '').localeCompare(b.lastAuditedAt || ''));

    const learnedOrMastered = data.arsenalCards
      .filter((c) => c.status === 'Öğrenildi' || c.status === 'Pekiştirildi')
      .sort((a, b) => (a.lastAuditedAt || '').localeCompare(b.lastAuditedAt || ''));

    const prioritized = [...needsReview, ...learnedOrMastered];

    let selected: ArsenalCard[] = [];
    let usedSamples = false;

    if (prioritized.length > 0) {
      selected = prioritized.slice(0, AUDIT_CARD_COUNT);
    } else {
      usedSamples = true;
      selected = data.arsenalCards.slice(0, AUDIT_CARD_COUNT);
    }

    setAuditCards(selected);
    setAuditUsingSampleNotice(usedSamples);
    setAuditIndex(0);
    setAuditRevealed(false);
    setAuditSummary(null);
    setAuditOpen(true);
  };

  const handleAuditDecision = (remembered: boolean) => {
    const currentCard = auditCards[auditIndex];
    if (!currentCard) return;

    onUpdateData((prev) => ({
      ...prev,
      arsenalCards: prev.arsenalCards.map((c) => {
        if (c.id !== currentCard.id) return c;
        if (remembered) {
          return {
            ...c,
            status: 'Pekiştirildi',
            firstStudiedAt: c.firstStudiedAt || todayISO,
            lastAuditedAt: todayISO,
            correctAuditCount: c.correctAuditCount + 1,
          };
        }
        return {
          ...c,
          status: 'Tekrar Gerekli',
          firstStudiedAt: c.firstStudiedAt || todayISO,
          lastAuditedAt: todayISO,
        };
      }),
    }));

    const nextMastered = (auditSummary?.mastered ?? 0) + (remembered ? 1 : 0);
    const nextReview = (auditSummary?.needsReview ?? 0) + (remembered ? 0 : 1);

    if (auditIndex + 1 >= auditCards.length) {
      setAuditSummary({ mastered: nextMastered, needsReview: nextReview });
    } else {
      setAuditSummary({ mastered: nextMastered, needsReview: nextReview });
      setAuditIndex((i) => i + 1);
      setAuditRevealed(false);
    }
  };

  // Determine available card pool for 5-Question Mini Quiz (client-side, zero API)
  const miniQuizEligible = useMemo(() => {
    const activeCatPool =
      tableCategoryFilter !== 'Tümü'
        ? data.arsenalCards.filter((c) => c.category === tableCategoryFilter)
        : [];
    if (activeCatPool.length >= 4) {
      return {
        canStart: true,
        pool: activeCatPool,
        scopeLabel: ARSENAL_CATEGORY_META[tableCategoryFilter as ArsenalCategory].label,
        reason: null as string | null,
      };
    }
    if (data.arsenalCards.length >= 4) {
      return {
        canStart: true,
        pool: data.arsenalCards,
        scopeLabel:
          tableCategoryFilter !== 'Tümü'
            ? 'Tüm Cephanelik (seçili kategoride 4’ten az kart var)'
            : 'Tüm Cephanelik',
        reason: null as string | null,
      };
    }
    return {
      canStart: false,
      pool: [] as ArsenalCard[],
      scopeLabel: '',
      reason: 'Mini Quiz için en az 4 kart gerekli',
    };
  }, [data.arsenalCards, tableCategoryFilter]);

  const handleStartMiniQuiz = () => {
    if (!miniQuizEligible.canStart) return;
    const pickedCards = shuffleArray(miniQuizEligible.pool).slice(
      0,
      Math.min(MINI_QUIZ_COUNT, miniQuizEligible.pool.length)
    );

    const questions: MiniQuizQuestion[] = pickedCards.map((card) => {
      const normalizedCorrect = card.meaning.trim().toLowerCase();
      const sameCatDistractors = shuffleArray(
        data.arsenalCards.filter(
          (c) =>
            c.id !== card.id &&
            c.category === card.category &&
            c.meaning.trim().toLowerCase() !== normalizedCorrect
        )
      );
      const otherCatDistractors = shuffleArray(
        data.arsenalCards.filter(
          (c) =>
            c.id !== card.id &&
            c.category !== card.category &&
            c.meaning.trim().toLowerCase() !== normalizedCorrect
        )
      );

      const chosenDistractors: string[] = [];
      const seen = new Set<string>([normalizedCorrect]);
      for (const candidate of [...sameCatDistractors, ...otherCatDistractors]) {
        if (chosenDistractors.length >= 3) break;
        const norm = candidate.meaning.trim().toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);
        chosenDistractors.push(candidate.meaning);
      }

      const options = shuffleArray([
        { text: card.meaning, isCorrect: true },
        ...chosenDistractors.map((text) => ({ text, isCorrect: false })),
      ]);
      return { card, options };
    });

    setQuizScopeLabel(miniQuizEligible.scopeLabel);
    setQuizQuestions(questions);
    setQuizIndex(0);
    setQuizSelectedIdx(null);
    setQuizAnswers([]);
    setQuizFinished(false);
    setQuizElapsedSec(0);
    setQuizOpen(true);
  };

  const handleSelectQuizOption = (optionIdx: number) => {
    if (quizSelectedIdx !== null) return;
    const q = quizQuestions[quizIndex];
    if (!q) return;
    const isCorrect = Boolean(q.options[optionIdx]?.isCorrect);
    setQuizSelectedIdx(optionIdx);
    setQuizAnswers((prev) => [...prev, { card: q.card, isCorrect }]);
    if (isCorrect && soundEnabled) {
      playSuccessDing(false);
    }
  };

  const handleNextQuizQuestion = () => {
    if (quizIndex + 1 >= quizQuestions.length) {
      setQuizFinished(true);
      const correctCount = quizAnswers.filter((a) => a.isCorrect).length;
      onNotifyImmediate?.({
        type: 'mini_quiz_completed',
        correctCount,
        totalQuestions: quizQuestions.length,
      });
      if (correctCount >= 4 && onCelebrate) {
        onCelebrate(
          `Harika! ${correctCount} / ${quizQuestions.length} doğru yaptın!`,
          'LGS Cephaneliği Mini Quiz başarıyla tamamlandı.'
        );
      }
      return;
    }
    setQuizIndex((i) => i + 1);
    setQuizSelectedIdx(null);
  };

  const renderExpandedDetails = (card: ArsenalCard) => {
    const isEditing = editingCardId === card.id;

    if (isEditing && card.isCustom) {
      return (
        <div className="space-y-3 text-sm sm:text-base">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-primary">Özel Kartı Düzenle</span>
            <button
              type="button"
              onClick={handleCancelEditCustomCard}
              className="p-1 text-muted hover:text-primary"
              aria-label="Düzenlemeyi kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-secondary mb-1">Kategori</label>
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value as ArsenalCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-subtle bg-surface text-primary"
              >
                {ARSENAL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {ARSENAL_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-secondary mb-1">Başlık</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-subtle bg-surface text-primary"
              />
            </div>
          </div>

          {(editCategory === 'ingilizce' || editCategory === 'almanca') && (
            <div>
              <label className="block text-xs font-medium text-secondary mb-1">
                {editCategory === 'almanca'
                  ? 'Artikel / Eş Anlamlı / Not (Opsiyonel)'
                  : 'LGS Eş Anlamlıları (Synonyms)'}
              </label>
              <input
                type="text"
                value={editSynonyms}
                onChange={(e) => setEditSynonyms(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-subtle bg-surface text-primary"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-secondary mb-1">
              Anlam / Kural / Kıyaslama
            </label>
            <textarea
              rows={2}
              value={editMeaning}
              onChange={(e) => setEditMeaning(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-subtle bg-surface text-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-secondary mb-1">Örnek</label>
              <input
                type="text"
                value={editExample}
                onChange={(e) => setEditExample(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-subtle bg-surface text-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-secondary mb-1">
                İpucu (Opsiyonel)
              </label>
              <input
                type="text"
                value={editTip}
                onChange={(e) => setEditTip(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-subtle bg-surface text-primary"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleCancelEditCustomCard}
              className="px-3.5 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
            >
              İptal
            </button>
            <button
              type="button"
              onClick={() => handleSaveEditCustomCard(card.id)}
              disabled={!editTitle.trim() || !editMeaning.trim()}
              className="px-4 py-2 min-h-[40px] text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-50"
            >
              Değişiklikleri Kaydet
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-2 text-sm sm:text-base">
        {card.synonyms && (
          <div className="font-mono text-sm text-accent">
            {card.category === 'almanca' ? 'Not / Eş Değer: ' : 'LGS Eş Anlamlıları: '}
            {card.synonyms}
          </div>
        )}
        <div className="text-primary leading-relaxed">
          <strong>Anlam / Kural: </strong>
          {card.meaning}
        </div>
        <div className="text-secondary leading-relaxed">
          <strong>Örnek: </strong>
          {card.example}
        </div>
        {card.tip && (
          <div className="text-muted leading-relaxed">
            <strong>İpucu: </strong>
            {card.tip}
          </div>
        )}
        {card.isCustom && (
          <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => handleStartEditCustomCard(card)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-sm font-medium rounded-lg border border-subtle bg-surface text-secondary hover:text-primary hover:bg-surface-hover"
            >
              <Edit3 className="w-4 h-4" />
              Özel Kartı Düzenle
            </button>
            {isCoach && (
              <button
                type="button"
                onClick={() => handleDeleteCustomCard(card.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-sm text-muted hover:text-primary rounded-lg hover:bg-surface-hover"
              >
                <Trash2 className="w-4 h-4" />
                Özel Kartı Sil
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderFlipCard = (
    card: ArsenalCard,
    flipKey: string,
    options?: {
      kicker?: string;
      onNextCard?: () => void;
      compact?: boolean;
    }
  ) => {
    const isFlipped = Boolean(flippedMap[flipKey]);
    const localMark = localPractice[card.id];
    const subjId = getSubjectIdentity(getCategorySubjectKey(card.category));
    const SubjIcon = subjId.icon;
    const compact = Boolean(options?.compact);

    return (
      <div className="flex flex-col h-full min-w-0 gap-2.5">
        <div
          className="[perspective:1200px] w-full flex-1 flex"
          style={{ minHeight: compact ? '210px' : '248px' }}
        >
          <div
            className={`relative grid w-full min-h-full transition-transform duration-500 ease-out [transform-style:preserve-3d] motion-reduce:transition-opacity ${
              isFlipped ? '[transform:rotateY(180deg)] motion-reduce:[transform:none]' : ''
            }`}
          >
            {/* FRONT FACE — Term/Idiom + Category Badge + Tap Hint ONLY */}
            <div
              role="button"
              tabIndex={0}
              aria-expanded={isFlipped}
              aria-label={`${card.title} — Cevabı görmek için dokun`}
              onClick={() => toggleCardFlip(flipKey)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggleCardFlip(flipKey);
                }
              }}
              className={`col-start-1 row-start-1 bg-surface border border-subtle rounded-xl ${
                compact ? 'p-4' : 'p-5 sm:p-6'
              } flex flex-col justify-between gap-4 cursor-pointer select-none hover:border-accent/60 transition-colors [backface-visibility:hidden] ${
                isFlipped ? 'pointer-events-none motion-reduce:hidden' : ''
              }`}
              style={{ borderLeftWidth: '4px', borderLeftColor: subjId.stripe }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border"
                  style={{
                    backgroundColor: subjId.bg,
                    color: subjId.text,
                    borderColor: subjId.border,
                  }}
                >
                  <SubjIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {options?.kicker
                      ? `${options.kicker} · ${ARSENAL_CATEGORY_META[card.category].shortLabel}`
                      : ARSENAL_CATEGORY_META[card.category].shortLabel}
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  {localMark && (
                    <span
                      className="px-2 py-0.5 rounded-md text-[11px] font-semibold"
                      style={
                        localMark === 'known'
                          ? { backgroundColor: 'var(--success-soft)', color: 'var(--success)' }
                          : { backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }
                      }
                    >
                      {localMark === 'known' ? 'Biliyorum' : 'Tekrar Bak'}
                    </span>
                  )}
                  <span
                    className="px-2 py-0.5 rounded-md text-xs font-semibold"
                    style={statusStyle(card.status)}
                  >
                    {card.status}
                  </span>
                </div>
              </div>

              <div className="my-auto py-4 text-center space-y-2">
                <h3
                  className={`${
                    compact ? 'text-lg sm:text-xl' : 'text-2xl sm:text-3xl'
                  } font-bold text-primary leading-snug break-words`}
                >
                  {card.title}
                </h3>
                {card.synonyms && (
                  <div className="text-xs font-mono text-muted">
                    {card.category === 'almanca' ? 'Almanca Kalıp' : 'Eş anlamlı ipucu arka yüzde'}
                  </div>
                )}
              </div>

              <div className="mt-auto pt-2.5 border-t border-subtle flex items-center justify-center gap-1.5 text-xs sm:text-sm font-medium text-accent">
                <RotateCw className="w-3.5 h-3.5 shrink-0" />
                <span>Cevabı görmek için dokun</span>
              </div>
            </div>

            {/* BACK FACE — Meaning + Example + Tip + Local Practice Buttons */}
            <div
              className={`col-start-1 row-start-1 bg-surface border border-accent/50 rounded-xl ${
                compact ? 'p-4' : 'p-5 sm:p-6'
              } flex flex-col justify-between gap-3.5 [backface-visibility:hidden] [transform:rotateY(180deg)] motion-reduce:[transform:none] ${
                !isFlipped ? 'pointer-events-none motion-reduce:hidden' : ''
              }`}
              style={{ borderLeftWidth: '4px', borderLeftColor: subjId.stripe }}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm sm:text-base font-bold text-primary leading-snug break-words">
                    {card.title}
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleCardFlip(flipKey)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[34px] rounded-lg border border-subtle bg-canvas text-xs font-medium text-secondary hover:text-primary shrink-0"
                  >
                    <RotateCw className="w-3 h-3" />
                    Ön Yüz
                  </button>
                </div>

                {card.synonyms && (
                  <div className="text-xs sm:text-sm text-accent font-mono">
                    {card.category === 'almanca' ? 'Not: ' : 'Eş anlamlılar: '}
                    {card.synonyms}
                  </div>
                )}

                <p className="text-sm sm:text-base text-primary leading-relaxed font-medium">
                  {card.meaning}
                </p>

                <div className="pt-2 border-t border-subtle space-y-1.5 text-xs sm:text-sm leading-relaxed">
                  <div className="text-secondary">
                    <strong className="text-primary">Örnek: </strong>
                    {card.example}
                  </div>
                  {card.tip && (
                    <div className="text-muted">
                      <strong className="text-secondary">İpucu: </strong>
                      {card.tip}
                    </div>
                  )}
                </div>
              </div>

              {/* Lightweight localStorage practice buttons + optional Firestore status for daily cards */}
              <div className="mt-auto pt-2.5 border-t border-subtle flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={localMark === 'known'}
                    title={
                      localMark === 'known'
                        ? 'Seçimi kaldırmak için tekrar dokun'
                        : 'Hızlı pratik: Biliyorum olarak işaretle'
                    }
                    onClick={() => handleSetLocalPractice(card.id, 'known')}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                      localMark === 'known'
                        ? 'border-transparent ring-1 ring-current/25'
                        : 'border-subtle bg-canvas text-primary hover:bg-surface-hover'
                    }`}
                    style={
                      localMark === 'known'
                        ? { backgroundColor: 'var(--success-soft)', color: 'var(--success)' }
                        : undefined
                    }
                  >
                    <Check className="w-3.5 h-3.5" />
                    Biliyorum
                  </button>
                  <button
                    type="button"
                    aria-pressed={localMark === 'review'}
                    title={
                      localMark === 'review'
                        ? 'Seçimi kaldırmak için tekrar dokun'
                        : 'Hızlı pratik: Tekrar Bak olarak işaretle'
                    }
                    onClick={() => handleSetLocalPractice(card.id, 'review')}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                      localMark === 'review'
                        ? 'border-transparent ring-1 ring-current/25'
                        : 'border-subtle bg-canvas text-secondary hover:bg-surface-hover'
                    }`}
                    style={
                      localMark === 'review'
                        ? { backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }
                        : undefined
                    }
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Tekrar Bak
                  </button>
                </div>

                {options?.onNextCard && (
                  <button
                    type="button"
                    onClick={() => {
                      setFlippedMap((prev) => ({ ...prev, [flipKey]: false }));
                      options.onNextCard?.();
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1.5 min-h-[38px] text-xs sm:text-sm font-medium text-accent hover:underline whitespace-nowrap"
                  >
                    Sıradaki Kart
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Toggleable Firestore status quick-save strip under flip cards (Daily & Deck) */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(() => {
              const isMastered = card.status === 'Pekiştirildi';
              const isLearnedOrMastered =
                card.status === 'Öğrenildi' || isMastered;
              const isNeedsReview = card.status === 'Tekrar Gerekli';
              return (
                <>
                  <button
                    type="button"
                    aria-pressed={isLearnedOrMastered}
                    title={
                      isLearnedOrMastered
                        ? 'Seçimi kaldırmak için tekrar dokun'
                        : 'Kalıcı olarak Öğrenildi işaretle'
                    }
                    onClick={() =>
                      handleToggleCardStatus(
                        card.id,
                        isMastered ? 'Pekiştirildi' : 'Öğrenildi'
                      )
                    }
                    className={`inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] text-xs font-semibold rounded-lg border transition-colors ${
                      isMastered
                        ? 'border-transparent ring-1 ring-current/30'
                        : isLearnedOrMastered
                          ? 'bg-accent text-accent-fg border-accent'
                          : 'border-subtle bg-surface text-secondary hover:text-primary'
                    }`}
                    style={
                      isMastered
                        ? { backgroundColor: 'var(--success-soft)', color: 'var(--success)' }
                        : undefined
                    }
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {isMastered
                        ? options?.onNextCard
                          ? 'Kalıcı: Pekiştirildi'
                          : 'Pekiştirildi'
                        : options?.onNextCard
                          ? 'Kalıcı: Öğrendim'
                          : 'Öğrendim'}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={isNeedsReview}
                    title={
                      isNeedsReview
                        ? 'Seçimi kaldırmak için tekrar dokun'
                        : 'Tekrar Gerekli olarak işaretle'
                    }
                    onClick={() => handleToggleCardStatus(card.id, 'Tekrar Gerekli')}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] text-xs font-semibold rounded-lg border transition-colors ${
                      isNeedsReview
                        ? 'border-transparent ring-1 ring-current/30'
                        : 'border-subtle bg-surface text-secondary hover:text-primary'
                    }`}
                    style={
                      isNeedsReview
                        ? { backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }
                        : undefined
                    }
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Tekrar Gerekli</span>
                  </button>
                </>
              );
            })()}
          </div>
          {options?.onNextCard && (
            <button
              type="button"
              onClick={() => {
                setFlippedMap((prev) => ({ ...prev, [flipKey]: false }));
                options.onNextCard?.();
              }}
              className="inline-flex items-center gap-1 px-2 py-1.5 min-h-[38px] text-xs sm:text-sm font-medium text-accent hover:underline whitespace-nowrap"
            >
              Sıradaki Kartı Getir
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderDailyCard = (
    card: ArsenalCard | null,
    kicker: string,
    onNextCard: () => void,
    dailyKey: string
  ) => {
    if (!card) return null;
    if (viewMode === 'cards') {
      return renderFlipCard(card, `daily-${dailyKey}-${card.id}`, {
        kicker,
        onNextCard,
      });
    }
    const subjId = getSubjectIdentity(getCategorySubjectKey(card.category));
    const SubjIcon = subjId.icon;
    return (
      <article
        className="h-full min-w-0 bg-surface border border-subtle rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5"
        style={{ borderLeftWidth: '4px', borderLeftColor: subjId.stripe }}
      >
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border"
              style={{
                backgroundColor: subjId.bg,
                color: subjId.text,
                borderColor: subjId.border,
              }}
            >
              <SubjIcon className="w-3.5 h-3.5 shrink-0" />
              <span>
                {kicker} · {ARSENAL_CATEGORY_META[card.category].shortLabel}
              </span>
            </span>
            <span
              className="px-2.5 py-0.5 rounded-md text-sm font-semibold"
              style={statusStyle(card.status)}
            >
              {card.status}
            </span>
          </div>

          <h2 className="text-2xl font-bold text-primary leading-snug">{card.title}</h2>

          {card.synonyms && (
            <div className="text-sm text-accent font-mono">
              {card.category === 'almanca' ? 'Not: ' : 'Eş anlamlılar: '}
              {card.synonyms}
            </div>
          )}

          <p className="text-base text-primary leading-relaxed">{card.meaning}</p>

          <div className="pt-3 border-t border-subtle space-y-2 text-sm leading-relaxed">
            <div className="text-secondary">
              <strong className="text-primary">Örnek: </strong>
              {card.example}
            </div>
            {card.tip && (
              <div className="text-muted">
                <strong className="text-secondary">İpucu: </strong>
                {card.tip}
              </div>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-subtle flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const isMastered = card.status === 'Pekiştirildi';
              const isLearnedOrMastered = card.status === 'Öğrenildi' || isMastered;
              const isNeedsReview = card.status === 'Tekrar Gerekli';
              return (
                <>
                  <button
                    type="button"
                    aria-pressed={isLearnedOrMastered}
                    title={
                      isLearnedOrMastered
                        ? 'Seçimi kaldırmak için tekrar dokun'
                        : 'Öğrenildi olarak işaretle'
                    }
                    onClick={() =>
                      handleToggleCardStatus(
                        card.id,
                        isMastered ? 'Pekiştirildi' : 'Öğrenildi'
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] text-sm font-semibold rounded-lg border transition-colors ${
                      isMastered
                        ? 'border-transparent ring-1 ring-current/30'
                        : isLearnedOrMastered
                          ? 'bg-accent text-accent-fg border-accent'
                          : 'border-subtle bg-canvas text-primary hover:bg-surface-hover'
                    }`}
                    style={
                      isMastered
                        ? { backgroundColor: 'var(--success-soft)', color: 'var(--success)' }
                        : undefined
                    }
                  >
                    <Check className="w-4 h-4" />
                    <span>{isMastered ? 'Pekiştirildi' : 'Öğrendim'}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={isNeedsReview}
                    title={
                      isNeedsReview
                        ? 'Seçimi kaldırmak için tekrar dokun'
                        : 'Tekrar Gerekli olarak işaretle'
                    }
                    onClick={() => handleToggleCardStatus(card.id, 'Tekrar Gerekli')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] text-sm font-semibold rounded-lg border transition-colors ${
                      isNeedsReview
                        ? 'border-transparent ring-1 ring-current/30'
                        : 'border-subtle bg-canvas text-secondary hover:bg-surface-hover'
                    }`}
                    style={
                      isNeedsReview
                        ? { backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }
                        : undefined
                    }
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Tekrar Gerekli</span>
                  </button>
                </>
              );
            })()}
          </div>

          <button
            type="button"
            onClick={onNextCard}
            className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[44px] text-sm font-medium text-accent hover:underline whitespace-nowrap"
          >
            Sıradaki Kartı Getir
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </article>
    );
  };

  const statusCountMap: Record<'Tümü' | ArsenalCardStatus, number> = {
    Tümü: counts.total,
    Yeni: counts.fresh,
    'Tekrar Gerekli': counts.needsReview,
    Öğrenildi: counts.learned,
    Pekiştirildi: counts.mastered,
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Header (full-width stacked) & Full-width Wrapping Toolbar */}
      <div className="space-y-4 min-w-0">
        <div className="min-w-0">
          <p className="text-sm text-muted">
            Günlük 2 Kart Mikro Öğrenme · MEB LGS Deyim, TDK, İngilizce, Almanca &amp; Hız-Tuzak Havuzu
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
            LGS Cephaneliği
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* View Mode Segmented Switch: Kart Modu (Çevirmeli) vs Liste Modu (Açık) */}
          <div
            className="inline-flex flex-wrap items-center max-w-full p-0.5 rounded-lg bg-surface-muted border border-subtle"
            role="tablist"
            aria-label="Cephanelik görünüm modu"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'cards'}
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'cards'
                  ? 'bg-surface text-primary shadow-xs'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" />
              <span>Kart Modu (Çevirmeli)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-surface text-primary shadow-xs'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <List className="w-4 h-4 shrink-0" />
              <span>Liste Modu (Açık)</span>
            </button>
          </div>

          <button
            type="button"
            disabled={!miniQuizEligible.canStart}
            onClick={handleStartMiniQuiz}
            title={
              miniQuizEligible.canStart
                ? `Anında 5 soruluk mini quiz başlat (${miniQuizEligible.scopeLabel})`
                : miniQuizEligible.reason || undefined
            }
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <HelpCircle className="w-4 h-4 shrink-0" />
            <span>5 Soruluk Mini Quiz</span>
          </button>

          <button
            type="button"
            onClick={handleStartAudit}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[42px] text-sm font-medium rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
          >
            <Eye className="w-4 h-4 text-accent shrink-0" />
            <span>Hızlı Yoklama (3 Kart)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAddForm((v) => !v);
              setShowAiGenerator(false);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[42px] text-sm font-medium rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Yeni Kart Ekle</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAiGenerator((v) => !v);
              setShowAddForm(false);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[42px] text-sm font-medium rounded-lg border border-accent bg-accent-soft text-accent hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>YZ ile 5 Yeni Kart Üret</span>
          </button>
        </div>
      </div>

      {!miniQuizEligible.canStart && miniQuizEligible.reason && (
        <div className="text-xs text-muted px-1">
          5 Soruluk Mini Quiz şu an pasif: {miniQuizEligible.reason}.
        </div>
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

      {/* Manual New Card Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddManualCard}
          className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-primary">Yeni Cephanelik Kartı Ekle</h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-muted hover:text-primary"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">Kategori</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as ArsenalCategory)}
                className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              >
                {ARSENAL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {ARSENAL_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Başlık (Deyim / Kural / Kalıp / Kavram)
              </label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={
                  newCategory === 'almanca'
                    ? 'Örn: der Stundenplan / Ich möchte...'
                    : 'Örn: Kılı kırk yarmak veya pek çok / birçok'
                }
                className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
          </div>

          {(newCategory === 'ingilizce' || newCategory === 'almanca') && (
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">
                {newCategory === 'almanca'
                  ? 'Artikel / Çoğul / İlişkili Kalıp (Opsiyonel)'
                  : 'LGS Eş Anlamlıları (Synonyms)'}
              </label>
              <input
                type="text"
                value={newSynonyms}
                onChange={(e) => setNewSynonyms(e.target.value)}
                placeholder={
                  newCategory === 'almanca'
                    ? 'Örn: Plural: die Stundenpläne'
                    : 'Örn: rely on = trust = depend on'
                }
                className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-secondary mb-1.5">
              Net Anlam / Kural / Kıyaslama
            </label>
            <textarea
              rows={2}
              required
              value={newMeaning}
              onChange={(e) => setNewMeaning(e.target.value)}
              placeholder="Anlamını veya doğru-yanlış kıyaslamasını kısaca yazın..."
              className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Örnek Cümle / Soru Tuzağı
              </label>
              <input
                type="text"
                value={newExample}
                onChange={(e) => setNewExample(e.target.value)}
                placeholder="Örnek kullanım veya kısa uygulama..."
                className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Kısa İpucu / Dikkat Noktası (Opsiyonel)
              </label>
              <input
                type="text"
                value={newTip}
                onChange={(e) => setNewTip(e.target.value)}
                placeholder="Sık karıştırılan nokta..."
                className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 min-h-[44px] text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 min-h-[44px] text-sm font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
            >
              Kartı Kaydet
            </button>
          </div>
        </form>
      )}

      {/* AI 5-Card Generator Panel */}
      {showAiGenerator && (
        <section className="bg-surface border border-accent rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-primary">
                YZ ile 5 Yeni MEB LGS Kartı Üret
              </h2>
              <p className="text-sm text-secondary mt-0.5">
                Seçtiğin kategoride mevcut kartlarla çakışmayan 5 yeni kart üretilir, onayından sonra havuza eklenir.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAiGenerator(false)}
              className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-muted hover:text-primary"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <select
              value={aiGenCategory}
              onChange={(e) => setAiGenCategory(e.target.value as ArsenalCategory)}
              className="flex-1 px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
            >
              {ARSENAL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {ARSENAL_CATEGORY_META[cat].label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={aiGenLoading}
              onClick={handleGenerateAiCards}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              {aiGenLoading ? '5 Kart Üretiliyor...' : '5 Yeni Kart Üret'}
            </button>
          </div>

          {aiGenError && (
            <div
              className="px-3.5 py-2.5 rounded-lg text-sm flex items-start gap-2"
              style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{aiGenError}</span>
            </div>
          )}

          {aiGenPreview && (
            <div className="pt-4 border-t border-subtle space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-base font-bold text-primary">
                  Üretilen 5 Kart Önizlemesi ({ARSENAL_CATEGORY_META[aiGenCategory].shortLabel})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAiGenPreview(null)}
                    className="px-3.5 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmAiCards}
                    className="px-4 py-2 min-h-[40px] text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
                  >
                    Onayla ve Havuza Ekle
                  </button>
                </div>
              </div>
              <div className="divide-y divide-[var(--border-subtle)] border border-subtle rounded-lg bg-canvas px-4">
                {aiGenPreview.map((card, idx) => (
                  <div key={idx} className="py-3 space-y-1 text-sm">
                    <div className="text-base font-semibold text-primary">{card.title}</div>
                    {card.synonyms && (
                      <div className="text-accent font-mono">Eş anlamlı: {card.synonyms}</div>
                    )}
                    <div className="text-secondary">{card.meaning}</div>
                    <div className="text-muted">Örnek: {card.example}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Section B: Günün Cephaneliği (Daily 2-Card Rhythm) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-primary">Günün Cephaneliği</h2>
            <p className="text-sm text-muted">
              {formatTurkishDate(todayISO)} ({todayDayKey}) · Her gün 1 Deyim/Atasözü + 1 Günlük Bonus Kartı
            </p>
          </div>
          <span className="text-sm text-muted">
            Bugünün bonus kategorisi:{' '}
            <strong className="text-primary">
              {ARSENAL_CATEGORY_META[bonusCategory].label}
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {renderDailyCard(
            dailyIdiomCard,
            'Ana Kart · Günün Deyimi',
            () => setIdiomOffset((o) => o + 1),
            'idiom'
          )}
          {renderDailyCard(
            dailyBonusCard,
            `Günün Bonus Kartı (${todayDayKey})`,
            () => setBonusOffset((o) => o + 1),
            'bonus'
          )}
        </div>
      </section>

      {/* Section C: Control Table (Historical Tracking) */}
      <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-5">
        {/* Top Summary Counters (clickable quick filters) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 pb-5 border-b border-subtle">
          <button
            type="button"
            onClick={() => setTableStatusFilter('Tümü')}
            className="text-left p-2 -m-2 rounded-lg hover:bg-surface-hover/50 transition-colors"
          >
            <div className="text-sm text-muted">Toplam Kart</div>
            <div className="text-3xl font-bold font-mono tabular-nums text-primary mt-1">
              {counts.total}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setTableStatusFilter('Öğrenildi')}
            className="text-left p-2 -m-2 rounded-lg hover:bg-surface-hover/50 transition-colors"
          >
            <div className="text-sm text-muted">Öğrenildi</div>
            <div
              className="text-3xl font-bold font-mono tabular-nums mt-1"
              style={{ color: 'var(--info)' }}
            >
              {counts.learned}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setTableStatusFilter('Pekiştirildi')}
            className="text-left p-2 -m-2 rounded-lg hover:bg-surface-hover/50 transition-colors"
          >
            <div className="text-sm text-muted">Pekiştirildi (Yoklamadan Geçti)</div>
            <div
              className="text-3xl font-bold font-mono tabular-nums mt-1"
              style={{ color: 'var(--success)' }}
            >
              {counts.mastered}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setTableStatusFilter('Tekrar Gerekli')}
            className="text-left p-2 -m-2 rounded-lg hover:bg-surface-hover/50 transition-colors"
          >
            <div className="text-sm text-muted">Tekrar Gerekli</div>
            <div
              className="text-3xl font-bold font-mono tabular-nums mt-1"
              style={{ color: 'var(--warning)' }}
            >
              {counts.needsReview}
            </div>
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-primary">Kontrol Tablosu</h2>
            <p className="text-sm text-muted mt-0.5 font-mono tabular-nums">
              {filteredTableCards.length} kart listeleniyor
            </p>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 min-w-0">
            <div className="relative">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Kart, anlam veya örnek ara..."
                className="w-full sm:w-56 pl-9 pr-3 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted"
              />
            </div>

            <select
              aria-label="Kategori filtresi"
              value={tableCategoryFilter}
              onChange={(e) =>
                setTableCategoryFilter(e.target.value as 'Tümü' | ArsenalCategory)
              }
              className="px-3 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary"
            >
              <option value="Tümü">Tüm Kategoriler</option>
              {ARSENAL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {ARSENAL_CATEGORY_META[cat].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status Segmented Filter (with Tekrar Gerekli prominently highlighted) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(['Tümü', ...ALL_STATUSES] as const).map((st) => {
            const active = tableStatusFilter === st;
            const isNeedsReview = st === 'Tekrar Gerekli';
            return (
              <button
                key={st}
                type="button"
                onClick={() => setTableStatusFilter(st)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-sm font-medium rounded-lg border transition-colors ${
                  active
                    ? 'bg-accent text-accent-fg border-accent'
                    : isNeedsReview && counts.needsReview > 0
                    ? 'bg-canvas text-primary border-subtle hover:bg-surface-hover'
                    : 'bg-canvas text-secondary border-subtle hover:bg-surface-hover'
                }`}
                style={
                  !active && isNeedsReview && counts.needsReview > 0
                    ? { borderColor: 'var(--warning)', color: 'var(--warning)' }
                    : undefined
                }
              >
                <span>{st}</span>
                <span className="font-mono text-xs opacity-80">({statusCountMap[st]})</span>
              </button>
            );
          })}
        </div>

        {/* Kart Modu (Çevirmeli) Deck Grid vs Liste Modu (Açık) Control Table */}
        {viewMode === 'cards' ? (
          filteredTableCards.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <Search className="w-7 h-7 mx-auto text-muted" />
              <div className="text-base font-semibold text-primary">
                Seçili filtreye uygun kart bulunamadı
              </div>
              <p className="text-sm text-secondary max-w-md mx-auto">
                Filtreleri sıfırlayarak tüm cephanelik kartlarını çevirmeli kart destesi olarak çalışabilirsin.
              </p>
              <button
                type="button"
                onClick={() => {
                  setTableCategoryFilter('Tümü');
                  setTableStatusFilter('Tümü');
                  setTableSearch('');
                }}
                className="mt-1 px-4 py-2 min-h-[40px] rounded-lg bg-accent-soft text-accent text-sm font-semibold hover:opacity-90"
              >
                Filtreleri Temizle
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>
                  Kartlara dokunarak cevabı çevir · &ldquo;Biliyorum / Tekrar Bak&rdquo; yalnızca bu tarayıcıda hızlı pratik için saklanır.
                </span>
                {Object.keys(flippedMap).some((k) => k.startsWith('deck-') && flippedMap[k]) && (
                  <button
                    type="button"
                    onClick={() => setFlippedMap({})}
                    className="text-accent font-semibold hover:underline"
                  >
                    Tüm Kartları Ön Yüze Çevir
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredTableCards.map((card) => (
                  <React.Fragment key={card.id}>
                    {renderFlipCard(card, `deck-${card.id}`, { compact: true })}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )
        ) : (
          <>
            {/* Mobile Stacked Cards (< 768px) */}
            <div className="md:hidden space-y-3">
              {filteredTableCards.length === 0 ? (
                <div className="py-10 text-center text-base text-muted">
                  Seçili filtreye uygun kart bulunamadı.
                </div>
              ) : (
                filteredTableCards.map((card) => {
                  const isExpanded = expandedCardId === card.id;
                  return (
                    <div
                      key={card.id}
                      className="p-4 rounded-xl border border-subtle bg-canvas space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-base font-bold text-primary break-words">
                            {card.title}
                          </div>
                          <div className="text-xs text-muted mt-0.5">
                            {ARSENAL_CATEGORY_META[card.category].shortLabel}
                            {card.isCustom ? ' · Özel Kart' : ''} · Doğru yoklama:{' '}
                            <span className="font-mono font-semibold text-secondary">
                              {card.correctAuditCount}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {card.status === 'Yeni' && (
                            <span
                              className="px-2 py-1 rounded-md text-xs font-semibold"
                              style={statusStyle('Yeni')}
                            >
                              Yeni
                            </span>
                          )}
                          <button
                            type="button"
                            aria-pressed={
                              card.status === 'Öğrenildi' || card.status === 'Pekiştirildi'
                            }
                            title={
                              card.status === 'Öğrenildi' || card.status === 'Pekiştirildi'
                                ? 'Seçimi kaldırmak için tekrar dokun'
                                : 'Öğrenildi olarak işaretle'
                            }
                            onClick={() =>
                              handleToggleCardStatus(
                                card.id,
                                card.status === 'Pekiştirildi' ? 'Pekiştirildi' : 'Öğrenildi'
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[40px] rounded-lg text-xs font-semibold border transition-colors ${
                              card.status === 'Pekiştirildi'
                                ? 'border-transparent ring-1 ring-current/30'
                                : card.status === 'Öğrenildi'
                                  ? 'bg-accent text-accent-fg border-accent'
                                  : 'border-subtle bg-surface text-secondary hover:text-primary'
                            }`}
                            style={
                              card.status === 'Pekiştirildi'
                                ? {
                                    backgroundColor: 'var(--success-soft)',
                                    color: 'var(--success)',
                                  }
                                : undefined
                            }
                          >
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {card.status === 'Pekiştirildi' ? 'Pekiştirildi' : 'Öğrendim'}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-pressed={card.status === 'Tekrar Gerekli'}
                            title={
                              card.status === 'Tekrar Gerekli'
                                ? 'Seçimi kaldırmak için tekrar dokun'
                                : 'Tekrar Gerekli olarak işaretle'
                            }
                            onClick={() =>
                              handleToggleCardStatus(card.id, 'Tekrar Gerekli')
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[40px] rounded-lg text-xs font-semibold border transition-colors ${
                              card.status === 'Tekrar Gerekli'
                                ? 'border-transparent ring-1 ring-current/30'
                                : 'border-subtle bg-surface text-secondary hover:text-primary'
                            }`}
                            style={
                              card.status === 'Tekrar Gerekli'
                                ? {
                                    backgroundColor: 'var(--warning-soft)',
                                    color: 'var(--warning)',
                                  }
                                : undefined
                            }
                          >
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                            <span>Tekrar Gerekli</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (isExpanded && editingCardId === card.id) {
                              setEditingCardId(null);
                            }
                            setExpandedCardId(isExpanded ? null : card.id);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-subtle bg-surface text-secondary hover:text-primary"
                        >
                          {isExpanded ? 'Gizle' : 'Detay Gör'}
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="pt-3 border-t border-subtle">
                          {renderExpandedDetails(card)}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Control Table (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-base">
                <thead>
                  <tr className="border-b border-subtle text-sm text-muted">
                    <th className="py-2.5 pr-3 font-medium">Başlık</th>
                    <th className="py-2.5 px-3 font-medium">Kategori</th>
                    <th className="py-2.5 px-3 font-medium">Durum</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">İlk Çalışma</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Son Denetim</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Doğru Yoklama
                    </th>
                    <th className="py-2.5 pl-3 font-medium text-right">Detay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredTableCards.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-base text-muted">
                        Seçili filtreye uygun kart bulunamadı.
                      </td>
                    </tr>
                  ) : (
                    filteredTableCards.map((card) => {
                      const isExpanded = expandedCardId === card.id;
                      return (
                        <React.Fragment key={card.id}>
                          <tr className="hover:bg-surface-hover/40 transition-colors">
                            <td className="py-3 pr-3 font-semibold text-primary max-w-[260px]">
                              <div className="truncate" title={card.title}>
                                {card.title}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-sm text-secondary whitespace-nowrap">
                              {ARSENAL_CATEGORY_META[card.category].shortLabel}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {card.status === 'Yeni' && (
                                  <span
                                    className="px-2 py-1 rounded-md text-xs font-semibold"
                                    style={statusStyle('Yeni')}
                                  >
                                    Yeni
                                  </span>
                                )}
                                <button
                                  type="button"
                                  aria-pressed={
                                    card.status === 'Öğrenildi' ||
                                    card.status === 'Pekiştirildi'
                                  }
                                  title={
                                    card.status === 'Öğrenildi' ||
                                    card.status === 'Pekiştirildi'
                                      ? 'Seçimi kaldırmak için tekrar dokun'
                                      : 'Öğrenildi olarak işaretle'
                                  }
                                  onClick={() =>
                                    handleToggleCardStatus(
                                      card.id,
                                      card.status === 'Pekiştirildi'
                                        ? 'Pekiştirildi'
                                        : 'Öğrenildi'
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-md text-xs font-semibold border transition-colors ${
                                    card.status === 'Pekiştirildi'
                                      ? 'border-transparent ring-1 ring-current/30'
                                      : card.status === 'Öğrenildi'
                                        ? 'bg-accent text-accent-fg border-accent'
                                        : 'border-subtle bg-canvas text-secondary hover:text-primary'
                                  }`}
                                  style={
                                    card.status === 'Pekiştirildi'
                                      ? {
                                          backgroundColor: 'var(--success-soft)',
                                          color: 'var(--success)',
                                        }
                                      : undefined
                                  }
                                >
                                  <Check className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {card.status === 'Pekiştirildi'
                                      ? 'Pekiştirildi'
                                      : 'Öğrendim'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  aria-pressed={card.status === 'Tekrar Gerekli'}
                                  title={
                                    card.status === 'Tekrar Gerekli'
                                      ? 'Seçimi kaldırmak için tekrar dokun'
                                      : 'Tekrar Gerekli olarak işaretle'
                                  }
                                  onClick={() =>
                                    handleToggleCardStatus(card.id, 'Tekrar Gerekli')
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-md text-xs font-semibold border transition-colors ${
                                    card.status === 'Tekrar Gerekli'
                                      ? 'border-transparent ring-1 ring-current/30'
                                      : 'border-subtle bg-canvas text-secondary hover:text-primary'
                                  }`}
                                  style={
                                    card.status === 'Tekrar Gerekli'
                                      ? {
                                          backgroundColor: 'var(--warning-soft)',
                                          color: 'var(--warning)',
                                        }
                                      : undefined
                                  }
                                >
                                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                  <span>Tekrar</span>
                                </button>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-sm font-mono tabular-nums text-muted whitespace-nowrap">
                              {card.firstStudiedAt ? formatTurkishDate(card.firstStudiedAt) : '—'}
                            </td>
                            <td className="py-3 px-3 text-sm font-mono tabular-nums text-muted whitespace-nowrap">
                              {card.lastAuditedAt ? formatTurkishDate(card.lastAuditedAt) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right text-sm font-mono tabular-nums font-semibold text-primary">
                              {card.correctAuditCount}
                            </td>
                            <td className="py-3 pl-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  if (isExpanded && editingCardId === card.id) {
                                    setEditingCardId(null);
                                  }
                                  setExpandedCardId(isExpanded ? null : card.id);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-sm font-medium rounded-md border border-subtle text-secondary hover:text-primary hover:bg-surface-hover"
                              >
                                {isExpanded ? 'Gizle' : 'Detay Gör'}
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4" />
                                ) : (
                                  <ChevronDown className="w-4 h-4" />
                                )}
                              </button>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr className="bg-canvas/70">
                              <td colSpan={7} className="p-4">
                                {renderExpandedDetails(card)}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Section D: "Hızlı Yoklama (3 Kart)" Flashcard Audit Modal */}
      {auditOpen && (() => {
        const isAuditComplete = Boolean(
          auditSummary &&
            auditCards.length > 0 &&
            auditSummary.mastered + auditSummary.needsReview >= auditCards.length
        );
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Hızlı Yoklama (3 Kart)"
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="w-full max-w-2xl bg-surface border border-subtle rounded-2xl p-6 sm:p-8 space-y-6 max-h-[92vh] overflow-y-auto">
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-muted">
                    Hızlı Yoklama (3 Kart) · Sözlü / Öz Yoklama Modu
                  </div>
                  <h2 className="text-xl font-bold text-primary mt-0.5">
                    {isAuditComplete
                      ? 'Yoklama Tamamlandı'
                      : `Kart ${auditIndex + 1} / ${auditCards.length}`}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setAuditOpen(false)}
                  aria-label="Yoklamayı kapat"
                  className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {auditUsingSampleNotice && (
                <div
                  className="px-3.5 py-2.5 rounded-lg text-sm"
                  style={{ backgroundColor: 'var(--info-soft)', color: 'var(--info)' }}
                >
                  Henüz &quot;Öğrenildi&quot; veya &quot;Tekrar Gerekli&quot; işaretlenmiş kartın olmadığı için havuzdan {AUDIT_CARD_COUNT} örnek kart seçildi.
                </div>
              )}

              {/* Finished Summary Screen */}
              {isAuditComplete && auditSummary ? (
                <div className="py-6 text-center space-y-5">
                  <div className="text-3xl font-bold font-mono tabular-nums text-primary">
                    {auditSummary.mastered}/{auditCards.length} Pekiştirildi
                  </div>
                  <p className="text-base text-secondary max-w-md mx-auto leading-relaxed">
                    {auditSummary.needsReview > 0
                      ? `${auditSummary.mastered} kart Pekiştirildi olarak kaydedildi, ${auditSummary.needsReview} kart bir sonraki yoklamada öncelikli çıkması için Tekrar Gerekli listesine alındı.`
                      : `Harika! Tüm ${auditSummary.mastered} kart Pekiştirildi olarak güncellendi ve doğru yoklama sayıları artırıldı.`}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={handleStartAudit}
                      className="px-4 py-2.5 min-h-[44px] text-base font-medium rounded-lg border border-subtle bg-canvas text-primary hover:bg-surface-hover"
                    >
                      Yeni 3 Kartlık Yoklama Başlat
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuditOpen(false)}
                      className="px-5 py-2.5 min-h-[44px] text-base font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
                    >
                      Kontrol Tablosuna Dön
                    </button>
                  </div>
                </div>
              ) : (
                auditCards[auditIndex] && (
                  <div className="space-y-6">
                    {/* Progress bar */}
                    <div className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{
                          width: `${Math.round(((auditIndex + 1) / auditCards.length) * 100)}%`,
                        }}
                      />
                    </div>

                    {/* Flashcard Front Face */}
                    <div className="p-6 rounded-xl bg-canvas border border-subtle space-y-3 text-center">
                      <div className="text-sm text-muted">
                        {ARSENAL_CATEGORY_META[auditCards[auditIndex].category].label} · Mevcut
                        Durum: {auditCards[auditIndex].status}
                      </div>
                      <div className="text-2xl sm:text-3xl font-bold text-primary">
                        {auditCards[auditIndex].title}
                      </div>
                      {!auditRevealed && (
                        <p className="text-sm text-secondary pt-2">
                          Önce zihninden veya sözlü olarak anlamını/kuralını söyle, ardından cevabı kontrol et.
                        </p>
                      )}
                    </div>

                    {/* Flashcard Back Face (Revealed) */}
                    {auditRevealed ? (
                      <div className="space-y-4">
                        <div className="p-5 rounded-xl bg-canvas border border-subtle space-y-2.5 text-base">
                          {auditCards[auditIndex].synonyms && (
                            <div className="text-sm font-mono text-accent">
                              {auditCards[auditIndex].category === 'almanca'
                                ? 'Not: '
                                : 'Eş Anlamlılar: '}
                              {auditCards[auditIndex].synonyms}
                            </div>
                          )}
                          <div className="text-primary leading-relaxed">
                            <strong>Anlam / Kural: </strong>
                            {auditCards[auditIndex].meaning}
                          </div>
                          <div className="text-secondary text-sm sm:text-base leading-relaxed">
                            <strong>Örnek: </strong>
                            {auditCards[auditIndex].example}
                          </div>
                          {auditCards[auditIndex].tip && (
                            <div className="text-muted text-sm leading-relaxed">
                              <strong>İpucu: </strong>
                              {auditCards[auditIndex].tip}
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => handleAuditDecision(false)}
                            className="py-3 px-4 min-h-[48px] text-base font-semibold rounded-xl border transition-colors"
                            style={{
                              backgroundColor: 'var(--warning-soft)',
                              color: 'var(--warning)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            Tam Hatırlayamadım (Tekrar Gerekli)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAuditDecision(true)}
                            className="py-3 px-4 min-h-[48px] text-base font-semibold rounded-xl border transition-colors"
                            style={{
                              backgroundColor: 'var(--success-soft)',
                              color: 'var(--success)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            Doğru Bildim (Pekiştirildi)
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAuditRevealed(true)}
                        className="w-full py-3.5 px-5 min-h-[48px] text-base font-semibold rounded-xl bg-accent hover:bg-accent-hover text-accent-fg transition-colors"
                      >
                        Anlamı / Cevabı Göster
                      </button>
                    )}
                  </div>
                )
              )}
            </div>
          </div>
        );
      })()}

      {/* Section E: 5-Question Instant Mini Quiz Modal (100% Client-Side, Zero API) */}
      {quizOpen && (() => {
        const currentQ = quizQuestions[quizIndex];
        const correctCount = quizAnswers.filter((a) => a.isCorrect).length;
        const missedItems = quizAnswers.filter((a) => !a.isCorrect);
        const progressPct = quizQuestions.length
          ? Math.round(((quizIndex + (quizFinished ? 1 : 0)) / quizQuestions.length) * 100)
          : 0;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="5 Soruluk Mini Quiz"
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          >
            <div className="w-full max-w-2xl bg-surface border border-subtle rounded-2xl p-5 sm:p-7 space-y-5 max-h-[92vh] overflow-y-auto">
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-medium text-muted truncate">
                    5 Soruluk Mini Quiz · {quizScopeLabel}
                  </div>
                  <h2 className="text-xl font-bold text-primary mt-0.5 font-mono tabular-nums">
                    {quizFinished
                      ? 'Mini Quiz Sonucu'
                      : `Soru ${quizIndex + 1} / ${quizQuestions.length}`}
                  </h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!quizFinished && (
                    <button
                      type="button"
                      onClick={() => setQuizShowTimer((v) => !v)}
                      title="Sakin süre göstergesini aç/kapat"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] rounded-lg border border-subtle bg-canvas text-xs font-mono tabular-nums text-secondary hover:text-primary"
                    >
                      <Clock className="w-3.5 h-3.5 text-accent" />
                      <span>{quizShowTimer ? formatQuizSeconds(quizElapsedSec) : 'Gizli'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setQuizOpen(false)}
                    aria-label="Quizi kapat"
                    className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-300"
                    style={{
                      width: `${
                        quizFinished
                          ? 100
                          : Math.max(
                              10,
                              Math.round(((quizIndex + 1) / Math.max(1, quizQuestions.length)) * 100)
                            )
                      }%`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-mono text-muted">
                  <span>
                    {quizFinished
                      ? `${correctCount} / ${quizQuestions.length} doğru`
                      : `${quizIndex + 1} / ${quizQuestions.length}`}
                  </span>
                  <span>%{quizFinished ? Math.round((correctCount / Math.max(1, quizQuestions.length)) * 100) : progressPct}</span>
                </div>
              </div>

              {quizFinished ? (
                /* Quiz End Summary */
                <div className="space-y-5 pt-1">
                  <div className="p-5 rounded-xl bg-canvas border border-subtle text-center space-y-2">
                    <div
                      className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center"
                      style={{
                        backgroundColor:
                          correctCount >= 4 ? 'var(--success-soft)' : 'var(--accent-soft)',
                        color: correctCount >= 4 ? 'var(--success)' : 'var(--accent)',
                      }}
                    >
                      <Trophy className="w-6 h-6" />
                    </div>
                    <div className="text-3xl font-bold font-mono tabular-nums text-primary">
                      {correctCount} / {quizQuestions.length} Doğru
                    </div>
                    <p className="text-sm text-secondary">
                      {correctCount === quizQuestions.length
                        ? 'Kusursuz! Tüm kartların anlamını doğru eşleştirdin.'
                        : correctCount >= 4
                        ? 'Çok iyi gidiyorsun! Kısa bir tekrarla tam puan gelir.'
                        : 'Güzel pratik! Yanlış yaptığın kartları aşağıdan hızlıca gözden geçirebilirsin.'}
                      {quizShowTimer ? ` · Süre: ${formatQuizSeconds(quizElapsedSec)}` : ''}
                    </p>
                  </div>

                  {missedItems.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-sm font-bold text-primary">
                        Tekrar Bakılacak Kartlar ({missedItems.length})
                      </div>
                      <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-subtle bg-canvas px-4">
                        {missedItems.map(({ card }) => (
                          <div key={card.id} className="py-3 space-y-1 text-sm">
                            <div className="font-bold text-primary">{card.title}</div>
                            <div className="text-secondary">{card.meaning}</div>
                            <div className="text-xs text-muted">Örnek: {card.example}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={handleStartMiniQuiz}
                      className="px-4 py-2.5 min-h-[44px] text-sm sm:text-base font-semibold rounded-lg border border-accent bg-accent-soft text-accent hover:opacity-90"
                    >
                      Yeni 5 Soru
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuizOpen(false)}
                      className="px-5 py-2.5 min-h-[44px] text-sm sm:text-base font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
                    >
                      Cephaneliğe Dön
                    </button>
                  </div>
                </div>
              ) : (
                currentQ && (
                  <div className="space-y-4">
                    {/* Prompt Card */}
                    {(() => {
                      const subjId = getSubjectIdentity(
                        getCategorySubjectKey(currentQ.card.category)
                      );
                      const SubjIcon = subjId.icon;
                      return (
                        <div
                          className="p-5 rounded-xl bg-canvas border border-subtle text-center space-y-2"
                          style={{ borderLeftWidth: '4px', borderLeftColor: subjId.stripe }}
                        >
                          <span
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border"
                            style={{
                              backgroundColor: subjId.bg,
                              color: subjId.text,
                              borderColor: subjId.border,
                            }}
                          >
                            <SubjIcon className="w-3.5 h-3.5" />
                            <span>{ARSENAL_CATEGORY_META[currentQ.card.category].label}</span>
                          </span>
                          <div className="text-2xl sm:text-3xl font-bold text-primary pt-1 break-words">
                            {currentQ.card.title}
                          </div>
                          <p className="text-xs sm:text-sm text-muted">
                            Doğru anlamı veya kuralı aşağıdan seç:
                          </p>
                        </div>
                      );
                    })()}

                    {/* 4 Choices */}
                    <div className="space-y-2.5">
                      {currentQ.options.map((opt, idx) => {
                        const answered = quizSelectedIdx !== null;
                        const isPicked = quizSelectedIdx === idx;
                        const letters = ['A', 'B', 'C', 'D'];

                        let choiceStyle: React.CSSProperties | undefined;
                        let extraClass =
                          'border-subtle bg-canvas text-primary hover:bg-surface-hover';

                        if (answered) {
                          if (opt.isCorrect) {
                            extraClass = 'font-semibold';
                            choiceStyle = {
                              backgroundColor: 'var(--success-soft)',
                              color: 'var(--success)',
                              borderColor: 'var(--success)',
                            };
                          } else if (isPicked && !opt.isCorrect) {
                            extraClass = 'font-medium';
                            choiceStyle = {
                              backgroundColor: 'rgba(225, 29, 72, 0.12)',
                              color: '#e11d48',
                              borderColor: 'rgba(225, 29, 72, 0.45)',
                            };
                          } else {
                            extraClass = 'border-subtle bg-canvas/60 text-muted opacity-70';
                          }
                        }

                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={answered}
                            onClick={() => handleSelectQuizOption(idx)}
                            style={choiceStyle}
                            className={`w-full min-h-[48px] px-4 py-3 rounded-xl border text-left text-sm sm:text-base transition-colors flex items-start gap-3 ${extraClass}`}
                          >
                            <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-surface-muted text-secondary shrink-0 mt-0.5">
                              {letters[idx] || idx + 1}
                            </span>
                            <span className="flex-1 leading-relaxed">{opt.text}</span>
                            {answered && opt.isCorrect && (
                              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                            )}
                            {answered && isPicked && !opt.isCorrect && (
                              <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Instant Example & Next Button */}
                    {quizSelectedIdx !== null && (
                      <div className="p-4 rounded-xl bg-canvas border border-subtle space-y-2.5">
                        <div className="text-sm text-secondary leading-relaxed">
                          <strong className="text-primary">Örnek Cümle: </strong>
                          {currentQ.card.example}
                        </div>
                        {currentQ.card.tip && (
                          <div className="text-xs sm:text-sm text-muted leading-relaxed">
                            <strong className="text-secondary">İpucu: </strong>
                            {currentQ.card.tip}
                          </div>
                        )}
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            onClick={handleNextQuizQuestion}
                            className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] text-sm sm:text-base font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
                          >
                            <span>
                              {quizIndex + 1 >= quizQuestions.length
                                ? 'Sonucu Gör'
                                : 'Sonraki Soru'}
                            </span>
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
