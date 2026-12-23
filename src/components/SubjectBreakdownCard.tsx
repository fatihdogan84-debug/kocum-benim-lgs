import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Layers } from 'lucide-react';
import { AppData } from '../types';
import {
  addDaysISO,
  calculateSubjectBreakdown,
  formatTRNumber,
  getSubjectBadgeStyle,
  getTodayISO,
  PaceBandStatus,
} from '../utils/calculations';

type BreakdownRangeKey = '7d' | '30d' | 'all';

interface SubjectBreakdownCardProps {
  data: AppData;
  defaultRange?: BreakdownRangeKey;
  includeMocks?: boolean;
  compact?: boolean;
  fixedRange?: {
    startISO: string;
    endISO: string;
    label: string;
  };
  title?: string;
  subtitle?: string;
  className?: string;
}

function paceBadgeStyle(status: PaceBandStatus): React.CSSProperties {
  if (status === 'target') {
    return { backgroundColor: 'var(--success-soft)', color: 'var(--success)' };
  }
  if (status === 'slow') {
    return { backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' };
  }
  return { backgroundColor: 'var(--info-soft)', color: 'var(--info)' };
}

function paceBadgeShortLabel(status: PaceBandStatus): string {
  if (status === 'target') return 'Hedef Hızda';
  if (status === 'slow') return 'Yavaş · Hızlanmalı';
  return 'Çok Hızlı · Dikkat';
}

export const SubjectBreakdownCard: React.FC<SubjectBreakdownCardProps> = ({
  data,
  defaultRange = '7d',
  includeMocks = false,
  compact = false,
  fixedRange,
  title = 'Ders Bazlı Hız & Hacim Kırılımı',
  subtitle,
  className = '',
}) => {
  const todayISO = getTodayISO();
  const [range, setRange] = useState<BreakdownRangeKey>(defaultRange);
  const [expanded, setExpanded] = useState(!compact);

  const effectiveRange = useMemo(() => {
    if (fixedRange) {
      return {
        startISO: fixedRange.startISO,
        endISO: fixedRange.endISO,
        label: fixedRange.label,
      };
    }
    if (range === '7d') {
      return { startISO: addDaysISO(todayISO, -6), endISO: todayISO, label: 'Son 7 Gün' };
    }
    if (range === '30d') {
      return { startISO: addDaysISO(todayISO, -29), endISO: todayISO, label: 'Son 30 Gün' };
    }
    return { startISO: undefined, endISO: undefined, label: 'Tüm Kayıtlar' };
  }, [fixedRange, range, todayISO]);

  const breakdown = useMemo(
    () =>
      calculateSubjectBreakdown(
        data.studyLogs,
        data.mockExams,
        data.settings.paceTargets,
        {
          startISO: effectiveRange.startISO,
          endISO: effectiveRange.endISO,
          includeMocks,
        }
      ),
    [data.studyLogs, data.mockExams, data.settings.paceTargets, effectiveRange, includeMocks]
  );

  const visibleRows =
    compact && !expanded ? breakdown.rows.slice(0, 5) : breakdown.rows;
  const hasMoreRows = compact && breakdown.rows.length > 5;

  const groupCards = [breakdown.sayisal, breakdown.sozel];

  return (
    <section
      className={`bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-4 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-accent shrink-0" />
            <h2 className="text-lg font-bold text-primary">{title}</h2>
          </div>
          <p className="text-sm text-muted mt-0.5">
            {subtitle ||
              `${effectiveRange.label} · Sayısal/Sözel grup özetleri ve ders bazlı süre, soru hacmi ile hız (dk/soru) durumu`}
          </p>
        </div>

        {!fixedRange && (
          <div
            className="inline-flex items-center p-0.5 rounded-lg bg-surface-muted border border-subtle self-start sm:self-auto shrink-0 no-print"
            role="group"
            aria-label="Kırılım dönem filtresi"
          >
            {(
              [
                { id: '7d', label: '7 Gün' },
                { id: '30d', label: '30 Gün' },
                { id: 'all', label: 'Tümü' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-2.5 py-1.5 min-h-[36px] text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  range === opt.id
                    ? 'bg-surface text-primary shadow-xs'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Sayısal & Sözel Group Summaries */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {groupCards.map((grp) => (
          <div
            key={grp.label}
            className="p-4 rounded-xl bg-canvas border border-subtle flex flex-col justify-between gap-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-base font-bold text-primary">{grp.label}</div>
                <div className="text-xs text-muted truncate" title={grp.subjectsLabel}>
                  {grp.subjectsLabel}
                </div>
              </div>
              {grp.paceStatus && (
                <span
                  className="px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0"
                  style={paceBadgeStyle(grp.paceStatus)}
                >
                  {paceBadgeShortLabel(grp.paceStatus)}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 font-mono tabular-nums pt-1">
              <div>
                <span className="text-xl font-bold text-primary">{grp.totalMinutes}</span>
                <span className="text-xs text-muted ml-1">dk</span>
              </div>
              <div>
                <span className="text-lg font-semibold text-secondary">
                  {grp.totalQuestions}
                </span>
                <span className="text-xs text-muted ml-1">soru</span>
              </div>
              <div className="ml-auto text-right">
                {grp.avgPace !== null ? (
                  <span className="text-sm font-semibold text-accent">
                    {formatTRNumber(grp.avgPace, 2)} dk/soru
                  </span>
                ) : (
                  <span className="text-xs text-muted">Soru hızı yok</span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Per-Subject Rows */}
      {breakdown.rows.length === 0 ? (
        <div className="py-6 text-center text-sm sm:text-base text-muted border-t border-subtle">
          Bu aralıkta henüz ders bazlı çalışma kaydı bulunmuyor.
        </div>
      ) : (
        <>
          {/* Mobile Stacked List (< 640px) — Zero Horizontal Overflow */}
          <div className="sm:hidden divide-y divide-[var(--border-subtle)] border-t border-subtle">
            {visibleRows.map((row) => {
              const badge = getSubjectBadgeStyle(row.subject);
              const isDurationOnly = row.totalQuestions === 0 || row.paceEval === null;
              return (
                <div key={row.subject} className="py-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border truncate"
                      style={{
                        backgroundColor: badge.bg,
                        color: badge.text,
                        borderColor: badge.border,
                      }}
                    >
                      {row.subject}
                    </span>
                    <span className="font-mono tabular-nums text-sm font-bold text-primary shrink-0">
                      {row.totalMinutes} dk
                    </span>
                  </div>

                  {isDurationOnly ? (
                    <div className="text-xs text-muted">
                      Soru kaydı yok · Yalnızca çalışma süresi ({row.totalMinutes} dk)
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                      <span className="text-secondary">
                        {row.totalQuestions} soru ·{' '}
                        <strong className="text-primary">
                          {formatTRNumber(row.avgPace ?? 0, 2)} dk/soru
                        </strong>{' '}
                        <span className="text-muted">
                          (Hedef {formatTRNumber(row.targetPace, 2)})
                        </span>
                      </span>
                      {row.paceEval && (
                        <span
                          className="px-2 py-0.5 rounded font-sans font-semibold"
                          style={paceBadgeStyle(row.paceEval.status)}
                        >
                          {paceBadgeShortLabel(row.paceEval.status)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop / Tablet Clean Table (>= 640px) */}
          <div className="hidden sm:block overflow-x-auto border-t border-subtle pt-2">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-subtle text-xs text-muted">
                  <th className="py-2 pr-3 font-medium">Ders</th>
                  <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                    Toplam Süre
                  </th>
                  <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                    Çözülen Soru
                  </th>
                  <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                    Ort. Hız (dk/soru)
                  </th>
                  <th className="py-2 pl-3 font-medium text-right whitespace-nowrap">
                    Hedef Bandı Durumu
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {visibleRows.map((row) => {
                  const badge = getSubjectBadgeStyle(row.subject);
                  const isDurationOnly = row.totalQuestions === 0 || row.paceEval === null;
                  return (
                    <tr key={row.subject} className="hover:bg-surface-hover/30 transition-colors">
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span
                          className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border"
                          style={{
                            backgroundColor: badge.bg,
                            color: badge.text,
                            borderColor: badge.border,
                          }}
                        >
                          {row.subject}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-primary whitespace-nowrap">
                        {row.totalMinutes} dk
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-secondary whitespace-nowrap">
                        {row.totalQuestions > 0 ? `${row.totalQuestions} soru` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {!isDurationOnly && row.avgPace !== null ? (
                          <span className="font-semibold text-primary">
                            {formatTRNumber(row.avgPace, 2)}{' '}
                            <span className="text-xs font-normal text-muted">
                              / {formatTRNumber(row.targetPace, 2)}
                            </span>
                          </span>
                        ) : (
                          <span className="text-xs text-muted">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        {!isDurationOnly && row.paceEval ? (
                          <span
                            className="inline-block px-2.5 py-0.5 rounded-md text-xs font-semibold"
                            style={paceBadgeStyle(row.paceEval.status)}
                          >
                            {paceBadgeShortLabel(row.paceEval.status)}
                          </span>
                        ) : (
                          <span className="text-xs text-muted">Yalnızca süre</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {hasMoreRows && (
            <div className="pt-1 flex justify-center no-print">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-accent hover:underline"
              >
                {expanded ? (
                  <>
                    Daha Az Göster
                    <ChevronUp className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    Tüm Dersleri Göster ({breakdown.rows.length} ders)
                    <ChevronDown className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
