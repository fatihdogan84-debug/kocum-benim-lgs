import React, { useMemo, useState } from 'react';
import {
  CalendarRange,
  Check,
  Copy,
  Printer,
  X,
} from 'lucide-react';
import { AppData, ErrorRootCause } from '../types';
import {
  addDaysISO,
  calculateMockSummary,
  calculateSubjectBreakdown,
  calculateWeeklyStreak,
  daysBetweenISO,
  formatTRNumber,
  formatTurkishDate,
  getActiveSeasonInfo,
  getCurrentWeekDays,
  getExamPrepProgress,
  getMonthDateRange,
  getTodayISO,
  isPaceEligibleStudyLog,
} from '../utils/calculations';
import { SubjectBreakdownCard } from './SubjectBreakdownCard';

interface PeriodSummaryModalProps {
  isOpen: boolean;
  data: AppData;
  onClose: () => void;
}

type PeriodMode = 'weekly' | 'monthly' | 'seasonal';
type WeeklySubMode = 'last7' | 'calendar-week';

export const PeriodSummaryModal: React.FC<PeriodSummaryModalProps> = ({
  isOpen,
  data,
  onClose,
}) => {
  const todayISO = getTodayISO();
  const activeSeasonInfo = useMemo(
    () => getActiveSeasonInfo(data.settings.seasons, todayISO),
    [data.settings.seasons, todayISO]
  );

  const [mode, setMode] = useState<PeriodMode>('weekly');
  const [weeklySubMode, setWeeklySubMode] = useState<WeeklySubMode>('last7');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => todayISO.slice(0, 7));
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>(
    () => activeSeasonInfo?.season.id || data.settings.seasons[0]?.id || 'custom'
  );
  const [customStart, setCustomStart] = useState<string>(() => addDaysISO(todayISO, -29));
  const [customEnd, setCustomEnd] = useState<string>(() => todayISO);
  const [copied, setCopied] = useState(false);

  const periodRange = useMemo(() => {
    if (mode === 'weekly') {
      if (weeklySubMode === 'calendar-week') {
        const weekDays = getCurrentWeekDays(todayISO);
        const startISO = weekDays[0]?.dateISO || addDaysISO(todayISO, -6);
        const endISO = weekDays[6]?.dateISO || todayISO;
        return {
          startISO,
          endISO,
          label: 'Bu Hafta (Pazartesi–Pazar)',
        };
      }
      return {
        startISO: addDaysISO(todayISO, -6),
        endISO: todayISO,
        label: 'Son 7 Gün (Kayan Pencere)',
      };
    }

    if (mode === 'monthly') {
      const m = getMonthDateRange(selectedMonth);
      return {
        startISO: m.startISO,
        endISO: m.endISO,
        label: `Aylık Özet · ${m.label}`,
      };
    }

    if (selectedSeasonId === 'custom') {
      const safeStart = customStart <= customEnd ? customStart : customEnd;
      const safeEnd = customStart <= customEnd ? customEnd : customStart;
      return {
        startISO: safeStart,
        endISO: safeEnd,
        label: 'Özel Tarih Aralığı',
      };
    }

    const matchedSeason =
      data.settings.seasons.find((s) => s.id === selectedSeasonId) ||
      data.settings.seasons[0];
    if (matchedSeason) {
      return {
        startISO: matchedSeason.startDate,
        endISO: matchedSeason.endDate,
        label: `${matchedSeason.name} (${matchedSeason.subtitle})`,
      };
    }

    return {
      startISO: addDaysISO(todayISO, -29),
      endISO: todayISO,
      label: 'Dönem Özeti',
    };
  }, [
    mode,
    weeklySubMode,
    selectedMonth,
    selectedSeasonId,
    customStart,
    customEnd,
    data.settings.seasons,
    todayISO,
  ]);

  const summary = useMemo(() => {
    const { startISO, endISO } = periodRange;
    const inRange = (iso: string) => iso >= startISO && iso <= endISO;

    const studyLogs = data.studyLogs.filter((l) => inRange(l.date));
    const readingLogs = data.readingLogs.filter((r) => inRange(r.date));
    const completedBooks = (data.completedBooks || [])
      .filter((b) => inRange(b.completedAt))
      .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
    const writtenExams = data.writtenExams
      .filter((e) => inRange(e.date))
      .sort((a, b) => a.date.localeCompare(b.date));
    const mockExams = data.mockExams
      .filter((m) => inRange(m.date))
      .sort((a, b) => a.date.localeCompare(b.date));
    const observations = data.coachObservations
      .filter((o) => inRange(o.date))
      .sort((a, b) => b.date.localeCompare(a.date));

    const totalMinutes = studyLogs.reduce((s, l) => s + l.durationMinutes, 0);
    const totalQuestions = studyLogs.reduce((s, l) => s + l.totalQuestions, 0);
    const totalPages = readingLogs.reduce((s, r) => s + r.pages, 0);

    const paceLogs = studyLogs.filter((l) => isPaceEligibleStudyLog(l));
    const paceMins = paceLogs.reduce((s, l) => s + l.durationMinutes, 0);
    const paceQs = paceLogs.reduce((s, l) => s + l.totalQuestions, 0);
    const avgPace = paceQs > 0 ? paceMins / paceQs : null;

    // Error root cause totals across period studies + period mocks
    const causeCounts: Partial<Record<ErrorRootCause, number>> = {};
    for (const log of studyLogs) {
      if (!isPaceEligibleStudyLog(log)) continue;
      for (const c of log.errorCauses) {
        causeCounts[c] = (causeCounts[c] || 0) + Math.max(1, log.wrong);
      }
    }
    for (const exam of mockExams) {
      for (const [cause, cnt] of Object.entries(exam.errorCauseCounts || {})) {
        if (cnt && cnt > 0) {
          causeCounts[cause as ErrorRootCause] =
            (causeCounts[cause as ErrorRootCause] || 0) + cnt;
        }
      }
    }
    const topCauses = Object.entries(causeCounts)
      .map(([name, count]) => ({ name, count: count || 0 }))
      .filter((c) => c.count > 0)
      .sort((a, b) => b.count - a.count);

    // Active study/reading days & rest days inside period
    const activeDates = new Set<string>([
      ...studyLogs.map((l) => l.date),
      ...readingLogs.map((r) => r.date),
    ]);
    const restDatesInPeriod = data.restDays.filter((d) => inRange(d));
    const totalPeriodDays = Math.max(1, daysBetweenISO(startISO, endISO) + 1);
    const streakInfo = calculateWeeklyStreak(data, todayISO);

    // Wrong reviews summary
    const allReviews = data.wrongReviews || [];
    const doneReviews = allReviews.filter((r) => r.stage === 'done');
    const dueReviews = allReviews.filter(
      (r) => r.stage !== 'done' && r.nextReviewDate <= todayISO
    );
    const upcomingReviews = allReviews.filter(
      (r) => r.stage !== 'done' && r.nextReviewDate > todayISO
    );

    const subjectBreakdown = calculateSubjectBreakdown(
      data.studyLogs,
      data.mockExams,
      data.settings.paceTargets,
      { startISO, endISO, includeMocks: true }
    );

    const mockRows = mockExams.map((exam, idx) => {
      const mSum = calculateMockSummary(exam);
      const prevSum = idx > 0 ? calculateMockSummary(mockExams[idx - 1]) : null;
      const deltaNet =
        prevSum !== null
          ? Math.round((mSum.totalNet - prevSum.totalNet) * 100) / 100
          : null;
      return {
        exam,
        summary: mSum,
        deltaNet,
      };
    });

    return {
      totalMinutes,
      totalQuestions,
      totalPages,
      completedBooks,
      avgPace,
      writtenExams,
      mockRows,
      topCauses,
      observations,
      activeDaysCount: activeDates.size,
      restDaysInPeriodCount: restDatesInPeriod.length,
      totalPeriodDays,
      streakCount: streakInfo.streakCount,
      doneReviews,
      dueReviews,
      upcomingReviews,
      subjectBreakdown,
    };
  }, [data, periodRange, todayISO]);

  if (!isOpen) return null;

  const buildPlainTextSummary = (): string => {
    const lines: string[] = [];
    lines.push(`KOÇum Benim — Dönem Özeti`);
    lines.push(
      `Dönem: ${periodRange.label} (${formatTurkishDate(periodRange.startISO)} – ${formatTurkishDate(periodRange.endISO)})`
    );
    lines.push(`Rapor Tarihi: ${formatTurkishDate(todayISO)}`);
    lines.push('');
    lines.push(`GENEL ÖZET`);
    lines.push(`- Toplam Çalışma Süresi: ${summary.totalMinutes} dk`);
    lines.push(`- Çözülen Soru: ${summary.totalQuestions} soru`);
    lines.push(
      `- Kitap Okuma: ${summary.totalPages} sayfa · Biten: ${summary.completedBooks.length} kitap${
        summary.completedBooks.length > 0
          ? ` (${summary.completedBooks.map((b) => b.title).join(', ')})`
          : ''
      }`
    );
    lines.push(
      `- Ortalama Soru Hızı: ${
        summary.avgPace !== null
          ? `${formatTRNumber(summary.avgPace, 2)} dk/soru`
          : 'Soru hızı kaydı yok'
      }`
    );
    lines.push(
      `- İstikrar & Denge: ${summary.activeDaysCount} aktif gün · ${summary.restDaysInPeriodCount} dinlenme günü · Güncel Seri: ${summary.streakCount} gün`
    );
    lines.push('');
    lines.push(`DERS BAZLI KIRILIM`);
    lines.push(
      `- Sayısal (Mat + Fen): ${summary.subjectBreakdown.sayisal.totalMinutes} dk · ${
        summary.subjectBreakdown.sayisal.totalQuestions
      } soru${
        summary.subjectBreakdown.sayisal.avgPace !== null
          ? ` · ${formatTRNumber(summary.subjectBreakdown.sayisal.avgPace, 2)} dk/soru`
          : ''
      }`
    );
    lines.push(
      `- Sözel (Türkçe + Sosyal + Din + İng): ${summary.subjectBreakdown.sozel.totalMinutes} dk · ${
        summary.subjectBreakdown.sozel.totalQuestions
      } soru${
        summary.subjectBreakdown.sozel.avgPace !== null
          ? ` · ${formatTRNumber(summary.subjectBreakdown.sozel.avgPace, 2)} dk/soru`
          : ''
      }`
    );
    for (const row of summary.subjectBreakdown.rows) {
      if (row.totalQuestions > 0 && row.avgPace !== null && row.paceEval) {
        lines.push(
          `  • ${row.subject}: ${row.totalMinutes} dk, ${row.totalQuestions} soru, ${formatTRNumber(
            row.avgPace,
            2
          )} dk/soru (${row.paceEval.label})`
        );
      } else {
        lines.push(`  • ${row.subject}: ${row.totalMinutes} dk (yalnızca süre)`);
      }
    }

    if (summary.writtenExams.length > 0) {
      lines.push('');
      lines.push(`OKUL YAZILILARI (HEDEF 100)`);
      for (const exam of summary.writtenExams) {
        const gradeText =
          exam.actualGrade !== null && exam.actualGrade !== undefined
            ? `Not: ${exam.actualGrade}/100`
            : `Bekleniyor (Hedef 100 · Hazırlık %${getExamPrepProgress(exam)})`;
        lines.push(
          `- ${exam.subject} (${exam.examName}, ${formatTurkishDate(exam.date)}): ${gradeText}`
        );
      }
    }

    if (summary.mockRows.length > 0) {
      lines.push('');
      lines.push(`DENEME NET TRENDİ`);
      for (const row of summary.mockRows) {
        const deltaStr =
          row.deltaNet !== null
            ? ` (${row.deltaNet >= 0 ? '+' : ''}${formatTRNumber(row.deltaNet, 2)} net)`
            : '';
        const pctStr =
          row.summary.successPct !== null
            ? ` · %${formatTRNumber(row.summary.successPct, 1)}`
            : '';
        const paceStr =
          row.summary.durationMinutes !== null
            ? `${row.summary.durationMinutes} dk${
                row.summary.avgPaceMinPerQ !== null
                  ? ` · ${formatTRNumber(row.summary.avgPaceMinPerQ, 2)} dk/soru`
                  : ''
              }`
            : 'Süre girilmedi';
        lines.push(
          `- ${row.exam.name} (${formatTurkishDate(row.exam.date)}): ${formatTRNumber(
            row.summary.totalNet,
            2
          )} / ${row.summary.totalQuestions} soru${pctStr}${deltaStr} · ${paceStr}`
        );
      }
    }

    if (summary.topCauses.length > 0) {
      lines.push('');
      lines.push(`EN SIK HATA KÖK NEDENLERİ`);
      for (const c of summary.topCauses.slice(0, 5)) {
        lines.push(`- ${c.name}: ${c.count} yanlış`);
      }
    }

    lines.push('');
    lines.push(
      `YANLIŞ TEKRARLARI: ${summary.doneReviews.length} tamamlandı · ${summary.dueReviews.length} bugün/geciken · ${summary.upcomingReviews.length} planlı`
    );

    if (summary.observations.length > 0) {
      lines.push('');
      lines.push(`KOÇ GÖZLEM NOTLARI`);
      for (const obs of summary.observations.slice(0, 5)) {
        lines.push(`- [${formatTurkishDate(obs.date)} · ${obs.category}] ${obs.note}`);
      }
    }

    return lines.join('\n');
  };

  const handleCopyPlainText = async () => {
    const text = buildPlainTextSummary();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard failures silently
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const maxCauseCount = summary.topCauses[0]?.count || 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Dönem Özeti"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 print-modal-backdrop"
    >
      <div className="w-full max-w-5xl bg-surface border border-subtle rounded-2xl flex flex-col max-h-[94vh] overflow-hidden print-modal-shell">
        {/* Sticky Top Toolbar (Hidden in Print) */}
        <div className="px-4 sm:px-6 py-4 border-b border-subtle bg-surface space-y-3 shrink-0 no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarRange className="w-5 h-5 text-accent shrink-0" />
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-primary truncate">
                  Tek Ekran Dönem Özeti
                </h2>
                <p className="text-xs sm:text-sm text-muted">
                  Haftalık, aylık veya sezonluk ilerlemeyi incele, paylaş veya A4 PDF olarak yazdır
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyPlainText}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-lg border border-subtle bg-canvas text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-accent" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copied ? 'Kopyalandı' : 'Metin Olarak Kopyala'}
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                Yazdır / PDF Kaydet
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Dönem özetini kapat"
                className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Period Mode & Sub-Selector Row */}
          <div className="flex flex-col md:flex-row md:items-center gap-2.5 pt-1">
            <div
              className="inline-flex items-center p-0.5 rounded-lg bg-surface-muted border border-subtle self-start shrink-0"
              role="group"
              aria-label="Dönem türü"
            >
              {(
                [
                  { id: 'weekly', label: 'Haftalık' },
                  { id: 'monthly', label: 'Aylık' },
                  { id: 'seasonal', label: 'Sezonluk / Dönemsel' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`px-3 py-1.5 min-h-[36px] text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === item.id
                      ? 'bg-surface text-primary shadow-xs'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {mode === 'weekly' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWeeklySubMode('last7')}
                  className={`px-3 py-1.5 min-h-[36px] text-xs sm:text-sm font-medium rounded-lg border transition-colors ${
                    weeklySubMode === 'last7'
                      ? 'bg-accent-soft text-accent border-accent'
                      : 'bg-canvas text-secondary border-subtle hover:bg-surface-hover'
                  }`}
                >
                  Son 7 Gün
                </button>
                <button
                  type="button"
                  onClick={() => setWeeklySubMode('calendar-week')}
                  className={`px-3 py-1.5 min-h-[36px] text-xs sm:text-sm font-medium rounded-lg border transition-colors ${
                    weeklySubMode === 'calendar-week'
                      ? 'bg-accent-soft text-accent border-accent'
                      : 'bg-canvas text-secondary border-subtle hover:bg-surface-hover'
                  }`}
                >
                  Bu Hafta (Pzt–Paz)
                </button>
              </div>
            )}

            {mode === 'monthly' && (
              <div className="flex items-center gap-2">
                <label className="text-xs sm:text-sm text-secondary whitespace-nowrap">
                  Ay Seç:
                </label>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value || todayISO.slice(0, 7))}
                  className="px-3 py-1.5 text-sm font-mono rounded-lg border border-subtle bg-canvas text-primary"
                />
              </div>
            )}

            {mode === 'seasonal' && (
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <select
                  aria-label="Sezon veya özel aralık seçimi"
                  value={selectedSeasonId}
                  onChange={(e) => setSelectedSeasonId(e.target.value)}
                  className="px-3 py-1.5 text-sm rounded-lg border border-subtle bg-canvas text-primary max-w-full"
                >
                  {data.settings.seasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatTurkishDate(s.startDate)} – {formatTurkishDate(s.endDate)})
                    </option>
                  ))}
                  <option value="custom">Özel Tarih Aralığı...</option>
                </select>

                {selectedSeasonId === 'custom' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="px-2.5 py-1.5 text-sm font-mono rounded-lg border border-subtle bg-canvas text-primary"
                    />
                    <span className="text-xs text-muted">–</span>
                    <input
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="px-2.5 py-1.5 text-sm font-mono rounded-lg border border-subtle bg-canvas text-primary"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Printable Report Content */}
        <div
          id="period-summary-printable"
          className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-canvas print-report-root"
        >
          {/* Report Header Block */}
          <div className="bg-surface border border-subtle rounded-xl p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3 print-section">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-accent">
                KOÇum Benim · LGS 2028 Gelişim Raporu
              </div>
              <h1 className="text-2xl font-bold text-primary mt-1">{periodRange.label}</h1>
              <p className="text-sm text-secondary font-mono tabular-nums mt-0.5">
                {formatTurkishDate(periodRange.startISO)} – {formatTurkishDate(periodRange.endISO)}{' '}
                ({summary.totalPeriodDays} gün)
              </p>
            </div>
            <div className="text-left sm:text-right text-xs font-mono tabular-nums text-muted">
              <div>Oluşturulma: {formatTurkishDate(todayISO)}</div>
              <div>Vizyon Hedefi: {data.settings.visionBoard.targetPercentile || '%0,5'}</div>
            </div>
          </div>

          {/* 4-Column Core Period KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print-section">
            <div className="bg-surface border border-subtle rounded-xl p-4">
              <div className="text-xs text-muted">Toplam Çalışma</div>
              <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-bold text-primary">{summary.totalMinutes}</span>
                <span className="text-sm text-secondary">dk</span>
              </div>
            </div>
            <div className="bg-surface border border-subtle rounded-xl p-4">
              <div className="text-xs text-muted">Çözülen Soru</div>
              <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-bold text-primary">{summary.totalQuestions}</span>
                <span className="text-sm text-secondary">soru</span>
              </div>
            </div>
            <div className="bg-surface border border-subtle rounded-xl p-4">
              <div className="text-xs text-muted">Kitap Okuma</div>
              <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-bold text-primary">{summary.totalPages}</span>
                <span className="text-sm text-secondary">sayfa</span>
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums text-accent font-semibold">
                Biten: {summary.completedBooks.length} kitap
              </div>
            </div>
            <div className="bg-surface border border-subtle rounded-xl p-4">
              <div className="text-xs text-muted">Ortalama Soru Hızı</div>
              <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-bold text-accent">
                  {summary.avgPace !== null ? formatTRNumber(summary.avgPace, 2) : '—'}
                </span>
                <span className="text-xs text-secondary">dk/soru</span>
              </div>
            </div>
          </div>

          {/* Subject Breakdown for Selected Period */}
          <SubjectBreakdownCard
            data={data}
            includeMocks
            fixedRange={periodRange}
            title="Ders Bazlı Hız & Hacim Kırılımı"
            subtitle="Seçili aralıktaki çalışma kayıtları ve süreli deneme branşlarının birleşik dağılımı"
            className="print-section"
          />

          {/* 2-Column Grid: Written Exams + Mock Net Trend */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Written Exams (Target 100) */}
            <section className="bg-surface border border-subtle rounded-xl p-5 space-y-3 print-section">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-primary">
                  Okul Yazılıları (Hedef 100)
                </h3>
                <span className="text-xs font-mono text-muted">
                  {summary.writtenExams.length} yazılı
                </span>
              </div>
              {summary.writtenExams.length === 0 ? (
                <p className="text-sm text-muted py-3">
                  Seçili dönem aralığında kayıtlı okul yazılısı bulunmuyor.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {summary.writtenExams.map((exam) => {
                    const hasGrade =
                      exam.actualGrade !== null && exam.actualGrade !== undefined;
                    const progress = getExamPrepProgress(exam);
                    return (
                      <div
                        key={exam.id}
                        className="py-2.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-primary truncate">
                            {exam.subject} — {exam.examName}
                          </div>
                          <div className="text-xs text-muted font-mono tabular-nums">
                            {formatTurkishDate(exam.date)} · Hazırlık %{progress}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          {hasGrade ? (
                            <span className="text-base font-bold text-accent">
                              {exam.actualGrade} / 100
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-secondary">
                              Hedef 100
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Mock Exam Net Trend */}
            <section className="bg-surface border border-subtle rounded-xl p-5 space-y-3 print-section">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-primary">Deneme Net Trendi</h3>
                <span className="text-xs font-mono text-muted">
                  {summary.mockRows.length} deneme
                </span>
              </div>
              {summary.mockRows.length === 0 ? (
                <p className="text-sm text-muted py-3">
                  Seçili dönem aralığında kayıtlı deneme sınavı bulunmuyor.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {summary.mockRows.map(({ exam, summary: mSum, deltaNet }) => (
                    <div
                      key={exam.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-primary truncate">{exam.name}</div>
                        <div className="text-xs text-muted font-mono tabular-nums">
                          {formatTurkishDate(exam.date)} · {mSum.totalCorrect}D/{mSum.totalWrong}Y/
                          {mSum.totalBlank}B ({mSum.totalQuestions} soru) ·{' '}
                          {mSum.durationMinutes !== null
                            ? `${mSum.durationMinutes} dk${
                                mSum.avgPaceMinPerQ !== null
                                  ? ` · ${formatTRNumber(mSum.avgPaceMinPerQ, 2)} dk/soru`
                                  : ''
                              }`
                            : 'Süre girilmedi'}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-base font-bold text-accent">
                          {formatTRNumber(mSum.totalNet, 2)} Net
                          {mSum.successPct !== null && (
                            <span className="text-xs font-semibold text-primary ml-1.5">
                              (%{formatTRNumber(mSum.successPct, 1)})
                            </span>
                          )}
                        </div>
                        {deltaNet !== null && (
                          <div
                            className="text-xs font-semibold"
                            style={{
                              color:
                                deltaNet >= 0 ? 'var(--success)' : 'var(--warning)',
                            }}
                          >
                            {deltaNet >= 0 ? '+' : ''}
                            {formatTRNumber(deltaNet, 2)} net
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* 2-Column Grid: Top Error Root Causes + Wrong Reviews & Streak Balance */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Error Root Causes */}
            <section className="bg-surface border border-subtle rounded-xl p-5 space-y-3 print-section">
              <h3 className="text-base font-bold text-primary">En Sık Hata Kök Nedenleri</h3>
              {summary.topCauses.length === 0 ? (
                <p className="text-sm text-muted py-2">
                  Bu dönemde kaydedilmiş soru hata kök nedeni bulunmuyor.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {summary.topCauses.map((cause) => {
                    const pct = Math.max(
                      8,
                      Math.round((cause.count / maxCauseCount) * 100)
                    );
                    return (
                      <div key={cause.name} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="text-primary font-medium truncate">
                            {cause.name}
                          </span>
                          <span className="font-mono tabular-nums text-xs font-semibold text-secondary shrink-0">
                            {cause.count} yanlış
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-accent"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Wrong Reviews + Streak & Rest Balance */}
            <section className="bg-surface border border-subtle rounded-xl p-5 space-y-4 print-section">
              <div className="space-y-2">
                <h3 className="text-base font-bold text-primary">
                  İstikrar &amp; Dinlenme Günü Dengesi
                </h3>
                <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-center">
                  <div className="p-2.5 rounded-lg bg-canvas border border-subtle">
                    <div className="text-lg font-bold text-primary">
                      {summary.activeDaysCount}
                    </div>
                    <div className="text-[11px] font-sans text-muted">Aktif Gün</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-canvas border border-subtle">
                    <div className="text-lg font-bold" style={{ color: 'var(--warning)' }}>
                      {summary.restDaysInPeriodCount}
                    </div>
                    <div className="text-[11px] font-sans text-muted">Dinlenme Günü</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-canvas border border-subtle">
                    <div className="text-lg font-bold text-accent">
                      {summary.streakCount}
                    </div>
                    <div className="text-[11px] font-sans text-muted">Güncel Seri (gün)</div>
                  </div>
                </div>
                <div className="text-xs text-muted">
                  Haftalık planlı mola günü:{' '}
                  <strong className="text-secondary">
                    {data.weeklyRestDayKeys.length > 0
                      ? data.weeklyRestDayKeys.join(', ')
                      : 'Seçilmedi'}
                  </strong>
                </div>
              </div>

              <div className="pt-3 border-t border-subtle space-y-2">
                <h3 className="text-base font-bold text-primary">Yanlış Tekrarları</h3>
                <div className="flex flex-wrap gap-2 text-xs font-mono tabular-nums">
                  <span
                    className="px-2.5 py-1 rounded-md font-semibold"
                    style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)' }}
                  >
                    Tamamlanan: {summary.doneReviews.length}
                  </span>
                  <span
                    className="px-2.5 py-1 rounded-md font-semibold"
                    style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                  >
                    Bugün / Geciken: {summary.dueReviews.length}
                  </span>
                  <span
                    className="px-2.5 py-1 rounded-md font-semibold"
                    style={{ backgroundColor: 'var(--info-soft)', color: 'var(--info)' }}
                  >
                    Planlı Bekleyen: {summary.upcomingReviews.length}
                  </span>
                </div>
              </div>
            </section>
          </div>

          {/* Coach Observation Notes */}
          <section className="bg-surface border border-subtle rounded-xl p-5 space-y-3 print-section">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-primary">Koç Gözlem Notları</h3>
              <span className="text-xs font-mono text-muted">
                {summary.observations.length} not
              </span>
            </div>
            {summary.observations.length === 0 ? (
              <p className="text-sm text-muted">
                Seçili dönemde eklenmiş koç gözlem notu bulunmuyor.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {summary.observations.map((obs) => (
                  <div key={obs.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="text-xs text-muted">
                      {obs.category} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatTurkishDate(obs.date)}
                      </span>
                    </div>
                    <p className="text-sm text-primary mt-1 leading-relaxed">{obs.note}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
