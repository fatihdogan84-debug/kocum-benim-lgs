import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  BookmarkPlus,
  CalendarCheck2,
  Check,
  Copy,
  FileText,
  KeyRound,
  Lock,
  MessageCircle,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  AiDraftWeeklyPlan,
  AiExamPlanResponse,
  AppData,
  ChatMessage,
  CoachObservation,
  NavTab,
  PlannerTask,
  QuestionBankBook,
  WrittenExamStep,
} from '../types';
import {
  computeTieredExamPriority,
  formatTurkishDate,
  getDayOfWeekKey,
  getTodayISO,
} from '../utils/calculations';
import { getSubjectIdentity } from '../utils/subjectStyles';
import { isStandalonePWA } from '../utils/pinSecurity';
import { aiService } from '../services/aiService';
import {
  applyBookMetaOverrides,
  loadCachedCatalog,
  loadHybridCatalog,
  QB_CATALOG_UPDATED_EVENT,
} from '../services/questionBankService';
import { loadLocalAiCoachState, saveLocalAiCoachState } from '../services/storageService';
import { SimpleMarkdown } from './SimpleMarkdown';
import { QuestionBankAIPlannerPanel } from './QuestionBankAIPlannerModal';

interface AiCoachViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  onNavigate: (tab: NavTab) => void;
  isCloudMode?: boolean;
  onRequestCoachUnlock?: () => void;
}

type CoachPanelTab = 'report' | 'weekly-plan' | 'exam-strategist' | 'chat' | 'qb-planner';

function cleanMarkdownSnippet(raw: string, maxLen = 520): string {
  const cleaned = raw
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

export const AiCoachView: React.FC<AiCoachViewProps> = ({
  data,
  onUpdateData,
  onNavigate,
  isCloudMode = false,
  onRequestCoachUnlock,
}) => {
  const isCoach = data.role === 'coach';
  const hasApiKey = aiService.hasApiKey();
  const standalonePwa = isStandalonePWA();
  const [activeTab, setActiveTab] = useState<CoachPanelTab>('report');

  // Hybrid Question Bank catalog loaded on demand when 5th tool tab is opened
  const [rawQbBooks, setRawQbBooks] = useState<QuestionBankBook[]>(() => loadCachedCatalog());
  const [qbCatalogLoaded, setQbCatalogLoaded] = useState(false);
  const [qbCatalogLoading, setQbCatalogLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== 'qb-planner' || qbCatalogLoaded) return;
    let cancelled = false;
    setQbCatalogLoading(true);
    loadHybridCatalog(isCloudMode)
      .then((res) => {
        if (!cancelled) {
          setRawQbBooks(res.books);
          setQbCatalogLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setQbCatalogLoaded(true);
      })
      .finally(() => {
        if (!cancelled) setQbCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, qbCatalogLoaded, isCloudMode]);

  useEffect(() => {
    const handleCatalogUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ books?: QuestionBankBook[] }>).detail;
      if (Array.isArray(detail?.books)) {
        setRawQbBooks(detail.books);
        setQbCatalogLoaded(true);
      }
    };
    window.addEventListener(QB_CATALOG_UPDATED_EVENT, handleCatalogUpdate);
    return () => window.removeEventListener(QB_CATALOG_UPDATED_EVENT, handleCatalogUpdate);
  }, []);

  const qbBooks = useMemo(
    () => rawQbBooks.map((b) => applyBookMetaOverrides(b, data.bookMetaOverrides)),
    [rawQbBooks, data.bookMetaOverrides]
  );

  // Local browser-only AI Coach state (never synced to Firestore)
  const [initialLocal] = useState(() => {
    const stored = loadLocalAiCoachState();
    const migratedChat =
      stored.chatHistory.length > 0
        ? stored.chatHistory
        : data.coachChatHistory.length > 0
        ? data.coachChatHistory
        : [];
    if (stored.chatHistory.length === 0 && migratedChat.length > 0) {
      saveLocalAiCoachState({
        ...stored,
        chatHistory: migratedChat,
      });
    }
    return {
      lastReport: stored.lastReport,
      lastReportGeneratedAt: stored.lastReportGeneratedAt ?? null,
      chatHistory: migratedChat,
    };
  });

  // Panel 1: Weekly Report (stored locally)
  const [reportText, setReportText] = useState<string | null>(initialLocal.lastReport);
  const [reportDate, setReportDate] = useState<string | null>(
    initialLocal.lastReportGeneratedAt
  );
  const [reportLoading, setReportLoading] = useState(false);

  // Panel 2: Weekly Draft Plan
  const [customPlanNote, setCustomPlanNote] = useState('');
  const [draftPlan, setDraftPlan] = useState<AiDraftWeeklyPlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);

  // Panel 3: Written Exam Strategist
  const upcomingExams = useMemo(
    () =>
      data.writtenExams.filter(
        (e) => e.actualGrade === null || e.actualGrade === undefined
      ),
    [data.writtenExams]
  );
  const [selectedExamIds, setSelectedExamIds] = useState<string[]>(() =>
    upcomingExams.map((e) => e.id)
  );
  const [examPlanResult, setExamPlanResult] = useState<AiExamPlanResponse | null>(null);
  const [examPlanLoading, setExamPlanLoading] = useState(false);

  // Panel 4: Coach Chat (stored strictly in localStorage)
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>(initialLocal.chatHistory);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  // Copy & Observation feedback states
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savedObsKey, setSavedObsKey] = useState<string | null>(null);

  // Shared error / success feedback
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const notifySuccess = (msg: string) => {
    setSuccessMsg(msg);
    window.setTimeout(() => setSuccessMsg(null), 4000);
  };

  const handleCopyText = async (key: string, text: string) => {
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
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2500);
    } catch {
      setErrorMsg('Metin panoya kopyalanamadı.');
    }
  };

  const handleAddToCoachObservations = (key: string, rawText: string, prefix: string) => {
    const snippet = cleanMarkdownSnippet(rawText, 520);
    if (!snippet) return;
    const obs: CoachObservation = {
      id: `obs-ai-${Date.now()}`,
      date: getTodayISO(),
      category: 'Hız & Strateji',
      note: `${prefix}: ${snippet}`,
    };
    onUpdateData((prev) => ({
      ...prev,
      coachObservations: [obs, ...prev.coachObservations],
    }));
    setSavedObsKey(key);
    notifySuccess('YZ önerisi Ana Paneldeki Koç Gözlem Notlarına eklendi.');
    window.setTimeout(() => setSavedObsKey((cur) => (cur === key ? null : cur)), 3000);
  };

  const handleGenerateReport = async () => {
    setErrorMsg(null);
    setReportLoading(true);
    try {
      const report = await aiService.generateWeeklyReport(data, data.role);
      const today = getTodayISO();
      setReportText(report);
      setReportDate(today);
      saveLocalAiCoachState({
        lastReport: report,
        lastReportGeneratedAt: today,
        chatHistory,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Rapor oluşturulurken hata oluştu.');
    } finally {
      setReportLoading(false);
    }
  };

  const handleGenerateWeeklyPlan = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setPlanLoading(true);
    try {
      const plan = await aiService.generateWeeklyPlan(data, customPlanNote.trim() || undefined);
      setDraftPlan(plan);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Program taslağı oluşturulamadı.');
    } finally {
      setPlanLoading(false);
    }
  };

  const handleImportWeeklyPlan = () => {
    if (!draftPlan) return;
    const now = Date.now();
    const newTasks: PlannerTask[] = draftPlan.tasks.map((t, idx) => ({
      id: `pt-ai-week-${now}-${idx}`,
      title: t.title,
      subject: t.subject,
      day: t.day,
      estimatedMinutes: t.estimatedMinutes,
      targetQuestions: t.isWrittenExamPrep ? undefined : t.targetQuestions,
      completed: false,
      isWrittenExamPrep: Boolean(t.isWrittenExamPrep),
      createdBy: data.role,
    }));

    onUpdateData((prev) => ({
      ...prev,
      plannerTasks: [...prev.plannerTasks, ...newTasks],
    }));
    notifySuccess(`${newTasks.length} görev Haftalık Planlayıcıya aktarıldı.`);
  };

  const handleGenerateExamStrategy = async () => {
    const targets = upcomingExams.filter((e) => selectedExamIds.includes(e.id));
    if (!targets.length) {
      setErrorMsg('Lütfen strateji oluşturulacak en az bir yaklaşan yazılı seçin.');
      return;
    }
    setErrorMsg(null);
    setExamPlanLoading(true);
    try {
      const res = await aiService.generateExamPlan(targets, data.mockExams);
      setExamPlanResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Yazılı stratejisi oluşturulamadı.');
    } finally {
      setExamPlanLoading(false);
    }
  };

  const handleImportExamStrategy = () => {
    if (!examPlanResult) return;
    const now = Date.now();
    const tasksToAdd: PlannerTask[] = [];

    onUpdateData((prev) => {
      const updatedExams = prev.writtenExams.map((exam) => {
        const matched = examPlanResult.examPlans.find((p) => p.examId === exam.id);
        if (!matched) return exam;

        const steps: WrittenExamStep[] = matched.steps.map((st, idx) => {
          const stepId = `wes-ai-strat-${now}-${exam.id}-${idx}`;
          tasksToAdd.push({
            id: `pt-ai-strat-${now}-${exam.id}-${idx}`,
            title: `${exam.subject} (${st.focusType}): ${st.title}`,
            subject: exam.subject,
            day: getDayOfWeekKey(st.date),
            estimatedMinutes: st.estimatedMinutes,
            completed: false,
            isWrittenExamPrep: true,
            linkedExamId: exam.id,
            linkedStepId: stepId,
            createdBy: prev.role,
          });
          return {
            id: stepId,
            date: st.date,
            title: `[${st.focusType}] ${st.title}`,
            completed: false,
          };
        });

        return {
          ...exam,
          steps: [...exam.steps, ...steps].sort((a, b) => a.date.localeCompare(b.date)),
        };
      });

      return {
        ...prev,
        writtenExams: updatedExams,
        plannerTasks: [...prev.plannerTasks, ...tasksToAdd],
      };
    });

    notifySuccess('Yazılı hazırlık planı hem yazılı kartlarına hem Haftalık Planlayıcıya aktarıldı.');
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || chatLoading) return;

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `cm-u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };

    const previousHistory = chatHistory;
    const withUser = [...previousHistory, userMsg];
    setChatHistory(withUser);
    saveLocalAiCoachState({
      lastReport: reportText,
      lastReportGeneratedAt: reportDate,
      chatHistory: withUser,
    });
    setChatInput('');
    setChatLoading(true);

    try {
      const reply = await aiService.sendCoachChat(
        trimmed,
        previousHistory,
        data,
        data.role
      );
      const modelMsg: ChatMessage = {
        id: `cm-m-${Date.now()}`,
        role: 'model',
        text: reply,
        timestamp: new Date().toISOString(),
      };
      const withReply = [...withUser, modelMsg];
      setChatHistory(withReply);
      saveLocalAiCoachState({
        lastReport: reportText,
        lastReportGeneratedAt: reportDate,
        chatHistory: withReply,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Koç yanıtı alınamadı.');
    } finally {
      setChatLoading(false);
    }
  };

  const handleClearChat = () => {
    setChatHistory([]);
    saveLocalAiCoachState({
      lastReport: reportText,
      lastReportGeneratedAt: reportDate,
      chatHistory: [],
    });
    if (data.coachChatHistory.length > 0) {
      onUpdateData((prev) => ({ ...prev, coachChatHistory: [] }));
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <p className="text-sm text-muted">
            Anonim Metrik Tabanlı Rehberlik · Hız, Hata Kök Nedeni ve Yazılı Stratejisi
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
            Gemini YZ Koç
          </h1>
        </div>
        <div className="inline-flex items-center gap-2 text-sm text-muted min-w-0">
          <ShieldCheck className="w-4 h-4 text-accent shrink-0" />
          <span>Kişisel kimlik bilgisi gönderilmez; rapor ve sohbet geçmişi yalnızca bu cihazda saklanır.</span>
        </div>
      </div>

      {/* Calm Missing API Key Guidance */}
      {!hasApiKey && (
        <div className="bg-surface border border-subtle rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-accent shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm text-secondary leading-relaxed">
              <div className="text-base font-semibold text-primary">
                Gemini YZ Koç için API anahtarı henüz tanımlanmadı
              </div>
              <p>
                Yapay zeka destekli analiz, program taslağı ve koç sohbetini kullanmak için Ayarlar ekranının en altındaki{' '}
                <strong className="text-primary">Gelişmiş / Yerel Yapay Zeka Bağlantısı</strong> bölümünden Gemini API anahtarını ekleyebilirsin.
              </p>
              {standalonePwa && (
                <p className="text-xs text-muted">
                  Not: Ana ekrandan açılan uygulama (PWA) modu normal tarayıcıdan ayrı yerel depolama kullanır; tarayıcıda girdiğin anahtarı burada bir kez daha tanımlaman gerekir.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="px-4 py-2.5 min-h-[44px] text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap shrink-0"
          >
            Ayarlar&apos;a Git
          </button>
        </div>
      )}

      {/* 5-Task Navigation Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
        {(
          [
            {
              id: 'report',
              title: 'Haftalık Strateji & Hız Raporu',
              desc: 'Son 7–14 günün hız ve hata analizi',
              icon: FileText,
              coachOnly: false,
            },
            {
              id: 'weekly-plan',
              title: 'Gelecek Hafta Program Taslağı',
              desc: 'Sınav haftasına ve dinlenme gününe duyarlı',
              icon: CalendarCheck2,
              coachOnly: false,
            },
            {
              id: 'exam-strategist',
              title: 'Yazılı Hazırlık Stratejisti',
              desc: 'MEB açık uçlu formatına uygun gün gün plan',
              icon: Sparkles,
              coachOnly: false,
            },
            {
              id: 'chat',
              title: 'Koçla Danış',
              desc: 'İstatistik ve takvimi bilen soru-cevap',
              icon: MessageCircle,
              coachOnly: false,
            },
            {
              id: 'qb-planner',
              title: 'Haftalık Test Dağıtım Önerici',
              desc: 'Soru bankalarından 7 güne akıllı test taslağı',
              icon: BookMarked,
              coachOnly: true,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setErrorMsg(null);
              }}
              className={`p-4 min-h-[44px] rounded-xl border text-left transition-colors ${
                active
                  ? 'bg-accent-soft border-accent text-primary'
                  : 'bg-surface border-subtle text-secondary hover:bg-surface-hover'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <Icon
                  className={`w-4 h-4 ${active ? 'text-accent' : 'text-muted'}`}
                />
                {tab.coachOnly && !isCoach && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-muted text-[10px] font-medium text-muted">
                    <Lock className="w-2.5 h-2.5" />
                    <span>Koç</span>
                  </span>
                )}
              </div>
              <div className="text-base font-bold text-primary leading-snug">{tab.title}</div>
              <div className="text-sm text-muted mt-1">{tab.desc}</div>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div
          className="px-4 py-3 rounded-xl border text-base flex items-start gap-2.5"
          style={{
            backgroundColor: 'var(--warning-soft)',
            color: 'var(--warning)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          className="px-4 py-3 rounded-xl border text-base font-medium flex items-center gap-2"
          style={{
            backgroundColor: 'var(--success-soft)',
            color: 'var(--success)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Check className="w-5 h-5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* PANEL 1: Weekly Strategy & Pace Report */}
      {activeTab === 'report' && (
        <section className="bg-surface border border-subtle rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-primary">
                Haftalık Strateji ve Hız Raporu
              </h2>
              <p className="text-sm text-secondary mt-1">
                Son 14 günün çalışma kayıtları, soru başına hız, hata kök nedenleri, yaklaşan yazılılar ve günlük enerji skorları üzerinden{' '}
                {data.role === 'coach' ? 'ebeveyn/koç' : 'öğrenci'} perspektifiyle değerlendirme üretir.
              </p>
            </div>
            <button
              type="button"
              disabled={reportLoading}
              onClick={handleGenerateReport}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4" />
              {reportLoading ? 'Analiz Ediliyor...' : 'Strateji Raporu Üret'}
            </button>
          </div>

          {reportText ? (
            <div className="pt-5 border-t border-subtle space-y-4">
              {reportDate && (
                <div className="text-xs font-mono text-muted">
                  Son yerel rapor: {formatTurkishDate(reportDate)} (bu cihazda saklanır)
                </div>
              )}
              <div className="text-primary">
                <SimpleMarkdown content={reportText} />
              </div>
              <div className="pt-3 border-t border-subtle flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyText('weekly-report', reportText)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
                >
                  {copiedKey === 'weekly-report' ? (
                    <Check className="w-4 h-4 text-accent" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {copiedKey === 'weekly-report' ? 'Kopyalandı' : 'Kopyala'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleAddToCoachObservations(
                      'weekly-report',
                      reportText,
                      'YZ Strateji Raporu'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-accent/40 bg-accent-soft text-accent hover:opacity-90 transition-opacity"
                >
                  {savedObsKey === 'weekly-report' ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <BookmarkPlus className="w-4 h-4" />
                  )}
                  {savedObsKey === 'weekly-report'
                    ? 'Notlara Eklendi'
                    : 'Koç Gözlem Notlarına Ekle'}
                </button>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center border-t border-subtle text-base text-muted">
              Mevcut verilerine göre kişiselleştirilmiş hız, hata ve enerji değerlendirmesi almak için yukarıdaki butona tıkla.
            </div>
          )}
        </section>
      )}

      {/* PANEL 2: Exam-Week Aware Weekly Draft Plan */}
      {activeTab === 'weekly-plan' && (
        <section className="bg-surface border border-subtle rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-primary">
              Gelecek Hafta Program Taslağı (Sınav Haftası Duyarlı)
            </h2>
            <p className="text-sm text-secondary mt-1">
              Eksik konuları, hız darboğazlarını, seçtiğin dinlenme gününü ({data.weeklyRestDayKeys.join(', ') || 'Belirtilmedi'}) ve yaklaşan {upcomingExams.length} okul yazılısını dikkate alarak dengeli bir haftalık taslak üretir.
            </p>
          </div>

          <form onSubmit={handleGenerateWeeklyPlan} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={customPlanNote}
              onChange={(e) => setCustomPlanNote(e.target.value)}
              placeholder="İsteğe bağlı ek not (Örn: Çarşamba basketbol antrenmanım var, o gün hafif olsun)"
              className="flex-1 min-w-0 px-3.5 py-2.5 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
            />
            <button
              type="submit"
              disabled={planLoading}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4" />
              {planLoading ? 'Taslak Hazırlanıyor...' : 'Taslak Oluştur'}
            </button>
          </form>

          {draftPlan && (
            <div className="pt-4 border-t border-subtle space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="min-w-0 flex-1 text-secondary">
                  <SimpleMarkdown content={draftPlan.rationale} />
                </div>
                <button
                  type="button"
                  onClick={handleImportWeeklyPlan}
                  className="px-4 py-2.5 min-h-[44px] text-sm sm:text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg whitespace-nowrap shrink-0"
                >
                  Haftalık Planlayıcıya Aktar
                </button>
              </div>

              <div className="divide-y divide-[var(--border-subtle)] border-t border-subtle">
                {draftPlan.tasks.map((task, idx) => (
                  <div
                    key={idx}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-base font-medium text-primary">
                        <SimpleMarkdown content={task.title} inline />
                      </div>
                      <div className="text-sm text-muted mt-0.5">
                        {task.day} · {task.subject}
                        {task.isWrittenExamPrep ? ' · Yazılı Hazırlık' : ''}
                      </div>
                    </div>
                    <div className="text-sm font-mono tabular-nums text-secondary shrink-0">
                      {task.estimatedMinutes} dk
                      {!task.isWrittenExamPrep && task.targetQuestions
                        ? ` · ${task.targetQuestions} soru`
                        : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* PANEL 3: Written Exam Study Strategist */}
      {activeTab === 'exam-strategist' && (
        <section className="bg-surface border border-subtle rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-primary">
              Yazılı Hazırlık Stratejisti (MEB Açık Uçlu Formatı)
            </h2>
            <p className="text-sm text-secondary mt-1">
              Yaklaşan yazılıları seç; kalan günleri konu özeti, MEB örnek senaryo çözümü ve yanlış tekrarlarına bölen gün gün strateji üretelim.
            </p>
          </div>

          {upcomingExams.length === 0 ? (
            <p className="py-6 text-base text-muted text-center border-t border-subtle">
              Takvimde yaklaşan okul yazılısı bulunmuyor. Önce Okul Yazılıları modülünden yazılı ekleyin.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[...upcomingExams]
                  .map((exam) => ({
                    exam,
                    tiered: computeTieredExamPriority(exam, data.mockExams),
                  }))
                  .sort((a, b) => a.tiered.rank - b.tiered.rank || a.tiered.daysLeft - b.tiered.daysLeft)
                  .map(({ exam, tiered }) => {
                    const checked = selectedExamIds.includes(exam.id);
                    const subj = getSubjectIdentity(exam.subject);
                    const SubjIcon = subj.icon;
                    return (
                      <label
                        key={exam.id}
                        className={`p-3.5 rounded-xl border cursor-pointer flex items-start gap-3 transition-colors ${
                          checked
                            ? 'bg-accent-soft border-accent'
                            : 'bg-canvas border-subtle hover:bg-surface-hover'
                        }`}
                        style={{ borderLeftWidth: '4px', borderLeftColor: subj.accent }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedExamIds((prev) =>
                              prev.includes(exam.id)
                                ? prev.filter((id) => id !== exam.id)
                                : [...prev, exam.id]
                            )
                          }
                          className="mt-1 rounded accent-[var(--accent)]"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border"
                              style={{
                                backgroundColor: subj.bg,
                                color: subj.text,
                                borderColor: subj.border,
                              }}
                            >
                              <SubjIcon className="w-3 h-3 shrink-0" />
                              <span>{exam.subject}</span>
                            </span>
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold border shrink-0"
                              style={{
                                backgroundColor: tiered.badgeStyle.bg,
                                color: tiered.badgeStyle.text,
                                borderColor: tiered.badgeStyle.border,
                              }}
                            >
                              {tiered.level}
                            </span>
                          </div>
                          <div className="text-base font-semibold text-primary leading-snug">
                            {exam.examName}
                          </div>
                          <div className="text-xs sm:text-sm text-muted font-mono tabular-nums">
                            {formatTurkishDate(exam.date)} · {tiered.reason}
                          </div>
                        </div>
                      </label>
                    );
                  })}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={examPlanLoading || selectedExamIds.length === 0}
                  onClick={handleGenerateExamStrategy}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  {examPlanLoading ? 'Strateji Üretiliyor...' : 'Gün Gün Yazılı Planı Üret'}
                </button>
              </div>
            </>
          )}

          {examPlanResult && (
            <div className="pt-4 border-t border-subtle space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="min-w-0 flex-1 text-secondary">
                  <SimpleMarkdown content={examPlanResult.strategySummary} />
                </div>
                <button
                  type="button"
                  onClick={handleImportExamStrategy}
                  className="px-4 py-2.5 min-h-[44px] text-sm sm:text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg whitespace-nowrap shrink-0"
                >
                  Yazılılara ve Haftalık Plana Aktar
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {examPlanResult.examPlans.map((ep) => (
                  <div
                    key={ep.examId}
                    className="p-4 rounded-lg bg-canvas border border-subtle space-y-2.5"
                  >
                    <div className="text-base font-bold text-primary">
                      <SimpleMarkdown content={ep.examLabel} inline />
                    </div>
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {ep.steps.map((st, idx) => (
                        <div key={idx} className="py-2.5 text-sm">
                          <div className="font-mono tabular-nums text-muted">
                            {formatTurkishDate(st.date)} · {st.focusType} · {st.estimatedMinutes} dk
                          </div>
                          <div className="text-primary font-medium mt-0.5">
                            <SimpleMarkdown content={st.title} inline />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* PANEL 4: Context-Aware Coach Q&A Chat */}
      {activeTab === 'chat' && (
        <section className="bg-surface border border-subtle rounded-xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-subtle">
            <div>
              <h2 className="text-lg font-bold text-primary">Koçla Danış</h2>
              <p className="text-sm text-muted mt-0.5">
                Mevcut hız, hata kök nedenleri ve yazılı takvimine göre sohbet · Geçmiş yalnızca bu tarayıcıda tutulur
              </p>
            </div>
            {chatHistory.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-sm text-muted hover:text-primary rounded-lg hover:bg-surface-hover shrink-0"
              >
                <Trash2 className="w-4 h-4" />
                Sohbeti Temizle
              </button>
            )}
          </div>

          <div className="min-h-[300px] max-h-[480px] overflow-y-auto space-y-3.5 pr-1">
            {chatHistory.length === 0 ? (
              <div className="py-8 text-center space-y-3.5">
                <p className="text-base text-secondary">
                  Çalışma tempon, matematik hızın veya yaklaşan yazılıların hakkında soru sorabilirsin.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {[
                    'Matematikte işlem hatalarını azaltmak için ne yapmalıyım?',
                    'Yazılı haftasında paragraf ve kitap okuma rutinini nasıl korumalıyım?',
                    'Hızımı artırırken doğruluğu kaybetmemek için önerin nedir?',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setChatInput(prompt)}
                      className="px-3.5 py-2.5 min-h-[44px] text-sm rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover transition-colors text-left"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              chatHistory.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[88%] rounded-xl px-4 py-3.5 ${
                      msg.role === 'user'
                        ? 'bg-accent text-accent-fg'
                        : 'bg-canvas border border-subtle text-primary'
                    }`}
                  >
                    <SimpleMarkdown
                      content={msg.text}
                      tone={msg.role === 'user' ? 'inverted' : 'default'}
                    />
                  </div>
                  {msg.role === 'model' && (
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 pl-1">
                      <button
                        type="button"
                        onClick={() => handleCopyText(msg.id, msg.text)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-subtle bg-surface text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
                      >
                        {copiedKey === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-accent" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedKey === msg.id ? 'Kopyalandı' : 'Kopyala'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleAddToCoachObservations(msg.id, msg.text, 'YZ Koç Önerisi')
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-accent/40 bg-accent-soft text-accent hover:opacity-90 transition-opacity"
                      >
                        {savedObsKey === msg.id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        )}
                        {savedObsKey === msg.id
                          ? 'Notlara Eklendi'
                          : 'Koç Gözlem Notlarına Ekle'}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
            {chatLoading && (
              <div className="text-sm text-muted px-2">Koç yanıt hazırlıyor...</div>
            )}
          </div>

          <form onSubmit={handleSendChat} className="flex gap-2 pt-2 border-t border-subtle">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Koça bir soru sor..."
              className="flex-1 min-w-0 px-3.5 py-2.5 text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              Gönder
            </button>
          </form>
        </section>
      )}

      {/* PANEL 5: Question Bank AI Weekly Test Distribution Planner (Coach PIN Protected) */}
      {activeTab === 'qb-planner' && (
        <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6">
          <QuestionBankAIPlannerPanel
            data={data}
            books={qbBooks}
            catalogLoading={qbCatalogLoading}
            onUpdateData={onUpdateData}
            onNavigate={onNavigate}
            onRequestCoachUnlock={onRequestCoachUnlock}
          />
        </section>
      )}
    </div>
  );
};
