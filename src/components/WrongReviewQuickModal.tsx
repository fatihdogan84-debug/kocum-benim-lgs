import React, { useEffect, useState } from 'react';
import { BookMarked, Check, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { ErrorRootCause, Subject, WrongReview } from '../types';
import {
  addDaysISO,
  daysBetweenISO,
  ERROR_ROOT_CAUSES,
  formatTurkishDate,
  getSubjectBadgeStyle,
  getTodayISO,
  SUBJECTS,
} from '../utils/calculations';

export interface WrongReviewQuickPrefill {
  lesson?: Subject;
  topic?: string;
  rootCause?: ErrorRootCause;
  note?: string;
  sourceTestId?: string;
}

interface WrongReviewQuickModalProps {
  isOpen: boolean;
  prefill?: WrongReviewQuickPrefill | null;
  onClose: () => void;
  onSave: (payload: {
    lesson: Subject;
    topic: string;
    rootCause: ErrorRootCause;
    note?: string;
    sourceTestId?: string;
  }) => void;
}

export const WrongReviewQuickModal: React.FC<WrongReviewQuickModalProps> = ({
  isOpen,
  prefill,
  onClose,
  onSave,
}) => {
  const [lesson, setLesson] = useState<Subject>(prefill?.lesson || 'Matematik');
  const [topic, setTopic] = useState(prefill?.topic || '');
  const [rootCause, setRootCause] = useState<ErrorRootCause>(
    prefill?.rootCause || 'İşlem / Dikkat Hatası'
  );
  const [note, setNote] = useState(prefill?.note || '');

  useEffect(() => {
    if (!isOpen) return;
    setLesson(prefill?.lesson || 'Matematik');
    setTopic(prefill?.topic || '');
    setRootCause(prefill?.rootCause || 'İşlem / Dikkat Hatası');
    setNote(prefill?.note || '');
  }, [isOpen, prefill]);

  if (!isOpen) return null;

  const todayISO = getTodayISO();
  const firstReviewDate = addDaysISO(todayISO, 3);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return;
    onSave({
      lesson,
      topic: topic.trim(),
      rootCause,
      note: note.trim() || undefined,
      sourceTestId: prefill?.sourceTestId,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Yanlış Tekrar Kaydı Ekle"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 no-print"
    >
      <div className="w-full max-w-lg bg-surface border border-subtle rounded-2xl p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-muted">
              Aralıklı Tekrar Sistemi · Aşama 1 (+3 Gün) → Aşama 2 (+7 Gün)
            </div>
            <h2 className="text-lg font-bold text-primary mt-0.5">
              Yanlış Tekrar Listesine Ekle
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">Ders</label>
              <select
                value={lesson}
                onChange={(e) => setLesson(e.target.value as Subject)}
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
                Hata Kök Nedeni
              </label>
              <select
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value as ErrorRootCause)}
                className="w-full px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              >
                {ERROR_ROOT_CAUSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-secondary mb-1.5">
              Konu / Soru Tipi
            </label>
            <input
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Örn: Rasyonel sayılarda çok adımlı işlemler"
              className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-secondary mb-1.5">
              Kısa Not / Dikkat Noktası (Opsiyonel)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Örn: Eksi işaretini dağıtırken son terimi kontrol et."
              className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
            />
          </div>

          <div
            className="px-3.5 py-2.5 rounded-lg text-xs sm:text-sm"
            style={{ backgroundColor: 'var(--info-soft)', color: 'var(--info)' }}
          >
            İlk tekrar tarihi otomatik olarak{' '}
            <strong className="font-mono">{formatTurkishDate(firstReviewDate)}</strong> (+3 gün)
            olarak planlanır. Tekrar ettiğinde +7 gün sonrasına aktarılır.
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 min-h-[44px] text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
            >
              <Plus className="w-4 h-4" />
              Tekrar Listesine Ekle
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface WrongReviewRowProps {
  review: WrongReview;
  todayISO: string;
  isCoach: boolean;
  onAdvance: (id: string) => void;
  onDelete: (id: string) => void;
}

export const WrongReviewItemRow: React.FC<WrongReviewRowProps> = ({
  review,
  todayISO,
  isCoach,
  onAdvance,
  onDelete,
}) => {
  const badge = getSubjectBadgeStyle(review.lesson);
  const diffDays = daysBetweenISO(todayISO, review.nextReviewDate);
  const isDone = review.stage === 'done';
  const isOverdue = !isDone && diffDays < 0;
  const isDueToday = !isDone && diffDays === 0;

  return (
    <div className="py-3.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border"
            style={{
              backgroundColor: badge.bg,
              color: badge.text,
              borderColor: badge.border,
            }}
          >
            {review.lesson}
          </span>
          {review.sourceTestId && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-accent-soft text-accent border border-accent/25">
              <BookMarked className="w-3 h-3 shrink-0" />
              <span>Soru Bankası</span>
            </span>
          )}
          <span className="text-sm sm:text-base font-semibold text-primary break-words">
            {review.topic}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span>{review.rootCause}</span>
          <span>·</span>
          {isDone ? (
            <span
              className="px-1.5 py-0.5 rounded font-semibold"
              style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)' }}
            >
              Tamamlandı
            </span>
          ) : (
            <>
              <span className="font-mono">
                {review.stage === 1 ? '1. Tekrar (+3g)' : '2. Tekrar (+7g)'}
              </span>
              <span>·</span>
              <span
                className="font-mono font-semibold"
                style={{
                  color:
                    isOverdue || isDueToday ? 'var(--warning)' : 'var(--info)',
                }}
              >
                {isDueToday
                  ? 'Bugün'
                  : isOverdue
                  ? `${Math.abs(diffDays)} gün gecikti`
                  : `${formatTurkishDate(review.nextReviewDate)} (${diffDays} gün)`}
              </span>
            </>
          )}
        </div>

        {review.note && (
          <p className="text-xs sm:text-sm text-secondary leading-relaxed">{review.note}</p>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        {!isDone && (
          <button
            type="button"
            onClick={() => onAdvance(review.id)}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
          >
            {review.stage === 1 ? (
              <RotateCcw className="w-3.5 h-3.5" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            Tekrar Ettim
          </button>
        )}
        {isCoach && (
          <button
            type="button"
            onClick={() => onDelete(review.id)}
            aria-label="Yanlış tekrar kaydını sil"
            className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
