import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  HelpCircle,
  RefreshCw,
  Save,
  Send,
  Shield,
} from 'lucide-react';
import { NotificationEventSettings, NotificationSettings, NtfyEventKey } from '../types';
import {
  ALL_OFF_NOTIFICATION_EVENTS,
  countEnabledNotificationEvents,
  generateSecureNtfyTopic,
  normalizeNotificationSettings,
  RECOMMENDED_NOTIFICATION_EVENTS,
  sendTestNotification,
  validateNtfyTopic,
  validateRelayUrl,
} from '../utils/ntfyService';

interface NtfySettingsCardProps {
  settings?: NotificationSettings;
  onSaveSettings: (next: NotificationSettings) => void;
}

interface EventMeta {
  key: NtfyEventKey;
  title: string;
  description: string;
  defaultLabel: string;
}

const EVENT_ROWS: EventMeta[] = [
  {
    key: 'plannedTaskCompleted',
    title: 'Planlı Görev / Soru Bankası Tamamlandı',
    description:
      'Planlı görev veya soru bankası testi bittiğinde ders, D/Y/Net ve süre özeti gönderir.',
    defaultLabel: 'Varsayılan: Açık',
  },
  {
    key: 'allDailyTasksCompleted',
    title: 'Günün Tüm Görevleri Tamamlandı',
    description:
      'Bugünün son görevi de bittiğinde aynı bildirime özet eklenir veya tek başına bildirilir.',
    defaultLabel: 'Varsayılan: Açık',
  },
  {
    key: 'mockExamSaved',
    title: 'Deneme Sınavı Kaydedildi (LGS & AGİS)',
    description:
      'Yeni bir Standart LGS veya AGİS / Özel deneme eklendiğinde net ve başarı oranı gider.',
    defaultLabel: 'Varsayılan: Açık',
  },
  {
    key: 'bookCompleted',
    title: 'Kitap Tamamlandı (Arşiv)',
    description:
      'Okunan Kitaplar arşivine yeni bir kitap eklendiğinde sayfa ve toplam kitap bilgisi gider.',
    defaultLabel: 'Varsayılan: Açık',
  },
  {
    key: 'freeStudySaved',
    title: 'Serbest Çalışma Kaydedildi',
    description:
      'Çalışma & Okuma ekranından eklenen yeni serbest soru veya konu tekrarı kayıtlarını bildirir.',
    defaultLabel: 'Varsayılan: Açık',
  },
  {
    key: 'readingSessionSaved',
    title: 'Tekil Kitap Okuma Oturumu',
    description:
      'Her tekil kitap okuma oturumu kaydedildiğinde sayfa ve süre bilgisi gönderir.',
    defaultLabel: 'Varsayılan: Kapalı',
  },
  {
    key: 'miniQuizCompleted',
    title: 'LGS Cephaneliği Mini Quiz',
    description: '5 Soruluk Mini Quiz bittiğinde doğru sayısını bildirir.',
    defaultLabel: 'Varsayılan: Kapalı',
  },
  {
    key: 'taskStarted',
    title: 'Görev / Sınav Başlatıldığında (Sayaç)',
    description:
      'Öğrenci bir görev veya deneme için ilk kez sayacı başlattığında haber verir.',
    defaultLabel: 'Varsayılan: Kapalı',
  },
];

export const NtfySettingsCard: React.FC<NtfySettingsCardProps> = ({
  settings,
  onSaveSettings,
}) => {
  const persisted = useMemo(() => normalizeNotificationSettings(settings), [settings]);

  const [enabled, setEnabled] = useState<boolean>(persisted.enabled);
  const [topic, setTopic] = useState<string>(persisted.ntfyTopic);
  const [relayUrl, setRelayUrl] = useState<string>(persisted.relayUrl || '');
  const [onlyInStudentMode, setOnlyInStudentMode] = useState<boolean>(
    persisted.onlyInStudentMode
  );
  const [events, setEvents] = useState<NotificationEventSettings>(persisted.events);

  const [copied, setCopied] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  // Sync draft when remote Firestore notificationSettings updates
  useEffect(() => {
    setEnabled(persisted.enabled);
    setTopic(persisted.ntfyTopic);
    setRelayUrl(persisted.relayUrl || '');
    setOnlyInStudentMode(persisted.onlyInStudentMode);
    setEvents(persisted.events);
  }, [persisted]);

  const draftSettings: NotificationSettings = useMemo(
    () => ({
      enabled,
      ntfyTopic: topic.trim(),
      relayUrl: relayUrl.trim(),
      onlyInStudentMode,
      events,
    }),
    [enabled, topic, relayUrl, onlyInStudentMode, events]
  );

  const enabledEventCount = useMemo(
    () => countEnabledNotificationEvents(draftSettings),
    [draftSettings]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (enabled !== persisted.enabled) return true;
    if (topic.trim() !== persisted.ntfyTopic) return true;
    if (relayUrl.trim() !== (persisted.relayUrl || '')) return true;
    if (onlyInStudentMode !== persisted.onlyInStudentMode) return true;
    for (const row of EVENT_ROWS) {
      if (events[row.key] !== persisted.events[row.key]) return true;
    }
    return false;
  }, [enabled, topic, relayUrl, onlyInStudentMode, events, persisted]);

  const handleGenerateTopic = () => {
    const generated = generateSecureNtfyTopic();
    setTopic(generated);
    setValidationError(null);
    setTestResult(null);
  };

  const handleCopyTopic = async () => {
    const trimmed = topic.trim();
    if (!trimmed) {
      setValidationError('Kopyalamak için önce bir kanal adı girin veya üretin.');
      return;
    }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(trimmed);
      } else {
        const el = document.createElement('textarea');
        el.value = trimmed;
        el.setAttribute('readonly', '');
        el.style.position = 'absolute';
        el.style.left = '-9999px';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      setValidationError(null);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setValidationError('Panoya kopyalanamadı; kanal adını seçip manuel kopyalayabilirsiniz.');
    }
  };

  const handleToggleEvent = (key: NtfyEventKey) => {
    setEvents((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
    setSaveNotice(null);
  };

  const handleSave = () => {
    setValidationError(null);
    setSaveNotice(null);

    const trimmedTopic = topic.trim();
    const trimmedRelayUrl = relayUrl.trim();

    if (enabled || trimmedTopic.length > 0) {
      const check = validateNtfyTopic(trimmedTopic);
      if (!check.valid) {
        setValidationError(check.error || 'Geçersiz ntfy kanal adı.');
        return;
      }
    }

    if (enabled || trimmedRelayUrl.length > 0) {
      const relayCheck = validateRelayUrl(trimmedRelayUrl);
      if (!relayCheck.valid) {
        setValidationError(
          relayCheck.error || 'Önce Bildirim Köprü Adresini (/exec URL) girin.'
        );
        return;
      }
    }

    const nextToSave: NotificationSettings = {
      enabled,
      ntfyTopic: trimmedTopic,
      relayUrl: trimmedRelayUrl,
      onlyInStudentMode,
      events: { ...events },
      updatedAt: new Date().toISOString(),
    };

    onSaveSettings(nextToSave);
    setSaveNotice('Kaydedildi — ayarlar bulut üzerinden öğrenci cihazına da yansıyacak.');
    window.setTimeout(() => setSaveNotice(null), 4000);
  };

  const handleSendTest = async () => {
    setValidationError(null);
    setTestResult(null);

    const relayCheck = validateRelayUrl(relayUrl);
    if (!relayCheck.valid) {
      setValidationError(
        relayCheck.error || 'Önce Bildirim Köprü Adresini (/exec URL) girin.'
      );
      return;
    }

    const topicCheck = validateNtfyTopic(topic);
    if (!topicCheck.valid) {
      setValidationError(topicCheck.error || 'Test için geçerli bir kanal adı gerekli.');
      return;
    }

    setTestBusy(true);
    try {
      const res = await sendTestNotification(relayCheck.normalized, topicCheck.normalized);
      if (res.ok) {
        setTestResult({
          ok: true,
          message: 'Test bildirimi gönderildi! Ebeveyn telefonundaki ntfy uygulamasını kontrol edin.',
        });
      } else {
        setTestResult({
          ok: false,
          message: `Gönderilemedi: ${res.error || 'Bilinmeyen hata.'}`,
        });
      }
    } finally {
      setTestBusy(false);
    }
  };

  return (
    <section className="bg-surface border border-subtle rounded-xl p-4 sm:p-6 space-y-5 min-w-0">
      {/* Header & Master Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-subtle min-w-0">
        <div className="flex items-start gap-2.5 min-w-0">
          {enabled ? (
            <Bell className="w-5 h-5 text-accent shrink-0 mt-0.5" />
          ) : (
            <BellOff className="w-5 h-5 text-muted shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-primary">
                Anlık Telefon Bildirimleri (ntfy.sh)
              </h2>
              <span
                className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold font-mono tabular-nums"
                style={
                  enabled
                    ? {
                        backgroundColor: 'var(--success-soft)',
                        color: 'var(--success)',
                      }
                    : {
                        backgroundColor: 'var(--bg-surface-muted)',
                        color: 'var(--text-muted)',
                      }
                }
              >
                {enabled ? `Aktif · ${enabledEventCount}/8 olay açık` : 'Kapalı'}
              </span>
            </div>
            <p className="text-sm text-muted mt-0.5">
              Öğrenci görev, deneme veya kitap tamamladığında ebeveyn telefonlarına ücretsiz anlık bildirim gönderir.
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Anlık telefon bildirimlerini aç veya kapat"
          onClick={() => {
            setEnabled((prev) => !prev);
            setValidationError(null);
            setSaveNotice(null);
          }}
          className={`min-h-[44px] self-start sm:self-center inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
            enabled
              ? 'bg-accent-soft text-accent border-accent/40'
              : 'bg-canvas text-secondary border-subtle hover:bg-surface-hover'
          }`}
        >
          <span
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
              enabled ? 'bg-accent' : 'bg-surface-muted border border-subtle'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full transition-transform ${
                enabled ? 'translate-x-4.5 bg-[var(--accent-fg)]' : 'translate-x-0.5 bg-muted'
              }`}
            />
          </span>
          <span>{enabled ? 'Bildirimler Açık' : 'Bildirimler Kapalı'}</span>
        </button>
      </div>

      {/* Topic Management */}
      <div className="space-y-2.5 min-w-0">
        <label
          htmlFor="ntfy-topic-input"
          className="block text-sm font-semibold text-primary"
        >
          ntfy Kanal Adı
        </label>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0">
          <input
            id="ntfy-topic-input"
            type="text"
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value.replace(/\s+/g, ''));
              setValidationError(null);
              setTestResult(null);
              setSaveNotice(null);
            }}
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
            placeholder="ör. kb-9x4m7p2k8q3r6n5v1w"
            className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-lg border border-subtle bg-canvas text-primary font-mono text-sm placeholder:text-muted focus:outline-none focus:border-accent"
          />
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleGenerateTopic}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-subtle bg-canvas text-xs sm:text-sm font-semibold text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4 shrink-0" />
              <span>Rastgele Güvenli Kanal Üret</span>
            </button>
            <button
              type="button"
              onClick={handleCopyTopic}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-subtle bg-canvas text-xs sm:text-sm font-semibold text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 shrink-0 text-accent" />
                  <span className="text-accent">Kopyalandı</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>Kopyala</span>
                </>
              )}
            </button>
          </div>
        </div>
        <p className="text-xs text-muted flex items-start gap-1.5 leading-relaxed">
          <Shield className="w-3.5 h-3.5 shrink-0 mt-0.5 text-accent" />
          <span>
            Uzun ve rastgele bir kanal adı kullanın; bildirimlere isim/okul yazılmaz.
          </span>
        </p>
      </div>

      {/* Google Apps Script Relay URL */}
      <div className="space-y-2 min-w-0">
        <label
          htmlFor="ntfy-relay-url-input"
          className="block text-sm font-semibold text-primary"
        >
          Bildirim Köprü Adresi (Google Apps Script /exec URL)
        </label>
        <input
          id="ntfy-relay-url-input"
          type="url"
          value={relayUrl}
          onChange={(e) => {
            setRelayUrl(e.target.value.trim());
            setValidationError(null);
            setTestResult(null);
            setSaveNotice(null);
          }}
          autoComplete="off"
          spellCheck={false}
          placeholder="https://script.google.com/macros/s/.../exec"
          className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-lg border border-subtle bg-canvas text-primary font-mono text-sm placeholder:text-muted focus:outline-none focus:border-accent"
        />
        <p className="text-xs text-muted leading-relaxed">
          ntfy.sh tarayıcıdan doğrudan gönderimi engellediği için kendi Google Apps Script Web App (/exec) adresinizi buraya yapıştırın.
        </p>
      </div>

      {/* Mode Filter Toggle */}
      <div className="p-3.5 rounded-xl bg-canvas border border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-primary">
            Yalnızca Öğrenci modundayken gönder
          </div>
          <p className="text-xs text-muted mt-0.5">
            Koç modunda yaptığınız düzenlemelerde gereksiz bildirim gitmez.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={onlyInStudentMode}
          aria-label="Yalnızca Öğrenci modundayken gönder"
          onClick={() => {
            setOnlyInStudentMode((prev) => !prev);
            setSaveNotice(null);
          }}
          className={`min-h-[40px] self-start sm:self-center inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
            onlyInStudentMode
              ? 'bg-accent-soft text-accent border-accent/35'
              : 'bg-surface text-secondary border-subtle hover:bg-surface-hover'
          }`}
        >
          <span>{onlyInStudentMode ? 'Açık (Önerilen)' : 'Kapalı'}</span>
        </button>
      </div>

      {/* 8 Selectable Event Toggles */}
      <div className="space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-primary">
              Hangi Olaylarda Bildirim Gitsin?
            </h3>
            <p className="text-xs text-muted mt-0.5">
              İstediğiniz zaman açıp kapatabilirsiniz.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setEvents({ ...RECOMMENDED_NOTIFICATION_EVENTS });
                setSaveNotice(null);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-subtle bg-canvas text-xs font-semibold text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              Önerilenleri Seç
            </button>
            <button
              type="button"
              onClick={() => {
                setEvents({ ...ALL_OFF_NOTIFICATION_EVENTS });
                setSaveNotice(null);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-subtle bg-canvas text-xs font-semibold text-secondary hover:text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              Tümünü Kapat
            </button>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-subtle bg-canvas overflow-hidden">
          {EVENT_ROWS.map((row) => {
            const checked = events[row.key];
            return (
              <div
                key={row.key}
                className="px-3.5 py-3 flex items-center justify-between gap-3 min-w-0"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-sm font-semibold text-primary">{row.title}</span>
                    <span className="text-[11px] text-muted">{row.defaultLabel}</span>
                  </div>
                  <p className="text-xs text-secondary mt-0.5 leading-relaxed">
                    {row.description}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  aria-label={row.title}
                  onClick={() => handleToggleEvent(row.key)}
                  className={`min-h-[40px] min-w-[68px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors shrink-0 ${
                    checked
                      ? 'bg-accent text-accent-fg border-accent'
                      : 'bg-surface text-muted border-subtle hover:text-primary hover:bg-surface-hover'
                  }`}
                >
                  <span>{checked ? 'Açık' : 'Kapalı'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Feedback & Validation Alerts */}
      {validationError && (
        <div
          role="alert"
          className="p-3 rounded-xl text-sm flex items-start gap-2"
          style={{
            backgroundColor: 'var(--warning-soft)',
            color: 'var(--warning)',
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{validationError}</span>
        </div>
      )}

      {saveNotice && (
        <div
          role="status"
          className="p-3 rounded-xl text-sm flex items-start gap-2 font-medium"
          style={{
            backgroundColor: 'var(--success-soft)',
            color: 'var(--success)',
          }}
        >
          <Check className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{saveNotice}</span>
        </div>
      )}

      {testResult && (
        <div
          role="status"
          className="p-3 rounded-xl text-sm flex items-start gap-2 font-medium"
          style={
            testResult.ok
              ? {
                  backgroundColor: 'var(--success-soft)',
                  color: 'var(--success)',
                }
              : {
                  backgroundColor: 'var(--warning-soft)',
                  color: 'var(--warning)',
                }
          }
        >
          {testResult.ok ? (
            <Check className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{testResult.message}</span>
        </div>
      )}

      {/* Save & Test Buttons */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          onClick={handleSave}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold transition-colors whitespace-nowrap"
        >
          <Save className="w-4 h-4 shrink-0" />
          <span>
            {hasUnsavedChanges
              ? 'Bildirim Ayarlarını Kaydet *'
              : 'Bildirim Ayarlarını Kaydet'}
          </span>
        </button>

        <button
          type="button"
          onClick={handleSendTest}
          disabled={testBusy}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-subtle bg-canvas text-primary hover:bg-surface-hover text-sm font-semibold disabled:opacity-60 transition-colors whitespace-nowrap"
        >
          <Send className="w-4 h-4 shrink-0 text-accent" />
          <span>{testBusy ? 'Gönderiliyor...' : 'Test Bildirimi Gönder'}</span>
        </button>
      </div>

      {/* Collapsible 3-Step Setup Guide */}
      <div className="rounded-xl border border-subtle bg-canvas overflow-hidden">
        <button
          type="button"
          onClick={() => setGuideOpen((prev) => !prev)}
          aria-expanded={guideOpen}
          className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-sm font-semibold text-primary hover:bg-surface-hover transition-colors"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <HelpCircle className="w-4 h-4 text-accent shrink-0" />
            <span>3 Adımda Telefon Kurulum Rehberi</span>
          </span>
          {guideOpen ? (
            <ChevronUp className="w-4 h-4 text-muted shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-muted shrink-0" />
          )}
        </button>
        {guideOpen && (
          <ol className="px-4 pb-3.5 pt-1 space-y-2 text-xs sm:text-sm text-secondary border-t border-subtle list-decimal list-inside leading-relaxed">
            <li>
              Ebeveyn telefonlarına ücretsiz <strong className="text-primary">&quot;ntfy&quot;</strong>{' '}
              uygulamasını (iOS / Android) kurun.
            </li>
            <li>
              Yukarıda ürettiğiniz kanal adını kopyalayıp ntfy uygulamasında{' '}
              <strong className="text-primary">&quot;+&quot;</strong> ile abone olun.
            </li>
            <li>
              <strong className="text-primary">&quot;Test Bildirimi Gönder&quot;</strong> ile
              telefonunuza düştüğünü doğrulayın.
            </li>
          </ol>
        )}
      </div>
    </section>
  );
};
