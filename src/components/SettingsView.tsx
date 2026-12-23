import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  LogOut,
  Palette,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppData, Season, Subject, ThemeId } from '../types';
import {
  DEFAULT_PACE_TARGETS,
  DEFAULT_SEASONS,
  SUBJECTS,
} from '../utils/calculations';
import {
  clearStoredGeminiApiKey,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
  storageService,
} from '../services/storageService';
import { createCleanData, createDemoData } from '../data/demoData';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface SettingsViewProps {
  data: AppData;
  onUpdateData: (updater: (prev: AppData) => AppData) => void;
  onReplaceAllData: (next: AppData) => void;
  onExportJSON: () => void;
  syncMode: 'cloud' | 'local';
  userEmail?: string | null;
  onSignOut: () => void;
  onSwitchToCloudLogin: () => void;
}

const THEMES: Array<{
  id: ThemeId;
  name: string;
  desc: string;
  swatches: [string, string, string];
}> = [
  {
    id: 'minimal-light',
    name: 'Minimal Aydınlık',
    desc: 'Temiz beyaz ve açık gri tonlar, yüksek okunabilirlik',
    swatches: ['#f8fafc', '#ffffff', '#2563eb'],
  },
  {
    id: 'deep-space',
    name: 'Derin Uzay',
    desc: 'Modern koyu lacivert ve slate karanlık mod',
    swatches: ['#0b1120', '#111a2e', '#38bdf8'],
  },
  {
    id: 'forest-focus',
    name: 'Orman & Odak',
    desc: 'Göz yormayan yumuşak yeşil ve krem tonları',
    swatches: ['#f3f6f2', '#fbfcf9', '#1f6f4a'],
  },
  {
    id: 'dynamic-academy',
    name: 'Dinamik Akademi',
    desc: 'Sıcak indigo vurgulu modern akademik arayüz',
    swatches: ['#f7f6fb', '#ffffff', '#4f46e5'],
  },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  data,
  onUpdateData,
  onReplaceAllData,
  onExportJSON,
  syncMode,
  userEmail,
  onSignOut,
  onSwitchToCloudLogin,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Double-step confirmation for Smart Reset & single confirmation for Demo load
  const [confirmDemo, setConfirmDemo] = useState(false);
  const [cleanStep, setCleanStep] = useState<0 | 1 | 2>(0);

  // Local-only Gemini API key management
  const [apiKeyInput, setApiKeyInput] = useState<string>(() => getStoredGeminiApiKey());
  const [savedApiKeyExists, setSavedApiKeyExists] = useState<boolean>(() =>
    Boolean(getStoredGeminiApiKey())
  );
  const [showApiKey, setShowApiKey] = useState(false);

  // PWA install prompt support
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standaloneMatch =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsStandalone(standaloneMatch);
    setIsIOS(/iPad|iPhone|iPod/.test(navigator.userAgent));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  const showMessage = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 5000);
  };

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      clearStoredGeminiApiKey();
      setSavedApiKeyExists(false);
      showMessage('success', 'Gemini API anahtarı bu tarayıcıdan kaldırıldı.');
      return;
    }
    setStoredGeminiApiKey(trimmed);
    setSavedApiKeyExists(true);
    showMessage(
      'success',
      'Gemini API anahtarı yalnızca bu cihazın tarayıcısına (localStorage) kaydedildi.'
    );
  };

  const handleClearApiKey = () => {
    clearStoredGeminiApiKey();
    setApiKeyInput('');
    setSavedApiKeyExists(false);
    showMessage('success', 'Gemini API anahtarı bu tarayıcıdan temizlendi.');
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      showMessage('success', 'KOÇum Benim ana ekrana eklendi.');
    }
  };

  const handleThemeChange = (theme: ThemeId) => {
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme,
      },
    }));
  };

  const handleSeasonChange = (
    id: string,
    field: keyof Pick<Season, 'name' | 'subtitle' | 'startDate' | 'endDate'>,
    value: string
  ) => {
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        seasons: prev.settings.seasons.map((s) =>
          s.id === id ? { ...s, [field]: value } : s
        ),
      },
    }));
  };

  const handleResetSeasons = () => {
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        seasons: DEFAULT_SEASONS,
      },
    }));
    showMessage('success', '5 sezonluk varsayılan yol haritası geri yüklendi.');
  };

  const handlePaceTargetChange = (subject: Subject, val: string) => {
    const parsed = parseFloat(val);
    if (Number.isNaN(parsed) || parsed <= 0) return;
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        paceTargets: {
          ...prev.settings.paceTargets,
          [subject]: Math.round(parsed * 10) / 10,
        },
      },
    }));
  };

  const handleResetPaceTargets = () => {
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        paceTargets: { ...DEFAULT_PACE_TARGETS },
      },
    }));
    showMessage('success', 'Ders bazlı hedef hız bantları varsayılana döndürüldü.');
  };

  const handleWeeklyGoalChange = (
    field: 'totalMinutes' | 'totalQuestions' | 'readingPages',
    val: string
  ) => {
    const num = Math.max(1, Number(val) || 0);
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        weeklyGoals: {
          ...prev.settings.weeklyGoals,
          [field]: num,
        },
      },
    }));
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const imported = storageService.importJSON(text);
        onReplaceAllData(imported);
        showMessage('success', 'JSON yedek dosyası başarıyla yüklendi.');
      } catch (err) {
        showMessage(
          'error',
          err instanceof Error ? err.message : 'Dosya okunurken hata oluştu.'
        );
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  const executeDemoLoad = () => {
    const demo = createDemoData();
    // Keep user's chosen theme when loading demo
    demo.settings.theme = data.settings.theme;
    onReplaceAllData(demo);
    setConfirmDemo(false);
    showMessage('success', '1 haftalık 7. sınıf örnek demo verisi yüklendi.');
  };

  const executeSmartReset = () => {
    const clean = createCleanData(data.settings, data.arsenalCards);
    onReplaceAllData(clean);
    setCleanStep(0);
    showMessage(
      'success',
      'Tüm deneme/örnek kayıtlar temizlendi. Ayarların, yerel API anahtarın ve LGS Cephaneliği kartları ("Yeni" durumunda) korundu.'
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted">
          Kişiselleştirme, Gemini YZ Bağlantısı, Bulut Senkronizasyonu ve Veri Yönetimi
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary mt-1">
          Ayarlar ve Tema Seçimi
        </h1>
      </div>

      {feedback && (
        <div
          className="px-4 py-3 rounded-xl border text-base font-medium flex items-center gap-2"
          style={
            feedback.type === 'success'
              ? {
                  backgroundColor: 'var(--success-soft)',
                  color: 'var(--success)',
                  borderColor: 'var(--border-subtle)',
                }
              : {
                  backgroundColor: 'var(--warning-soft)',
                  color: 'var(--warning)',
                  borderColor: 'var(--border-subtle)',
                }
          }
        >
          {feedback.type === 'success' ? (
            <Check className="w-5 h-5 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 0. Gemini AI API Key (Browser-Only Local Storage) */}
      <section className="bg-surface border border-subtle rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-accent" />
            <h2 className="text-lg font-bold text-primary">
              Gemini YZ API Anahtarı (Bu Cihaza Özel)
            </h2>
          </div>
          <span
            className="text-sm font-medium"
            style={{
              color: savedApiKeyExists ? 'var(--success)' : 'var(--text-muted)',
            }}
          >
            {savedApiKeyExists ? 'Bu tarayıcıda kayıtlı' : 'Henüz anahtar eklenmedi'}
          </span>
        </div>

        <p className="text-sm text-secondary leading-relaxed">
          Gemini YZ Koç, Hızlı Metin Ayrıştırma, Yazılı Stratejisti ve LGS Cephaneliği kart üretimi doğrudan tarayıcından çalışır. Anahtarın{' '}
          <strong className="text-primary font-semibold">
            yalnızca bu cihazın tarayıcısında (localStorage)
          </strong>{' '}
          saklanır; buluta (Firestore) veya JSON yedeklerine asla gönderilmez.
        </p>

        <form onSubmit={handleSaveApiKey} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <input
              type={showApiKey ? 'text' : 'password'}
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="AIza... ile başlayan Gemini API anahtarını yapıştır"
              autoComplete="off"
              className="w-full pl-3.5 pr-10 py-2.5 text-base font-mono rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted focus:outline-none focus:border-accent"
            />
            <button
              type="button"
              onClick={() => setShowApiKey((v) => !v)}
              aria-label={showApiKey ? 'Anahtarı gizle' : 'Anahtarı göster'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-primary"
            >
              {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              className="px-4 py-2.5 text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors whitespace-nowrap"
            >
              Anahtarı Kaydet
            </button>
            {savedApiKeyExists && (
              <button
                type="button"
                onClick={handleClearApiKey}
                className="px-3.5 py-2.5 text-base font-medium rounded-lg border border-subtle bg-canvas text-secondary hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                Sil
              </button>
            )}
          </div>
        </form>
      </section>

      {/* 1. Theme Selector (4 Themes) */}
      <section className="bg-surface border border-subtle rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Palette className="w-5 h-5 text-accent" />
          <h2 className="text-lg font-bold text-primary">Görünüm Teması</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {THEMES.map((t) => {
            const active = data.settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleThemeChange(t.id)}
                className={`p-4 rounded-xl border text-left transition-colors ${
                  active
                    ? 'border-accent bg-accent-soft'
                    : 'border-subtle bg-canvas hover:bg-surface-hover'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-1.5">
                    {t.swatches.map((hex, i) => (
                      <span
                        key={i}
                        className="w-5 h-5 rounded-md border border-black/10"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  {active && <Check className="w-4 h-4 text-accent" />}
                </div>
                <div className="text-base font-bold text-primary">{t.name}</div>
                <div className="text-sm text-muted mt-1 leading-snug">{t.desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Weekly Goals & Pace Target Bands */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-surface border border-subtle rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-primary">Haftalık Genel Hedefler</h2>
          <div className="space-y-3.5">
            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Haftalık Çalışma Süresi Hedefi (dk)
              </label>
              <input
                type="number"
                min={30}
                value={data.settings.weeklyGoals.totalMinutes}
                onChange={(e) => handleWeeklyGoalChange('totalMinutes', e.target.value)}
                className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Haftalık Soru Hedefi
              </label>
              <input
                type="number"
                min={10}
                value={data.settings.weeklyGoals.totalQuestions}
                onChange={(e) => handleWeeklyGoalChange('totalQuestions', e.target.value)}
                className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Haftalık Kitap Okuma Hedefi (sayfa)
              </label>
              <input
                type="number"
                min={10}
                value={data.settings.weeklyGoals.readingPages}
                onChange={(e) => handleWeeklyGoalChange('readingPages', e.target.value)}
                className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 bg-surface border border-subtle rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-primary">
                Ders Bazlı Hedef Hız Bantları (dk / soru)
              </h2>
              <p className="text-sm text-muted mt-0.5">
                Çalışma kayıtlarındaki hız rozetleri bu hedef değerlere göre hesaplanır.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetPaceTargets}
              className="text-sm text-accent hover:underline whitespace-nowrap shrink-0"
            >
              Varsayılana Dön
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {SUBJECTS.map((subj) => (
              <div
                key={subj}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-canvas border border-subtle"
              >
                <span className="text-sm sm:text-base font-medium text-primary truncate">
                  {subj}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="number"
                    step="0.1"
                    min="0.3"
                    max="5.0"
                    value={data.settings.paceTargets[subj] ?? 1.0}
                    onChange={(e) => handlePaceTargetChange(subj, e.target.value)}
                    className="w-16 px-2 py-1 text-right text-base font-mono tabular-nums rounded-md border border-subtle bg-surface text-primary"
                  />
                  <span className="text-sm text-muted">dk</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 3. Editable 5-Season Roadmap */}
      <section className="bg-surface border border-subtle rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-primary">5 Sezonluk Yol Haritası</h2>
            <p className="text-sm text-muted mt-0.5">
              Etap isimlerini, alt başlıklarını ve tarih aralıklarını ihtiyacınıza göre düzenleyin.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetSeasons}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
          >
            <RotateCcw className="w-4 h-4" />
            Varsayılan Tarihlere Dön
          </button>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {data.settings.seasons.map((season) => (
            <div
              key={season.id}
              className="py-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
            >
              <input
                type="text"
                value={season.name}
                onChange={(e) => handleSeasonChange(season.id, 'name', e.target.value)}
                aria-label="Sezon adı"
                className="md:col-span-4 px-3 py-2 text-base font-medium rounded-lg border border-subtle bg-canvas text-primary"
              />
              <input
                type="text"
                value={season.subtitle}
                onChange={(e) => handleSeasonChange(season.id, 'subtitle', e.target.value)}
                aria-label="Sezon alt başlığı"
                className="md:col-span-4 px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-secondary"
              />
              <input
                type="date"
                value={season.startDate}
                onChange={(e) => handleSeasonChange(season.id, 'startDate', e.target.value)}
                aria-label="Başlangıç tarihi"
                className="md:col-span-2 px-2.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
              />
              <input
                type="date"
                value={season.endDate}
                onChange={(e) => handleSeasonChange(season.id, 'endDate', e.target.value)}
                aria-label="Bitiş tarihi"
                className="md:col-span-2 px-2.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
          ))}
        </div>
      </section>

      {/* 4. Cloud Account, PWA & Data Management */}
      <section className="bg-surface border border-subtle rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-accent" />
            <h2 className="text-lg font-bold text-primary">
              Veri Yönetimi, Bulut Hesabı ve Yedekleme
            </h2>
          </div>

          {/* Active Cloud / Local Account Bar */}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {syncMode === 'cloud' ? (
              <>
                <span className="inline-flex items-center gap-1.5 text-secondary">
                  <Cloud className="w-4 h-4 text-accent" />
                  <span className="font-mono text-xs sm:text-sm truncate max-w-[210px]">{userEmail}</span>
                </span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Çıkış Yap</span>
                </button>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <Laptop className="w-4 h-4" />
                  <span>Yerel Önizleme Modu</span>
                </span>
                <button
                  type="button"
                  onClick={onSwitchToCloudLogin}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-accent bg-accent-soft text-accent font-medium hover:opacity-90"
                >
                  <Cloud className="w-4 h-4" />
                  <span>Google ile Buluta Bağlan</span>
                </button>
              </>
            )}
          </div>
        </div>

        <p className="text-sm text-secondary leading-relaxed">
          {syncMode === 'cloud'
            ? 'Verilerin Firebase Firestore ortak çalışma alanında (kocumBenim/ortakAlan) öğrenci ve ebeveyn/koç cihazları arasında gerçek zamanlı senkronize edilir. İstediğin zaman JSON yedeği alabilir veya kayıtları temizleyip sıfırdan başlayabilirsin.'
            : 'Şu an çevrimdışı yerel moddasın; verilerin bu tarayıcıda (localStorage) saklanır. JSON yedeği alabilir veya Google hesabınla bulut senkronizasyonuna geçebilirsin.'}
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExportJSON}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm sm:text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors"
          >
            <Download className="w-4 h-4" />
            Verileri JSON Olarak Dışa Aktar
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm sm:text-base font-medium rounded-lg border border-subtle bg-canvas text-primary hover:bg-surface-hover transition-colors"
          >
            <Upload className="w-4 h-4" />
            JSON Yükle
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportJSON}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => {
              setCleanStep(0);
              setConfirmDemo(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm sm:text-base font-medium rounded-lg border border-subtle bg-canvas text-secondary hover:bg-surface-hover transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Örnek Demo Verisi Yükle
          </button>

          <button
            type="button"
            onClick={() => {
              setConfirmDemo(false);
              setCleanStep(1);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm sm:text-base font-medium rounded-lg border border-subtle bg-canvas text-secondary hover:bg-surface-hover transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            Gerçek Kullanıma Başla (Verileri Temizle)
          </button>
        </div>

        {/* Inline confirmation for Demo Load */}
        {confirmDemo && (
          <div className="p-4 rounded-xl bg-canvas border border-accent flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm sm:text-base text-primary">
              Mevcut kayıtların yerine 1 haftalık 7. sınıf örnek demo verisi yüklenecek. Devam etmek istiyor musun?
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDemo(false)}
                className="px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={executeDemoLoad}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
              >
                Örnek Veriyi Yükle
              </button>
            </div>
          </div>
        )}

        {/* 2-Step Double Confirmation for Smart Reset */}
        {cleanStep === 1 && (
          <div className="p-4 rounded-xl bg-canvas border border-accent space-y-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-accent shrink-0 mt-0.5" />
              <div className="space-y-1.5 text-sm text-secondary leading-relaxed">
                <div className="text-base font-bold text-primary">
                  1. Adım / 2 — Akıllı Sıfırlama Özeti
                </div>
                <p>
                  <strong className="text-primary">Temizlenecekler:</strong> Tüm çalışma ve okuma kayıtları, deneme sonuçları, okul yazılıları, haftalık plan görevleri, dinlenme günleri, koç notları, YZ sohbet geçmişi ve günlük enerji/seri geçmişi.
                </p>
                <p>
                  <strong className="text-primary">Korunacaklar:</strong> Seçili tema, 5 sezonluk yol haritası, hedef hız bantları, haftalık hedefler, hedef okul vizyon kartı, yerel Gemini API anahtarın ve tüm LGS Cephaneliği kartları (kartların yalnızca öğrenme durumları &ldquo;Yeni&rdquo; olarak sıfırlanır).
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCleanStep(0)}
                className="px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => setCleanStep(2)}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
              >
                Devam Et (Son Onay)
              </button>
            </div>
          </div>
        )}

        {cleanStep === 2 && (
          <div
            className="p-4 rounded-xl border space-y-3"
            style={{
              backgroundColor: 'var(--warning-soft)',
              borderColor: 'var(--warning)',
            }}
          >
            <div className="text-sm sm:text-base text-primary font-semibold">
              2. Adım / 2 — Son Onay: Mevcut tüm kayıtlar kalıcı olarak silinecek ve sayfa yenilendiğinde örnek veriler bir daha otomatik yüklenmeyecek. Onaylıyor musun?
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCleanStep(0)}
                className="px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle bg-surface text-secondary hover:bg-surface-hover"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={executeSmartReset}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
              >
                Evet, Kalıcı Olarak Temizle
              </button>
            </div>
          </div>
        )}

        {/* Basic PWA Install Helper */}
        {!isStandalone && (installPrompt || isIOS) && (
          <div className="pt-4 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Smartphone className="w-5 h-5 text-accent shrink-0 mt-0.5" />
              <div className="text-sm text-secondary leading-relaxed">
                <div className="font-semibold text-primary">
                  Ana Ekrana Ekle (Uygulama Gibi Kullan)
                </div>
                {installPrompt ? (
                  <span>
                    KOÇum Benim&apos;i telefon veya bilgisayar ana ekranına ekleyerek tam ekran uygulama deneyimiyle açabilirsin.
                  </span>
                ) : (
                  <span>
                    Safari alt çubuğundaki <strong>Paylaş</strong> simgesine dokunup{' '}
                    <strong>Ana Ekrana Ekle</strong> seçeneğini seçerek uygulama gibi kullanabilirsin.
                  </span>
                )}
              </div>
            </div>
            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-accent bg-accent-soft text-accent hover:opacity-90 whitespace-nowrap shrink-0"
              >
                Uygulamayı Yükle
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
