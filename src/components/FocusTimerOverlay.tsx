import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  Check,
  ClipboardCheck,
  LogOut,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { StudyType, Subject } from '../types';
import { getExamTypeLabel } from '../utils/calculations';
import { getSubjectIdentity } from '../utils/subjectStyles';
import {
  TaskCompletionContext,
  TaskCompletionModal,
  TaskCompletionPayload,
} from './TaskCompletionModal';
import {
  FocusTimerDisplay,
  formatCalmTimerText,
  TimerAppearanceControls,
  useTimerDisplayPrefs,
} from './FocusTimerDisplay';

export type FocusTimerViewMode = 'closed' | 'fullscreen' | 'minimized';

export interface FocusTimerState {
  seconds: number;
  running: boolean;
  viewMode: FocusTimerViewMode;
  subject: Subject;
  studyType: StudyType;
  topic: string;
  taskContext?: TaskCompletionContext | null;
}

export function formatFocusTimer(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

interface FocusTimerOverlayProps {
  timer: FocusTimerState;
  onToggleRunning: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onMinimize: () => void;
  onExpand: () => void;
  onDiscardAndClose: () => void;
  onSaveAndFinish: (minutes: number) => void;
  onCompleteTaskWithResult?: (payload: TaskCompletionPayload) => void;
  onFinishMockExamTask?: (context: TaskCompletionContext, elapsedMinutes: number) => void;
}

const SAFE_EXIT_THRESHOLD_SECONDS = 10;

async function tryEnterBrowserFullscreen(): Promise<void> {
  try {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (!document.fullscreenElement) {
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        await el.webkitRequestFullscreen();
      }
    }
  } catch {
    // Graceful fallback (e.g. iOS Safari / iframe restrictions): fixed overlay still provides full-screen view
  }
}

async function tryExitBrowserFullscreen(): Promise<void> {
  try {
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      await document.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore exit errors gracefully
  }
}

export const FocusTimerOverlay: React.FC<FocusTimerOverlayProps> = ({
  timer,
  onToggleRunning,
  onPause,
  onResume,
  onReset,
  onMinimize,
  onExpand,
  onDiscardAndClose,
  onSaveAndFinish,
  onCompleteTaskWithResult,
  onFinishMockExamTask,
}) => {
  const [timerPrefs, updateTimerPrefs] = useTimerDisplayPrefs();
  const [exitPromptOpen, setExitPromptOpen] = useState(false);
  const [shortTimerPrompt, setShortTimerPrompt] = useState(false);
  const [completionModalOpen, setCompletionModalOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [zenFullscreen, setZenFullscreen] = useState(false);
  const wasRunningBeforePromptRef = useRef(false);
  const appearancePopoverRef = useRef<HTMLDivElement | null>(null);

  const hasTaskContext = Boolean(timer.taskContext);
  const isMockExamTaskContext = timer.taskContext?.taskKind === 'mock_exam';

  // Clear local dialogs & exit native fullscreen whenever the overlay closes or minimizes
  useEffect(() => {
    if (timer.viewMode !== 'fullscreen') {
      setAppearanceOpen(false);
      if (zenFullscreen) {
        setZenFullscreen(false);
        void tryExitBrowserFullscreen();
      }
    }
    if (timer.viewMode === 'closed') {
      setExitPromptOpen(false);
      setShortTimerPrompt(false);
      setCompletionModalOpen(false);
      wasRunningBeforePromptRef.current = false;
    }
  }, [timer.viewMode, zenFullscreen]);

  // Sync if user exits native browser fullscreen via browser UI / ESC
  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement && zenFullscreen) {
        setZenFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, [zenFullscreen]);

  // Close Görünüm popover on outside click
  useEffect(() => {
    if (!appearanceOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        appearancePopoverRef.current &&
        !appearancePopoverRef.current.contains(e.target as Node)
      ) {
        setAppearanceOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [appearanceOpen]);

  // Lock background scroll ONLY while in full-screen view; restore strictly on minimize/close
  useEffect(() => {
    if (timer.viewMode !== 'fullscreen') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [timer.viewMode]);

  const handleToggleZenFullscreen = () => {
    setAppearanceOpen(false);
    if (zenFullscreen) {
      setZenFullscreen(false);
      void tryExitBrowserFullscreen();
    } else {
      setZenFullscreen(true);
      void tryEnterBrowserFullscreen();
    }
  };

  const handleRequestSafeExit = () => {
    setAppearanceOpen(false);
    // Fast exit for quick tests or unstarted timers (< 10 sn): close & reset immediately
    if (timer.seconds < SAFE_EXIT_THRESHOLD_SECONDS) {
      setExitPromptOpen(false);
      setShortTimerPrompt(false);
      setCompletionModalOpen(false);
      if (zenFullscreen) {
        setZenFullscreen(false);
        void tryExitBrowserFullscreen();
      }
      onDiscardAndClose();
      return;
    }
    wasRunningBeforePromptRef.current = timer.running;
    if (timer.running) {
      onPause();
    }
    setShortTimerPrompt(false);
    setCompletionModalOpen(false);
    setExitPromptOpen(true);
  };

  const handleContinueFromExitPrompt = () => {
    setExitPromptOpen(false);
    if (wasRunningBeforePromptRef.current) {
      onResume();
    }
  };

  const handleConfirmDiscard = () => {
    setExitPromptOpen(false);
    setShortTimerPrompt(false);
    setCompletionModalOpen(false);
    setAppearanceOpen(false);
    if (zenFullscreen) {
      setZenFullscreen(false);
      void tryExitBrowserFullscreen();
    }
    wasRunningBeforePromptRef.current = false;
    onDiscardAndClose();
  };

  const handleOpenTaskCompletionForm = () => {
    wasRunningBeforePromptRef.current = timer.running;
    if (timer.running) {
      onPause();
    }
    setExitPromptOpen(false);
    setShortTimerPrompt(false);
    setAppearanceOpen(false);
    if (zenFullscreen) {
      setZenFullscreen(false);
      void tryExitBrowserFullscreen();
    }
    setCompletionModalOpen(true);
  };

  const handleResumeFromCompletionModal = () => {
    setCompletionModalOpen(false);
    onResume();
  };

  const handleSaveAndFinishDirect = () => {
    setAppearanceOpen(false);
    if (isMockExamTaskContext && timer.taskContext && onFinishMockExamTask) {
      // Mock exam task: DO NOT open single D/Y modal; open pre-filled Deneme Ekle form
      const mins = Math.max(1, Math.round(timer.seconds / 60));
      setExitPromptOpen(false);
      setShortTimerPrompt(false);
      setCompletionModalOpen(false);
      if (zenFullscreen) {
        setZenFullscreen(false);
        void tryExitBrowserFullscreen();
      }
      onFinishMockExamTask(timer.taskContext, mins);
      return;
    }
    if (hasTaskContext) {
      // Task context active: Pause and open mandatory D/Y Task Completion Modal
      handleOpenTaskCompletionForm();
      return;
    }
    if (timer.seconds === 0) {
      handleConfirmDiscard();
      return;
    }
    if (timer.seconds < 60) {
      wasRunningBeforePromptRef.current = timer.running;
      if (timer.running) {
        onPause();
      }
      setExitPromptOpen(false);
      setShortTimerPrompt(true);
      return;
    }
    const mins = Math.max(1, Math.round(timer.seconds / 60));
    setExitPromptOpen(false);
    setShortTimerPrompt(false);
    if (zenFullscreen) {
      setZenFullscreen(false);
      void tryExitBrowserFullscreen();
    }
    onSaveAndFinish(mins);
  };

  const handleSaveAndFinishFromExitPrompt = () => {
    if (isMockExamTaskContext && timer.taskContext && onFinishMockExamTask) {
      const mins = Math.max(1, Math.round(timer.seconds / 60));
      setExitPromptOpen(false);
      setShortTimerPrompt(false);
      setCompletionModalOpen(false);
      if (zenFullscreen) {
        setZenFullscreen(false);
        void tryExitBrowserFullscreen();
      }
      onFinishMockExamTask(timer.taskContext, mins);
      return;
    }
    if (hasTaskContext) {
      handleOpenTaskCompletionForm();
      return;
    }
    const mins = Math.max(1, Math.round(timer.seconds / 60));
    setExitPromptOpen(false);
    setShortTimerPrompt(false);
    if (zenFullscreen) {
      setZenFullscreen(false);
      void tryExitBrowserFullscreen();
    }
    onSaveAndFinish(mins);
  };

  // Keyboard Escape handler: closes popover -> exits Zen Fullscreen -> safe exit
  useEffect(() => {
    if (timer.viewMode !== 'fullscreen' && !exitPromptOpen && !completionModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (appearanceOpen) {
        setAppearanceOpen(false);
      } else if (completionModalOpen) {
        handleResumeFromCompletionModal();
      } else if (exitPromptOpen) {
        handleContinueFromExitPrompt();
      } else if (zenFullscreen) {
        setZenFullscreen(false);
        void tryExitBrowserFullscreen();
      } else {
        handleRequestSafeExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (timer.viewMode === 'closed') return null;

  const formattedTime = formatFocusTimer(timer.seconds);
  const calmMinimizedText = formatCalmTimerText(timer.seconds, timerPrefs.timerHideSeconds);
  const statusDotColor = timer.running
    ? 'var(--accent)'
    : timer.seconds > 0
      ? 'var(--warning)'
      : 'var(--text-muted)';
  const subjIdentity = getSubjectIdentity(timer.subject);
  const SubjIcon = subjIdentity.icon;
  const finishButtonLabel = hasTaskContext ? 'Durdur ve Bitir' : 'Kaydet ve Bitir';
  const targetSeconds =
    timer.taskContext?.estimatedMinutes && timer.taskContext.estimatedMinutes > 0
      ? timer.taskContext.estimatedMinutes * 60
      : null;
  const phaseLabel = isMockExamTaskContext ? 'Sınav' : 'Odak';
  const activeTaskTitle =
    timer.taskContext?.testName || timer.topic.trim() || timer.subject;

  // Minimized floating bar (allows navigating all tabs freely while timer lives in corner)
  if (timer.viewMode === 'minimized') {
    return (
      <>
        <div className="fixed z-40 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] sm:bottom-[calc(3.75rem+env(safe-area-inset-bottom))] lg:bottom-6 right-3 sm:right-6 left-3 sm:left-auto flex flex-col items-end gap-2 pointer-events-none">
          {exitPromptOpen && (
            <div
              role="dialog"
              aria-label="Sayaçtan çıkış seçeneği"
              className="pointer-events-auto w-full sm:w-80 rounded-2xl bg-surface border border-strong shadow-2xl p-4 space-y-3"
            >
              <div className="space-y-1">
                <div className="text-sm font-bold text-primary">
                  Sayaçta {formattedTime} geçti
                </div>
                <p className="text-xs text-secondary leading-relaxed">
                  Süreyi kaydetmeden çıkarsan hiçbir kayıt oluşturulmaz ve sayaç sıfırlanır.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleContinueFromExitPrompt}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-subtle bg-canvas text-sm font-semibold text-primary hover:bg-surface-hover transition-colors"
                >
                  Devam Et
                </button>
                <button
                  type="button"
                  onClick={handleSaveAndFinishFromExitPrompt}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold transition-colors"
                >
                  {hasTaskContext
                    ? 'Durdur ve Bitir'
                    : `Kaydet ve Bitir (${Math.max(1, Math.round(timer.seconds / 60))} dk)`}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDiscard}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-subtle bg-surface text-sm font-medium hover:bg-surface-hover transition-colors"
                  style={{ color: 'var(--warning)' }}
                >
                  Kaydetmeden Çık
                </button>
              </div>
            </div>
          )}

          <div
            role="region"
            aria-label="Küçültülmüş çalışma sayacı"
            className="pointer-events-auto w-full sm:w-auto sm:min-w-[310px] rounded-2xl bg-surface border border-accent/50 shadow-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5"
          >
            <button
              type="button"
              onClick={() => {
                setExitPromptOpen(false);
                onExpand();
              }}
              className="flex items-center gap-2.5 min-w-0 text-left group"
              title="Tam ekran sayaca dön"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: statusDotColor }}
              />
              <span className="font-mono tabular-nums font-bold text-lg sm:text-xl text-primary shrink-0">
                {calmMinimizedText}
              </span>
              <span className="text-xs text-muted truncate hidden xs:inline">
                · {timer.taskContext?.testName || timer.subject}
              </span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleRunning}
                aria-label={timer.running ? 'Duraklat' : 'Devam Et'}
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border border-subtle bg-canvas text-primary hover:bg-surface-hover transition-colors"
              >
                {timer.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setExitPromptOpen(false);
                  onExpand();
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                Devam Et
              </button>
              <button
                type="button"
                onClick={handleRequestSafeExit}
                aria-label="Sayacı kapat"
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Task Completion Modal (if triggered from minimized exit prompt) */}
        {hasTaskContext && onCompleteTaskWithResult && (
          <TaskCompletionModal
            isOpen={completionModalOpen}
            context={timer.taskContext || null}
            elapsedSeconds={timer.seconds}
            fromTimer
            onResumeTimer={handleResumeFromCompletionModal}
            onConfirm={(payload) => {
              setCompletionModalOpen(false);
              onCompleteTaskWithResult(payload);
            }}
          />
        )}
      </>
    );
  }

  // Full-Screen Focus Mode Overlay (Standard & Distraction-Free Zen Fullscreen)
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Odak Modu Kronometresi"
      className="fixed inset-0 z-50 bg-canvas text-primary flex flex-col overflow-y-auto"
    >
      {/* Top Bar: Standard full bar OR minimal quiet corner controls in Zen Fullscreen */}
      {!zenFullscreen ? (
        <header className="sticky top-0 z-20 w-full shrink-0 border-b border-subtle bg-surface/95 backdrop-blur-sm pt-[env(safe-area-inset-top)]">
          <div className="max-w-5xl mx-auto px-3 sm:px-6 min-h-[60px] py-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleRequestSafeExit}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-subtle bg-canvas text-xs sm:text-sm font-semibold text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Geri Dön</span>
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative" ref={appearancePopoverRef}>
              <button
                type="button"
                onClick={() => setAppearanceOpen((prev) => !prev)}
                aria-expanded={appearanceOpen}
                aria-label="Sayaç görünüm ayarları"
                className={`min-h-[42px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  appearanceOpen
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span>Görünüm</span>
              </button>

              <button
                type="button"
                onClick={handleToggleZenFullscreen}
                title="Dikkat dağıtmayan tam ekran odak"
                className="min-h-[42px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-subtle bg-canvas text-xs sm:text-sm font-semibold text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                <Maximize2 className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Tam Ekran</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setExitPromptOpen(false);
                  setShortTimerPrompt(false);
                  setAppearanceOpen(false);
                  onMinimize();
                }}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-subtle bg-canvas text-xs sm:text-sm font-semibold text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                <Minimize2 className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Küçült</span>
              </button>

              <button
                type="button"
                onClick={handleRequestSafeExit}
                aria-label="Sayacı kapat"
                title="Kapat (Esc)"
                className="min-w-[42px] min-h-[42px] inline-flex items-center justify-center rounded-xl border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              {appearanceOpen && (
                <div
                  role="dialog"
                  aria-label="Sayaç görünümü"
                  className="absolute right-0 top-[calc(100%+0.5rem)] z-30 w-[min(92vw,340px)] max-h-[76vh] overflow-y-auto rounded-2xl border border-strong bg-surface shadow-2xl p-4"
                >
                  <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-subtle">
                    <div>
                      <div className="text-sm font-bold text-primary">Sayaç Görünümü</div>
                      <div className="text-[11px] text-muted">
                        Anlık uygulanır · Yalnızca bu cihazda saklanır
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAppearanceOpen(false)}
                      aria-label="Görünüm penceresini kapat"
                      className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <TimerAppearanceControls
                    prefs={timerPrefs}
                    onChange={updateTimerPrefs}
                    layout="popover"
                  />
                </div>
              )}
            </div>
          </div>
        </header>
      ) : (
        <div
          className="w-full shrink-0 pt-[calc(0.75rem+env(safe-area-inset-top))] px-4 sm:px-6 flex items-center justify-end relative z-20"
          ref={appearancePopoverRef}
        >
          <button
            type="button"
            onClick={() => setAppearanceOpen((prev) => !prev)}
            aria-expanded={appearanceOpen}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-subtle bg-surface/80 text-xs font-medium text-muted hover:text-primary hover:bg-surface transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>Görünüm</span>
          </button>

          {appearanceOpen && (
            <div
              role="dialog"
              aria-label="Sayaç görünümü"
              className="absolute right-4 sm:right-6 top-[calc(100%+0.5rem)] z-30 w-[min(92vw,340px)] max-h-[76vh] overflow-y-auto rounded-2xl border border-strong bg-surface shadow-2xl p-4"
            >
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-subtle">
                <div className="text-sm font-bold text-primary">Sayaç Görünümü</div>
                <button
                  type="button"
                  onClick={() => setAppearanceOpen(false)}
                  aria-label="Kapat"
                  className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <TimerAppearanceControls
                prefs={timerPrefs}
                onChange={updateTimerPrefs}
                layout="popover"
              />
            </div>
          )}
        </div>
      )}

      {/* Center Stage: Context + Calm FocusTimerDisplay + Smart Exit / Short Timer Cards */}
      <div className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col items-center justify-center gap-5 sm:gap-7">
        {/* Study / Active Task Context Header */}
        {zenFullscreen ? (
          <div className="text-center space-y-1 max-w-2xl px-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">
              {isMockExamTaskContext ? getExamTypeLabel(timer.taskContext?.examType || 'standard_lgs') : timer.subject}
            </div>
            <h2 className="text-lg sm:text-2xl font-bold text-primary break-words">
              {activeTaskTitle}
            </h2>
          </div>
        ) : (
          <div className="text-center space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {isMockExamTaskContext ? (
                <>
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs sm:text-sm font-bold border"
                    style={{
                      backgroundColor: 'var(--info-soft)',
                      color: 'var(--info)',
                      borderColor: 'var(--info)',
                    }}
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Deneme Sınavı</span>
                  </span>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs sm:text-sm font-semibold bg-accent-soft text-accent border border-accent/25">
                    {getExamTypeLabel(timer.taskContext?.examType || 'standard_lgs')}
                  </span>
                </>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs sm:text-sm font-semibold border"
                  style={{
                    backgroundColor: subjIdentity.bg,
                    color: subjIdentity.text,
                    borderColor: subjIdentity.border,
                  }}
                >
                  <SubjIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{timer.subject}</span>
                </span>
              )}

              {timer.taskContext?.sourceTestId && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-accent-soft text-accent border border-accent/25">
                  <BookMarked className="w-3.5 h-3.5 shrink-0" />
                  <span>Soru Bankası</span>
                </span>
              )}

              {timer.taskContext?.questionCount && timer.taskContext.questionCount > 0 ? (
                <span className="px-2.5 py-1 rounded-lg text-xs sm:text-sm font-mono font-bold bg-surface border border-subtle text-primary">
                  {timer.taskContext.questionCount} soru
                </span>
              ) : !isMockExamTaskContext ? (
                <span className="text-xs sm:text-sm font-medium text-muted">
                  Odak Süresi · {timer.studyType}
                </span>
              ) : null}

              {timer.taskContext?.estimatedMinutes && timer.taskContext.estimatedMinutes > 0 && (
                <span className="text-xs font-mono text-muted">
                  {isMockExamTaskContext
                    ? `Süre ${timer.taskContext.estimatedMinutes} dk`
                    : `Hedef ~${timer.taskContext.estimatedMinutes} dk`}
                </span>
              )}
            </div>

            {(timer.taskContext?.testName || timer.topic.trim()) && (
              <h2 className="text-lg sm:text-2xl font-bold text-primary break-words">
                {timer.taskContext?.testName || timer.topic.trim()}
              </h2>
            )}

            {timer.taskContext?.bookName && (
              <p className="text-xs sm:text-sm text-secondary break-words">
                {timer.taskContext.bookName}
                {timer.taskContext.unitName ? ` · ${timer.taskContext.unitName}` : ''}
              </p>
            )}
          </div>
        )}

        {/* Calm Reusable FocusTimerDisplay (5 Styles × 4 Sizes × Optional Hide Seconds) */}
        <FocusTimerDisplay
          seconds={timer.seconds}
          running={timer.running}
          targetSeconds={targetSeconds}
          phaseLabel={phaseLabel}
          style={timerPrefs.timerStyle}
          size={timerPrefs.timerSize}
          hideSeconds={timerPrefs.timerHideSeconds}
        />

        {/* Smart Exit Prompt (Shown ONLY when elapsed >= 10 seconds) */}
        {exitPromptOpen && (
          <div
            role="alertdialog"
            aria-label="Sayaçtan çıkış onayı"
            className="w-full max-w-md rounded-2xl bg-surface border border-strong shadow-xl p-5 text-center space-y-4"
          >
            <div className="space-y-1">
              <h3 className="text-base sm:text-lg font-bold text-primary">
                Odak oturumundan çıkmak istiyor musun?
              </h3>
              <p className="text-sm text-secondary leading-relaxed">
                Şu ana kadar <strong className="font-mono text-primary">{formattedTime}</strong>{' '}
                geçti. Kaydetmeden çıkarsan görev tamamlanmamış kalır ve hiçbir kayıt oluşturulmaz.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleContinueFromExitPrompt}
                className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl border border-subtle bg-canvas text-sm font-semibold text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                Devam Et
              </button>
              <button
                type="button"
                onClick={handleConfirmDiscard}
                className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl border border-subtle bg-surface text-sm font-semibold hover:bg-surface-hover transition-colors whitespace-nowrap"
                style={{ color: 'var(--warning)' }}
              >
                Kaydetmeden Çık
              </button>
              <button
                type="button"
                onClick={handleSaveAndFinishFromExitPrompt}
                className="min-h-[44px] w-full sm:w-auto sm:flex-1 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold transition-colors whitespace-nowrap"
              >
                {finishButtonLabel}
              </button>
            </div>
          </div>
        )}

        {/* Short Timer (< 60 sn) Prompt when clicking Kaydet ve Bitir directly in free timer mode */}
        {!hasTaskContext && shortTimerPrompt && !exitPromptOpen && (
          <div
            className="w-full max-w-md p-4 rounded-2xl border text-sm text-center space-y-3"
            style={{
              backgroundColor: 'var(--warning-soft)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--warning)',
            }}
          >
            <p className="leading-relaxed">
              Henüz 1 dakikadan az süre ({timer.seconds} sn) geçti. En az 1 dk ölçüm yapman
              önerilir; 0 dk sahte kayıt oluşturulmaz.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShortTimerPrompt(false);
                  onResume();
                }}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold rounded-xl border border-current"
              >
                Devam Et
              </button>
              <button
                type="button"
                onClick={() => {
                  setShortTimerPrompt(false);
                  if (zenFullscreen) {
                    setZenFullscreen(false);
                    void tryExitBrowserFullscreen();
                  }
                  onSaveAndFinish(1);
                }}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold rounded-xl bg-accent text-accent-fg"
              >
                1 dk Olarak Aktar
              </button>
              <button
                type="button"
                onClick={handleConfirmDiscard}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold rounded-xl border border-subtle bg-surface text-secondary hover:text-primary"
              >
                Kaydetmeden Çık
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls Dock */}
      {zenFullscreen ? (
        <footer className="shrink-0 w-full max-w-xl mx-auto px-4 sm:px-6 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))]">
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                setExitPromptOpen(false);
                setShortTimerPrompt(false);
                onToggleRunning();
              }}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm sm:text-base font-semibold rounded-xl border border-strong bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              {timer.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{timer.running ? 'Duraklat' : timer.seconds > 0 ? 'Devam Et' : 'Başlat'}</span>
            </button>

            <button
              type="button"
              disabled={!hasTaskContext && timer.seconds === 0}
              onClick={handleSaveAndFinishDirect}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm sm:text-base font-semibold rounded-xl bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              <span>Bitir</span>
            </button>

            <button
              type="button"
              onClick={handleToggleZenFullscreen}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-subtle bg-transparent text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              <Minimize2 className="w-4 h-4" />
              <span>Tam Ekrandan Çık</span>
            </button>
          </div>
        </footer>
      ) : (
        <footer className="shrink-0 w-full max-w-2xl mx-auto px-4 sm:px-6 pt-2 pb-[calc(1.75rem+env(safe-area-inset-bottom))] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                setExitPromptOpen(false);
                setShortTimerPrompt(false);
                onToggleRunning();
              }}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold rounded-xl border border-strong bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              {timer.running ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              <span>{timer.running ? 'Duraklat' : timer.seconds > 0 ? 'Devam Et' : 'Başlat'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setExitPromptOpen(false);
                setShortTimerPrompt(false);
                onReset();
              }}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-medium rounded-xl border border-subtle bg-surface text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Sıfırla</span>
            </button>

            <button
              type="button"
              disabled={!hasTaskContext && timer.seconds === 0}
              onClick={handleSaveAndFinishDirect}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold rounded-xl bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <Check className="w-5 h-5" />
              <span>{finishButtonLabel}</span>
            </button>
          </div>

          {/* Distinct Secondary Exit Button (Visually separated from primary Save button) */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleRequestSafeExit}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-xl border border-subtle bg-transparent text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Kaydetmeden Çık</span>
            </button>
            <span className="hidden sm:inline text-xs text-muted">
              İpucu: Masaüstünde <kbd className="px-1.5 py-0.5 rounded border border-subtle bg-surface font-mono text-[11px]">Esc</kbd> ile güvenli çıkış yapabilirsin
            </span>
          </div>
        </footer>
      )}

      {/* Task Completion Modal (Mandatory D/Y entry when stopping a task timer) */}
      {hasTaskContext && onCompleteTaskWithResult && (
        <TaskCompletionModal
          isOpen={completionModalOpen}
          context={timer.taskContext || null}
          elapsedSeconds={timer.seconds}
          fromTimer
          onResumeTimer={handleResumeFromCompletionModal}
          onConfirm={(payload) => {
            setCompletionModalOpen(false);
            onCompleteTaskWithResult(payload);
          }}
        />
      )}
    </div>
  );
};

