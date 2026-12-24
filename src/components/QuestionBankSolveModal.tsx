import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, RotateCcw, X } from 'lucide-react';
import {
  ErrorRootCause,
  QuestionBankBook,
  QuestionBankProgressEntry,
  QuestionBankTest,
} from '../types';
import {
  ERROR_ROOT_CAUSES,
  getSubjectBadgeStyle,
  getTodayISO,
  parseTRNumber,
} from '../utils/calculations';

interface QuestionBankSolveModalProps {
  isOpen: boolean;
  book: QuestionBankBook | null;
  unitName: string;
  test: QuestionBankTest | null;
  existingEntry?: QuestionBankProgressEntry;
  onClose: () => void;
  onConfirm: (testId: string, entry: QuestionBankProgressEntry) => void;
}

export const QuestionBankSolveModal: React.FC<QuestionBankSolveModalProps> = ({
  isOpen,
  book,
  unitName,
  test,
  existingEntry,
  onClose,
  onConfirm,
}) => {
  const [durationStr, setDurationStr] = useState('');
  const [correctStr, setCorrectStr] = useState('');
  const [wrongStr, setWrongStr] = useState('');
  const [blankStr, setBlankStr] = useState('');
  const [errorCause, setErrorCause] = useState<ErrorRootCause | ''>('');
  const [note, setNote] = useState('');
  const [reviewNeeded, setReviewNeeded] = useState(false);

  useEffect(() => {
    if (!isOpen || !test) return;
    const isFreshOrLegacy =
      !existingEntry || existingEntry.s === 'solved_legacy' || existingEntry.s === 'unsolved';

    setDurationStr(
      !isFreshOrLegacy && typeof existingEntry?.dur === 'number' && existingEntry.dur > 0
        ? String(existingEntry.dur)
        : ''
    );
    setCorrectStr(
      !isFreshOrLegacy && typeof existingEntry?.c === 'number' ? String(existingEntry.c) : ''
    );
    setWrongStr(
      !isFreshOrLegacy && typeof existingEntry?.w === 'number' ? String(existingEntry.w) : ''
    );
    setBlankStr(
      !isFreshOrLegacy && typeof existingEntry?.b === 'number' ? String(existingEntry.b) : ''
    );
    setErrorCause(
      !isFreshOrLegacy &&
        existingEntry?.m &&
        ERROR_ROOT_CAUSES.includes(existingEntry.m as ErrorRootCause)
        ? (existingEntry.m as ErrorRootCause)
        : ''
    );
    setNote(!isFreshOrLegacy && existingEntry?.note ? existingEntry.note : '');
    setReviewNeeded(existingEntry?.s === 'review_needed');
  }, [isOpen, test, existingEntry]);

  if (!isOpen || !book || !test) return null;

  const hasAnyScore =
    correctStr.trim() !== '' || wrongStr.trim() !== '' || blankStr.trim() !== '';

  const parsedC = correctStr.trim() === '' ? 0 : Math.max(0, Math.round(parseTRNumber(correctStr) || 0));
  const parsedW = wrongStr.trim() === '' ? 0 : Math.max(0, Math.round(parseTRNumber(wrongStr) || 0));
  const parsedB = blankStr.trim() === '' ? 0 : Math.max(0, Math.round(parseTRNumber(blankStr) || 0));
  const scoreSum = parsedC + parsedW + parsedB;
  const hasCountMismatch = hasAnyScore && scoreSum !== test.questionCount;

  const badge = getSubjectBadgeStyle(book.lesson);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDur = durationStr.trim() ? parseTRNumber(durationStr) : Number.NaN;
    const cleanDur =
      Number.isFinite(parsedDur) && parsedDur > 0 ? Math.round(parsedDur * 10) / 10 : undefined;

    const entry: QuestionBankProgressEntry = {
      s: reviewNeeded ? 'review_needed' : 'solved',
      cd: getTodayISO(),
      u: Date.now(),
    };

    if (existingEntry?.at) {
      entry.at = existingEntry.at;
    }
    if (cleanDur !== undefined) {
      entry.dur = cleanDur;
    }
    if (hasAnyScore) {
      entry.c = parsedC;
      entry.w = parsedW;
      entry.b = parsedB;
    }
    if (errorCause) {
      entry.m = errorCause;
    }
    if (note.trim()) {
      entry.note = note.trim();
    }
    if (reviewNeeded) {
      entry.rc = (existingEntry?.rc || 0) + (existingEntry?.s === 'review_needed' ? 0 : 1);
    } else if (existingEntry?.rc) {
      entry.rc = existingEntry.rc;
    }

    onConfirm(test.id, entry);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qb-solve-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl bg-surface border border-subtle shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-subtle flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span
                className="px-2 py-0.5 rounded-md text-xs font-medium border"
                style={{
                  backgroundColor: badge.bg,
                  color: badge.text,
                  borderColor: badge.border,
                }}
              >
                {book.lesson}
              </span>
              <span className="px-2 py-0.5 rounded-md text-xs font-mono font-medium bg-surface-muted text-secondary">
                {test.questionCount} soru
              </span>
            </div>
            <h2
              id="qb-solve-title"
              className="font-display font-bold text-lg text-primary leading-snug"
            >
              {test.name}
            </h2>
            <p className="text-xs text-muted mt-0.5 truncate">
              {book.name} · {unitName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="min-w-[40px] min-h-[40px] rounded-lg inline-flex items-center justify-center text-muted hover:text-primary hover:bg-surface-hover shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          <div className="rounded-xl bg-surface-muted/70 border border-subtle px-3.5 py-2.5 text-xs sm:text-sm text-secondary">
            Süre ve D/Y/B alanları <strong className="text-primary">isteğe bağlıdır</strong>.
            Dilersen doğrudan aşağıdaki butona basarak tek tıkla tamamlayabilirsin.
          </div>

          {/* Duration */}
          <div>
            <label
              htmlFor="qb-solve-dur"
              className="block text-xs sm:text-sm font-medium text-secondary mb-1.5"
            >
              Süre (dakika · opsiyonel)
            </label>
            <div className="relative">
              <Clock className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="qb-solve-dur"
                type="text"
                inputMode="decimal"
                value={durationStr}
                onChange={(e) => setDurationStr(e.target.value)}
                placeholder="Örn. 22"
                className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-subtle bg-canvas text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
          </div>

          {/* D / Y / B */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs sm:text-sm font-medium text-secondary">
                Doğru / Yanlış / Boş (opsiyonel)
              </span>
              <span className="text-xs font-mono text-muted">
                Test: {test.questionCount} soru
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="qb-solve-c" className="block text-xs text-muted mb-1">
                  Doğru
                </label>
                <input
                  id="qb-solve-c"
                  type="number"
                  min={0}
                  max={test.questionCount + 50}
                  value={correctStr}
                  onChange={(e) => setCorrectStr(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-subtle bg-canvas text-sm font-mono text-primary focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </div>
              <div>
                <label htmlFor="qb-solve-w" className="block text-xs text-muted mb-1">
                  Yanlış
                </label>
                <input
                  id="qb-solve-w"
                  type="number"
                  min={0}
                  max={test.questionCount + 50}
                  value={wrongStr}
                  onChange={(e) => setWrongStr(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-subtle bg-canvas text-sm font-mono text-primary focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </div>
              <div>
                <label htmlFor="qb-solve-b" className="block text-xs text-muted mb-1">
                  Boş
                </label>
                <input
                  id="qb-solve-b"
                  type="number"
                  min={0}
                  max={test.questionCount + 50}
                  value={blankStr}
                  onChange={(e) => setBlankStr(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-subtle bg-canvas text-sm font-mono text-primary focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </div>
            </div>

            {hasCountMismatch && (
              <div
                className="mt-2 rounded-xl border px-3 py-2 text-xs flex items-start gap-2"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  borderColor: 'var(--warning)',
                  color: 'var(--warning)',
                }}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Girilen D + Y + B toplamı (<strong>{scoreSum}</strong>) test soru sayısından (
                  <strong>{test.questionCount}</strong>) farklı. İstersen düzeltebilir veya bu
                  şekilde kaydedebilirsin.
                </span>
              </div>
            )}
          </div>

          {/* Error Root Cause */}
          <div>
            <label
              htmlFor="qb-solve-cause"
              className="block text-xs sm:text-sm font-medium text-secondary mb-1.5"
            >
              Öne Çıkan Hata Kök Nedeni (opsiyonel)
            </label>
            <select
              id="qb-solve-cause"
              value={errorCause}
              onChange={(e) => setErrorCause(e.target.value as ErrorRootCause | '')}
              className="w-full min-h-[42px] px-3 rounded-xl border border-subtle bg-canvas text-sm text-primary focus:outline-none focus:ring-2 focus:ring-accent/40"
            >
              <option value="">Seçilmedi</option>
              {ERROR_ROOT_CAUSES.map((cause) => (
                <option key={cause} value={cause}>
                  {cause}
                </option>
              ))}
            </select>
          </div>

          {/* Note */}
          <div>
            <label
              htmlFor="qb-solve-note"
              className="block text-xs sm:text-sm font-medium text-secondary mb-1.5"
            >
              Kısa Not (opsiyonel)
            </label>
            <textarea
              id="qb-solve-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Örn. 7. ve 12. soruya tekrar bakılacak"
              className="w-full px-3 py-2 rounded-xl border border-subtle bg-canvas text-sm text-primary placeholder:text-muted/70 focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>

          {/* Review Needed Toggle */}
          <label className="flex items-center gap-3 p-3 rounded-xl border border-subtle bg-surface-muted/50 cursor-pointer select-none min-h-[44px]">
            <input
              type="checkbox"
              checked={reviewNeeded}
              onChange={(e) => setReviewNeeded(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent)] rounded"
            />
            <div className="text-xs sm:text-sm">
              <div className="font-semibold text-primary flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Tekrar Gerekli olarak işaretle</span>
              </div>
              <p className="text-xs text-muted">
                Zorlandığın testleri sonradan tekrar listesinde kolayca bulmanı sağlar.
              </p>
            </div>
          </label>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-4 border-t border-subtle bg-surface-muted/40 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-lg border border-subtle bg-surface text-sm font-medium text-secondary hover:text-primary hover:bg-surface-hover"
          >
            Vazgeç
          </button>
          <button
            type="submit"
            className="min-h-[42px] px-5 py-2 rounded-lg bg-accent text-[var(--accent-fg)] text-sm font-semibold hover:opacity-95 inline-flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {reviewNeeded ? 'Tekrar Gerekli Kaydet' : 'Çözüldü Olarak Kaydet'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
