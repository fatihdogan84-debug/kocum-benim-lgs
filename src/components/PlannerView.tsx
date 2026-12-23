import React, { useMemo, useState } from 'react';
import {
  CalendarRange,
  CheckCircle2,
  Circle,
  Coffee,
  Plus,
  Trash2,
} from 'lucide-react';
import { AppData, DayOfWeekKey, PlannerTask, Subject } from '../types';
import {
  addDaysISO,
  DAYS_OF_WEEK,
  getCurrentWeekDays,
  getSubjectBadgeStyle,
  getTodayISO,
  SUBJECTS,
  toggleRestDayInAppData,
} from '../utils/calculations';

interface PlannerViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  onOpenPeriodSummary?: () => void;
}

export const PlannerView: React.FC<PlannerViewProps> = ({
  data,
  onUpdateData,
  onOpenPeriodSummary,
}) => {
  const isCoach = data.role === 'coach';
  const [selectedDay, setSelectedDay] = useState<DayOfWeekKey | 'pool'>('Pazartesi');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<Subject>('Matematik');
  const [targetDay, setTargetDay] = useState<DayOfWeekKey | 'pool'>('Pazartesi');
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(30);
  const [targetQuestions, setTargetQuestions] = useState<number>(0);
  const [isWrittenPrep, setIsWrittenPrep] = useState(false);

  const todayISO = getTodayISO();

  // Compute weekly actuals (last 7 days) vs weekly goals
  const weeklyProgress = useMemo(() => {
    const startISO = addDaysISO(todayISO, -6);
    const weekStudies = data.studyLogs.filter((l) => l.date >= startISO);
    const weekReadings = data.readingLogs.filter((r) => r.date >= startISO);

    const totalMinutes = weekStudies.reduce((a, b) => a + b.durationMinutes, 0);
    const totalQuestions = weekStudies.reduce((a, b) => a + b.totalQuestions, 0);
    const totalPages = weekReadings.reduce((a, b) => a + b.pages, 0);

    const bySubject: Record<string, { minutes: number; questions: number }> = {};
    for (const log of weekStudies) {
      if (!bySubject[log.subject]) {
        bySubject[log.subject] = { minutes: 0, questions: 0 };
      }
      bySubject[log.subject].minutes += log.durationMinutes;
      bySubject[log.subject].questions += log.totalQuestions;
    }

    return { totalMinutes, totalQuestions, totalPages, bySubject };
  }, [data.studyLogs, data.readingLogs, todayISO]);

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const newTask: PlannerTask = {
      id: `pt-${Date.now()}`,
      title: title.trim(),
      subject,
      day: targetDay,
      estimatedMinutes: estimatedMinutes > 0 ? estimatedMinutes : undefined,
      targetQuestions: !isWrittenPrep && targetQuestions > 0 ? targetQuestions : undefined,
      completed: false,
      isWrittenExamPrep: isWrittenPrep,
      createdBy: data.role,
    };

    onUpdateData((prev) => ({
      ...prev,
      plannerTasks: [...prev.plannerTasks, newTask],
    }));

    setTitle('');
    setTargetQuestions(0);
    setIsWrittenPrep(false);
  };

  const handleToggleTask = (id: string) => {
    onUpdateData((prev) => ({
      ...prev,
      plannerTasks: prev.plannerTasks.map((t) =>
        t.id === id ? { ...t, completed: !t.completed } : t
      ),
    }));
  };

  const handleMoveTaskDay = (id: string, nextDay: DayOfWeekKey | 'pool') => {
    onUpdateData((prev) => ({
      ...prev,
      plannerTasks: prev.plannerTasks.map((t) =>
        t.id === id ? { ...t, day: nextDay } : t
      ),
    }));
  };

  const handleDeleteTask = (id: string) => {
    onUpdateData((prev) => ({
      ...prev,
      plannerTasks: prev.plannerTasks.filter((t) => t.id !== id),
    }));
  };

  const currentWeekDays = useMemo(() => getCurrentWeekDays(todayISO), [todayISO]);

  const handleToggleRestDay = (day: DayOfWeekKey) => {
    const matched = currentWeekDays.find((w) => w.dayKey === day);
    const dateISO = matched ? matched.dateISO : todayISO;
    onUpdateData((prev) => toggleRestDayInAppData(prev, dateISO, day));
  };

  const poolTasks = data.plannerTasks.filter((t) => t.day === 'pool');
  const activeDayTasks = data.plannerTasks.filter((t) => t.day === selectedDay);
  const completedCount = data.plannerTasks.filter((t) => t.completed).length;

  const pct = (actual: number, goal: number) =>
    goal > 0 ? Math.min(100, Math.round((actual / goal) * 100)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">
            {data.role === 'coach'
              ? 'Ebeveyn / Koç Program Yönetimi'
              : 'Haftalık Görev Dağıtımı & Denge'}
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
            Haftalık Planlayıcı ve Hedefler
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="text-sm font-mono tabular-nums text-secondary">
            Tamamlanan: <span className="font-bold text-primary">{completedCount}</span> /{' '}
            {data.plannerTasks.length} görev
          </div>
          {onOpenPeriodSummary && (
            <button
              type="button"
              onClick={onOpenPeriodSummary}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] text-sm sm:text-base font-medium rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              <CalendarRange className="w-4 h-4 text-accent" />
              Dönem Özeti
            </button>
          )}
        </div>
      </div>

      {/* Weekly Target Progress Bars */}
      <section className="bg-surface border border-subtle rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-lg font-bold text-primary">Haftalık Hedef İlerlemesi</h2>
          <span className="text-sm font-medium text-muted">
            Son 7 gün (kayan pencere)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <div className="flex justify-between gap-2 text-sm mb-1.5">
              <span className="font-medium text-secondary">Toplam Çalışma Süresi</span>
              <span className="font-mono tabular-nums text-primary font-semibold whitespace-nowrap">
                {weeklyProgress.totalMinutes} / {data.settings.weeklyGoals.totalMinutes} dk
              </span>
            </div>
            <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{
                  width: `${pct(
                    weeklyProgress.totalMinutes,
                    data.settings.weeklyGoals.totalMinutes
                  )}%`,
                }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between gap-2 text-sm mb-1.5">
              <span className="font-medium text-secondary">Toplam Soru</span>
              <span className="font-mono tabular-nums text-primary font-semibold whitespace-nowrap">
                {weeklyProgress.totalQuestions} / {data.settings.weeklyGoals.totalQuestions} soru
              </span>
            </div>
            <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{
                  width: `${pct(
                    weeklyProgress.totalQuestions,
                    data.settings.weeklyGoals.totalQuestions
                  )}%`,
                }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between gap-2 text-sm mb-1.5">
              <span className="font-medium text-secondary">Kitap Okuma</span>
              <span className="font-mono tabular-nums text-primary font-semibold whitespace-nowrap">
                {weeklyProgress.totalPages} / {data.settings.weeklyGoals.readingPages} sayfa
              </span>
            </div>
            <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{
                  width: `${pct(
                    weeklyProgress.totalPages,
                    data.settings.weeklyGoals.readingPages
                  )}%`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Per-subject target mini bars */}
        <div className="mt-5 pt-4 border-t border-subtle grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Object.entries(data.settings.weeklyGoals.subjectTargets).map(([subj, target]) => {
            if (!target) return null;
            const actual = weeklyProgress.bySubject[subj] || { minutes: 0, questions: 0 };
            return (
              <div key={subj} className="space-y-1">
                <div className="flex justify-between gap-2 text-sm">
                  <span className="font-medium text-primary truncate">{subj}</span>
                  <span className="font-mono tabular-nums text-muted whitespace-nowrap">
                    {actual.minutes}/{target.minutes} dk
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent/80"
                    style={{ width: `${pct(actual.minutes, target.minutes)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Add Task Form */}
      <form
        onSubmit={handleAddTask}
        className="bg-surface border border-subtle rounded-xl p-5 space-y-3"
      >
        <div className="text-base font-bold text-primary">Yeni Görev Ekle</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Görev açıklaması (Örn: Fen Bilimleri açık uçlu 10 soru çözümü)"
            className="sm:col-span-2 lg:col-span-4 px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
          />
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value as Subject)}
            className="lg:col-span-2 px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
          >
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={targetDay}
            onChange={(e) => setTargetDay(e.target.value as DayOfWeekKey | 'pool')}
            className="lg:col-span-2 px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
          >
            <option value="pool">Görev Havuzu</option>
            {DAYS_OF_WEEK.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={0}
            value={estimatedMinutes}
            onChange={(e) => setEstimatedMinutes(Math.max(0, Number(e.target.value) || 0))}
            placeholder="Süre (dk)"
            title="Tahmini süre (dk)"
            className="lg:col-span-2 px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
          />
          <button
            type="submit"
            className="sm:col-span-2 lg:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Görev Ekle
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1">
          <label className="inline-flex items-center gap-2 text-sm text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={isWrittenPrep}
              onChange={(e) => {
                const checked = e.target.checked;
                setIsWrittenPrep(checked);
                if (checked) setTargetQuestions(0);
              }}
              className="rounded border-subtle accent-[var(--accent)]"
            />
            Yazılı Hazırlık görevi olarak işaretle
          </label>
          {!isWrittenPrep && (
            <div className="flex items-center gap-2 text-sm text-secondary">
              <span>Hedef soru (opsiyonel):</span>
              <input
                type="number"
                min={0}
                value={targetQuestions}
                onChange={(e) => setTargetQuestions(Math.max(0, Number(e.target.value) || 0))}
                className="w-20 px-2.5 py-1 text-sm font-mono tabular-nums rounded-md border border-subtle bg-canvas text-primary"
              />
            </div>
          )}
        </div>
      </form>

      {/* Main Weekly Grid + Task Pool */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Day Selector + Selected Day Board (8 cols) */}
        <section className="lg:col-span-8 bg-surface border border-subtle rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-primary">Haftalık Program Panosu</h2>
            <span className="text-xs sm:text-sm font-medium text-muted">
              Pazartesi–Pazar (Bu Hafta)
            </span>
          </div>

          {/* Interactive Day Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {DAYS_OF_WEEK.map((day) => {
              const count = data.plannerTasks.filter((t) => t.day === day).length;
              const isRest = data.weeklyRestDayKeys.includes(day);
              const isSelected = selectedDay === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => {
                    setSelectedDay(day);
                    setTargetDay(day);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-accent text-accent-fg border-accent'
                      : 'bg-canvas text-secondary border-subtle hover:bg-surface-hover'
                  }`}
                >
                  <span>{day}</span>
                  {isRest ? (
                    <Coffee className="w-4 h-4" />
                  ) : (
                    <span className="font-mono tabular-nums opacity-80">{count}</span>
                  )}
                </button>
              );
            })}
          </div>

          {selectedDay !== 'pool' && (
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-subtle">
              <div>
                <h3 className="text-xl font-bold text-primary">{selectedDay}</h3>
                <p className="text-sm text-muted mt-0.5">
                  {data.weeklyRestDayKeys.includes(selectedDay)
                    ? 'Bu gün isteğe bağlı Dinlenme / Toparlanma Günü olarak işaretli.'
                    : `${activeDayTasks.length} planlı görev`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleToggleRestDay(selectedDay)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  data.weeklyRestDayKeys.includes(selectedDay)
                    ? 'bg-accent-soft text-accent border-accent'
                    : 'border-subtle text-secondary hover:bg-surface-hover'
                }`}
              >
                <Coffee className="w-4 h-4" />
                {data.weeklyRestDayKeys.includes(selectedDay)
                  ? 'Dinlenme Gününü Kaldır'
                  : 'Dinlenme Günü İşaretle'}
              </button>
            </div>
          )}

          {/* Task list for selected day */}
          {activeDayTasks.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-base text-secondary">
                {selectedDay !== 'pool' && data.weeklyRestDayKeys.includes(selectedDay)
                  ? 'Dinlenme ve toparlanma günü. Zihnini dinlendir, dilersen hafif kitap okuma yapabilirsin.'
                  : 'Bu güne atanmış görev henüz yok. Yukarıdan ekle veya Görev Havuzundan aktar.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {activeDayTasks.map((task) => (
                <div
                  key={task.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleTask(task.id)}
                    className="flex items-start gap-3 text-left flex-1 min-w-0"
                  >
                    {task.completed ? (
                      <CheckCircle2
                        className="w-5 h-5 shrink-0 mt-0.5"
                        style={{ color: 'var(--success)' }}
                      />
                    ) : (
                      <Circle className="w-5 h-5 shrink-0 mt-0.5 text-muted" />
                    )}
                    <div className="min-w-0">
                      <div
                        className={`text-base font-medium ${
                          task.completed ? 'line-through text-muted' : 'text-primary'
                        }`}
                      >
                        {task.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted mt-1">
                        {(() => {
                          const badge = getSubjectBadgeStyle(task.subject);
                          return (
                            <span
                              className="px-2 py-0.5 rounded-md font-semibold text-xs border"
                              style={{
                                backgroundColor: badge.bg,
                                color: badge.text,
                                borderColor: badge.border,
                              }}
                            >
                              {task.subject}
                            </span>
                          );
                        })()}
                        {task.estimatedMinutes && (
                          <>
                            <span>·</span>
                            <span className="font-mono tabular-nums">{task.estimatedMinutes} dk</span>
                          </>
                        )}
                        {task.targetQuestions && (
                          <>
                            <span>·</span>
                            <span className="font-mono tabular-nums">{task.targetQuestions} soru</span>
                          </>
                        )}
                        {task.isWrittenExamPrep && (
                          <>
                            <span>·</span>
                            <span
                              className="font-semibold"
                              style={{ color: 'var(--warning)' }}
                            >
                              Yazılı Hazırlık
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <select
                      aria-label="Görev gününü değiştir"
                      value={task.day}
                      onChange={(e) =>
                        handleMoveTaskDay(task.id, e.target.value as DayOfWeekKey | 'pool')
                      }
                      className="px-2.5 py-1.5 text-sm rounded-md border border-subtle bg-canvas text-secondary"
                    >
                      <option value="pool">Havuz</option>
                      {DAYS_OF_WEEK.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    {isCoach && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTask(task.id)}
                        aria-label="Görevi sil"
                        className="p-1.5 rounded-md text-muted hover:text-primary hover:bg-surface-hover"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Weekly Task Pool + Full Week Overview (4 cols) */}
        <aside className="lg:col-span-4 space-y-6">
          <section className="bg-surface border border-subtle rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-subtle">
              <div>
                <h3 className="text-base font-bold text-primary">Haftalık Görev Havuzu</h3>
                <p className="text-sm text-muted mt-0.5">
                  Henüz belirli bir güne atanmamış görevler
                </p>
              </div>
              <span className="text-sm font-mono tabular-nums text-muted">
                {poolTasks.length}
              </span>
            </div>

            {poolTasks.length === 0 ? (
              <p className="py-5 text-sm text-muted text-center">
                Görev havuzunda bekleyen madde yok.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] mt-2">
                {poolTasks.map((task) => (
                  <div key={task.id} className="py-3 space-y-2">
                    <div className="text-base font-medium text-primary">{task.title}</div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(() => {
                          const badge = getSubjectBadgeStyle(task.subject);
                          return (
                            <span
                              className="px-2 py-0.5 rounded-md font-semibold text-xs border"
                              style={{
                                backgroundColor: badge.bg,
                                color: badge.text,
                                borderColor: badge.border,
                              }}
                            >
                              {task.subject}
                            </span>
                          );
                        })()}
                        {task.isWrittenExamPrep && (
                          <span className="text-xs font-semibold" style={{ color: 'var(--warning)' }}>
                            · Yazılı Hazırlık
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label="Güne ata"
                          value="pool"
                          onChange={(e) =>
                            handleMoveTaskDay(task.id, e.target.value as DayOfWeekKey | 'pool')
                          }
                          className="px-2.5 py-1 text-sm rounded-md border border-subtle bg-canvas text-secondary"
                        >
                          <option value="pool">Güne Ata...</option>
                          {DAYS_OF_WEEK.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                        {isCoach && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(task.id)}
                            aria-label="Havuzdan sil"
                            className="p-1 text-muted hover:text-primary"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Compact 7-day load summary */}
          <section className="bg-surface border border-subtle rounded-xl p-5">
            <h3 className="text-base font-bold text-primary mb-3">Haftalık Yoğunluk Özeti</h3>
            <div className="divide-y divide-[var(--border-subtle)]">
              {DAYS_OF_WEEK.map((day) => {
                const dayTasks = data.plannerTasks.filter((t) => t.day === day);
                const mins = dayTasks.reduce((a, b) => a + (b.estimatedMinutes || 0), 0);
                const isRest = data.weeklyRestDayKeys.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className="w-full py-2.5 flex items-center justify-between text-sm hover:text-accent transition-colors"
                  >
                    <span className="font-medium text-primary flex items-center gap-1.5">
                      {day}
                      {isRest && <Coffee className="w-4 h-4 text-accent" />}
                    </span>
                    <span className="font-mono tabular-nums text-muted">
                      {isRest && dayTasks.length === 0
                        ? 'Dinlenme'
                        : `${dayTasks.length} görev · ${mins} dk`}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};
