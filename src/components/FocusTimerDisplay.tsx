import React, { useEffect, useState } from 'react';
import { Check, EyeOff, Eye } from 'lucide-react';
import {
  loadDeviceUiPrefs,
  saveDeviceUiPrefs,
  TimerDisplayPrefs,
  TimerVisualSize,
  TimerVisualStyle,
  UI_PREFS_UPDATED_EVENT,
} from '../utils/personalization';

export const DEFAULT_POMODORO_CYCLE_SECONDS = 25 * 60;

export interface TimerStyleMeta {
  id: TimerVisualStyle;
  label: string;
  shortDesc: string;
}

export const TIMER_STYLE_CATALOG: TimerStyleMeta[] = [
  {
    id: 'minimal',
    label: 'Minimal Dijital',
    shortDesc: 'Geniş boşluk ve ince ilerleme çizgisi',
  },
  {
    id: 'ring',
    label: 'Zarif Halka',
    shortDesc: 'İnce dairesel halka ve merkez zaman',
  },
  {
    id: 'flip',
    label: 'Masaüstü Flip Saat',
    shortDesc: 'Mat, orta çizgili masa saati kartları',
  },
  {
    id: 'pie',
    label: 'Zaman Dilimi',
    shortDesc: 'Yumuşak tonlu dairesel kadran dilimi',
  },
  {
    id: 'bar',
    label: 'İnce Odak Şeridi',
    shortDesc: 'Kompakt yatay odak kapsülü',
  },
];

export const TIMER_SIZE_OPTIONS: Array<{
  id: TimerVisualSize;
  code: string;
  label: string;
}> = [
  { id: 'sm', code: 'S', label: 'Küçük' },
  { id: 'md', code: 'M', label: 'Orta' },
  { id: 'lg', code: 'L', label: 'Büyük' },
  { id: 'xl', code: 'XL', label: 'Çok Büyük' },
];

/**
 * Live device-local hook synced with `kocum_benim_ui_prefs_v1`.
 * Never writes to Firestore or touches `_rev`.
 */
export function useTimerDisplayPrefs(): [
  TimerDisplayPrefs,
  (patch: Partial<TimerDisplayPrefs>) => void,
] {
  const [prefs, setPrefs] = useState<TimerDisplayPrefs>(() => {
    const loaded = loadDeviceUiPrefs();
    return {
      timerStyle: loaded.timerStyle,
      timerSize: loaded.timerSize,
      timerHideSeconds: loaded.timerHideSeconds,
    };
  });

  useEffect(() => {
    const sync = () => {
      const loaded = loadDeviceUiPrefs();
      setPrefs({
        timerStyle: loaded.timerStyle,
        timerSize: loaded.timerSize,
        timerHideSeconds: loaded.timerHideSeconds,
      });
    };
    window.addEventListener(UI_PREFS_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(UI_PREFS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const updatePrefs = (patch: Partial<TimerDisplayPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveDeviceUiPrefs(next);
      return next;
    });
  };

  return [prefs, updatePrefs];
}

export function formatCalmTimerText(totalSec: number, hideSeconds: boolean): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  if (hideSeconds) {
    if (safe === 0) return '0 dk';
    if (safe < 60) return '< 1 dk';
    if (hrs > 0) {
      return mins > 0 ? `${hrs} sa ${mins} dk` : `${hrs} sa`;
    }
    return `${mins} dk`;
  }

  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function getTimerProgressRatio(seconds: number, targetSeconds?: number | null): number {
  const safeSec = Math.max(0, seconds);
  if (typeof targetSeconds === 'number' && targetSeconds > 0) {
    return Math.min(1, safeSec / targetSeconds);
  }
  if (safeSec === 0) return 0;
  const mod = safeSec % DEFAULT_POMODORO_CYCLE_SECONDS;
  return mod === 0 ? 1 : mod / DEFAULT_POMODORO_CYCLE_SECONDS;
}

function describePieWedgePath(cx: number, cy: number, r: number, ratio: number): string {
  const clamped = Math.max(0, Math.min(1, ratio));
  if (clamped <= 0) return '';
  if (clamped >= 0.999) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`;
  }
  const angleRad = clamped * Math.PI * 2 - Math.PI / 2;
  const x = cx + r * Math.cos(angleRad);
  const y = cy + r * Math.sin(angleRad);
  const largeArc = clamped > 0.5 ? 1 : 0;
  return `M ${cx} ${cy} L ${cx} ${cy - r} A ${r} ${r} 0 ${largeArc} 1 ${x} ${y} Z`;
}

export interface FocusTimerDisplayProps {
  seconds: number;
  running: boolean;
  targetSeconds?: number | null;
  phaseLabel?: string;
  style: TimerVisualStyle;
  size: TimerVisualSize;
  hideSeconds: boolean;
  compact?: boolean;
  className?: string;
}

const MINIMAL_FONT_CLAMP: Record<TimerVisualSize, string> = {
  sm: 'clamp(2rem, 6vw, 2.75rem)',
  md: 'clamp(2.65rem, 8.5vw, 4.1rem)',
  lg: 'clamp(3.1rem, 10.5vw, 5.4rem)',
  xl: 'clamp(3.4rem, 12.5vw, 6.75rem)',
};

const COMPACT_FONT_CLAMP: Record<TimerVisualSize, string> = {
  sm: 'clamp(1.75rem, 5vw, 2.15rem)',
  md: 'clamp(2.15rem, 6.5vw, 2.75rem)',
  lg: 'clamp(2.4rem, 7.5vw, 3.1rem)',
  xl: 'clamp(2.65rem, 8vw, 3.35rem)',
};

const RING_SIZE_CLAMP: Record<TimerVisualSize, string> = {
  sm: 'clamp(144px, 38vw, 172px)',
  md: 'clamp(182px, 48vw, 224px)',
  lg: 'clamp(216px, 58vw, 276px)',
  xl: 'clamp(240px, 66vw, 326px)',
};

const COMPACT_RING_CLAMP: Record<TimerVisualSize, string> = {
  sm: 'clamp(124px, 34vw, 140px)',
  md: 'clamp(142px, 38vw, 162px)',
  lg: 'clamp(156px, 42vw, 178px)',
  xl: 'clamp(168px, 45vw, 192px)',
};

const PIE_SIZE_CLAMP: Record<TimerVisualSize, string> = {
  sm: 'clamp(128px, 34vw, 152px)',
  md: 'clamp(164px, 44vw, 200px)',
  lg: 'clamp(194px, 52vw, 248px)',
  xl: 'clamp(218px, 60vw, 290px)',
};

const COMPACT_PIE_CLAMP: Record<TimerVisualSize, string> = {
  sm: 'clamp(112px, 30vw, 126px)',
  md: 'clamp(128px, 34vw, 144px)',
  lg: 'clamp(140px, 38vw, 158px)',
  xl: 'clamp(150px, 40vw, 170px)',
};

const FLIP_DIGIT_CLAMP: Record<TimerVisualSize, string> = {
  sm: 'clamp(1.65rem, 5vw, 2.15rem)',
  md: 'clamp(2.1rem, 7vw, 3.1rem)',
  lg: 'clamp(2.45rem, 8.5vw, 4.1rem)',
  xl: 'clamp(2.7rem, 10vw, 5rem)',
};

const COMPACT_FLIP_CLAMP: Record<TimerVisualSize, string> = {
  sm: 'clamp(1.35rem, 4.2vw, 1.65rem)',
  md: 'clamp(1.6rem, 5vw, 2.05rem)',
  lg: 'clamp(1.8rem, 5.5vw, 2.3rem)',
  xl: 'clamp(1.95rem, 6vw, 2.55rem)',
};

const BAR_FONT_CLAMP: Record<TimerVisualSize, string> = {
  sm: 'clamp(1.25rem, 3.5vw, 1.5rem)',
  md: 'clamp(1.5rem, 4.5vw, 1.95rem)',
  lg: 'clamp(1.85rem, 5.5vw, 2.45rem)',
  xl: 'clamp(2.1rem, 6.5vw, 3rem)',
};

const BAR_MAX_WIDTH: Record<TimerVisualSize, string> = {
  sm: '340px',
  md: '440px',
  lg: '540px',
  xl: '640px',
};

export const FocusTimerDisplay: React.FC<FocusTimerDisplayProps> = ({
  seconds,
  running,
  targetSeconds,
  phaseLabel = 'Odak',
  style,
  size,
  hideSeconds,
  compact = false,
  className = '',
}) => {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  const displayText = formatCalmTimerText(safe, hideSeconds);
  const ratio = getTimerProgressRatio(safe, targetSeconds);
  const progressPct = Math.round(ratio * 100);
  const statusText = running ? phaseLabel : safe > 0 ? 'Duraklatıldı' : 'Hazır';
  const targetMinLabel =
    typeof targetSeconds === 'number' && targetSeconds > 0
      ? `Hedef ${Math.round(targetSeconds / 60)} dk`
      : null;

  // 1. Minimal Dijital
  if (style === 'minimal') {
    const fontSize = compact ? COMPACT_FONT_CLAMP[size] : MINIMAL_FONT_CLAMP[size];
    return (
      <div
        className={`w-full max-w-full flex flex-col items-center justify-center select-none ${
          compact ? 'py-2 space-y-3' : 'py-3 sm:py-5 space-y-4 sm:space-y-5'
        } ${className}`}
      >
        <div className="inline-flex items-center gap-2 text-xs font-medium tracking-wide uppercase text-muted">
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{
              backgroundColor: running
                ? 'var(--accent)'
                : safe > 0
                  ? 'var(--warning)'
                  : 'var(--border-strong)',
            }}
          />
          <span>{statusText}</span>
          {targetMinLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums normal-case">{targetMinLabel}</span>
            </>
          )}
        </div>

        <div
          className="font-mono tabular-nums font-semibold tracking-tight leading-none text-primary max-w-full text-center"
          style={{ fontSize }}
        >
          {displayText}
        </div>

        <div className="w-full max-w-[320px] px-2">
          <div className="h-[3px] w-full rounded-full overflow-hidden bg-surface-muted">
            <div
              className="h-full rounded-full transition-[width] duration-500 ease-out"
              style={{
                width: `${Math.max(safe > 0 ? 2 : 0, progressPct)}%`,
                backgroundColor: 'var(--accent)',
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  // 2. Zarif Halka
  if (style === 'ring') {
    const diameter = compact ? COMPACT_RING_CLAMP[size] : RING_SIZE_CLAMP[size];
    const r = 90;
    const circumference = 2 * Math.PI * r;
    const dashOffset = circumference * (1 - ratio);
    const innerTextScale =
      hideSeconds && hrs > 0
        ? 'clamp(1.1rem, 3.6vw, 1.75rem)'
        : compact
          ? size === 'sm'
            ? '1.35rem'
            : '1.65rem'
          : size === 'sm'
            ? 'clamp(1.4rem, 4.2vw, 1.85rem)'
            : size === 'md'
              ? 'clamp(1.85rem, 5.5vw, 2.5rem)'
              : size === 'lg'
                ? 'clamp(2.2rem, 6.5vw, 3.1rem)'
                : 'clamp(2.45rem, 7.5vw, 3.6rem)';

    return (
      <div className={`w-full flex flex-col items-center justify-center select-none ${className}`}>
        <div
          className="relative flex items-center justify-center max-w-full"
          style={{ width: diameter, height: diameter }}
        >
          <svg
            viewBox="0 0 200 200"
            className="w-full h-full -rotate-90"
            role="img"
            aria-label={`${statusText}: ${displayText}`}
          >
            <circle
              cx="100"
              cy="100"
              r={r}
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="4.5"
            />
            <circle
              cx="100"
              cy="100"
              r={r}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{
                transition: 'stroke-dashoffset 500ms ease-out',
              }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
            <span className="text-[11px] font-medium uppercase tracking-widest text-muted mb-1">
              {statusText}
            </span>
            <span
              className="font-mono tabular-nums font-semibold tracking-tight leading-none text-primary"
              style={{ fontSize: innerTextScale }}
            >
              {displayText}
            </span>
            {targetMinLabel && (
              <span className="text-[11px] font-mono tabular-nums text-muted mt-1.5">
                {targetMinLabel}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. Masaüstü Flip Saat
  if (style === 'flip') {
    const digitFont = compact ? COMPACT_FLIP_CLAMP[size] : FLIP_DIGIT_CLAMP[size];
    const cardPadClass = compact
      ? 'px-2.5 py-2 min-w-[3.2rem]'
      : size === 'sm'
        ? 'px-3 py-2.5 min-w-[3.6rem]'
        : size === 'md'
          ? 'px-4 py-3.5 min-w-[4.6rem] sm:min-w-[5.4rem]'
          : size === 'lg'
            ? 'px-4 sm:px-5 py-4 min-w-[5.2rem] sm:min-w-[6.4rem]'
            : 'px-4 sm:px-6 py-4 sm:py-5 min-w-[5.5rem] sm:min-w-[7.2rem]';

    const segments: Array<{ id: string; value: string; unit: string }> = hideSeconds
      ? hrs > 0
        ? [
            { id: 'hr', value: pad(hrs), unit: 'SA' },
            { id: 'min', value: pad(mins), unit: 'DK' },
          ]
        : [
            {
              id: 'min',
              value: safe > 0 && safe < 60 ? '<1' : pad(mins),
              unit: 'DK',
            },
          ]
      : hrs > 0
        ? [
            { id: 'hr', value: pad(hrs), unit: 'SA' },
            { id: 'min', value: pad(mins), unit: 'DK' },
            { id: 'sec', value: pad(secs), unit: 'SN' },
          ]
        : [
            { id: 'min', value: pad(mins), unit: 'DK' },
            { id: 'sec', value: pad(secs), unit: 'SN' },
          ];

    return (
      <div
        className={`w-full max-w-full flex flex-col items-center justify-center select-none ${
          compact ? 'space-y-2.5' : 'space-y-4'
        } ${className}`}
      >
        <div className="inline-flex items-center gap-2 text-xs font-medium tracking-wide uppercase text-muted">
          <span>{statusText}</span>
          {targetMinLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums normal-case">{targetMinLabel}</span>
            </>
          )}
        </div>

        <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 max-w-full flex-wrap">
          {segments.map((seg, idx) => (
            <React.Fragment key={seg.id}>
              {idx > 0 && (
                <span
                  className="font-mono font-semibold text-muted/70 leading-none pb-4"
                  style={{ fontSize: digitFont }}
                  aria-hidden="true"
                >
                  :
                </span>
              )}
              <div className="flex flex-col items-center gap-1.5">
                <div
                  className={`relative rounded-xl border border-strong bg-surface-muted flex items-center justify-center overflow-hidden ${cardPadClass}`}
                >
                  {/* Subtle top half matte glaze */}
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-1/2"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--bg-surface) 45%, transparent)',
                    }}
                    aria-hidden="true"
                  />
                  {/* Thin center split hairline */}
                  <div
                    className="pointer-events-none absolute inset-x-0 top-1/2 h-px"
                    style={{ backgroundColor: 'var(--border-strong)' }}
                    aria-hidden="true"
                  />
                  <span
                    key={`${seg.id}-${seg.value}`}
                    className="relative z-10 font-mono tabular-nums font-bold tracking-tight leading-none text-primary animate-calm-flip"
                    style={{ fontSize: digitFont }}
                  >
                    {seg.value}
                  </span>
                </div>
                <span className="text-[10px] font-semibold tracking-widest uppercase text-muted">
                  {seg.unit}
                </span>
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  }

  // 4. Zaman Dilimi (Kadran / Time Timer style)
  if (style === 'pie') {
    const diameter = compact ? COMPACT_PIE_CLAMP[size] : PIE_SIZE_CLAMP[size];
    const wedgePath = describePieWedgePath(100, 100, 76, ratio);
    const ticks = Array.from({ length: 12 }, (_, i) => i * 30);

    return (
      <div
        className={`w-full flex flex-col items-center justify-center select-none ${
          compact ? 'space-y-2.5' : 'space-y-3.5'
        } ${className}`}
      >
        <div
          className="relative flex items-center justify-center max-w-full"
          style={{ width: diameter, height: diameter }}
        >
          <svg
            viewBox="0 0 200 200"
            className="w-full h-full"
            role="img"
            aria-label={`${statusText}: ${displayText}`}
          >
            {/* Outer calm dial */}
            <circle
              cx="100"
              cy="100"
              r="90"
              fill="var(--bg-surface)"
              stroke="var(--border-subtle)"
              strokeWidth="2.5"
            />
            {/* Soft inner face */}
            <circle cx="100" cy="100" r="76" fill="var(--bg-surface-muted)" />
            {/* Soft-tinted time wedge */}
            {wedgePath && (
              <path
                d={wedgePath}
                fill="color-mix(in srgb, var(--accent) 26%, transparent)"
                stroke="var(--accent)"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            )}
            {/* Subtle 12-hour calm dial ticks */}
            {ticks.map((deg) => {
              const rad = ((deg - 90) * Math.PI) / 180;
              const isQuarter = deg % 90 === 0;
              const innerR = isQuarter ? 80 : 83;
              const outerR = 88;
              return (
                <line
                  key={deg}
                  x1={100 + innerR * Math.cos(rad)}
                  y1={100 + innerR * Math.sin(rad)}
                  x2={100 + outerR * Math.cos(rad)}
                  y2={100 + outerR * Math.sin(rad)}
                  stroke={isQuarter ? 'var(--text-muted)' : 'var(--border-strong)'}
                  strokeWidth={isQuarter ? '2' : '1.25'}
                  strokeLinecap="round"
                />
              );
            })}
            {/* Center pivot */}
            <circle cx="100" cy="100" r="4" fill="var(--accent)" />
          </svg>
        </div>

        <div className="flex flex-col items-center gap-0.5 text-center">
          <div className="font-mono tabular-nums font-semibold tracking-tight text-primary text-lg sm:text-xl">
            {displayText}
          </div>
          <div className="text-xs text-muted">
            {statusText}
            {targetMinLabel ? ` · ${targetMinLabel}` : ''}
          </div>
        </div>
      </div>
    );
  }

  // 5. İnce Odak Şeridi
  const barFont = compact ? 'clamp(1.25rem, 4vw, 1.55rem)' : BAR_FONT_CLAMP[size];
  return (
    <div className={`w-full flex flex-col items-center justify-center select-none ${className}`}>
      <div
        className="w-full rounded-2xl border border-subtle bg-surface px-4 py-3.5 sm:px-5 sm:py-4 space-y-2.5"
        style={{ maxWidth: compact ? '100%' : BAR_MAX_WIDTH[size] }}
      >
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="inline-flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: running
                  ? 'var(--accent)'
                  : safe > 0
                    ? 'var(--warning)'
                    : 'var(--border-strong)',
              }}
            />
            <span className="text-xs sm:text-sm font-semibold text-secondary truncate">
              {statusText}
            </span>
            {targetMinLabel && (
              <span className="hidden sm:inline text-xs font-mono tabular-nums text-muted truncate">
                · {targetMinLabel}
              </span>
            )}
          </div>
          <span
            className="font-mono tabular-nums font-bold tracking-tight leading-none text-primary shrink-0"
            style={{ fontSize: barFont }}
          >
            {displayText}
          </span>
        </div>

        <div className="h-2 w-full rounded-full overflow-hidden bg-surface-muted">
          <div
            className="h-full rounded-full transition-[width] duration-500 ease-out"
            style={{
              width: `${Math.max(safe > 0 ? 3 : 0, progressPct)}%`,
              backgroundColor: 'var(--accent)',
            }}
          />
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Miniature Style Icon Preview + Reusable Appearance Controls                */
/* -------------------------------------------------------------------------- */

const StyleMiniPreview: React.FC<{ styleId: TimerVisualStyle; active: boolean }> = ({
  styleId,
  active,
}) => {
  const accent = active ? 'var(--accent)' : 'var(--text-secondary)';
  const subtle = 'var(--border-strong)';

  if (styleId === 'minimal') {
    return (
      <svg viewBox="0 0 44 26" className="w-11 h-6 shrink-0" aria-hidden="true">
        <text
          x="22"
          y="14"
          textAnchor="middle"
          fontSize="10"
          fontWeight="700"
          fontFamily="monospace"
          fill="var(--text-primary)"
        >
          24:00
        </text>
        <rect x="6" y="20" width="32" height="2.5" rx="1.25" fill={subtle} />
        <rect x="6" y="20" width="20" height="2.5" rx="1.25" fill={accent} />
      </svg>
    );
  }

  if (styleId === 'ring') {
    return (
      <svg viewBox="0 0 44 26" className="w-11 h-6 shrink-0" aria-hidden="true">
        <circle cx="22" cy="13" r="10" fill="none" stroke={subtle} strokeWidth="2.2" />
        <circle
          cx="22"
          cy="13"
          r="10"
          fill="none"
          stroke={accent}
          strokeWidth="2.4"
          strokeDasharray="62.8"
          strokeDashoffset="22"
          strokeLinecap="round"
          transform="rotate(-90 22 13)"
        />
        <text
          x="22"
          y="15.5"
          textAnchor="middle"
          fontSize="6.5"
          fontWeight="700"
          fontFamily="monospace"
          fill="var(--text-primary)"
        >
          24
        </text>
      </svg>
    );
  }

  if (styleId === 'flip') {
    return (
      <svg viewBox="0 0 44 26" className="w-11 h-6 shrink-0" aria-hidden="true">
        <rect
          x="4"
          y="3"
          width="16"
          height="20"
          rx="3"
          fill="var(--bg-surface-muted)"
          stroke={active ? accent : subtle}
          strokeWidth="1.2"
        />
        <line x1="4" y1="13" x2="20" y2="13" stroke={subtle} strokeWidth="0.9" />
        <text
          x="12"
          y="16"
          textAnchor="middle"
          fontSize="8.5"
          fontWeight="700"
          fontFamily="monospace"
          fill="var(--text-primary)"
        >
          24
        </text>
        <rect
          x="24"
          y="3"
          width="16"
          height="20"
          rx="3"
          fill="var(--bg-surface-muted)"
          stroke={active ? accent : subtle}
          strokeWidth="1.2"
        />
        <line x1="24" y1="13" x2="40" y2="13" stroke={subtle} strokeWidth="0.9" />
        <text
          x="32"
          y="16"
          textAnchor="middle"
          fontSize="8.5"
          fontWeight="700"
          fontFamily="monospace"
          fill="var(--text-primary)"
        >
          00
        </text>
      </svg>
    );
  }

  if (styleId === 'pie') {
    return (
      <svg viewBox="0 0 44 26" className="w-11 h-6 shrink-0" aria-hidden="true">
        <circle
          cx="22"
          cy="13"
          r="10"
          fill="var(--bg-surface-muted)"
          stroke={subtle}
          strokeWidth="1.4"
        />
        <path
          d="M 22 13 L 22 3 A 10 10 0 1 1 13.3 18 Z"
          fill="color-mix(in srgb, var(--accent) 32%, transparent)"
          stroke={accent}
          strokeWidth="1.1"
        />
        <circle cx="22" cy="13" r="1.5" fill={accent} />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 44 26" className="w-11 h-6 shrink-0" aria-hidden="true">
      <rect
        x="3"
        y="6"
        width="38"
        height="14"
        rx="5"
        fill="var(--bg-surface-muted)"
        stroke={active ? accent : subtle}
        strokeWidth="1.2"
      />
      <rect x="6" y="15.5" width="32" height="2" rx="1" fill={subtle} />
      <rect x="6" y="15.5" width="20" height="2" rx="1" fill={accent} />
      <text
        x="37"
        y="13"
        textAnchor="end"
        fontSize="6.5"
        fontWeight="700"
        fontFamily="monospace"
        fill="var(--text-primary)"
      >
        24:00
      </text>
    </svg>
  );
};

export interface TimerAppearanceControlsProps {
  prefs: TimerDisplayPrefs;
  onChange: (patch: Partial<TimerDisplayPrefs>) => void;
  layout?: 'popover' | 'settings';
}

export const TimerAppearanceControls: React.FC<TimerAppearanceControlsProps> = ({
  prefs,
  onChange,
  layout = 'popover',
}) => {
  const isSettings = layout === 'settings';

  return (
    <div className="space-y-4">
      {/* 5 Calm Styles */}
      <div className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted">
          Sayaç Stili
        </div>
        <div
          className={
            isSettings
              ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5'
              : 'grid grid-cols-1 gap-1.5'
          }
        >
          {TIMER_STYLE_CATALOG.map((item) => {
            const active = prefs.timerStyle === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChange({ timerStyle: item.id })}
                className={`w-full text-left rounded-xl border transition-colors ${
                  isSettings
                    ? 'p-3 flex flex-col gap-2'
                    : 'px-2.5 py-2 flex items-center justify-between gap-2.5'
                } ${
                  active
                    ? 'border-accent bg-accent-soft'
                    : 'border-subtle bg-canvas hover:bg-surface-hover'
                }`}
              >
                <div
                  className={
                    isSettings
                      ? 'flex items-center justify-between gap-2 w-full'
                      : 'flex items-center gap-2.5 min-w-0'
                  }
                >
                  <StyleMiniPreview styleId={item.id} active={active} />
                  {!isSettings && (
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-primary truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-muted truncate">{item.shortDesc}</div>
                    </div>
                  )}
                  {isSettings && active && <Check className="w-4 h-4 text-accent shrink-0" />}
                </div>
                {isSettings ? (
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-primary">{item.label}</div>
                    <div className="text-xs text-muted mt-0.5 leading-snug">{item.shortDesc}</div>
                  </div>
                ) : (
                  active && <Check className="w-4 h-4 text-accent shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Size Picker + Hide Seconds Switch */}
      <div
        className={
          isSettings
            ? 'grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1'
            : 'space-y-3 pt-1 border-t border-subtle'
        }
      >
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">
            Sayaç Boyutu
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {TIMER_SIZE_OPTIONS.map((opt) => {
              const active = prefs.timerSize === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ timerSize: opt.id })}
                  title={opt.label}
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg border text-xs font-semibold transition-colors flex flex-col items-center justify-center ${
                    active
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  <span>{opt.code}</span>
                  {isSettings && (
                    <span className="text-[10px] font-normal opacity-85 mt-0.5">{opt.label}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">
            Sakin Görünüm
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.timerHideSeconds}
            onClick={() => onChange({ timerHideSeconds: !prefs.timerHideSeconds })}
            className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-colors ${
              prefs.timerHideSeconds
                ? 'border-accent bg-accent-soft'
                : 'border-subtle bg-canvas hover:bg-surface-hover'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {prefs.timerHideSeconds ? (
                <EyeOff className="w-4 h-4 text-accent shrink-0" />
              ) : (
                <Eye className="w-4 h-4 text-muted shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-primary">
                  Saniyeyi Gizle
                </div>
                <div className="text-[11px] text-muted leading-snug">
                  Süreyi sakin dakika olarak göster (ölçüm hassasiyeti korunur)
                </div>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${
                prefs.timerHideSeconds
                  ? 'bg-accent text-accent-fg'
                  : 'bg-surface-muted text-secondary'
              }`}
            >
              {prefs.timerHideSeconds ? 'Açık' : 'Kapalı'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
