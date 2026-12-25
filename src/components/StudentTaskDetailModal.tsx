import React, { useEffect } from 'react';
import {
  BarChart3,
  BookMarked,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Lock,
  Play,
  Target,
  X,
} from 'lucide-react';
import { MockExamType, PlannerTaskKind, Subject } from '../types';
import {
  formatTRNumber,
  formatTurkishDate,
  getExamTypeLabel,
} from '../utils/calculations';
import { getSubjectIdentity } from '../utils/subjectStyles';
import { QuestionBankTestMeta } from '../services/questionBankSync';

export interface StudentTaskDetailTarget {
  taskId?: string;
  title: string;
  subject: Subject;
  taskKind?: PlannerTaskKind;
  examType?: MockExamType;
  linkedExamId?: string;
  assignedDateISO?: string;
  completed: boolean;
  sourceTestId?: string;
  questionCount?: number;
  estimatedMinutes?: number;
  assignedDayLabel?: string;
  isWrittenExamPrep?: boolean;
  note?: string;
  bookName?: string;
  unitName?: string;
  testName?: string;
  testMeta?: QuestionBankTestMeta | null;
  completedDurationMinutes?: number;
  completedCorrect?: number;
  completedWrong?: number;
  completedBlank?: number;
  completedAt?: string;
  linkedMockNet?: number;
  linkedMockSuccessPct?: number | null;
  linkedMockDurationMinutes?: number | null;
  linkedMockTotalQuestions?: number;
}

interface StudentTaskDetailModalProps {
  isOpen: boolean;
  target: StudentTaskDetailTarget | null;
  onClose: () => void;
  onStartTaskWithTimer: (target: StudentTaskDetailTarget) => void;
  onManualCompleteTask?: (target: StudentTaskDetailTarget) => void;
  onOpenMockExamEntry?: (target: StudentTaskDetailTarget) => void;
  onViewMockExamAnalysis?: (examId?: string) => void;
}

export const StudentTaskDetailModal: React.FC<StudentTaskDetailModalProps> = ({
  isOpen,
  target,
  onClose,
  onStartTaskWithTimer,
  onManualCompleteTask,
  onOpenMockExamEntry,
  onViewMockExamAnalysis,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || !target) return null;

  const isMockExam = target.taskKind === 'mock_exam';
  const resolvedExamType: MockExamType = target.examType || 'standard_lgs';
  const examTypeLabel = getExamTypeLabel(resolvedExamType);

  const subj = getSubjectIdentity(target.subject);
  const SubjIcon = subj.icon;

  const hasScore =
    typeof target.completedCorrect === 'number' ||
    typeof target.completedWrong === 'number';
  const savedCorrect = Math.max(0, Math.round(target.completedCorrect ?? 0));
  const savedWrong = Math.max(0, Math.round(target.completedWrong ?? 0));
  const savedBlank = Math.max(
    0,
    typeof target.completedBlank === 'number'
      ? Math.round(target.completedBlank)
      : target.questionCount && target.questionCount > 0
        ? Math.max(0, target.questionCount - (savedCorrect + savedWrong))
        : 0
  );
  const scoreDenom = Math.max(
    target.linkedMockTotalQuestions || target.questionCount || 0,
    savedCorrect + savedWrong + savedBlank
  );
  const savedNet =
    typeof target.linkedMockNet === 'number'
      ? target.linkedMockNet
      : Math.round((savedCorrect - savedWrong / 3) * 100) / 100;
  const savedAccuracyPct =
    typeof target.linkedMockSuccessPct === 'number'
      ? target.linkedMockSuccessPct
      : hasScore && scoreDenom > 0
        ? Math.round((savedCorrect / scoreDenom) * 100)
        : null;
  const savedDuration =
    typeof target.linkedMockDurationMinutes === 'number' && target.linkedMockDurationMinutes > 0
      ? target.linkedMockDurationMinutes
      : target.completedDurationMinutes;

  const fullSourceLine = [target.bookName, target.unitName, target.testName]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isMockExam ? 'Deneme Sınavı Detayı' : 'Görev Detayı'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-lg bg-surface border border-subtle rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-4 border-b border-subtle flex items-start justify-between gap-3"
          style={{
            borderTopWidth: '4px',
            borderTopColor: isMockExam ? 'var(--info)' : subj.accent,
          }}
        >
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {isMockExam ? (
                <>
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border"
                    style={{
                      backgroundColor: 'var(--info-soft)',
                      color: 'var(--info)',
                      borderColor: 'var(--info)',
                    }}
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Deneme Sınavı</span>
                  </span>
                  <span
                    className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold"
                    style={
                      resolvedExamType === 'standard_lgs'
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent-text)',
                          }
                        : {
                            backgroundColor: 'var(--bg-surface-muted)',
                            color: 'var(--text-primary)',
                          }
                    }
                  >
                    {examTypeLabel}
                  </span>
                </>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border"
                  style={{
                    backgroundColor: subj.bg,
                    color: subj.text,
                    borderColor: subj.border,
                  }}
                >
                  <SubjIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{target.subject}</span>
                </span>
              )}

              {target.sourceTestId && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-accent-soft text-accent border border-accent/25">
                  <BookMarked className="w-3.5 h-3.5 shrink-0" />
                  <span>Soru Bankası</span>
                </span>
              )}
              {target.isWrittenExamPrep && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold border"
                  style={{
                    backgroundColor: 'var(--warning-soft)',
                    borderColor: 'var(--warning)',
                    color: 'var(--warning)',
                  }}
                >
                  Yazılı Hazırlık
                </span>
              )}
              {target.completed && (
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--success-soft)',
                    color: 'var(--success)',
                  }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Tamamlandı</span>
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-primary leading-snug break-words">
              {target.testName || target.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Görev penceresini kapat"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-muted hover:text-primary hover:bg-surface-hover shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Full Question Bank Source */}
          {fullSourceLine && !isMockExam && (
            <div className="p-3 rounded-xl bg-canvas border border-subtle space-y-0.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                Kaynak Kitap / Ünite / Test
              </div>
              <div className="text-sm font-medium text-primary break-words">
                {fullSourceLine}
              </div>
            </div>
          )}

          {/* Key Metadata Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {target.questionCount && target.questionCount > 0 ? (
              <div className="p-3 rounded-xl bg-canvas border border-subtle">
                <div className="text-[11px] text-muted flex items-center gap-1">
                  <Target className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span>Soru Sayısı</span>
                </div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-primary">
                  {target.questionCount} soru
                </div>
              </div>
            ) : null}

            {target.estimatedMinutes && target.estimatedMinutes > 0 ? (
              <div className="p-3 rounded-xl bg-canvas border border-subtle">
                <div className="text-[11px] text-muted flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span>{isMockExam ? 'Sınav Süresi' : 'Tahmini Süre'}</span>
                </div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-primary">
                  {isMockExam ? `${target.estimatedMinutes} dk` : `~${target.estimatedMinutes} dk`}
                </div>
              </div>
            ) : null}

            {target.assignedDayLabel && (
              <div className="p-3 rounded-xl bg-canvas border border-subtle col-span-2 sm:col-span-1">
                <div className="text-[11px] text-muted flex items-center gap-1">
                  <CalendarDays className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span>{isMockExam ? 'Planlanan Tarih' : 'Atanan Gün'}</span>
                </div>
                <div className="mt-1 text-sm font-bold text-primary truncate">
                  {target.assignedDayLabel}
                </div>
              </div>
            )}
          </div>

          {/* Optional Note */}
          {target.note && target.note.trim() && (
            <div className="p-3 rounded-xl bg-canvas border border-subtle space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                {isMockExam ? 'Veli / Koç Notu' : 'Not / Açıklama'}
              </div>
              <p className="text-sm text-secondary leading-relaxed break-words">
                {target.note.trim()}
              </p>
            </div>
          )}

          {/* Completed Summary OR Start Action */}
          {target.completed ? (
            <div className="space-y-3">
              <div
                className="p-4 rounded-xl border space-y-3"
                style={{
                  backgroundColor: 'var(--success-soft)',
                  borderColor: 'var(--success)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    className="inline-flex items-center gap-1.5 text-sm font-bold"
                    style={{ color: 'var(--success)' }}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{isMockExam ? 'Kayıtlı Deneme Özeti' : 'Kayıtlı Çözüm Özeti'}</span>
                  </div>
                  {target.completedAt && (
                    <span className="text-xs font-mono tabular-nums text-secondary">
                      {formatTurkishDate(target.completedAt)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono tabular-nums">
                  <div className="p-2.5 rounded-lg bg-surface border border-subtle">
                    <div className="text-xs font-sans text-muted">Süre</div>
                    <div className="text-sm font-bold text-primary mt-0.5">
                      {savedDuration && savedDuration > 0 ? `${savedDuration} dk` : '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface border border-subtle">
                    <div className="text-xs font-sans text-muted">D / Y / B</div>
                    <div className="text-sm font-bold text-primary mt-0.5">
                      {hasScore
                        ? `${savedCorrect}D / ${savedWrong}Y / ${savedBlank}B`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface border border-subtle">
                    <div className="text-xs font-sans text-muted">Net</div>
                    <div className="text-sm font-bold text-accent mt-0.5">
                      {hasScore || typeof target.linkedMockNet === 'number'
                        ? formatTRNumber(savedNet, 2)
                        : '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface border border-subtle">
                    <div className="text-xs font-sans text-muted">
                      {isMockExam ? 'Başarı' : 'Doğruluk'}
                    </div>
                    <div className="text-sm font-bold text-primary mt-0.5">
                      {savedAccuracyPct !== null
                        ? `%${formatTRNumber(savedAccuracyPct, isMockExam ? 1 : 0)}`
                        : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {isMockExam && onViewMockExamAnalysis && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewMockExamAnalysis(target.linkedExamId);
                  }}
                  className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm sm:text-base font-bold transition-colors inline-flex items-center justify-center gap-2"
                >
                  <BarChart3 className="w-4 h-4 shrink-0" />
                  <span>Analizde Gör</span>
                </button>
              )}

              <div className="p-3 rounded-xl bg-canvas border border-subtle flex items-start gap-2 text-xs text-muted">
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {isMockExam
                    ? 'Bu deneme tamamlandı ve Deneme & Analiz kaydına işlendi. Plan değişikliği gerekiyorsa Ebeveyn / Koç modunu kullanabilirsin.'
                    : 'Bu görev tamamlandı ve sonuçları kaydedildi. Düzenleme veya sıfırlama gerekiyorsa Ebeveyn / Koç modunu kullanabilirsin.'}
                </span>
              </div>
            </div>
          ) : isMockExam ? (
            <div className="pt-1 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartTaskWithTimer(target);
                }}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-base font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-2"
              >
                <Play className="w-5 h-5 fill-current shrink-0" />
                <span>Sınavı Başlat</span>
              </button>

              {onOpenMockExamEntry && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenMockExamEntry(target);
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-subtle bg-canvas text-sm font-semibold text-secondary hover:text-primary hover:bg-surface-hover transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <ClipboardCheck className="w-4 h-4 shrink-0" />
                  <span>Sonucu Doğrudan Gir</span>
                </button>
              )}
            </div>
          ) : (
            <div className="pt-1 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartTaskWithTimer(target);
                }}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-base font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-2"
              >
                <Play className="w-5 h-5 fill-current shrink-0" />
                <span>Görevi Başlat</span>
              </button>

              {onManualCompleteTask && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onManualCompleteTask(target);
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-subtle bg-canvas text-sm font-semibold text-secondary hover:text-primary hover:bg-surface-hover transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Önceden Çözdüm · Süre ve D/Y Girerek Bitir</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-subtle bg-surface flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-subtle bg-canvas text-sm font-semibold text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
};
