import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  Clock,
  Play,
  X,
} from 'lucide-react';
import { MockExamType, PlannerTaskKind, Subject } from '../types';
import { formatTRNumber } from '../utils/calculations';
import { getSubjectIdentity } from '../utils/subjectStyles';
import { QuestionBankTestMeta } from '../services/questionBankSync';

export interface TaskCompletionContext {
  taskId?: string;
  taskTitle: string;
  subject: Subject;
  taskKind?: PlannerTaskKind;
  examType?: MockExamType;
  assignedDateISO?: string;
  note?: string;
  sourceTestId?: string;
  questionCount?: number;
  estimatedMinutes?: number;
  assignedDay?: string;
  isWrittenExamPrep?: boolean;
  bookName?: string;
  unitName?: string;
  testName?: string;
  testMeta?: QuestionBankTestMeta | null;
}

export interface TaskCompletionPayload {
  context: TaskCompletionContext;
  durationMinutes: number;
  correct?: number;
  wrong?: number;
  blank?: number;
  isNonQuestion: boolean;
}

interface TaskCompletionModalProps {
  isOpen: boolean;
  context: TaskCompletionContext | null;
  elapsedSeconds?: number;
  fromTimer?: boolean;
  onResumeTimer?: () => void;
  onCancel?: () => void;
  onConfirm: (payload: TaskCompletionPayload) => void;
}

function formatSecondsPreview(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function parseStrictNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return null;
  const val = Number(trimmed);
  return Number.isSafeInteger(val) && val >= 0 ? val : null;
}

export const TaskCompletionModal: React.FC<TaskCompletionModalProps> = ({
  isOpen,
  context,
  elapsedSeconds = 0,
  fromTimer = false,
  onResumeTimer,
  onCancel,
  onConfirm,
}) => {
  const [durationStr, setDurationStr] = useState('');
  const [correctStr, setCorrectStr] = useState('');
  const [wrongStr, setWrongStr] = useState('');
  const [blankStr, setBlankStr] = useState('');
  const [isNonQuestion, setIsNonQuestion] = useState(false);
  const [touchedSubmit, setTouchedSubmit] = useState(false);

  // Reset form cleanly on every open: D and Y ALWAYS start empty ('')
  useEffect(() => {
    if (!isOpen || !context) return;
    const defaultMin = fromTimer
      ? Math.max(1, Math.round(elapsedSeconds / 60))
      : context.estimatedMinutes && context.estimatedMinutes > 0
        ? Math.round(context.estimatedMinutes)
        : 15;
    setDurationStr(String(defaultMin));
    setCorrectStr('');
    setWrongStr('');
    setBlankStr('');
    setIsNonQuestion(false);
    setTouchedSubmit(false);
  }, [isOpen, context, fromTimer, elapsedSeconds]);

  if (!isOpen || !context) return null;

  const subj = getSubjectIdentity(context.subject);
  const SubjIcon = subj.icon;

  const hasFixedQuestionCount =
    typeof context.questionCount === 'number' && context.questionCount > 0;
  const isQuestionBankTask = Boolean(context.sourceTestId);
  // Strictly forbid non-question bypass for Question Bank tasks or any task with questionCount > 0
  const allowNonQuestionOptIn = !isQuestionBankTask && !hasFixedQuestionCount;
  const effectiveNonQuestion = allowNonQuestionOptIn && isNonQuestion;

  // Duration validation (must be positive integer >= 1)
  const parsedDuration = parseStrictNonNegativeInt(durationStr);
  const durationValid = parsedDuration !== null && parsedDuration >= 1;
  const durationError = !durationStr.trim()
    ? 'Süre (dk) boş bırakılamaz.'
    : parsedDuration === null || parsedDuration < 1
      ? 'Süre en az 1 dk ve tam sayı olmalıdır.'
      : null;

  // Mandatory D & Y validation (unless free task explicitly opted into non-question mode)
  const parsedCorrect = parseStrictNonNegativeInt(correctStr);
  const parsedWrong = parseStrictNonNegativeInt(wrongStr);
  const parsedOptionalBlank =
    blankStr.trim() === '' ? 0 : parseStrictNonNegativeInt(blankStr);

  let scoreError: string | null = null;
  if (!effectiveNonQuestion) {
    if (correctStr.trim() === '' || wrongStr.trim() === '') {
      scoreError = 'Doğru ve yanlış sayılarını girmek zorunludur.';
    } else if (parsedCorrect === null || parsedWrong === null) {
      scoreError = 'Doğru ve yanlış yalnızca 0 veya pozitif tam sayı olmalıdır.';
    } else if (
      hasFixedQuestionCount &&
      parsedCorrect + parsedWrong > (context.questionCount || 0)
    ) {
      scoreError = `Doğru + yanlış toplamı soru sayısını (${context.questionCount}) aşamaz.`;
    } else if (!hasFixedQuestionCount && parsedOptionalBlank === null) {
      scoreError = 'Boş sayısı 0 veya pozitif tam sayı olmalıdır.';
    }
  }

  const computedBlank = effectiveNonQuestion
    ? 0
    : hasFixedQuestionCount
      ? parsedCorrect !== null && parsedWrong !== null
        ? Math.max(0, (context.questionCount || 0) - (parsedCorrect + parsedWrong))
        : null
      : parsedOptionalBlank ?? 0;

  const computedTotalQuestions = effectiveNonQuestion
    ? 0
    : hasFixedQuestionCount
      ? context.questionCount || 0
      : parsedCorrect !== null && parsedWrong !== null && parsedOptionalBlank !== null
        ? parsedCorrect + parsedWrong + parsedOptionalBlank
        : null;

  const canSubmit = durationValid && scoreError === null;

  const showLiveMetrics =
    !effectiveNonQuestion &&
    parsedCorrect !== null &&
    parsedWrong !== null &&
    scoreError === null;
  const liveNet = showLiveMetrics
    ? Math.round((parsedCorrect! - parsedWrong! / 3) * 100) / 100
    : null;
  const liveAccuracyPct =
    showLiveMetrics && computedTotalQuestions && computedTotalQuestions > 0
      ? Math.round((parsedCorrect! / computedTotalQuestions) * 100)
      : null;
  const livePace =
    showLiveMetrics &&
    durationValid &&
    computedTotalQuestions &&
    computedTotalQuestions > 0
      ? Math.round((parsedDuration! / computedTotalQuestions) * 100) / 100
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouchedSubmit(true);
    if (!canSubmit || !parsedDuration) return;

    onConfirm({
      context,
      durationMinutes: parsedDuration,
      ...(effectiveNonQuestion
        ? { isNonQuestion: true }
        : {
            isNonQuestion: false,
            correct: parsedCorrect ?? 0,
            wrong: parsedWrong ?? 0,
            blank: computedBlank ?? 0,
          }),
    });
  };

  const handleSecondary = () => {
    if (fromTimer && onResumeTimer) {
      onResumeTimer();
    } else if (onCancel) {
      onCancel();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Görevi Bitir ve Sonuç Gir"
      className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-lg bg-surface border border-strong rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-4 border-b border-subtle flex items-start justify-between gap-3"
          style={{ borderTopWidth: '4px', borderTopColor: subj.accent }}
        >
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border"
                style={{
                  backgroundColor: subj.bg,
                  color: subj.text,
                  borderColor: subj.border,
                }}
              >
                <SubjIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{context.subject}</span>
              </span>
              {isQuestionBankTask && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-accent-soft text-accent">
                  <BookMarked className="w-3 h-3 shrink-0" />
                  <span>Soru Bankası</span>
                </span>
              )}
              {hasFixedQuestionCount && (
                <span className="px-2 py-0.5 rounded-md text-xs font-mono font-semibold bg-surface-muted text-primary">
                  {context.questionCount} soru
                </span>
              )}
            </div>
            <h2 className="text-lg font-bold text-primary leading-snug break-words">
              Görevi Bitir · Sonuç Girişi
            </h2>
            <p className="text-xs text-muted truncate" title={context.taskTitle}>
              {context.testName || context.taskTitle}
              {context.bookName ? ` · ${context.bookName}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={handleSecondary}
            aria-label={fromTimer ? 'Sayaca dön' : 'Kapat'}
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-muted hover:text-primary hover:bg-surface-hover shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="p-4 sm:p-5 space-y-4 overflow-y-auto"
        >
          {/* Duration Field */}
          <div className="p-3.5 rounded-xl bg-canvas border border-subtle space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="task-complete-duration"
                className="text-xs sm:text-sm font-semibold text-primary inline-flex items-center gap-1.5"
              >
                <Clock className="w-4 h-4 text-accent shrink-0" />
                <span>Geçen Çalışma Süresi (dk)</span>
              </label>
              {fromTimer && (
                <span className="text-xs font-mono tabular-nums text-muted">
                  Sayaç: <strong className="text-primary">{formatSecondsPreview(elapsedSeconds)}</strong>
                </span>
              )}
            </div>
            <input
              id="task-complete-duration"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={durationStr}
              onChange={(e) => setDurationStr(e.target.value)}
              placeholder="Örn: 25"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-subtle bg-surface text-base font-mono tabular-nums font-bold text-primary focus:outline-none focus:border-accent"
            />
            {durationError && (touchedSubmit || durationStr.trim() !== '') && (
              <p className="text-xs font-medium flex items-center gap-1" style={{ color: 'var(--warning)' }}>
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{durationError}</span>
              </p>
            )}
          </div>

          {/* Optional non-question toggle ONLY for free tasks without questionCount */}
          {allowNonQuestionOptIn && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-subtle bg-canvas cursor-pointer">
              <input
                type="checkbox"
                checked={isNonQuestion}
                onChange={(e) => setIsNonQuestion(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-subtle accent-[var(--accent)]"
              />
              <span className="text-xs sm:text-sm text-secondary leading-snug">
                Bu görev soru çözümü içermiyor{' '}
                <span className="text-muted">(okuma / konu tekrarı / yazılı özeti)</span>
              </span>
            </label>
          )}

          {/* Mandatory D / Y / B Section */}
          {!effectiveNonQuestion && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-primary">
                  Doğru ve Yanlış Sayıları <span style={{ color: 'var(--warning)' }}>*</span>
                </span>
                <span className="text-[11px] text-muted">0 geçerlidir · boş bırakılamaz</span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="task-complete-correct"
                    className="block text-xs font-semibold text-secondary"
                  >
                    Doğru (D) <span style={{ color: 'var(--warning)' }}>*</span>
                  </label>
                  <input
                    id="task-complete-correct"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoFocus
                    value={correctStr}
                    onChange={(e) => setCorrectStr(e.target.value)}
                    placeholder="—"
                    className="w-full min-h-[46px] px-3 py-2 rounded-xl border border-subtle bg-canvas text-center text-lg font-mono tabular-nums font-bold text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="task-complete-wrong"
                    className="block text-xs font-semibold text-secondary"
                  >
                    Yanlış (Y) <span style={{ color: 'var(--warning)' }}>*</span>
                  </label>
                  <input
                    id="task-complete-wrong"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={wrongStr}
                    onChange={(e) => setWrongStr(e.target.value)}
                    placeholder="—"
                    className="w-full min-h-[46px] px-3 py-2 rounded-xl border border-subtle bg-canvas text-center text-lg font-mono tabular-nums font-bold text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="task-complete-blank"
                    className="block text-xs font-semibold text-secondary"
                  >
                    {hasFixedQuestionCount ? 'Boş (Oto)' : 'Boş (Ops.)'}
                  </label>
                  {hasFixedQuestionCount ? (
                    <div
                      aria-live="polite"
                      className="w-full min-h-[46px] px-3 py-2 rounded-xl border border-subtle bg-surface-muted/70 text-center text-lg font-mono tabular-nums font-bold text-secondary flex items-center justify-center"
                    >
                      {computedBlank !== null ? computedBlank : '—'}
                    </div>
                  ) : (
                    <input
                      id="task-complete-blank"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={blankStr}
                      onChange={(e) => setBlankStr(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[46px] px-3 py-2 rounded-xl border border-subtle bg-canvas text-center text-lg font-mono tabular-nums font-bold text-primary placeholder:text-muted focus:outline-none focus:border-accent"
                    />
                  )}
                </div>
              </div>

              {/* Validation Message */}
              {scoreError &&
                (touchedSubmit ||
                  correctStr.trim() !== '' ||
                  wrongStr.trim() !== '' ||
                  blankStr.trim() !== '') && (
                  <div
                    role="alert"
                    className="px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2"
                    style={{
                      backgroundColor: 'var(--warning-soft)',
                      borderColor: 'var(--warning)',
                      color: 'var(--warning)',
                    }}
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{scoreError}</span>
                  </div>
                )}

              {!touchedSubmit &&
                correctStr.trim() === '' &&
                wrongStr.trim() === '' && (
                  <p className="text-xs text-muted">
                    Kaydı tamamlamak için Doğru (D) ve Yanlış (Y) sayılarını girmelisin.
                  </p>
                )}

              {/* Live Summary Preview: Net · Doğruluk % · dk/soru */}
              {showLiveMetrics && (
                <div className="p-3 rounded-xl bg-canvas border border-subtle grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
                  <div>
                    <div className="text-[11px] font-sans text-muted">Net (3Y=1D)</div>
                    <div className="text-base font-bold text-accent mt-0.5">
                      {liveNet !== null ? formatTRNumber(liveNet, 2) : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-sans text-muted">Doğruluk</div>
                    <div className="text-base font-bold text-primary mt-0.5">
                      {liveAccuracyPct !== null ? `%${liveAccuracyPct}` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-sans text-muted">Hız</div>
                    <div className="text-base font-bold text-primary mt-0.5">
                      {livePace !== null ? `${formatTRNumber(livePace, 2)} dk/s` : '—'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-2 border-t border-subtle flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={handleSecondary}
              className="w-full sm:w-auto min-h-[46px] px-4 py-2.5 rounded-xl border border-subtle bg-canvas text-sm font-semibold text-secondary hover:text-primary hover:bg-surface-hover transition-colors inline-flex items-center justify-center gap-1.5"
            >
              {fromTimer && <Play className="w-4 h-4 shrink-0" />}
              <span>{fromTimer ? 'Sayaca Devam Et' : 'Vazgeç'}</span>
            </button>

            <button
              type="submit"
              disabled={!canSubmit}
              className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Kaydet ve Görevi Tamamla</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
