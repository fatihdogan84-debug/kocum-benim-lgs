import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Edit3,
  Eye,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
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
import { aiService } from '../services/aiService';

interface ArsenalViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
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

export const ArsenalView: React.FC<ArsenalViewProps> = ({ data, onUpdateData }) => {
  const isCoach = data.role === 'coach';
  const todayISO = getTodayISO();
  const todayDayKey = getDayOfWeekKey(todayISO);
  const bonusCategory = BONUS_CATEGORY_BY_DAY[todayDayKey];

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

  // Status update helper
  const handleUpdateCardStatus = (cardId: string, nextStatus: ArsenalCardStatus) => {
    onUpdateData((prev) => ({
      ...prev,
      arsenalCards: prev.arsenalCards.map((c) => {
        if (c.id !== cardId) return c;
        return {
          ...c,
          status: nextStatus,
          firstStudiedAt:
            nextStatus !== 'Yeni' ? c.firstStudiedAt || todayISO : c.firstStudiedAt,
          lastAuditedAt:
            nextStatus === 'Pekiştirildi' || nextStatus === 'Tekrar Gerekli'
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

  const renderDailyCard = (
    card: ArsenalCard | null,
    kicker: string,
    onNextCard: () => void
  ) => {
    if (!card) return null;
    return (
      <article className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5">
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-muted">
              {kicker} · {ARSENAL_CATEGORY_META[card.category].shortLabel}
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
            <button
              type="button"
              onClick={() => handleUpdateCardStatus(card.id, 'Öğrenildi')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] text-sm font-semibold rounded-lg border transition-colors ${
                card.status === 'Öğrenildi' || card.status === 'Pekiştirildi'
                  ? 'bg-accent text-accent-fg border-accent'
                  : 'border-subtle bg-canvas text-primary hover:bg-surface-hover'
              }`}
            >
              <Check className="w-4 h-4" />
              Öğrendim
            </button>
            <button
              type="button"
              onClick={() => handleUpdateCardStatus(card.id, 'Tekrar Gerekli')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] text-sm font-semibold rounded-lg border transition-colors ${
                card.status === 'Tekrar Gerekli'
                  ? 'border-transparent'
                  : 'border-subtle bg-canvas text-secondary hover:bg-surface-hover'
              }`}
              style={
                card.status === 'Tekrar Gerekli'
                  ? { backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }
                  : undefined
              }
            >
              <RotateCcw className="w-4 h-4" />
              Tekrar Gerekli
            </button>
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
    <div className="space-y-6">
      {/* Header & Top Production + Audit Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">
            Günlük 2 Kart Mikro Öğrenme · MEB LGS Deyim, TDK, İngilizce, Almanca &amp; Hız-Tuzak Havuzu
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
            LGS Cephaneliği
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleStartAudit}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm sm:text-base font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
          >
            <Eye className="w-4 h-4" />
            Hızlı Yoklama (3 Kart)
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAddForm((v) => !v);
              setShowAiGenerator(false);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-sm sm:text-base font-medium rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Yeni Kart Ekle
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAiGenerator((v) => !v);
              setShowAddForm(false);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-sm sm:text-base font-medium rounded-lg border border-accent bg-accent-soft text-accent hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            YZ ile 5 Yeni Kart Üret
          </button>
        </div>
      </div>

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
          {renderDailyCard(dailyIdiomCard, 'Ana Kart · Günün Deyimi', () =>
            setIdiomOffset((o) => o + 1)
          )}
          {renderDailyCard(
            dailyBonusCard,
            `Günün Bonus Kartı (${todayDayKey})`,
            () => setBonusOffset((o) => o + 1)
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
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-primary">Kontrol Tablosu</h2>
            <p className="text-sm text-muted mt-0.5 font-mono tabular-nums">
              {filteredTableCards.length} kart listeleniyor
            </p>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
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
                    <select
                      aria-label={`${card.title} durumunu değiştir`}
                      value={card.status}
                      onChange={(e) =>
                        handleUpdateCardStatus(
                          card.id,
                          e.target.value as ArsenalCardStatus
                        )
                      }
                      style={statusStyle(card.status)}
                      className="px-2.5 py-2 min-h-[40px] rounded-lg text-sm font-semibold border border-transparent cursor-pointer focus:outline-none focus:border-accent"
                    >
                      {ALL_STATUSES.map((st) => (
                        <option
                          key={st}
                          value={st}
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {st}
                        </option>
                      ))}
                    </select>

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
                          <select
                            aria-label={`${card.title} durumunu değiştir`}
                            value={card.status}
                            onChange={(e) =>
                              handleUpdateCardStatus(
                                card.id,
                                e.target.value as ArsenalCardStatus
                              )
                            }
                            style={statusStyle(card.status)}
                            className="px-2.5 py-1 rounded-md text-sm font-semibold border border-transparent cursor-pointer focus:outline-none focus:border-accent"
                          >
                            {ALL_STATUSES.map((st) => (
                              <option
                                key={st}
                                value={st}
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                {st}
                              </option>
                            ))}
                          </select>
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
    </div>
  );
};
