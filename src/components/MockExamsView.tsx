import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus, Trash2 } from 'lucide-react';
import {
  AppData,
  ErrorRootCause,
  MockBranch,
  MockBranchResult,
  MockExam,
  Subject,
} from '../types';
import {
  calculateBranchNet,
  calculateMockSummary,
  ERROR_ROOT_CAUSES,
  formatTRNumber,
  formatTurkishDate,
  formatTurkishShortDate,
  getStudyLogLessons,
  getTodayISO,
  MOCK_BRANCHES,
} from '../utils/calculations';

interface MockExamsViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
}

const DEFAULT_BRANCH_QUESTION_CAPS: Record<MockBranch, number> = {
  Türkçe: 20,
  Matematik: 20,
  'Fen Bilimleri': 20,
  'İnkılap / Sosyal': 10,
  'Din Kültürü': 10,
  İngilizce: 10,
};

function createInitialBranchRows(): MockBranchResult[] {
  return MOCK_BRANCHES.map((branch) => ({
    branch,
    correct: 0,
    wrong: 0,
    blank: 0,
    durationMinutes: undefined,
  }));
}

export const MockExamsView: React.FC<MockExamsViewProps> = ({ data, onUpdateData }) => {
  const isCoach = data.role === 'coach';
  const [showAddForm, setShowAddForm] = useState(false);
  const [chartBranchFilter, setChartBranchFilter] = useState<'Toplam' | MockBranch>('Toplam');

  // Form states
  const [name, setName] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [totalDuration, setTotalDuration] = useState<number>(135);
  const [branches, setBranches] = useState<MockBranchResult[]>(createInitialBranchRows);
  const [errorCauseCounts, setErrorCauseCounts] = useState<
    Partial<Record<ErrorRootCause, number>>
  >({});
  const [notes, setNotes] = useState('');

  const sortedMocks = useMemo(
    () => [...data.mockExams].sort((a, b) => a.date.localeCompare(b.date)),
    [data.mockExams]
  );

  // 1. Net Progression Line Chart Data
  const netProgressionData = useMemo(() => {
    return sortedMocks.map((exam) => {
      const summary = calculateMockSummary(exam);
      const row: Record<string, string | number> = {
        label: formatTurkishShortDate(exam.date),
        examName: exam.name,
        Toplam: summary.totalNet,
      };
      for (const b of exam.branches) {
        row[b.branch] = calculateBranchNet(b);
      }
      return row;
    });
  }, [sortedMocks]);

  // 2. Pace vs Accuracy by Subject (combining Study Logs & timed Mock Branches)
  const paceAccuracyData = useMemo(() => {
    const acc: Record<
      string,
      { minutes: number; questions: number; correct: number; targetPace: number }
    > = {};

    const ensure = (subj: string) => {
      if (!acc[subj]) {
        const mappedTarget =
          data.settings.paceTargets[subj as Subject] ??
          (subj === 'İnkılap / Sosyal'
            ? data.settings.paceTargets['Sosyal Bilgiler / İnkılap']
            : 1.2);
        acc[subj] = { minutes: 0, questions: 0, correct: 0, targetPace: mappedTarget };
      }
    };

    for (const log of data.studyLogs) {
      if (log.totalQuestions <= 0 || log.durationMinutes <= 0) continue;
      ensure(log.subject);
      acc[log.subject].minutes += log.durationMinutes;
      acc[log.subject].questions += log.totalQuestions;
      acc[log.subject].correct += log.correct;
    }

    for (const exam of data.mockExams) {
      for (const b of exam.branches) {
        const qCount = b.correct + b.wrong + b.blank;
        if (qCount <= 0 || !b.durationMinutes || b.durationMinutes <= 0) continue;
        const key = b.branch === 'İnkılap / Sosyal' ? 'Sosyal Bilgiler / İnkılap' : b.branch;
        ensure(key);
        acc[key].minutes += b.durationMinutes;
        acc[key].questions += qCount;
        acc[key].correct += b.correct;
      }
    }

    return Object.entries(acc)
      .filter(([, v]) => v.questions > 0)
      .map(([subj, v]) => ({
        subject: subj.replace('Sosyal Bilgiler / İnkılap', 'Sosyal/İnk.'),
        avgPace: Math.round((v.minutes / v.questions) * 100) / 100,
        targetPace: v.targetPace,
        accuracyPct: Math.round((v.correct / v.questions) * 100),
      }));
  }, [data.studyLogs, data.mockExams, data.settings.paceTargets]);

  // 3. Error Root Cause Distribution (Study Logs + Mock Exams)
  const errorCauseData = useMemo(() => {
    const counts: Record<ErrorRootCause, number> = {
      'Bilgi Eksiği': 0,
      'Okuma / Paragraf Hatası': 0,
      'İşlem / Dikkat Hatası': 0,
      'Yeni Nesil Yorum': 0,
      'Süre Yetmedi': 0,
    };

    for (const log of data.studyLogs) {
      for (const c of log.errorCauses) {
        counts[c] = (counts[c] || 0) + Math.max(1, log.wrong);
      }
    }
    for (const exam of data.mockExams) {
      for (const [cause, cnt] of Object.entries(exam.errorCauseCounts || {})) {
        if (cnt && cnt > 0 && cause in counts) {
          counts[cause as ErrorRootCause] += cnt;
        }
      }
    }

    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [data.studyLogs, data.mockExams]);

  const top3Causes = errorCauseData.filter((c) => c.count > 0).slice(0, 3);

  // 4. Lessons Learned Frequency (from multi-select Study Logs)
  const lessonsLearnedStats = useMemo(() => {
    const map: Record<string, { count: number; subjects: Set<string> }> = {};
    for (const log of data.studyLogs) {
      for (const lesson of getStudyLogLessons(log)) {
        if (!map[lesson]) {
          map[lesson] = { count: 0, subjects: new Set() };
        }
        map[lesson].count += 1;
        map[lesson].subjects.add(log.subject);
      }
    }
    const items = Object.entries(map)
      .map(([lesson, info]) => ({
        lesson,
        count: info.count,
        subjects: Array.from(info.subjects),
      }))
      .sort((a, b) => b.count - a.count);

    const maxCount = items.length ? items[0].count : 1;
    return { items, maxCount, totalTags: items.reduce((s, i) => s + i.count, 0) };
  }, [data.studyLogs]);

  const updateBranchField = (
    idx: number,
    field: 'correct' | 'wrong' | 'blank' | 'durationMinutes',
    value: string
  ) => {
    setBranches((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'durationMinutes') {
          return {
            ...row,
            durationMinutes: value === '' ? undefined : Math.max(0, Number(value) || 0),
          };
        }
        return { ...row, [field]: Math.max(0, Number(value) || 0) };
      })
    );
  };

  const handleSaveMock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const newMock: MockExam = {
      id: `me-${Date.now()}`,
      name: name.trim(),
      date,
      totalDurationMinutes: Math.max(1, Number(totalDuration) || 120),
      branches,
      errorCauseCounts,
      notes: notes.trim() || undefined,
    };

    onUpdateData((prev) => ({
      ...prev,
      mockExams: [...prev.mockExams, newMock],
    }));

    setName('');
    setBranches(createInitialBranchRows());
    setErrorCauseCounts({});
    setNotes('');
    setShowAddForm(false);
  };

  const handleDeleteMock = (id: string) => {
    onUpdateData((prev) => ({
      ...prev,
      mockExams: prev.mockExams.filter((m) => m.id !== id),
    }));
  };

  const barColors = ['#2563eb', '#0ea5e9', '#6366f1', '#14b8a6', '#d97706'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">
            3 Yanlış 1 Doğruyu Götürür · Net, Hız ve Kök Neden Odaklı (LGS Puan Tahmini Yapılmaz)
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
            Deneme Sınavı ve Analiz
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Yeni Deneme Ekle
        </button>
      </div>

      {/* Add Mock Exam Form */}
      {showAddForm && (
        <form
          onSubmit={handleSaveMock}
          className="bg-surface border border-subtle rounded-xl p-6 space-y-5"
        >
          <div className="text-lg font-bold text-primary">Yeni Deneme Sınavı Kaydı</div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Deneme Adı
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Örn: 7. Sınıf Ocak Genel Deneme #3"
                className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">Tarih</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1.5">
                Toplam Süre (dk)
              </label>
              <input
                type="number"
                min={1}
                value={totalDuration}
                onChange={(e) => setTotalDuration(Math.max(1, Number(e.target.value) || 0))}
                className="w-full px-3.5 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
          </div>

          {/* 6-Branch Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-base">
              <thead>
                <tr className="border-b border-subtle text-sm text-muted">
                  <th className="py-2 pr-3 font-medium">Branş</th>
                  <th className="py-2 px-2 font-medium text-right">Doğru</th>
                  <th className="py-2 px-2 font-medium text-right">Yanlış</th>
                  <th className="py-2 px-2 font-medium text-right">Boş</th>
                  <th className="py-2 px-2 font-medium text-right">Süre (dk, ops.)</th>
                  <th className="py-2 pl-2 font-medium text-right">Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {branches.map((b, idx) => (
                  <tr key={b.branch}>
                    <td className="py-2 pr-3 font-medium text-primary whitespace-nowrap">
                      {b.branch}{' '}
                      <span className="text-sm text-muted font-mono">
                        ({DEFAULT_BRANCH_QUESTION_CAPS[b.branch]}s)
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right">
                      <input
                        type="number"
                        min={0}
                        value={b.correct}
                        onChange={(e) => updateBranchField(idx, 'correct', e.target.value)}
                        className="w-20 px-2 py-1 text-right text-base font-mono tabular-nums rounded-md border border-subtle bg-canvas text-primary"
                      />
                    </td>
                    <td className="py-2 px-2 text-right">
                      <input
                        type="number"
                        min={0}
                        value={b.wrong}
                        onChange={(e) => updateBranchField(idx, 'wrong', e.target.value)}
                        className="w-20 px-2 py-1 text-right text-base font-mono tabular-nums rounded-md border border-subtle bg-canvas text-primary"
                      />
                    </td>
                    <td className="py-2 px-2 text-right">
                      <input
                        type="number"
                        min={0}
                        value={b.blank}
                        onChange={(e) => updateBranchField(idx, 'blank', e.target.value)}
                        className="w-20 px-2 py-1 text-right text-base font-mono tabular-nums rounded-md border border-subtle bg-canvas text-primary"
                      />
                    </td>
                    <td className="py-2 px-2 text-right">
                      <input
                        type="number"
                        min={0}
                        placeholder="—"
                        value={b.durationMinutes ?? ''}
                        onChange={(e) => updateBranchField(idx, 'durationMinutes', e.target.value)}
                        className="w-24 px-2 py-1 text-right text-base font-mono tabular-nums rounded-md border border-subtle bg-canvas text-primary"
                      />
                    </td>
                    <td className="py-2 pl-2 text-right font-mono tabular-nums font-semibold text-accent">
                      {formatTRNumber(calculateBranchNet(b), 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Error Root Cause Counts */}
          <div className="pt-4 border-t border-subtle space-y-3">
            <div className="text-sm font-semibold text-primary">
              Deneme Yanlışları Hata Kök Nedeni Dağılımı (Soru Adedi)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {ERROR_ROOT_CAUSES.map((cause) => (
                <div key={cause}>
                  <label className="block text-sm text-muted mb-1 truncate" title={cause}>
                    {cause}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={errorCauseCounts[cause] ?? 0}
                    onChange={(e) =>
                      setErrorCauseCounts((prev) => ({
                        ...prev,
                        [cause]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
                  />
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-secondary mb-1.5">
              Deneme Değerlendirme Notu
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Örn: Matematik zaman yönetimi geçen denemeye göre belirgin iyileşti."
              className="w-full px-3.5 py-2 text-base rounded-lg border border-subtle bg-canvas text-primary"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
            >
              Denemeyi Kaydet
            </button>
          </div>
        </form>
      )}

      {/* Interactive Recharts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chart 1: Mock Net Progression */}
        <section className="lg:col-span-7 bg-surface border border-subtle rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-primary">Deneme Net Gelişimi</h2>
              <p className="text-sm text-muted mt-0.5">
                Toplam veya branş bazlı net eğilimini takip edin
              </p>
            </div>
            <select
              aria-label="Branş filtresi"
              value={chartBranchFilter}
              onChange={(e) =>
                setChartBranchFilter(e.target.value as 'Toplam' | MockBranch)
              }
              className="px-3 py-1.5 text-sm font-medium rounded-lg border border-subtle bg-canvas text-primary self-start sm:self-auto"
            >
              <option value="Toplam">Toplam Net</option>
              {MOCK_BRANCHES.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          {netProgressionData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-base text-muted">
              Grafik için en az bir deneme kaydı ekleyin.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={netProgressionData} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="label" stroke="var(--chart-axis)" fontSize={13} />
                  <YAxis stroke="var(--chart-axis)" fontSize={13} />
                  <Tooltip
                    formatter={(val) =>
                      typeof val === 'number' ? formatTRNumber(val, 2) : String(val ?? '')
                    }
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      borderRadius: '0.5rem',
                      fontSize: '13px',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey={chartBranchFilter}
                    name={`${chartBranchFilter} Net`}
                    stroke="var(--accent)"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: 'var(--accent)' }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Chart 3: Error Root Cause Distribution */}
        <section className="lg:col-span-5 bg-surface border border-subtle rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-primary">Hata Kök Nedeni Dağılımı</h2>
            <p className="text-sm text-muted mt-0.5">
              Çalışma ve denemelerden biriken toplam hata kaynakları
            </p>
          </div>

          {top3Causes.length > 0 && (
            <div className="p-3.5 rounded-lg bg-canvas border border-subtle">
              <div className="text-sm font-semibold text-secondary mb-1.5">
                En Çok Net Kaybettiren İlk 3 Neden
              </div>
              <div className="space-y-1">
                {top3Causes.map((item, idx) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <span className="text-primary">
                      <span className="font-mono text-accent mr-1.5">0{idx + 1}.</span>
                      {item.name}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-secondary shrink-0">
                      {item.count} yanlış
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={errorCauseData}
                layout="vertical"
                margin={{ top: 0, right: 16, left: 8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                <XAxis type="number" stroke="var(--chart-axis)" fontSize={12} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={148}
                  stroke="var(--chart-axis)"
                  fontSize={12}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    borderRadius: '0.5rem',
                    fontSize: '13px',
                    color: 'var(--text-primary)',
                  }}
                />
                <Bar dataKey="count" name="Yanlış Sayısı" radius={[0, 4, 4, 0]}>
                  {errorCauseData.map((entry, idx) => (
                    <Cell key={entry.name} fill={barColors[idx % barColors.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Chart 2: Pace vs Accuracy Analysis */}
        <section className="lg:col-span-12 bg-surface border border-subtle rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-primary">
              Hız (dk/soru) vs. Doğruluk (%) Analizi
            </h2>
            <p className="text-sm text-muted mt-0.5">
              Ders bazlı ortalama soru çözme hızı, hedef hız bandı ve doğruluk yüzdesi kıyaslaması
            </p>
          </div>

          {paceAccuracyData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-base text-muted">
              Hız analizi için süreli çalışma veya deneme kaydı ekleyin.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={paceAccuracyData}
                  margin={{ top: 10, right: 20, left: -4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="subject" stroke="var(--chart-axis)" fontSize={13} />
                  <YAxis
                    yAxisId="left"
                    stroke="var(--chart-axis)"
                    fontSize={13}
                    unit=" dk"
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    stroke="var(--chart-axis)"
                    fontSize={13}
                    unit="%"
                  />
                  <Tooltip
                    formatter={(val, name) => {
                      if (typeof val !== 'number') return [String(val ?? ''), String(name ?? '')];
                      const label = String(name ?? '');
                      if (label.includes('%')) return [`%${formatTRNumber(val, 0)}`, label];
                      return [`${formatTRNumber(val, 2)} dk/soru`, label];
                    }}
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      borderRadius: '0.5rem',
                      fontSize: '13px',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '13px' }} />
                  <Bar
                    yAxisId="left"
                    dataKey="avgPace"
                    name="Ortalama Hız (dk/soru)"
                    fill="var(--accent)"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="targetPace"
                    name="Hedef Hız (dk/soru)"
                    fill="#94a3b8"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="accuracyPct"
                    name="Doğruluk (%)"
                    stroke="#15803d"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Chart 4: Lessons Learned Frequency & Habit Focus */}
        <section className="lg:col-span-12 bg-surface border border-subtle rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-primary">
                Yanlıştan Çıkarılan Dersler Analizi
              </h2>
              <p className="text-sm text-muted mt-0.5">
                Çalışma kayıtlarında en sık tekrarlanan çözüm alışkanlıkları ve dikkat noktaları
              </p>
            </div>
            <span className="text-sm font-mono tabular-nums text-muted">
              {lessonsLearnedStats.totalTags} toplam ders işaretlemesi
            </span>
          </div>

          {lessonsLearnedStats.items.length === 0 ? (
            <div className="py-8 text-center text-base text-muted">
              Çalışma kayıtlarında yanlıştan çıkarılan ders maddeleri işaretledikçe tekrar eden odak alışkanlıkların burada özetlenir.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 pt-1">
              {lessonsLearnedStats.items.slice(0, 8).map((item, idx) => {
                const widthPct = Math.max(
                  10,
                  Math.round((item.count / lessonsLearnedStats.maxCount) * 100)
                );
                return (
                  <div key={item.lesson} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3 text-base">
                      <span className="text-primary font-medium truncate">
                        <span className="font-mono text-sm text-accent mr-2">
                          0{idx + 1}.
                        </span>
                        {item.lesson}
                      </span>
                      <span className="font-mono tabular-nums text-sm font-semibold text-secondary shrink-0">
                        {item.count} kez
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <div className="text-sm text-muted">
                      {item.subjects.join(' · ')}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Mock Exam History Table */}
      <section className="bg-surface border border-subtle rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-primary">Kayıtlı Deneme Sınavları</h2>
          <span className="text-sm font-mono tabular-nums text-muted">
            {sortedMocks.length} deneme
          </span>
        </div>

        {sortedMocks.length === 0 ? (
          <p className="py-6 text-base text-muted text-center">
            Henüz deneme sınavı kaydı eklenmemiş.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {[...sortedMocks].reverse().map((exam) => {
              const summary = calculateMockSummary(exam);
              return (
                <div key={exam.id} className="py-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-base font-bold text-primary">{exam.name}</div>
                      <div className="text-sm text-muted font-mono tabular-nums mt-0.5">
                        {formatTurkishDate(exam.date)} · {exam.totalDurationMinutes} dk · Ort. Hız:{' '}
                        {formatTRNumber(summary.avgPaceMinPerQ, 2)} dk/soru
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xl font-bold text-accent">
                          {formatTRNumber(summary.totalNet, 2)} Net
                        </div>
                        <div className="text-sm text-muted">
                          {summary.totalCorrect}D / {summary.totalWrong}Y / {summary.totalBlank}B
                        </div>
                      </div>
                      {isCoach && (
                        <button
                          type="button"
                          onClick={() => handleDeleteMock(exam.id)}
                          aria-label="Denemeyi sil"
                          className="p-1.5 rounded-md text-muted hover:text-primary hover:bg-surface-hover"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Branch breakdown compact row */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    {exam.branches.map((b) => (
                      <div
                        key={b.branch}
                        className="px-3 py-2.5 rounded-lg bg-canvas border border-subtle"
                      >
                        <div className="text-sm text-muted truncate">{b.branch}</div>
                        <div className="text-base font-bold font-mono tabular-nums text-primary mt-0.5">
                          {formatTRNumber(calculateBranchNet(b), 2)} net
                        </div>
                        <div className="text-xs font-mono tabular-nums text-muted">
                          {b.correct}D {b.wrong}Y {b.blank}B
                          {b.durationMinutes ? ` · ${b.durationMinutes}dk` : ''}
                        </div>
                      </div>
                    ))}
                  </div>

                  {exam.notes && (
                    <p className="text-sm text-secondary">{exam.notes}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
