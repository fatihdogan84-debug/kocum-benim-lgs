import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookMarked,
  CalendarRange,
  Check,
  Clock,
  Copy,
  Printer,
  X,
} from 'lucide-react';
import { AppData, ErrorRootCause, QuestionBankBook } from '../types';
import {
  addDaysISO,
  calculateExamScore,
  calculateMockSummary,
  calculateSubjectBreakdown,
  calculateWeeklyStreak,
  daysBetweenISO,
  formatMinutesReadable,
  formatTRNumber,
  formatTurkishDate,
  getActiveSeasonInfo,
  getCurrentWeekDays,
  getExamPrepProgress,
  getExamType,
  getExamTypeLabel,
  getMonthDateRange,
  getTodayISO,
  isPaceEligibleStudyLog,
  resolvePlannerTaskDateISO,
} from '../utils/calculations';
import { getSubjectIdentity } from '../utils/subjectStyles';
import {
  applyBookMetaOverrides,
  loadCachedCatalog,
  loadHybridCatalog,
  QB_CATALOG_UPDATED_EVENT,
} from '../services/questionBankService';
import { computeQuestionBankTimeAnalysis } from '../services/questionBankAnalytics';
import { SubjectBreakdownCard } from './SubjectBreakdownCard';

interface PeriodSummaryModalProps {
  isOpen: boolean;
  data: AppData;
  isCloudMode?: boolean;
  onClose: () => void;
}

type PeriodMode = 'weekly' | 'monthly' | 'seasonal' | 'custom';
type WeeklySubMode = 'last7' | 'calendar-week';
type QbTimeScope = 'period' | 'all';
type QbSortBy = 'duration' | 'pace' | 'progress';

function getPreviousMonthKey(todayISO: string): string {
  const [yStr, mStr] = todayISO.split('-');
  let y = Number(yStr) || 2026;
  let m = (Number(mStr) || 1) - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export const PeriodSummaryModal: React.FC<PeriodSummaryModalProps> = ({
  isOpen,
  data,
  isCloudMode = false,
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
    () => activeSeasonInfo?.season.id || data.settings.seasons[0]?.id || ''
  );
  const [customStart, setCustomStart] = useState<string>(() => addDaysISO(todayISO, -13));
  const [customEnd, setCustomEnd] = useState<string>(() => todayISO);
  const [copied, setCopied] = useState(false);
  const [qbTimeScope, setQbTimeScope] = useState<QbTimeScope>('period');
  const [qbSortBy, setQbSortBy] = useState<QbSortBy>('duration');
  const [rawCatalogBooks, setRawCatalogBooks] = useState<QuestionBankBook[]>(() =>
    loadCachedCatalog()
  );

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    loadHybridCatalog(isCloudMode)
      .then((res) => {
        if (active) setRawCatalogBooks(res.books);
      })
      .catch(() => {
        // Keep cached catalog gracefully
      });
    return () => {
      active = false;
    };
  }, [isOpen, isCloudMode]);

  useEffect(() => {
    const handleCatalogUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ books?: QuestionBankBook[] }>).detail;
      if (Array.isArray(detail?.books)) {
        setRawCatalogBooks(detail.books);
      }
    };
    window.addEventListener(QB_CATALOG_UPDATED_EVENT, handleCatalogUpdate);
    return () => window.removeEventListener(QB_CATALOG_UPDATED_EVENT, handleCatalogUpdate);
  }, []);

  const effectiveCatalogBooks = useMemo(
    () => rawCatalogBooks.map((b) => applyBookMetaOverrides(b, data.bookMetaOverrides)),
    [rawCatalogBooks, data.bookMetaOverrides]
  );

  const isCustomRangeInvalid =
    mode === 'custom' && Boolean(customStart && customEnd && customStart > customEnd);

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

    if (mode === 'custom') {
      const s = customStart || todayISO;
      const e = customEnd || todayISO;
      const safeStart = s <= e ? s : e;
      const safeEnd = s <= e ? e : s;
      const rangeText =
        safeStart === safeEnd
          ? formatTurkishDate(safeStart)
          : `${formatTurkishDate(safeStart)} – ${formatTurkishDate(safeEnd)}`;
      return {
        startISO: safeStart,
        endISO: safeEnd,
        label: `Özel Dönem: ${rangeText}`,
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
    const inRange = (iso: string) => Boolean(iso) && iso >= startISO && iso <= endISO;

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

    // Planner task completion rate inside the selected period (excluding dateless pool tasks)
    const periodPlannerTasks = (data.plannerTasks || []).filter((t) => {
      if (t.day === 'pool') return false;
      const resolvedISO = resolvePlannerTaskDateISO(t, todayISO);
      return resolvedISO ? inRange(resolvedISO) : false;
    });
    const completedPlannerTasksCount = periodPlannerTasks.filter((t) => t.completed).length;
    const totalPlannerTasksCount = periodPlannerTasks.length;
    const plannerCompletionPct =
      totalPlannerTasksCount > 0
        ? Math.round((completedPlannerTasksCount / totalPlannerTasksCount) * 100)
        : null;

    const totalMinutes = studyLogs.reduce((s, l) => s + l.durationMinutes, 0);
    const totalQuestions = studyLogs.reduce((s, l) => s + l.totalQuestions, 0);
    const totalPages = readingLogs.reduce((s, r) => s + r.pages, 0);

    // Question accuracy across question logs that recorded D/Y/B
    let accCorrect = 0;
    let accTotal = 0;
    for (const log of studyLogs) {
      if (log.studyType !== 'Test / Soru Çözümü') continue;
      const d = Math.max(0, log.correct || 0);
      const y = Math.max(0, log.wrong || 0);
      const b = Math.max(0, log.blank || 0);
      const counted = d + y + b;
      if (counted > 0) {
        accCorrect += d;
        accTotal += counted;
      }
    }
    const accuracyPct = accTotal > 0 ? (accCorrect / accTotal) * 100 : null;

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
      const examScore = calculateExamScore(exam);
      const prevSum = idx > 0 ? calculateMockSummary(mockExams[idx - 1]) : null;
      const deltaNet =
        prevSum !== null
          ? Math.round((mSum.totalNet - prevSum.totalNet) * 100) / 100
          : null;
      return {
        exam,
        summary: mSum,
        examScore,
        deltaNet,
      };
    });

    const stdMockRows = mockRows.filter((r) => getExamType(r.exam) === 'standard_lgs');
    const customMockRows = mockRows.filter((r) => getExamType(r.exam) === 'branch_custom');
    const avgStdNet =
      stdMockRows.length > 0
        ? stdMockRows.reduce((s, r) => s + r.summary.totalNet, 0) / stdMockRows.length
        : null;
    const allMockSuccessPcts = mockRows
      .map((r) => r.summary.successPct)
      .filter((v): v is number => v !== null);
    const avgMockSuccessPct =
      allMockSuccessPcts.length > 0
        ? allMockSuccessPcts.reduce((s, v) => s + v, 0) / allMockSuccessPcts.length
        : null;
    const allMockScores = mockRows
      .map((r) => r.examScore.totalScore)
      .filter((v): v is number => v !== null);
    const avgMockScore =
      allMockScores.length > 0
        ? Math.round((allMockScores.reduce((s, v) => s + v, 0) / allMockScores.length) * 100) / 100
        : null;

    return {
      totalMinutes,
      totalQuestions,
      accuracyPct,
      totalPages,
      completedBooks,
      avgPace,
      writtenExams,
      mockRows,
      stdMockCount: stdMockRows.length,
      customMockCount: customMockRows.length,
      avgStdNet,
      avgMockSuccessPct,
      avgMockScore,
      topCauses,
      observations,
      activeDaysCount: activeDates.size,
      restDaysInPeriodCount: restDatesInPeriod.length,
      totalPeriodDays,
      streakCount: streakInfo.streakCount,
      completedPlannerTasksCount,
      totalPlannerTasksCount,
      plannerCompletionPct,
      doneReviews,
      dueReviews,
      upcomingReviews,
      subjectBreakdown,
    };
  }, [data, periodRange, todayISO]);

  const qbTimeAnalysis = useMemo(
    () =>
      computeQuestionBankTimeAnalysis({
        books: effectiveCatalogBooks,
        questionBankProgress: data.questionBankProgress,
        studyLogs: data.studyLogs,
        archivedBookIds: data.archivedBookIds,
        ...(qbTimeScope === 'period'
          ? { startISO: periodRange.startISO, endISO: periodRange.endISO }
          : {}),
      }),
    [
      effectiveCatalogBooks,
      data.questionBankProgress,
      data.studyLogs,
      data.archivedBookIds,
      qbTimeScope,
      periodRange.startISO,
      periodRange.endISO,
    ]
  );

  const sortedQbBooks = useMemo(() => {
    const list = [...qbTimeAnalysis.books];
    list.sort((a, b) => {
      if (qbSortBy === 'pace') {
        if (a.avgMinPerQuestion !== null && b.avgMinPerQuestion !== null) {
          return a.avgMinPerQuestion - b.avgMinPerQuestion;
        }
        if (a.avgMinPerQuestion !== null) return -1;
        if (b.avgMinPerQuestion !== null) return 1;
        return b.totalDurationMinutes - a.totalDurationMinutes;
      }
      if (qbSortBy === 'progress') {
        if (b.progressPct !== a.progressPct) return b.progressPct - a.progressPct;
        return b.totalDurationMinutes - a.totalDurationMinutes;
      }
      if (b.totalDurationMinutes !== a.totalDurationMinutes) {
        return b.totalDurationMinutes - a.totalDurationMinutes;
      }
      return b.solvedTestsInScope - a.solvedTestsInScope;
    });
    return list;
  }, [qbTimeAnalysis.books, qbSortBy]);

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
    lines.push(
      `- Çözülen Soru: ${summary.totalQuestions} soru${
        summary.accuracyPct !== null
          ? ` (Doğruluk: %${formatTRNumber(summary.accuracyPct, 1)})`
          : ''
      }`
    );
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
    if (summary.totalPlannerTasksCount > 0 && summary.plannerCompletionPct !== null) {
      lines.push(
        `- Plan Görev Tamamlanma: ${summary.completedPlannerTasksCount}/${summary.totalPlannerTasksCount} (%${summary.plannerCompletionPct})`
      );
    }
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
      lines.push(
        `DENEME NET VE PUAN TRENDİ${
          summary.avgMockScore !== null
            ? ` (Ort. Puan: ${formatTRNumber(summary.avgMockScore, 2)} / 500)`
            : ''
        }`
      );
      for (const row of summary.mockRows) {
        const deltaStr =
          row.deltaNet !== null
            ? ` (${row.deltaNet >= 0 ? '+' : ''}${formatTRNumber(row.deltaNet, 2)} net)`
            : '';
        const pctStr =
          row.summary.successPct !== null
            ? ` · %${formatTRNumber(row.summary.successPct, 1)}`
            : '';
        const scoreStr =
          row.examScore.totalScore !== null
            ? ` · ${formatTRNumber(row.examScore.totalScore, 2)} Puan${
                row.examScore.isScaledPartial
                  ? ` (Ölçekli · ${row.examScore.totalQuestions}s)`
                  : ''
              }`
            : '';
        const paceStr =
          row.summary.durationMinutes !== null
            ? `${row.summary.durationMinutes} dk${
                row.summary.avgPaceMinPerQ !== null
                  ? ` · ${formatTRNumber(row.summary.avgPaceMinPerQ, 2)} dk/soru`
                  : ''
              }`
            : 'Süre girilmedi';
        const examTypeLabel = getExamTypeLabel(getExamType(row.exam));
        lines.push(
          `- ${row.exam.name} [${examTypeLabel}] (${formatTurkishDate(row.exam.date)}): ${formatTRNumber(
            row.summary.totalNet,
            2
          )} / ${row.summary.totalQuestions} soru${pctStr}${scoreStr}${deltaStr} · ${paceStr}`
        );
      }
    }

    if (sortedQbBooks.length > 0) {
      lines.push('');
      lines.push(
        `SORU BANKASI ÇÖZÜM SÜRESİ ANALİZİ (${qbTimeScope === 'all' ? 'Tüm Zamanlar' : periodRange.label})`
      );
      lines.push(
        `- Süreli Kapsam: ${qbTimeAnalysis.totalTimedTests} / ${qbTimeAnalysis.totalSolvedInScope} test · Toplam: ${formatMinutesReadable(qbTimeAnalysis.totalDurationMinutes)}`
      );
      for (const b of sortedQbBooks.slice(0, 10)) {
        const paceStr =
          b.avgMinPerQuestion !== null
            ? `${formatTRNumber(b.avgMinPerQuestion, 2)} dk/soru`
            : 'süreli veri yok';
        const perTestStr =
          b.avgMinutesPerTest !== null
            ? `${formatTRNumber(b.avgMinutesPerTest, 1)} dk/test`
            : '—';
        lines.push(
          `  • ${b.bookName} (${b.lesson}): ${b.bookSolvedTests}/${b.totalTests} test (süreli ${b.timedTests}), ${
            b.totalDurationMinutes > 0 ? formatMinutesReadable(b.totalDurationMinutes) : '0 dk'
          }, ${perTestStr}, ${paceStr}`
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
          <div className="flex flex-col gap-2.5 pt-1">
            <div className="flex flex-col md:flex-row md:items-center gap-2.5">
              <div
                className="inline-flex flex-wrap items-center p-0.5 rounded-lg bg-surface-muted border border-subtle self-start"
                role="group"
                aria-label="Dönem türü"
              >
                {(
                  [
                    { id: 'weekly', label: 'Haftalık' },
                    { id: 'monthly', label: 'Aylık' },
                    { id: 'seasonal', label: 'Sezonluk' },
                    { id: 'custom', label: 'Özel Tarih Aralığı' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMode(item.id)}
                    className={`px-3 py-1.5 min-h-[38px] text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === item.id
                        ? 'bg-surface text-primary shadow-xs font-semibold'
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
                    className={`px-3 py-1.5 min-h-[38px] text-xs sm:text-sm font-medium rounded-lg border transition-colors ${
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
                    className={`px-3 py-1.5 min-h-[38px] text-xs sm:text-sm font-medium rounded-lg border transition-colors ${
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
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs sm:text-sm text-secondary whitespace-nowrap">
                    Ay Seç:
                  </label>
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value || todayISO.slice(0, 7))}
                    className="min-h-[38px] px-3 py-1.5 text-sm font-mono rounded-lg border border-subtle bg-canvas text-primary"
                  />
                </div>
              )}

              {mode === 'seasonal' && (
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                  <select
                    aria-label="Sezon seçimi"
                    value={selectedSeasonId}
                    onChange={(e) => setSelectedSeasonId(e.target.value)}
                    className="min-h-[38px] px-3 py-1.5 text-sm rounded-lg border border-subtle bg-canvas text-primary max-w-full"
                  >
                    {data.settings.seasons.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({formatTurkishDate(s.startDate)} – {formatTurkishDate(s.endDate)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {mode === 'custom' && (
              <div className="rounded-xl border border-subtle bg-canvas p-3 space-y-2.5">
                <div className="flex flex-wrap items-end gap-2.5">
                  <div className="flex flex-col gap-1 min-w-[140px] flex-1 sm:flex-none">
                    <label
                      htmlFor="period-custom-start"
                      className="text-[11px] font-semibold uppercase tracking-wide text-muted"
                    >
                      Başlangıç Tarihi
                    </label>
                    <input
                      id="period-custom-start"
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="min-h-[40px] px-2.5 py-1.5 text-sm font-mono rounded-lg border border-subtle bg-surface text-primary"
                    />
                  </div>

                  <div className="flex flex-col gap-1 min-w-[140px] flex-1 sm:flex-none">
                    <label
                      htmlFor="period-custom-end"
                      className="text-[11px] font-semibold uppercase tracking-wide text-muted"
                    >
                      Bitiş Tarihi
                    </label>
                    <input
                      id="period-custom-end"
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="min-h-[40px] px-2.5 py-1.5 text-sm font-mono rounded-lg border border-subtle bg-surface text-primary"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1 sm:pt-0">
                    {[
                      {
                        label: 'Bu Hafta',
                        apply: () => {
                          const w = getCurrentWeekDays(todayISO);
                          setCustomStart(w[0]?.dateISO || addDaysISO(todayISO, -6));
                          setCustomEnd(w[6]?.dateISO || todayISO);
                        },
                      },
                      {
                        label: 'Son 14 Gün',
                        apply: () => {
                          setCustomStart(addDaysISO(todayISO, -13));
                          setCustomEnd(todayISO);
                        },
                      },
                      {
                        label: 'Bu Ay',
                        apply: () => {
                          const m = getMonthDateRange(todayISO.slice(0, 7));
                          setCustomStart(m.startISO);
                          setCustomEnd(todayISO);
                        },
                      },
                      {
                        label: 'Geçen Ay',
                        apply: () => {
                          const m = getMonthDateRange(getPreviousMonthKey(todayISO));
                          setCustomStart(m.startISO);
                          setCustomEnd(m.endISO);
                        },
                      },
                    ].map((shortcut) => (
                      <button
                        key={shortcut.label}
                        type="button"
                        onClick={shortcut.apply}
                        className="min-h-[38px] px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-subtle bg-surface text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
                      >
                        {shortcut.label}
                      </button>
                    ))}
                  </div>
                </div>

                {isCustomRangeInvalid && (
                  <div
                    className="rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                    style={{
                      backgroundColor: 'var(--warning-soft)',
                      color: 'var(--warning)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="inline-flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Başlangıç tarihi bitiş tarihinden sonra olamaz. Önizleme tarihler sıralanarak gösteriliyor.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const prevStart = customStart;
                        setCustomStart(customEnd);
                        setCustomEnd(prevStart);
                      }}
                      className="min-h-[34px] px-2.5 py-1 rounded-md border border-subtle bg-surface text-primary font-semibold inline-flex items-center gap-1 hover:bg-surface-hover whitespace-nowrap"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>Tarihleri Yer Değiştir</span>
                    </button>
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
              <h1 className="text-xl sm:text-2xl font-bold text-primary mt-1 break-words">
                {periodRange.label}
              </h1>
              <p className="text-sm text-secondary font-mono tabular-nums mt-0.5">
                {formatTurkishDate(periodRange.startISO)} – {formatTurkishDate(periodRange.endISO)}{' '}
                ({summary.totalPeriodDays} gün · her iki gün dahil)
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
              {summary.totalMinutes >= 60 && (
                <div className="mt-1 text-xs font-mono tabular-nums text-muted">
                  ({formatMinutesReadable(summary.totalMinutes)})
                </div>
              )}
            </div>
            <div className="bg-surface border border-subtle rounded-xl p-4">
              <div className="text-xs text-muted">Çözülen Soru &amp; Doğruluk</div>
              <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-bold text-primary">{summary.totalQuestions}</span>
                <span className="text-sm text-secondary">soru</span>
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums font-semibold text-accent">
                {summary.accuracyPct !== null
                  ? `Doğruluk: %${formatTRNumber(summary.accuracyPct, 1)}`
                  : 'Doğruluk kaydı yok'}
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
              {summary.totalPlannerTasksCount > 0 && summary.plannerCompletionPct !== null && (
                <div className="mt-1 text-xs font-mono tabular-nums text-secondary">
                  Plan: {summary.completedPlannerTasksCount}/{summary.totalPlannerTasksCount} (%
                  {summary.plannerCompletionPct})
                </div>
              )}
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

          {/* Question Bank Solve-Time Analysis (Single-source, zero double-counting, excludes legacy/untimed from averages) */}
          <section className="bg-surface border border-subtle rounded-xl p-5 space-y-4 print-section">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <BookMarked className="w-4 h-4 text-accent shrink-0" />
                  <h3 className="text-base font-bold text-primary">
                    Soru Bankası Çözüm Süresi Analizi
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-muted mt-0.5">
                  Süreli {qbTimeAnalysis.totalTimedTests} / Toplam çözülen{' '}
                  {qbTimeAnalysis.totalSolvedInScope} test · Ortalamalar yalnızca süreli
                  çözümlerden hesaplanır (önceden çözüldü ve süresiz kayıtlar hariç).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 no-print">
                <div
                  role="group"
                  aria-label="Soru bankası analiz dönemi"
                  className="inline-flex items-center p-0.5 rounded-lg bg-surface-muted border border-subtle"
                >
                  <button
                    type="button"
                    onClick={() => setQbTimeScope('period')}
                    className={`px-2.5 py-1 min-h-[34px] text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      qbTimeScope === 'period'
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-secondary hover:text-primary'
                    }`}
                  >
                    Seçili Dönem
                  </button>
                  <button
                    type="button"
                    onClick={() => setQbTimeScope('all')}
                    className={`px-2.5 py-1 min-h-[34px] text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      qbTimeScope === 'all'
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-secondary hover:text-primary'
                    }`}
                  >
                    Tüm Zamanlar
                  </button>
                </div>

                {sortedQbBooks.length > 1 && (
                  <select
                    aria-label="Kitap sıralaması"
                    value={qbSortBy}
                    onChange={(e) => setQbSortBy(e.target.value as QbSortBy)}
                    className="min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-lg border border-subtle bg-canvas text-primary"
                  >
                    <option value="duration">En çok süre harcanan</option>
                    <option value="pace">Ort. dk/soru (en hızlı)</option>
                    <option value="progress">İlerleme %</option>
                  </select>
                )}
              </div>
            </div>

            {sortedQbBooks.length === 0 ? (
              <div className="py-6 px-4 rounded-xl border border-dashed border-subtle bg-canvas text-center space-y-2.5">
                <div className="mx-auto w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
                <p className="text-sm text-secondary max-w-md mx-auto">
                  {qbTimeScope === 'period'
                    ? 'Seçili dönemde süreli soru bankası testi kaydı bulunmuyor. Sayaçla görev çözdüğünde kitap bazlı süre analizi burada otomatik görünür.'
                    : 'Henüz süreli soru bankası testi kaydı bulunmuyor. Sayaçla görev çözdüğünde kitap bazlı süre analizi burada otomatik görünür.'}
                </p>
                {qbTimeScope === 'period' && (
                  <button
                    type="button"
                    onClick={() => setQbTimeScope('all')}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-accent bg-accent-soft text-accent text-xs font-semibold hover:opacity-90 no-print"
                  >
                    Tüm Zamanlar Görünümüne Geç
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* 4-Column Question Bank Time KPI Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-canvas border border-subtle p-3.5">
                    <div className="text-xs text-muted">Toplam Süreli Kitap</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-primary">
                      {qbTimeAnalysis.timedBookCount}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-muted mt-0.5">
                      {qbTimeAnalysis.totalTimedTests} süreli / {qbTimeAnalysis.totalSolvedInScope}{' '}
                      çözülen test
                    </div>
                  </div>
                  <div className="rounded-xl bg-canvas border border-subtle p-3.5">
                    <div className="text-xs text-muted">Toplam Çözüm Süresi</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-accent">
                      {qbTimeAnalysis.totalDurationMinutes > 0
                        ? formatMinutesReadable(qbTimeAnalysis.totalDurationMinutes)
                        : '—'}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-muted mt-0.5">
                      {qbTimeAnalysis.overallAvgMinPerQuestion !== null
                        ? `Genel: ${formatTRNumber(qbTimeAnalysis.overallAvgMinPerQuestion, 2)} dk/soru`
                        : 'Süreli veri bekleniyor'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-canvas border border-subtle p-3.5 min-w-0">
                    <div className="text-xs text-muted">En Hızlı Kitap</div>
                    <div
                      className="mt-1 text-sm font-bold text-primary truncate"
                      title={qbTimeAnalysis.fastestBook?.bookName || ''}
                    >
                      {qbTimeAnalysis.fastestBook?.bookName || '—'}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-muted mt-0.5">
                      {qbTimeAnalysis.fastestBook?.avgMinPerQuestion !== null &&
                      qbTimeAnalysis.fastestBook?.avgMinPerQuestion !== undefined
                        ? `${formatTRNumber(qbTimeAnalysis.fastestBook.avgMinPerQuestion, 2)} dk/soru`
                        : 'Süreli veri bekleniyor'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-canvas border border-subtle p-3.5 min-w-0">
                    <div className="text-xs text-muted">En Çok Zaman Alan</div>
                    <div
                      className="mt-1 text-sm font-bold text-primary truncate"
                      title={qbTimeAnalysis.mostTimeSpentBook?.bookName || ''}
                    >
                      {qbTimeAnalysis.mostTimeSpentBook?.bookName || '—'}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-muted mt-0.5">
                      {qbTimeAnalysis.mostTimeSpentBook
                        ? formatMinutesReadable(qbTimeAnalysis.mostTimeSpentBook.totalDurationMinutes)
                        : 'Süreli veri bekleniyor'}
                    </div>
                  </div>
                </div>

                {/* Desktop Comparison Table */}
                <div className="hidden md:block overflow-x-auto rounded-xl border border-subtle">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-surface-muted/70 text-muted border-b border-subtle">
                        <th className="py-2.5 px-3 font-semibold">Soru Bankası</th>
                        <th className="py-2.5 px-3 font-semibold">İlerleme</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Toplam Süre</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Ort. / Test</th>
                        <th className="py-2.5 px-3 font-semibold text-right">dk / Soru</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Doğruluk &amp; Net</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Tahmini Kalan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] bg-canvas">
                      {sortedQbBooks.map((book) => {
                        const subj = getSubjectIdentity(book.lesson);
                        const isComplete =
                          book.totalTests > 0 && book.bookSolvedTests >= book.totalTests;
                        return (
                          <tr key={book.bookId} className="hover:bg-surface-hover/50">
                            <td className="py-2.5 px-3 min-w-[200px]">
                              <div className="font-semibold text-primary leading-snug">
                                {book.bookName}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span
                                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold border"
                                  style={{
                                    backgroundColor: subj.bg,
                                    color: subj.text,
                                    borderColor: subj.border,
                                  }}
                                >
                                  {book.lesson}
                                </span>
                                <span className="text-[11px] text-muted">
                                  {book.grade}. Sınıf · {book.level}
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                              <div className="text-xs font-semibold text-primary">
                                {book.totalTests > 0
                                  ? `${book.bookSolvedTests}/${book.totalTests} test`
                                  : `${book.solvedTestsInScope} test`}
                                {book.totalTests > 0 && (
                                  <span className="text-muted ml-1">(%{book.progressPct})</span>
                                )}
                              </div>
                              <div className="text-[11px] text-muted mt-0.5">
                                {book.timedTests} süreli / {book.solvedTestsInScope} çözülen
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-primary whitespace-nowrap">
                              {book.totalDurationMinutes > 0
                                ? formatMinutesReadable(book.totalDurationMinutes)
                                : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-secondary whitespace-nowrap">
                              {book.avgMinutesPerTest !== null
                                ? `${formatTRNumber(book.avgMinutesPerTest, 1)} dk`
                                : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-accent whitespace-nowrap">
                              {book.avgMinPerQuestion !== null
                                ? formatTRNumber(book.avgMinPerQuestion, 2)
                                : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {book.accuracyPct !== null ? (
                                <div>
                                  <div className="text-xs font-semibold text-primary">
                                    %{formatTRNumber(book.accuracyPct, 1)}
                                  </div>
                                  {book.totalNet !== null && (
                                    <div className="text-[11px] text-muted">
                                      {formatTRNumber(book.totalNet, 2)} net
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap text-xs">
                              {isComplete ? (
                                <span
                                  className="font-semibold font-sans"
                                  style={{ color: 'var(--success)' }}
                                >
                                  Tamamlandı
                                </span>
                              ) : book.estimatedRemainingMinutes !== null ? (
                                <span className="text-primary font-semibold">
                                  ~{formatMinutesReadable(book.estimatedRemainingMinutes)}
                                </span>
                              ) : (
                                <span className="text-muted font-sans">Süreli veri bekleniyor</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Card Layout (Zero horizontal overflow) */}
                <div className="md:hidden space-y-2.5">
                  {sortedQbBooks.map((book) => {
                    const subj = getSubjectIdentity(book.lesson);
                    const isComplete =
                      book.totalTests > 0 && book.bookSolvedTests >= book.totalTests;
                    return (
                      <div
                        key={`mob-${book.bookId}`}
                        className="rounded-xl border border-subtle bg-canvas p-3.5 space-y-2.5"
                        style={{ borderLeftWidth: '4px', borderLeftColor: subj.accent }}
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border"
                              style={{
                                backgroundColor: subj.bg,
                                color: subj.text,
                                borderColor: subj.border,
                              }}
                            >
                              {book.lesson}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-muted">
                              {book.grade}. Sınıf · {book.level}
                            </span>
                          </div>
                          <div className="text-sm font-bold text-primary break-words">
                            {book.bookName}
                          </div>
                          <div className="text-xs font-mono tabular-nums text-muted">
                            {book.totalTests > 0
                              ? `${book.bookSolvedTests}/${book.totalTests} test (%${book.progressPct})`
                              : `${book.solvedTestsInScope} test`}{' '}
                            · {book.timedTests} süreli
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-subtle text-xs font-mono tabular-nums">
                          <div>
                            <div className="text-[11px] font-sans text-muted">Toplam Süre</div>
                            <div className="font-bold text-primary">
                              {book.totalDurationMinutes > 0
                                ? formatMinutesReadable(book.totalDurationMinutes)
                                : '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] font-sans text-muted">Ort. dk / soru</div>
                            <div className="font-bold text-accent">
                              {book.avgMinPerQuestion !== null
                                ? `${formatTRNumber(book.avgMinPerQuestion, 2)} dk/soru`
                                : '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] font-sans text-muted">Ort. Süre / Test</div>
                            <div className="font-semibold text-secondary">
                              {book.avgMinutesPerTest !== null
                                ? `${formatTRNumber(book.avgMinutesPerTest, 1)} dk`
                                : '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] font-sans text-muted">Doğruluk &amp; Net</div>
                            <div className="font-semibold text-primary">
                              {book.accuracyPct !== null
                                ? `%${formatTRNumber(book.accuracyPct, 1)}${
                                    book.totalNet !== null
                                      ? ` · ${formatTRNumber(book.totalNet, 1)} net`
                                      : ''
                                  }`
                                : '—'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-subtle text-xs">
                          <span className="text-muted">Tahmini Kalan</span>
                          <span className="font-mono tabular-nums font-semibold text-primary">
                            {isComplete
                              ? 'Tamamlandı'
                              : book.estimatedRemainingMinutes !== null
                                ? `~${formatMinutesReadable(book.estimatedRemainingMinutes)}`
                                : 'Süreli veri bekleniyor'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>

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

            {/* Mock Exam Net & Score Trend */}
            <section className="bg-surface border border-subtle rounded-xl p-5 space-y-3 print-section">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-primary">Deneme Net &amp; Puan Trendi</h3>
                <span className="text-xs font-mono text-muted">
                  {summary.mockRows.length} deneme
                  {summary.mockRows.length > 0 &&
                    ` (${summary.stdMockCount} LGS · ${summary.customMockCount} AGİS / Özel)`}
                </span>
              </div>
              {summary.mockRows.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                  {summary.avgMockScore !== null && (
                    <span className="px-2.5 py-1 rounded-md bg-accent-soft text-accent font-semibold">
                      Ort. Puan: {formatTRNumber(summary.avgMockScore, 2)} / 500
                    </span>
                  )}
                  {summary.avgStdNet !== null && (
                    <span className="px-2.5 py-1 rounded-md bg-canvas border border-subtle text-primary font-semibold">
                      Ort. Standart LGS Net: {formatTRNumber(summary.avgStdNet, 2)}
                    </span>
                  )}
                  {summary.avgMockSuccessPct !== null && (
                    <span className="px-2.5 py-1 rounded-md bg-canvas border border-subtle text-primary font-semibold">
                      Ort. Başarı: %{formatTRNumber(summary.avgMockSuccessPct, 1)}
                    </span>
                  )}
                </div>
              )}
              {summary.mockRows.length === 0 ? (
                <p className="text-sm text-muted py-3">
                  Seçili dönem aralığında kayıtlı deneme sınavı bulunmuyor.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {summary.mockRows.map(({ exam, summary: mSum, examScore, deltaNet }) => {
                    const resolvedType = getExamType(exam);
                    const isStd = resolvedType === 'standard_lgs';
                    return (
                    <div
                      key={exam.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-primary truncate">{exam.name}</span>
                          <span
                            className="px-1.5 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap shrink-0"
                            style={
                              isStd
                                ? {
                                    backgroundColor: 'var(--accent-soft)',
                                    color: 'var(--accent-text)',
                                  }
                                : {
                                    backgroundColor: 'var(--info-soft)',
                                    color: 'var(--info)',
                                  }
                            }
                          >
                            {getExamTypeLabel(resolvedType)}
                          </span>
                        </div>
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
                        <div className="flex flex-wrap items-baseline justify-end gap-x-2 gap-y-0.5">
                          <span className="text-base font-bold text-accent">
                            {examScore.totalScore !== null
                              ? `${formatTRNumber(examScore.totalScore, 2)} Puan`
                              : '— Puan'}
                          </span>
                          <span className="text-xs sm:text-sm font-semibold text-primary">
                            · {formatTRNumber(mSum.totalNet, 2)} Net
                            {mSum.successPct !== null
                              ? ` (%${formatTRNumber(mSum.successPct, 1)})`
                              : ''}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {examScore.isScaledPartial && (
                            <span
                              className="text-[11px] font-medium"
                              style={{ color: 'var(--info)' }}
                            >
                              Ölçekli · {examScore.totalQuestions}s
                            </span>
                          )}
                          {deltaNet !== null && (
                            <span
                              className="text-xs font-semibold"
                              style={{
                                color:
                                  deltaNet >= 0 ? 'var(--success)' : 'var(--warning)',
                              }}
                            >
                              {deltaNet >= 0 ? '+' : ''}
                              {formatTRNumber(deltaNet, 2)} net
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    );
                  })}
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
                <div className="text-xs text-muted flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Haftalık planlı mola günü:{' '}
                    <strong className="text-secondary">
                      {data.weeklyRestDayKeys.length > 0
                        ? data.weeklyRestDayKeys.join(', ')
                        : 'Seçilmedi'}
                    </strong>
                  </span>
                  {summary.totalPlannerTasksCount > 0 && summary.plannerCompletionPct !== null && (
                    <span className="font-mono tabular-nums text-secondary">
                      Dönem Plan Görevleri:{' '}
                      <strong className="text-accent">
                        {summary.completedPlannerTasksCount}/{summary.totalPlannerTasksCount} (%
                        {summary.plannerCompletionPct})
                      </strong>
                    </span>
                  )}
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
