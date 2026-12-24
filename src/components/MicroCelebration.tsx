import React, { useEffect, useState } from 'react';
import { Sparkles, Trophy } from 'lucide-react';

export interface CelebrationEvent {
  id: number;
  message: string;
  subtitle?: string;
}

interface MicroCelebrationProps {
  event: CelebrationEvent | null;
  onDone: () => void;
}

const PARTICLES = [
  { x: 14, color: '#2563eb', delay: 0, dx: -26, shape: 'rect' },
  { x: 22, color: '#10b981', delay: 0.08, dx: 18, shape: 'circle' },
  { x: 31, color: '#f59e0b', delay: 0.04, dx: -14, shape: 'star' },
  { x: 40, color: '#e11d48', delay: 0.12, dx: 22, shape: 'rect' },
  { x: 48, color: '#7c3aed', delay: 0.02, dx: -18, shape: 'circle' },
  { x: 55, color: '#0d9488', delay: 0.1, dx: 24, shape: 'star' },
  { x: 64, color: '#3b82f6', delay: 0.05, dx: -20, shape: 'rect' },
  { x: 72, color: '#f43f5e', delay: 0.14, dx: 16, shape: 'circle' },
  { x: 80, color: '#10b981', delay: 0.06, dx: -12, shape: 'star' },
  { x: 88, color: '#f59e0b', delay: 0.11, dx: 20, shape: 'rect' },
  { x: 26, color: '#8b5cf6', delay: 0.16, dx: -24, shape: 'circle' },
  { x: 58, color: '#0284c7', delay: 0.18, dx: 14, shape: 'rect' },
  { x: 76, color: '#ec4899', delay: 0.09, dx: -16, shape: 'circle' },
  { x: 44, color: '#14b8a6', delay: 0.15, dx: 20, shape: 'star' },
];

export const MicroCelebration: React.FC<MicroCelebrationProps> = ({ event, onDone }) => {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  useEffect(() => {
    if (!event) return;
    const timer = window.setTimeout(() => {
      onDone();
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [event, onDone]);

  if (!event) return null;

  return (
    <div
      key={event.id}
      aria-live="polite"
      className="fixed inset-0 z-50 pointer-events-none flex flex-col items-center justify-start pt-16 sm:pt-20 px-4 overflow-hidden"
    >
      <style>{`
        @keyframes kb-confetti-fall {
          0% { opacity: 0; transform: translate3d(0, -12px, 0) rotate(0deg) scale(0.75); }
          15% { opacity: 1; }
          85% { opacity: 0.9; }
          100% { opacity: 0; transform: translate3d(var(--kb-dx, 0px), 210px, 0) rotate(260deg) scale(0.9); }
        }
        @keyframes kb-toast-pop {
          0% { opacity: 0; transform: translateY(-10px) scale(0.96); }
          12% { opacity: 1; transform: translateY(0) scale(1); }
          85% { opacity: 1; transform: translateY(0) scale(1); }
          100% { opacity: 0; transform: translateY(-6px) scale(0.98); }
        }
      `}</style>

      {/* Pure CSS/SVG Lightweight Confetti Burst (disabled automatically under prefers-reduced-motion) */}
      {!reducedMotion && (
        <div
          aria-hidden="true"
          className="fixed inset-x-0 top-10 h-64 pointer-events-none motion-reduce:hidden"
        >
          {PARTICLES.map((p, idx) => (
            <svg
              key={idx}
              width="14"
              height="14"
              viewBox="0 0 14 14"
              className="absolute top-0"
              style={
                {
                  left: `${p.x}%`,
                  '--kb-dx': `${p.dx}px`,
                  animation: `kb-confetti-fall 1.85s cubic-bezier(0.22, 1, 0.36, 1) ${p.delay}s forwards`,
                } as React.CSSProperties
              }
            >
              {p.shape === 'circle' && <circle cx="7" cy="7" r="4.5" fill={p.color} />}
              {p.shape === 'rect' && (
                <rect x="2" y="4" width="10" height="6" rx="2" fill={p.color} />
              )}
              {p.shape === 'star' && (
                <path
                  d="M7 1 L8.6 5 L13 5.4 L9.6 8.2 L10.7 12.6 L7 10.2 L3.3 12.6 L4.4 8.2 L1 5.4 L5.4 5 Z"
                  fill={p.color}
                />
              )}
            </svg>
          ))}
        </div>
      )}

      {/* Calm Encouraging Toast Banner */}
      <div
        role="status"
        className="max-w-md w-full sm:w-auto bg-surface border-2 border-accent rounded-2xl shadow-xl px-4 py-3 flex items-center gap-3"
        style={
          reducedMotion
            ? undefined
            : { animation: 'kb-toast-pop 2.35s ease-out forwards' }
        }
      >
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          {event.subtitle ? (
            <Trophy className="w-5 h-5" />
          ) : (
            <Sparkles className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0">
          <div className="text-sm sm:text-base font-bold text-primary leading-snug">
            {event.message}
          </div>
          {event.subtitle && (
            <div className="text-xs sm:text-sm text-secondary mt-0.5 leading-snug">
              {event.subtitle}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
