import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Minus, Plus, RotateCcw, Sparkles, Tag, X } from 'lucide-react';
import { AppData, DailyFreeTimeTag } from '../types';
import {
  DAILY_FREE_TIME_TAGS,
  DAY_SHORT_LABELS,
  DayLoadSummary,
  evaluateDayDensity,
  formatDensityPct,
  formatMinutesReadable,
  formatTurkishShortDate,
  getDayOfWeekKey,
  getDensityVisualStyle,
  getEffectiveWeeklyFreeTimeTemplate,
  parseTRNumber,
} from '../utils/calculations';

interface DayFreeTimeModalProps {
  isOpen: boolean;
  dateISO: string | null;
  weekDateISOs: string[];
  data: AppData;
  dayLoad: DayLoadSummary | null;
  onClose: () => void;
  onSaveSingleDay: (
    dateISO: string,
    payload: { minutes: number; tag?: DailyFreeTimeTag; note?: string }
  ) => void;
  onApplyToWeek: (
    weekDateISOs: string[],
    payload: { minutes: number; tag?: DailyFreeTimeTag; note?: string }
  ) => void;
  onResetToTemplate: (dateISO: string) => void;
}

const QUICK_PRESETS: Array<{ label: string; minutes: number }> = [
  { label: '0 (Mola)', minutes: 0 },
  { label: '1 sa', minutes: 60 },
  { label: '2 sa', minutes: 120 },
  { label: '3 sa', minutes: 180 },
  { label: '4 sa', minutes: 240 },
  { label: '5 sa', minutes: 300 },
  { label: '6 sa', minutes: 360 },
  { label: '8 sa', minutes: 480 },
  { label: '10 sa', minutes: 600 },
];

const MAX_FREE_MINUTES = 840; // 14 saat
const MAX_NOTE_LENGTH = 100;

export const DayFreeTimeModal: React.FC<DayFreeTimeModalProps> = ({
  isOpen,
  dateISO,
  weekDateISOs,
  data,
  dayLoad,
  onClose,
  onSaveSingleDay,
  onApplyToWeek,
  onResetToTemplate,
}) => {
  const [minutes, setMinutes] = useState<number>(240);
  const [minutesInput, setMinutesInput] = useState<string>('240');
  const [tag, setTag] = useState<DailyFreeTimeTag | undefined>(undefined);
  const [note, setNote] = useState<string>('');

  useEffect(() => {
    if (!isOpen || !dateISO || !dayLoad) return;
    const initialMins = Math.min(MAX_FREE_MINUTES, Math.max(0, Math.round(dayLoad.freeTimeMinutes)));
    setMinutes(initialMins);
    setMinutesInput(String(initialMins));
    setTag(dayLoad.overrideTag);
    setNote(dayLoad.overrideNote || '');
  }, [isOpen, dateISO, dayLoad]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const dayKey = dateISO ? getDayOfWeekKey(dateISO) : 'Pazartesi';
  const templateMinutes = useMemo(() => {
    const tpl = getEffectiveWeeklyFreeTimeTemplate(data);
    return tpl[dayKey];
  }, [data, dayKey]);

  const previewEval = useMemo(() => {
    if (!dayLoad) return null;
    return evaluateDayDensity(dayLoad.totalPlannedMinutes, minutes, dayLoad.densityThresholds);
  }, [dayLoad, minutes]);

  const previewStyle = useMemo(() => {
    if (!previewEval) return null;
    return getDensityVisualStyle(previewEval.densityLevel, data.settings.theme);
  }, [previewEval, data.settings.theme]);

  if (!isOpen || !dateISO || !dayLoad || !previewEval || !previewStyle) return null;

  const titleDate = `${formatTurkishShortDate(dateISO)} ${DAY_SHORT_LABELS[dayKey]}`;

  const applyMinutes = (nextVal: number) => {
    const clamped = Math.min(MAX_FREE_MINUTES, Math.max(0, Math.round(nextVal)));
    setMinutes(clamped);
    setMinutesInput(String(clamped));
  };

  const stepMinutes = (delta: number) => {
    setMinutes((prev) => {
      const clamped = Math.min(MAX_FREE_MINUTES, Math.max(0, Math.round(prev + delta)));
      setMinutesInput(String(clamped));
      return clamped;
    });
  };

  const handleQuickPreset = (presetMin: number) => {
    applyMinutes(presetMin);
    if (presetMin === 0 && !tag) {
      setTag('mola');
    } else if (presetMin > 0 && tag === 'mola') {
      setTag(undefined);
    }
  };

  const handleDirectInputChange = (raw: string) => {
    setMinutesInput(raw);
    const parsed = parseTRNumber(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      setMinutes(Math.min(MAX_FREE_MINUTES, Math.round(parsed)));
    }
  };

  const handleDirectInputBlur = () => {
    const parsed = parseTRNumber(minutesInput);
    const safe = Number.isFinite(parsed)
      ? Math.min(MAX_FREE_MINUTES, Math.max(0, Math.round(parsed)))
      : minutes;
    applyMinutes(safe);
  };

  const payload = {
    minutes,
    ...(tag ? { tag } : {}),
    ...(note.trim() ? { note: note.trim().slice(0, MAX_NOTE_LENGTH) } : {}),
  };

  const barPct =
    previewEval.utilizationPct === null
      ? 100
      : Math.min(100, Math.max(0, Math.round(previewEval.utilizationPct)));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="day-free-time-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-subtle bg-surface shadow-2xl p-4 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="day-free-time-modal-title"
                className="text-lg sm:text-xl font-bold text-primary leading-tight"
              >
                {titleDate} Serbest Zamanı
              </h2>
              <p className="text-xs sm:text-sm text-muted mt-0.5">
                Haftalık şablon: <span className="font-mono font-semibold text-secondary">{formatMinutesReadable(templateMinutes)}</span>
                {dayLoad.isOverride ? ' · Bu güne özel ayar aktif' : ' · Şablondan geliyor'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-10 h-10 rounded-xl border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover inline-flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Presets */}
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">
            Hızlı Süre Seçimi
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_PRESETS.map((preset) => {
              const active = minutes === preset.minutes;
              return (
                <button
                  key={preset.minutes}
                  type="button"
                  onClick={() => handleQuickPreset(preset.minutes)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-semibold transition-colors ${
                    active
                      ? 'bg-accent text-accent-fg border-accent'
                      : 'bg-canvas text-primary border-subtle hover:bg-surface-hover'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Stepper (0-14 sa, 30 dk steps) + Direct Minutes Input */}
        <div className="rounded-xl border border-subtle bg-canvas p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-muted">Serbest Zaman Ayarı (0 – 14 sa)</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-primary mt-0.5">
                {minutes === 0 ? '0 dk (Mola)' : formatMinutesReadable(minutes)}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepMinutes(-30)}
                disabled={minutes <= 0}
                aria-label="30 dakika azalt"
                className="min-h-[42px] px-3 rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover disabled:opacity-45 inline-flex items-center gap-1 text-sm font-semibold"
              >
                <Minus className="w-4 h-4" />
                <span>30 dk</span>
              </button>
              <button
                type="button"
                onClick={() => stepMinutes(30)}
                disabled={minutes >= MAX_FREE_MINUTES}
                aria-label="30 dakika artır"
                className="min-h-[42px] px-3 rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover disabled:opacity-45 inline-flex items-center gap-1 text-sm font-semibold"
              >
                <Plus className="w-4 h-4" />
                <span>30 dk</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-subtle">
            <label htmlFor="free-time-minutes-input" className="text-xs sm:text-sm text-secondary">
              Doğrudan dakika gir (0–840):
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="free-time-minutes-input"
                type="number"
                min={0}
                max={MAX_FREE_MINUTES}
                step={30}
                inputMode="numeric"
                value={minutesInput}
                onChange={(e) => handleDirectInputChange(e.target.value)}
                onBlur={handleDirectInputBlur}
                className="w-24 min-h-[40px] px-3 py-1.5 rounded-lg border border-subtle bg-surface text-right text-sm sm:text-base font-mono tabular-nums text-primary"
              />
              <span className="text-xs sm:text-sm text-muted">dk</span>
            </div>
          </div>
        </div>

        {/* Optional Tag Chips */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            <Tag className="w-3.5 h-3.5" />
            <span>Gün Etiketi (Opsiyonel)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {DAILY_FREE_TIME_TAGS.map((t) => {
              const active = tag === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTag(active ? undefined : t.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors ${
                    active
                      ? 'border-accent bg-accent-soft text-accent font-semibold'
                      : 'border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Short Note (max 100 chars) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="free-time-note-input" className="text-xs font-semibold uppercase tracking-wide text-muted">
              Kısa Not (Opsiyonel)
            </label>
            <span className="text-xs font-mono tabular-nums text-muted">
              {note.length}/{MAX_NOTE_LENGTH}
            </span>
          </div>
          <input
            id="free-time-note-input"
            type="text"
            maxLength={MAX_NOTE_LENGTH}
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, MAX_NOTE_LENGTH))}
            placeholder="Örn. Okul tatil, yazılı hazırlığı, akşam misafirlik..."
            className="w-full min-h-[42px] px-3.5 py-2 rounded-lg border border-subtle bg-canvas text-sm text-primary placeholder:text-muted"
          />
        </div>

        {/* Live Impact Preview */}
        <div
          className="rounded-xl border p-3.5 sm:p-4 space-y-2.5"
          style={{
            backgroundColor: previewStyle.bg,
            borderColor: previewStyle.border,
            color: previewStyle.text,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Canlı Etki Önizlemesi</span>
            </div>
            <span
              className="px-2.5 py-0.5 rounded-md text-xs sm:text-sm font-bold font-mono tabular-nums border"
              style={{
                borderColor: previewStyle.border,
                backgroundColor: 'var(--bg-surface)',
                color: previewStyle.text,
              }}
            >
              {formatDensityPct(previewEval.utilizationPct)} · {previewEval.densityLabel}
            </span>
          </div>

          <div className="text-xs sm:text-sm leading-relaxed text-primary">
            Bu günde planlı yük:{' '}
            <strong className="font-mono tabular-nums">
              {Math.round(dayLoad.totalPlannedMinutes)} dk
            </strong>
            {dayLoad.breakMinutes > 0 && (
              <span className="text-secondary">
                {' '}
                ({Math.round(dayLoad.studyMinutes)} dk + {dayLoad.breakMinutes} dk ara)
              </span>
            )}{' '}
            → Yeni durum:{' '}
            <strong className="font-mono tabular-nums" style={{ color: previewStyle.text }}>
              {formatDensityPct(previewEval.utilizationPct)} · {previewEval.densityLabel}
            </strong>
            {previewEval.remainingFreeMinutes >= 0 ? (
              <span className="text-secondary">
                {' '}
                (Kalan: {formatMinutesReadable(previewEval.remainingFreeMinutes)})
              </span>
            ) : (
              <span className="font-semibold" style={{ color: previewStyle.text }}>
                {' '}
                ({Math.abs(previewEval.remainingFreeMinutes)} dk aşım)
              </span>
            )}
          </div>

          <div className="w-full h-2 rounded-full bg-surface/80 overflow-hidden border border-subtle">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${barPct}%`,
                backgroundColor: previewStyle.bar,
              }}
            />
          </div>

          <p className="text-xs leading-snug font-medium" style={{ color: previewStyle.text }}>
            {previewEval.feedbackText}
          </p>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-subtle">
          <div className="flex flex-wrap items-center gap-2">
            {dayLoad.isOverride && (
              <button
                type="button"
                onClick={() => {
                  onResetToTemplate(dateISO);
                  onClose();
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Şablona Dön</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-3.5 py-2 rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover text-xs sm:text-sm font-medium"
            >
              Vazgeç
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {weekDateISOs.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onApplyToWeek(weekDateISOs, payload);
                  onClose();
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-accent/45 bg-accent-soft text-accent hover:opacity-90 text-xs sm:text-sm font-semibold transition-opacity"
              >
                Bu Haftanın Tüm Günlerine Uygula
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onSaveSingleDay(dateISO, payload);
                onClose();
              }}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover text-accent-fg text-xs sm:text-sm font-semibold transition-colors"
            >
              Sadece Bu Güne Kaydet
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
