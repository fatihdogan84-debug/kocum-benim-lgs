import React, { useEffect, useState } from 'react';
import { BookCheck, Star, X } from 'lucide-react';
import { CompletedBook, Season } from '../types';
import { getActiveSeasonInfo, getTodayISO } from '../utils/calculations';

export interface CompletedBookDraft {
  id?: string;
  title: string;
  author?: string;
  totalPages?: number;
  totalMinutes?: number;
  sessionCount?: number;
  startedAt?: string;
  completedAt: string;
  rating?: number;
  note?: string;
}

interface CompletedBookModalProps {
  isOpen: boolean;
  mode: 'complete' | 'manual' | 'edit';
  initial: CompletedBookDraft | null;
  seasons: Season[];
  existingTitlesNormalized: Set<string>;
  editingOriginalTitleNormalized?: string;
  onClose: () => void;
  onSave: (book: CompletedBook) => void;
}

const MAX_NOTE_LEN = 300;

export function normalizeBookTitle(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export const CompletedBookModal: React.FC<CompletedBookModalProps> = ({
  isOpen,
  mode,
  initial,
  seasons,
  existingTitlesNormalized,
  editingOriginalTitleNormalized,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [totalMinutes, setTotalMinutes] = useState('');
  const [completedAt, setCompletedAt] = useState(getTodayISO());
  const [rating, setRating] = useState<number>(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(initial?.title || '');
    setAuthor(initial?.author || '');
    setTotalPages(
      typeof initial?.totalPages === 'number' && initial.totalPages > 0
        ? String(initial.totalPages)
        : ''
    );
    setTotalMinutes(
      typeof initial?.totalMinutes === 'number' && initial.totalMinutes > 0
        ? String(initial.totalMinutes)
        : ''
    );
    setCompletedAt(initial?.completedAt || getTodayISO());
    setRating(
      typeof initial?.rating === 'number' && initial.rating >= 1 && initial.rating <= 5
        ? Math.round(initial.rating)
        : 0
    );
    setNote((initial?.note || '').slice(0, MAX_NOTE_LEN));
    setError(null);
  }, [isOpen, initial]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedTitle = title.trim().replace(/\s+/g, ' ');
    if (!cleanedTitle) {
      setError('Lütfen kitap adını gir.');
      return;
    }

    const norm = normalizeBookTitle(cleanedTitle);
    const isSameAsEditing =
      mode === 'edit' &&
      editingOriginalTitleNormalized &&
      norm === editingOriginalTitleNormalized;

    if (!isSameAsEditing && existingTitlesNormalized.has(norm)) {
      setError('Bu kitap zaten Bitirilen Kitaplar Arşivinde kayıtlı.');
      return;
    }

    const safeCompletedAt = /^\d{4}-\d{2}-\d{2}$/.test(completedAt)
      ? completedAt
      : getTodayISO();

    const parsedPages = Number(totalPages);
    const parsedMinutes = Number(totalMinutes);
    const cleanedAuthor = author.trim();
    const cleanedNote = note.trim().slice(0, MAX_NOTE_LEN);

    const matchedSeason =
      seasons.find(
        (s) => safeCompletedAt >= s.startDate && safeCompletedAt <= s.endDate
      ) || getActiveSeasonInfo(seasons, safeCompletedAt)?.season;

    const record: CompletedBook = {
      id: initial?.id || `cb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: cleanedTitle,
      ...(cleanedAuthor ? { author: cleanedAuthor } : {}),
      ...(Number.isFinite(parsedPages) && parsedPages > 0
        ? { totalPages: Math.round(parsedPages) }
        : {}),
      ...(Number.isFinite(parsedMinutes) && parsedMinutes > 0
        ? { totalMinutes: Math.round(parsedMinutes) }
        : {}),
      ...(typeof initial?.sessionCount === 'number' && initial.sessionCount > 0
        ? { sessionCount: initial.sessionCount }
        : {}),
      ...(initial?.startedAt ? { startedAt: initial.startedAt } : {}),
      completedAt: safeCompletedAt,
      ...(matchedSeason
        ? { seasonId: matchedSeason.id, seasonName: matchedSeason.name }
        : {}),
      ...(rating >= 1 && rating <= 5 ? { rating } : {}),
      ...(cleanedNote ? { note: cleanedNote } : {}),
      updatedAt: new Date().toISOString(),
    };

    onSave(record);
  };

  const heading =
    mode === 'edit'
      ? 'Arşiv Kaydını Düzenle'
      : mode === 'manual'
      ? 'Arşive Kitap Ekle'
      : 'Kitabı Tamamlandı Olarak İşaretle';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-lg bg-surface border border-subtle rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-4 border-b border-subtle flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <BookCheck className="w-5 h-5 text-accent shrink-0" />
            <h2 className="text-lg font-bold text-primary truncate">{heading}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {mode === 'complete' && (
            <p className="text-xs sm:text-sm text-secondary leading-relaxed">
              Geçmiş okuma oturumların ve haftalık sayfa istatistiklerin aynen korunur; kitap yalnızca bitirilenler arşivine eklenir.
            </p>
          )}

          {error && (
            <div
              className="px-3.5 py-2.5 rounded-xl border border-subtle text-sm font-medium"
              style={{
                backgroundColor: 'var(--warning-soft)',
                color: 'var(--warning)',
              }}
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-secondary mb-1">
                Kitap Adı
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setError(null);
                }}
                placeholder="Örn: Küçük Prens"
                className="w-full min-h-[42px] px-3 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Yazar <span className="text-muted font-normal">(Opsiyonel)</span>
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Örn: Antoine de Saint-Exupéry"
                className="w-full min-h-[42px] px-3 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Bitiş Tarihi
              </label>
              <input
                type="date"
                required
                value={completedAt}
                onChange={(e) => setCompletedAt(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm sm:text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Toplam Sayfa <span className="text-muted font-normal">(Opsiyonel)</span>
              </label>
              <input
                type="number"
                min={1}
                inputMode="numeric"
                value={totalPages}
                onChange={(e) => setTotalPages(e.target.value)}
                placeholder="Örn: 128"
                className="w-full min-h-[42px] px-3 py-2 text-sm sm:text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Toplam Süre (dk) <span className="text-muted font-normal">(Opsiyonel)</span>
              </label>
              <input
                type="number"
                min={1}
                inputMode="numeric"
                value={totalMinutes}
                onChange={(e) => setTotalMinutes(e.target.value)}
                placeholder="Örn: 185"
                className="w-full min-h-[42px] px-3 py-2 text-sm sm:text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* Optional 1-5 Star Rating */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-secondary">
                Puan <span className="text-muted font-normal">(Opsiyonel, 1–5)</span>
              </span>
              {rating > 0 && (
                <button
                  type="button"
                  onClick={() => setRating(0)}
                  className="text-xs text-muted hover:text-primary underline"
                >
                  Puanı temizle
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => {
                const active = star <= rating;
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(rating === star ? 0 : star)}
                    aria-label={`${star} yıldız`}
                    aria-pressed={active}
                    className={`min-w-[42px] min-h-[42px] rounded-lg border inline-flex items-center justify-center transition-colors ${
                      active
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-subtle bg-canvas text-muted hover:text-primary hover:bg-surface-hover'
                    }`}
                  >
                    <Star
                      className="w-5 h-5"
                      fill={active ? 'currentColor' : 'none'}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Short Note (max 300 chars) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-medium text-secondary">
                Kısa Not / İzlenim <span className="text-muted font-normal">(Opsiyonel)</span>
              </label>
              <span className="text-xs font-mono tabular-nums text-muted">
                {note.length}/{MAX_NOTE_LEN}
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={MAX_NOTE_LEN}
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, MAX_NOTE_LEN))}
              placeholder="En beğendiğin bölüm, aklında kalan cümle veya değerlendirmen..."
              className="w-full px-3 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
            />
          </div>

          <div className="pt-2 border-t border-subtle flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 text-sm font-medium rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors"
            >
              {mode === 'edit' ? 'Değişiklikleri Kaydet' : 'Arşive Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
