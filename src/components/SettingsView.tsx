import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  Cloud,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Layers,
  Lock,
  LogOut,
  Minus,
  Palette,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  Smartphone,
  Sparkles,
  Timer,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AppData, DashboardCardOrder, DayOfWeekKey, Season, Subject, ThemeId } from '../types';
import {
  AVATAR_OPTIONS,
  BG_TEXTURE_OPTIONS,
  CUSTOM_THEME_PRESETS,
  CustomThemeConfig,
  DEFAULT_CUSTOM_THEME,
  evaluateCustomThemeContrast,
  fixCustomThemeContrast,
  MAX_NICKNAME_LENGTH,
  mixHex,
  PersonalizationPrefs,
  playSuccessDing,
  sanitizeNickname,
  THEME_CATALOG,
} from '../utils/personalization';
import {
  FocusTimerDisplay,
  TimerAppearanceControls,
  useTimerDisplayPrefs,
} from './FocusTimerDisplay';
import {
  DAY_SHORT_LABELS,
  DAYS_OF_WEEK,
  DEFAULT_DENSITY_PERCENT_THRESHOLDS,
  DEFAULT_PACE_TARGETS,
  DEFAULT_SEASONS,
  DEFAULT_WEEKLY_FREE_TIME_TEMPLATE,
  formatMinutesReadable,
  formatTRNumber,
  formatTurkishLongDate,
  getBackupReminderStatus,
  getDailyTargetMinutes,
  getDaysToLgs,
  getDensityVisualStyle,
  getEffectiveCapacityThresholds,
  getEffectiveDensityPercentThresholds,
  getEffectiveWeeklyFreeTimeTemplate,
  getSubjectTargetPace,
  getSuggestedCapacityThresholds,
  getWeeklyGoalMinutes,
  parseTRNumber,
  SUBJECTS,
  validateDensityPercentThresholds,
  validateSeasons,
} from '../utils/calculations';
import {
  clearStoredGeminiApiKey,
  getStoredGeminiApiKey,
  ImportPreviewResult,
  setStoredGeminiApiKey,
  validateAndPreviewImportJSON,
} from '../services/storageService';
import {
  createPinCredentials,
  isStandalonePWA,
  isValidPinFormat,
  verifyPin,
} from '../utils/pinSecurity';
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
  onRequestCoachUnlock: () => void;
  onLockCoachSession: () => void;
  personalization: PersonalizationPrefs;
  onUpdatePersonalization: (patch: Partial<PersonalizationPrefs>) => void;
  customThemeEnabled: boolean;
  customTheme: CustomThemeConfig;
  onSelectCustomThemeMode: (enabled: boolean) => void;
  onUpdateCustomTheme: (next: CustomThemeConfig) => void;
  rememberDevice?: boolean;
  showIosSafariHint?: boolean;
}

function buildPaceDrafts(paceTargets: Record<Subject, number>): Record<Subject, string> {
  const drafts = {} as Record<Subject, string>;
  for (const subj of SUBJECTS) {
    drafts[subj] = formatTRNumber(getSubjectTargetPace(subj, paceTargets), 1);
  }
  return drafts;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  data,
  onUpdateData,
  onReplaceAllData,
  onExportJSON,
  syncMode,
  userEmail,
  onSignOut,
  onSwitchToCloudLogin,
  onRequestCoachUnlock,
  onLockCoachSession,
  personalization,
  onUpdatePersonalization,
  customThemeEnabled,
  customTheme,
  onSelectCustomThemeMode,
  onUpdateCustomTheme,
  rememberDevice = true,
  showIosSafariHint = false,
}) => {
  const isCoach = data.role === 'coach';
  const [timerPrefs, updateTimerPrefs] = useTimerDisplayPrefs();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Sync Season 5 end date option when LGS date changes
  const [syncSeason5WithLgs, setSyncSeason5WithLgs] = useState(true);

  // Turkish decimal-friendly drafts for pace targets
  const [paceDrafts, setPaceDrafts] = useState<Record<Subject, string>>(() =>
    buildPaceDrafts(data.settings.paceTargets)
  );

  useEffect(() => {
    setPaceDrafts(buildPaceDrafts(data.settings.paceTargets));
  }, [data.settings.paceTargets]);

  // Daily capacity thresholds (Rahat / Dengeli / Yoğun) drafts & validation
  const effectiveThresholds = useMemo(
    () => getEffectiveCapacityThresholds(data.settings),
    [data.settings]
  );
  const weeklyGoalMin = useMemo(
    () => getWeeklyGoalMinutes(data.settings),
    [data.settings]
  );
  const dailyTargetMin = useMemo(
    () => getDailyTargetMinutes(data.settings),
    [data.settings]
  );

  const [rahatDraft, setRahatDraft] = useState<string>(() =>
    String(effectiveThresholds.rahatMaxMin)
  );
  const [dengeliDraft, setDengeliDraft] = useState<string>(() =>
    String(effectiveThresholds.dengeliMaxMin)
  );
  const [capacityError, setCapacityError] = useState<string | null>(null);

  useEffect(() => {
    setRahatDraft(String(effectiveThresholds.rahatMaxMin));
    setDengeliDraft(String(effectiveThresholds.dengeliMaxMin));
    setCapacityError(null);
  }, [effectiveThresholds.rahatMaxMin, effectiveThresholds.dengeliMaxMin]);

  // Dynamic weekly free-time template & percentage density thresholds
  const effectiveFreeTemplate = useMemo(
    () => getEffectiveWeeklyFreeTimeTemplate(data),
    [data.weeklyFreeTimeTemplate]
  );
  const weeklyFreeTimeTotalMin = useMemo(
    () => DAYS_OF_WEEK.reduce((sum, day) => sum + effectiveFreeTemplate[day], 0),
    [effectiveFreeTemplate]
  );
  const effectiveDensityPctThresholds = useMemo(
    () => getEffectiveDensityPercentThresholds(data),
    [data.densityPercentThresholds]
  );
  const [relaxedPctDraft, setRelaxedPctDraft] = useState<string>(() =>
    String(effectiveDensityPctThresholds.relaxedMaxPct)
  );
  const [balancedPctDraft, setBalancedPctDraft] = useState<string>(() =>
    String(effectiveDensityPctThresholds.balancedMaxPct)
  );
  const [busyPctDraft, setBusyPctDraft] = useState<string>(() =>
    String(effectiveDensityPctThresholds.busyMaxPct)
  );
  const [densityPctError, setDensityPctError] = useState<string | null>(null);

  useEffect(() => {
    setRelaxedPctDraft(String(effectiveDensityPctThresholds.relaxedMaxPct));
    setBalancedPctDraft(String(effectiveDensityPctThresholds.balancedMaxPct));
    setBusyPctDraft(String(effectiveDensityPctThresholds.busyMaxPct));
    setDensityPctError(null);
  }, [
    effectiveDensityPctThresholds.relaxedMaxPct,
    effectiveDensityPctThresholds.balancedMaxPct,
    effectiveDensityPctThresholds.busyMaxPct,
  ]);

  // JSON Import Preview confirmation
  const [importPreview, setImportPreview] = useState<ImportPreviewResult | null>(null);

  // Double-step confirmation for Smart Reset & single confirmation for Demo load
  const [confirmDemo, setConfirmDemo] = useState(false);
  const [cleanStep, setCleanStep] = useState<0 | 1 | 2>(0);

  // Parent PIN change form (Coach mode only)
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  // Local-only Gemini API key management (collapsed at bottom)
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
    setIsStandalone(isStandalonePWA());
    setIsIOS(/iPad|iPhone|iPod/.test(navigator.userAgent));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  const seasonWarnings = useMemo(
    () => validateSeasons(data.settings.seasons),
    [data.settings.seasons]
  );

  const seasonWarningMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const w of seasonWarnings) {
      map.set(w.seasonId, w.messages);
    }
    return map;
  }, [seasonWarnings]);

  const backupStatus = useMemo(
    () => getBackupReminderStatus(data),
    [data.studyLogs.length, data.readingLogs.length, data.writtenExams.length, data.mockExams.length, data.lastBackupAt]
  );

  const showMessage = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 5500);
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
    if (theme === 'custom') {
      onSelectCustomThemeMode(true);
      return;
    }
    onSelectCustomThemeMode(false);
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme,
      },
    }));
  };

  const handleSurpriseTheme = () => {
    const others = THEME_CATALOG.filter((t) => t.id !== data.settings.theme);
    if (!others.length) return;
    const picked = others[Math.floor(Math.random() * others.length)];
    handleThemeChange(picked.id);
    showMessage('success', `Sürpriz tema uygulandı: ${picked.name}`);
  };

  const customContrast = useMemo(
    () => evaluateCustomThemeContrast(customTheme),
    [customTheme]
  );

  const handleDashboardCardOrderChange = (dashboardCardOrder: DashboardCardOrder) => {
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        dashboardCardOrder,
      },
    }));
  };

  const handleLgsDateChange = (nextDate: string) => {
    if (!isCoach || !nextDate) return;
    onUpdateData((prev) => {
      const updatedSeasons = syncSeason5WithLgs
        ? prev.settings.seasons.map((s, idx) =>
            s.id === 'season-5' || idx === prev.settings.seasons.length - 1
              ? { ...s, endDate: nextDate }
              : s
          )
        : prev.settings.seasons;

      return {
        ...prev,
        settings: {
          ...prev.settings,
          lgsDate: nextDate,
          seasons: updatedSeasons,
        },
      };
    });
  };

  const handleResetLgsDate = () => {
    if (!isCoach) return;
    handleLgsDateChange('2028-06-11');
    showMessage('success', 'Hedef LGS tarihi 11 Haziran 2028 olarak güncellendi.');
  };

  const handleSeasonChange = (
    id: string,
    field: keyof Pick<Season, 'name' | 'subtitle' | 'startDate' | 'endDate'>,
    value: string
  ) => {
    if (!isCoach) return;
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
    if (!isCoach) return;
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        seasons: DEFAULT_SEASONS,
      },
    }));
    showMessage('success', '5 sezonluk varsayılan yol haritası geri yüklendi.');
  };

  const handlePaceDraftChange = (subject: Subject, rawVal: string) => {
    if (!isCoach) return;
    setPaceDrafts((prev) => ({ ...prev, [subject]: rawVal }));
    const parsed = parseTRNumber(rawVal);
    if (!Number.isFinite(parsed) || parsed < 0.3 || parsed > 6.0) return;
    const rounded = Math.round(parsed * 10) / 10;
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        paceTargets: {
          ...prev.settings.paceTargets,
          [subject]: rounded,
        },
      },
    }));
  };

  const handlePaceBlur = (subject: Subject) => {
    const parsed = parseTRNumber(paceDrafts[subject]);
    const fallback = data.settings.paceTargets[subject] ?? DEFAULT_PACE_TARGETS[subject] ?? 1.0;
    const safeVal =
      Number.isFinite(parsed) && parsed >= 0.3 && parsed <= 6.0
        ? Math.round(parsed * 10) / 10
        : fallback;

    setPaceDrafts((prev) => ({
      ...prev,
      [subject]: formatTRNumber(safeVal, 1),
    }));

    if (safeVal !== data.settings.paceTargets[subject]) {
      onUpdateData((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          paceTargets: {
            ...prev.settings.paceTargets,
            [subject]: safeVal,
          },
        },
      }));
    }
  };

  const handleResetPaceTargets = () => {
    if (!isCoach) return;
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        paceTargets: { ...DEFAULT_PACE_TARGETS },
      },
    }));
    setPaceDrafts(buildPaceDrafts(DEFAULT_PACE_TARGETS));
    showMessage('success', 'Ders bazlı hedef hız bantları varsayılana döndürüldü.');
  };

  const handleWeeklyGoalChange = (
    field: 'totalMinutes' | 'totalQuestions' | 'readingPages',
    val: string
  ) => {
    if (!isCoach) return;
    const num = Math.max(1, Math.floor(parseTRNumber(val)) || 0);
    if (num <= 0) return;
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

  const validateAndParseCapacityDrafts = (
    rawRahat: string,
    rawDengeli: string
  ): { ok: true; rahatMaxMin: number; dengeliMaxMin: number } | { ok: false; error: string } => {
    const r = parseTRNumber(rawRahat);
    const d = parseTRNumber(rawDengeli);
    if (!Number.isFinite(r) || !Number.isFinite(d)) {
      return {
        ok: false,
        error: 'Lütfen her iki eşik için geçerli tam sayı (dk) girin.',
      };
    }
    const rahatMaxMin = Math.round(r);
    const dengeliMaxMin = Math.round(d);
    if (rahatMaxMin < 10) {
      return {
        ok: false,
        error: 'Rahat üst sınırı en az 10 dk olmalıdır.',
      };
    }
    if (rahatMaxMin >= dengeliMaxMin) {
      return {
        ok: false,
        error: 'Rahat üst sınırı, Dengeli üst sınırından kesinlikle küçük olmalıdır.',
      };
    }
    return { ok: true, rahatMaxMin, dengeliMaxMin };
  };

  const handleSaveCapacityThresholds = () => {
    if (!isCoach) return;
    const result = validateAndParseCapacityDrafts(rahatDraft, dengeliDraft);
    if (!result.ok) {
      setCapacityError(result.error);
      return;
    }
    setCapacityError(null);
    setRahatDraft(String(result.rahatMaxMin));
    setDengeliDraft(String(result.dengeliMaxMin));
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        capacityThresholds: {
          rahatMaxMin: result.rahatMaxMin,
          dengeliMaxMin: result.dengeliMaxMin,
        },
      },
    }));
    showMessage(
      'success',
      `Günlük yoğunluk eşikleri kaydedildi (0–${result.rahatMaxMin} dk Rahat · ${result.rahatMaxMin + 1}–${result.dengeliMaxMin} dk Dengeli · ${result.dengeliMaxMin + 1}+ dk Yoğun).`
    );
  };

  const handleSuggestCapacityFromWeekly = () => {
    if (!isCoach) return;
    const suggested = getSuggestedCapacityThresholds(dailyTargetMin);
    setRahatDraft(String(suggested.rahatMaxMin));
    setDengeliDraft(String(suggested.dengeliMaxMin));
    setCapacityError(null);
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        capacityThresholds: suggested,
      },
    }));
    showMessage(
      'success',
      `Haftalık hedeften önerildi (Günlük ~${dailyTargetMin} dk): 0–${suggested.rahatMaxMin} dk Rahat · ${suggested.rahatMaxMin + 1}–${suggested.dengeliMaxMin} dk Dengeli.`
    );
  };

  const parsedCapacityPreview = useMemo(() => {
    const check = validateAndParseCapacityDrafts(rahatDraft, dengeliDraft);
    if (check.ok) {
      return {
        rahatMaxMin: check.rahatMaxMin,
        dengeliMaxMin: check.dengeliMaxMin,
        valid: true,
      };
    }
    return {
      rahatMaxMin: effectiveThresholds.rahatMaxMin,
      dengeliMaxMin: effectiveThresholds.dengeliMaxMin,
      valid: false,
    };
  }, [rahatDraft, dengeliDraft, effectiveThresholds]);

  const handleTemplateDayFreeTimeChange = (day: DayOfWeekKey, nextMinutes: number) => {
    if (!isCoach) return;
    const clamped = Math.min(720, Math.max(0, Math.round(nextMinutes)));
    onUpdateData((prev) => {
      const current = getEffectiveWeeklyFreeTimeTemplate(prev);
      return {
        ...prev,
        weeklyFreeTimeTemplate: {
          ...current,
          [day]: clamped,
        },
      };
    });
  };

  const handleStepTemplateDayFreeTime = (day: DayOfWeekKey, deltaMinutes: number) => {
    if (!isCoach) return;
    onUpdateData((prev) => {
      const current = getEffectiveWeeklyFreeTimeTemplate(prev);
      const currentMins = current[day];
      const clamped = Math.min(720, Math.max(0, Math.round(currentMins + deltaMinutes)));
      return {
        ...prev,
        weeklyFreeTimeTemplate: {
          ...current,
          [day]: clamped,
        },
      };
    });
  };

  const handleResetWeeklyFreeTemplate = () => {
    if (!isCoach) return;
    onUpdateData((prev) => ({
      ...prev,
      weeklyFreeTimeTemplate: { ...DEFAULT_WEEKLY_FREE_TIME_TEMPLATE },
    }));
    showMessage(
      'success',
      'Haftalık serbest zaman şablonu varsayılana döndürüldü (Hafta içi 4 sa · Hafta sonu 8 sa).'
    );
  };

  const parsedDensityPctPreview = useMemo(() => {
    const r = parseTRNumber(relaxedPctDraft);
    const b = parseTRNumber(balancedPctDraft);
    const y = parseTRNumber(busyPctDraft);
    const res = validateDensityPercentThresholds({
      relaxedMaxPct: r,
      balancedMaxPct: b,
      busyMaxPct: y,
    });
    if (res.ok) {
      return { ...res.value, valid: true };
    }
    return { ...effectiveDensityPctThresholds, valid: false };
  }, [relaxedPctDraft, balancedPctDraft, busyPctDraft, effectiveDensityPctThresholds]);

  const handleSaveDensityPctThresholds = () => {
    if (!isCoach) return;
    const res = validateDensityPercentThresholds({
      relaxedMaxPct: parseTRNumber(relaxedPctDraft),
      balancedMaxPct: parseTRNumber(balancedPctDraft),
      busyMaxPct: parseTRNumber(busyPctDraft),
    });
    if (!res.ok) {
      setDensityPctError(res.error);
      return;
    }
    setDensityPctError(null);
    setRelaxedPctDraft(String(res.value.relaxedMaxPct));
    setBalancedPctDraft(String(res.value.balancedMaxPct));
    setBusyPctDraft(String(res.value.busyMaxPct));
    onUpdateData((prev) => ({
      ...prev,
      densityPercentThresholds: res.value,
    }));
    showMessage(
      'success',
      `Yüzdesel yoğunluk eşikleri kaydedildi (Rahat ≤ %${res.value.relaxedMaxPct} · Dengeli ≤ %${res.value.balancedMaxPct} · Yoğun ≤ %${res.value.busyMaxPct}).`
    );
  };

  const handleResetDensityPctThresholds = () => {
    if (!isCoach) return;
    setDensityPctError(null);
    onUpdateData((prev) => ({
      ...prev,
      densityPercentThresholds: { ...DEFAULT_DENSITY_PERCENT_THRESHOLDS },
    }));
    showMessage('success', 'Yüzdesel yoğunluk eşikleri varsayılana döndürüldü (%30 / %55 / %75).');
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCoach) return;

    if (!isValidPinFormat(newPin)) {
      showMessage('error', 'Yeni PIN 4 ile 6 hane arasında yalnızca rakamlardan oluşmalıdır.');
      return;
    }
    if (newPin !== confirmNewPin) {
      showMessage('error', 'Yeni PIN ve tekrarı eşleşmiyor.');
      return;
    }

    setPinBusy(true);
    try {
      if (data.settings.parentPinHash && data.settings.parentPinSalt) {
        const ok = await verifyPin(
          currentPin,
          data.settings.parentPinHash,
          data.settings.parentPinSalt
        );
        if (!ok) {
          showMessage('error', 'Mevcut PIN hatalı. Lütfen kontrol edin.');
          setPinBusy(false);
          return;
        }
      }
      const creds = await createPinCredentials(newPin);
      onUpdateData((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          parentPinHash: creds.parentPinHash,
          parentPinSalt: creds.parentPinSalt,
        },
      }));
      setCurrentPin('');
      setNewPin('');
      setConfirmNewPin('');
      showMessage('success', 'Ebeveyn / Koç PIN kodu güvenli şekilde güncellendi.');
    } catch {
      showMessage('error', 'PIN güncellenirken bir hata oluştu.');
    } finally {
      setPinBusy(false);
    }
  };

  const handleImportFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isCoach) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const preview = validateAndPreviewImportJSON(text);
        setImportPreview(preview);
      } catch (err) {
        setImportPreview(null);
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

  const confirmImportJSON = () => {
    if (!isCoach || !importPreview) return;
    // Preserve active parent PIN credentials if backup file did not include them
    const nextData: AppData = {
      ...importPreview.data,
      settings: {
        ...importPreview.data.settings,
        parentPinHash:
          importPreview.data.settings.parentPinHash || data.settings.parentPinHash,
        parentPinSalt:
          importPreview.data.settings.parentPinSalt || data.settings.parentPinSalt,
      },
    };
    onReplaceAllData(nextData);
    setImportPreview(null);
    showMessage('success', 'JSON yedek dosyası doğrulandı ve başarıyla yüklendi.');
  };

  const executeDemoLoad = () => {
    if (!isCoach) return;
    const demo = createDemoData();
    demo.settings.theme = data.settings.theme;
    demo.settings.parentPinHash = data.settings.parentPinHash;
    demo.settings.parentPinSalt = data.settings.parentPinSalt;
    onReplaceAllData(demo);
    setConfirmDemo(false);
    showMessage('success', '1 haftalık 7. sınıf örnek demo verisi yüklendi.');
  };

  const executeSmartReset = () => {
    if (!isCoach) return;
    const clean: AppData = {
      ...createCleanData(data.settings, data.arsenalCards),
      ...(data.weeklyFreeTimeTemplate
        ? { weeklyFreeTimeTemplate: data.weeklyFreeTimeTemplate }
        : {}),
      ...(data.densityPercentThresholds
        ? { densityPercentThresholds: data.densityPercentThresholds }
        : {}),
    };
    onReplaceAllData(clean);
    setCleanStep(0);
    showMessage(
      'success',
      'Tüm deneme/örnek kayıtlar temizlendi. Ayarların, serbest zaman şablonun, PIN kilidin, yerel API anahtarın ve LGS Cephaneliği kartları ("Yeni" durumunda) korundu.'
    );
  };

  const sanitizePinInput = (val: string) => val.replace(/\D/g, '').slice(0, 6);

  return (
    <div className="space-y-6 min-w-0">
      <div className="min-w-0">
        <p className="text-sm text-muted">
          Kişiselleştirme, LGS Hedef Tarihi, Bulut Senkronizasyonu ve Veri Yönetimi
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

      {/* Student Mode Protection Notice */}
      {!isCoach && (
        <div className="bg-surface border border-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Lock className="w-5 h-5 text-accent shrink-0 mt-0.5" />
            <div className="text-sm text-secondary leading-relaxed">
              <span className="font-semibold text-primary">Öğrenci Görünümü Aktif:</span> Tema ve kişisel tarzını seçebilir, kart sırasını ayarlayabilir ve JSON yedeği alabilirsin. Hedef LGS tarihi, hız bantları, sezon tarihleri, yedek geri yükleme ve veri sıfırlama ayarları yalnızca{' '}
              <strong className="text-primary">Ebeveyn / Koç</strong> görünümünde düzenlenebilir.
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestCoachUnlock}
            className="px-4 py-2 min-h-[42px] text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg whitespace-nowrap shrink-0"
          >
            Ebeveyn / Koç Kilidini Aç
          </button>
        </div>
      )}

      {/* 1. Theme Selector (8 Preset Themes + 9th Custom Theme — always accessible without PIN) */}
      <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Palette className="w-5 h-5 text-accent shrink-0" />
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-primary">Görünüm Teması</h2>
              <p className="text-xs sm:text-sm text-muted">
                8 hazır tema + Kendi Temam (Özel) · İstediğin an tek tıkla değiştirebilirsin
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSurpriseTheme}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-accent/40 bg-accent-soft text-accent text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Shuffle className="w-4 h-4 shrink-0" />
            <span>Sürpriz Tema</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {THEME_CATALOG.map((t) => {
            const active = !customThemeEnabled && data.settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleThemeChange(t.id)}
                aria-pressed={active}
                className={`p-3.5 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2.5 min-w-0 ${
                  active
                    ? 'border-accent bg-accent-soft ring-1 ring-[var(--accent)]'
                    : 'border-subtle bg-canvas hover:bg-surface-hover'
                }`}
              >
                {/* Miniature pure HTML/CSS live theme preview */}
                <div
                  className="w-full h-16 rounded-lg border overflow-hidden flex p-1.5 gap-1.5"
                  style={{
                    backgroundColor: t.preview.canvas,
                    borderColor: t.preview.border,
                  }}
                  aria-hidden="true"
                >
                  {/* Mini sidebar */}
                  <div
                    className="w-6 rounded-sm p-1 flex flex-col gap-1 shrink-0 border"
                    style={{
                      backgroundColor: t.preview.sidebar,
                      borderColor: t.preview.border,
                    }}
                  >
                    <span
                      className="h-1.5 w-full rounded-xs"
                      style={{ backgroundColor: t.preview.accent }}
                    />
                    <span
                      className="h-1 w-3/4 rounded-xs opacity-60"
                      style={{ backgroundColor: t.preview.muted }}
                    />
                    <span
                      className="h-1 w-2/3 rounded-xs opacity-45"
                      style={{ backgroundColor: t.preview.muted }}
                    />
                  </div>
                  {/* Mini main card */}
                  <div
                    className="flex-1 rounded-sm p-1.5 flex flex-col justify-between border min-w-0"
                    style={{
                      backgroundColor: t.preview.surface,
                      borderColor: t.preview.border,
                    }}
                  >
                    <div className="space-y-1">
                      <div
                        className="h-1.5 w-3/5 rounded-xs"
                        style={{ backgroundColor: t.preview.text, opacity: 0.85 }}
                      />
                      <div
                        className="h-1 w-4/5 rounded-xs"
                        style={{ backgroundColor: t.preview.muted, opacity: 0.5 }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="h-2.5 w-9 rounded-xs"
                        style={{ backgroundColor: t.preview.accent }}
                      />
                      <span
                        className="h-2 w-6 rounded-xs"
                        style={{ backgroundColor: t.preview.accentSoft }}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1 min-w-0">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-sm sm:text-base font-bold text-primary truncate">
                      {t.name}
                    </span>
                    {active && <Check className="w-4 h-4 text-accent shrink-0" />}
                  </div>
                  <p className="text-xs text-muted leading-snug line-clamp-2">{t.desc}</p>
                  <div className="pt-1 flex items-center gap-1.5 text-[11px] font-medium">
                    <span className="px-1.5 py-0.5 rounded bg-surface-muted text-secondary">
                      {t.mode === 'dark' ? 'Koyu' : 'Açık'}
                    </span>
                    {t.isNew && (
                      <span
                        className="px-1.5 py-0.5 rounded font-semibold"
                        style={{
                          backgroundColor: 'var(--info-soft)',
                          color: 'var(--info)',
                        }}
                      >
                        Yeni
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}

          {/* 9th Theme Card: Kendi Temam (Özel) */}
          {(() => {
            const customBorder = mixHex(
              customTheme.surface,
              customTheme.text,
              customTheme.baseMode === 'dark' ? 0.2 : 0.16
            );
            const customMuted = mixHex(customTheme.text, customTheme.surface, 0.4);
            return (
              <button
                type="button"
                onClick={() => handleThemeChange('custom')}
                aria-pressed={customThemeEnabled}
                className={`p-3.5 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2.5 min-w-0 ${
                  customThemeEnabled
                    ? 'border-accent bg-accent-soft ring-1 ring-[var(--accent)]'
                    : 'border-subtle bg-canvas hover:bg-surface-hover'
                }`}
              >
                <div
                  className="w-full h-16 rounded-lg border overflow-hidden flex p-1.5 gap-1.5"
                  style={{
                    backgroundColor: customTheme.canvas,
                    borderColor: customBorder,
                  }}
                  aria-hidden="true"
                >
                  <div
                    className="w-6 rounded-sm p-1 flex flex-col gap-1 shrink-0 border"
                    style={{
                      backgroundColor: customTheme.surface,
                      borderColor: customBorder,
                    }}
                  >
                    <span
                      className="h-1.5 w-full rounded-xs"
                      style={{ backgroundColor: customTheme.accent }}
                    />
                    <span
                      className="h-1 w-3/4 rounded-xs opacity-65"
                      style={{ backgroundColor: customMuted }}
                    />
                    <span
                      className="h-1 w-2/3 rounded-xs opacity-50"
                      style={{ backgroundColor: customTheme.secondaryAccent }}
                    />
                  </div>
                  <div
                    className="flex-1 rounded-sm p-1.5 flex flex-col justify-between border min-w-0"
                    style={{
                      backgroundColor: customTheme.surface,
                      borderColor: customBorder,
                    }}
                  >
                    <div className="space-y-1">
                      <div
                        className="h-1.5 w-3/5 rounded-xs"
                        style={{ backgroundColor: customTheme.text, opacity: 0.85 }}
                      />
                      <div
                        className="h-1 w-4/5 rounded-xs"
                        style={{ backgroundColor: customMuted, opacity: 0.55 }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="h-2.5 w-9 rounded-xs"
                        style={{ backgroundColor: customTheme.accent }}
                      />
                      <span
                        className="h-2.5 w-6 rounded-xs"
                        style={{ backgroundColor: customTheme.secondaryAccent }}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1 min-w-0">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-sm sm:text-base font-bold text-primary truncate">
                      Kendi Temam (Özel)
                    </span>
                    {customThemeEnabled && <Check className="w-4 h-4 text-accent shrink-0" />}
                  </div>
                  <p className="text-xs text-muted leading-snug line-clamp-2">
                    Renk seçiciyle zemin, kart ve vurguları kendine göre tasarla
                  </p>
                  <div className="pt-1 flex items-center gap-1.5 text-[11px] font-medium">
                    <span className="px-1.5 py-0.5 rounded bg-surface-muted text-secondary">
                      {customTheme.baseMode === 'dark' ? 'Koyu Taban' : 'Açık Taban'}
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded font-semibold"
                      style={{
                        backgroundColor: 'var(--info-soft)',
                        color: 'var(--info)',
                      }}
                    >
                      Renk Stüdyosu
                    </span>
                  </div>
                </div>
              </button>
            );
          })()}
        </div>

        {/* Custom Theme Color Studio (Visible when 9th theme is selected; strictly device-local) */}
        {customThemeEnabled && (
          <div className="rounded-xl border border-accent/45 bg-canvas p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Sparkles className="w-4 h-4 text-accent shrink-0" />
                  <h3 className="text-base font-bold text-primary">
                    Özel Tema Renk Stüdyosu
                  </h3>
                  <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-surface-muted text-secondary">
                    Sadece Bu Cihaz
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-muted mt-0.5">
                  Renkler anında uygulanır; kenarlık, soluk metin ve buton yazısı okunabilirliği otomatik hesaplanır.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUpdateCustomTheme({ ...DEFAULT_CUSTOM_THEME })}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-subtle bg-surface text-xs sm:text-sm font-semibold text-secondary hover:text-primary hover:bg-surface-hover inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Varsayılan Özel Renklere Dön</span>
              </button>
            </div>

            {/* Base Mode + Starter Presets Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-subtle">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Taban Modu:
                </span>
                <div
                  role="group"
                  aria-label="Özel tema taban modu"
                  className="inline-flex items-center p-0.5 rounded-lg bg-surface-muted border border-subtle"
                >
                  {(
                    [
                      { id: 'light', label: 'Açık Taban' },
                      { id: 'dark', label: 'Koyu Taban' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        onUpdateCustomTheme({
                          ...customTheme,
                          baseMode: m.id,
                        })
                      }
                      className={`min-h-[36px] px-3 py-1 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                        customTheme.baseMode === m.id
                          ? 'bg-surface text-primary shadow-xs'
                          : 'text-secondary hover:text-primary'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-muted mr-0.5">Hazır Başlangıç:</span>
                {CUSTOM_THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateCustomTheme({ ...preset.config })}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg border border-subtle bg-surface text-xs font-semibold text-primary hover:bg-surface-hover inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-subtle shrink-0"
                      style={{ backgroundColor: preset.config.accent }}
                    />
                    <span>{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 5 Color Pickers with Hex Preview */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {(
                [
                  { key: 'canvas', label: 'Sayfa Zemini', hint: 'Ana arka plan' },
                  { key: 'surface', label: 'Kart / Panel Zemini', hint: 'Kartlar ve paneller' },
                  { key: 'accent', label: 'Ana Vurgu Rengi', hint: 'Butonlar & aktif sekme' },
                  { key: 'secondaryAccent', label: 'İkincil Vurgu Rengi', hint: 'Rozetler & ikincil vurgu' },
                  { key: 'text', label: 'Ana Metin Rengi', hint: 'Başlık & gövde yazısı' },
                ] as const
              ).map((field) => {
                const value = customTheme[field.key];
                return (
                  <label
                    key={field.key}
                    className="rounded-xl border border-subtle bg-surface p-3 flex flex-col justify-between gap-2 cursor-pointer hover:bg-surface-hover/50 transition-colors min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-primary truncate">
                        {field.label}
                      </div>
                      <div className="text-[11px] text-muted truncate">{field.hint}</div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <input
                        type="color"
                        value={value}
                        aria-label={field.label}
                        onChange={(e) =>
                          onUpdateCustomTheme({
                            ...customTheme,
                            [field.key]: e.target.value,
                          })
                        }
                        className="w-10 h-9 rounded-lg border border-subtle bg-transparent cursor-pointer shrink-0 p-0.5"
                      />
                      <span className="text-xs font-mono uppercase font-semibold text-secondary px-2 py-1 rounded bg-canvas border border-subtle">
                        {value}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>

            {/* WCAG Contrast Guard Banner (< 4.5:1) */}
            {customContrast.isLowContrast && (
              <div
                className="rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  color: 'var(--warning)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-start gap-2 text-xs sm:text-sm font-medium min-w-0 flex-1">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Metin ve zemin renkleri birbirine çok yakın, okuması zor olabilir (kontrast:{' '}
                    <strong className="font-mono">{formatTRNumber(customContrast.minRatio, 1)}:1</strong>
                    , önerilen ≥ 4,5:1).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateCustomTheme(fixCustomThemeContrast(customTheme))}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-fg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
                >
                  Kontrastı Otomatik Düzelt
                </button>
              </div>
            )}
          </div>
        )}

        {/* Dashboard Card Order Setting (8-theme compatible, backwards compatible) */}
        <div className="pt-4 border-t border-subtle space-y-3">
          <div className="flex items-center gap-2">
            <ArrowUpDown className="w-4 h-4 text-accent shrink-0" />
            <div>
              <h3 className="text-base font-bold text-primary">
                Ana Panel Kart Sırası
              </h3>
              <p className="text-sm text-muted">
                Sağ sütunda &ldquo;Günün Motivasyonu&rdquo; ve &ldquo;Hedef Okul Vizyon Kartı&rdquo; bloklarının sırasını belirle.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                id: 'motivation-first' as DashboardCardOrder,
                title: 'Günün Motivasyonu Üstte (Varsayılan)',
                desc: 'Önce Günün Motivasyonu, ardından Hedef Okul Vizyon Kartı görünür.',
              },
              {
                id: 'vision-first' as DashboardCardOrder,
                title: 'Hedef Okul Vizyon Kartı Üstte',
                desc: 'Önce Hedef Okul Vizyon Kartı, ardından Günün Motivasyonu görünür.',
              },
            ].map((opt) => {
              const active =
                (data.settings.dashboardCardOrder ?? 'motivation-first') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleDashboardCardOrderChange(opt.id)}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    active
                      ? 'border-accent bg-accent-soft'
                      : 'border-subtle bg-canvas hover:bg-surface-hover'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm sm:text-base font-semibold text-primary">
                      {opt.title}
                    </span>
                    {active && <Check className="w-4 h-4 text-accent shrink-0" />}
                  </div>
                  <p className="text-xs sm:text-sm text-muted mt-1 leading-snug">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 1A-2. Calm Focus Timer Appearance Card (Device-local only, ZERO Firestore writes, unlocked for Student) */}
      <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Timer className="w-5 h-5 text-accent shrink-0" />
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-primary">Sayaç Görünümü</h2>
              <p className="text-xs sm:text-sm text-muted">
                Odak ve sınav kronometresinin stilini, boyutunu ve saniye görünümünü ayarla · Sakin, dikkat dağıtmayan tasarım
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-surface-muted text-secondary shrink-0">
            Sadece Bu Cihaz
          </span>
        </div>

        {/* Live calm preview using active theme tokens */}
        <div className="rounded-xl border border-subtle bg-canvas px-4 py-5 flex flex-col items-center justify-center">
          <FocusTimerDisplay
            seconds={1440}
            running={false}
            targetSeconds={1800}
            phaseLabel="Odak"
            style={timerPrefs.timerStyle}
            size={timerPrefs.timerSize}
            hideSeconds={timerPrefs.timerHideSeconds}
          />
        </div>

        <TimerAppearanceControls
          prefs={timerPrefs}
          onChange={updateTimerPrefs}
          layout="settings"
        />
      </section>

      {/* 1B. Personal Style Card (Device-local only, ZERO Firestore writes, always unlocked for Student) */}
      <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-5 h-5 text-accent shrink-0" />
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-primary">Kişisel Tarzım</h2>
              <p className="text-xs sm:text-sm text-muted">
                Maskotunu, arka plan dokusunu ve kutlama tercihlerini ayarla · Yalnızca bu cihazda saklanır
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-surface-muted text-secondary shrink-0">
            Sadece Bu Cihaz
          </span>
        </div>

        {/* 1. Mascot / Avatar Picker (10 lucide-react icons) */}
        <div className="space-y-2.5">
          <div className="text-sm font-semibold text-primary">Maskot / Avatar Seç</div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {AVATAR_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = personalization.avatarId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePersonalization({ avatarId: opt.id })}
                  aria-pressed={active}
                  className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left transition-colors flex items-center gap-2.5 min-w-0 ${
                    active
                      ? 'border-accent bg-accent-soft ring-1 ring-[var(--accent)]'
                      : 'border-subtle bg-canvas hover:bg-surface-hover'
                  }`}
                >
                  <span
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0"
                    style={{ backgroundColor: opt.bg, color: opt.color }}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-sm font-semibold text-primary truncate flex-1">
                    {opt.label}
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Optional Short Nickname (max 20 chars, privacy reminder) */}
        <div className="pt-4 border-t border-subtle space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="personal-nickname-input"
              className="text-sm font-semibold text-primary"
            >
              Kısa Takma Ad <span className="font-normal text-muted">(Opsiyonel)</span>
            </label>
            <span className="text-xs font-mono tabular-nums text-muted">
              {personalization.nickname.length}/{MAX_NICKNAME_LENGTH}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="personal-nickname-input"
              type="text"
              maxLength={MAX_NICKNAME_LENGTH}
              value={personalization.nickname}
              onChange={(e) =>
                onUpdatePersonalization({ nickname: sanitizeNickname(e.target.value) })
              }
              placeholder="Örn. Kaptan, Yıldız, Bilge..."
              className="flex-1 min-h-[42px] px-3.5 py-2 text-sm sm:text-base rounded-lg border border-subtle bg-canvas text-primary placeholder:text-muted"
            />
            {personalization.nickname.length > 0 && (
              <button
                type="button"
                onClick={() => onUpdatePersonalization({ nickname: '' })}
                className="px-3.5 py-2 min-h-[42px] text-sm font-medium rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover whitespace-nowrap"
              >
                Temizle
              </button>
            )}
          </div>
          <p className="text-xs text-muted">
            Soyadı, okul veya telefon yazmayın; yalnızca bu cihazda saklanır.
          </p>
        </div>

        {/* 3. Notebook & Background Texture (4 pure-CSS options) */}
        <div className="pt-4 border-t border-subtle space-y-2.5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-accent shrink-0" />
            <span className="text-sm font-semibold text-primary">
              Defter &amp; Arka Plan Dokusu
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {BG_TEXTURE_OPTIONS.map((tex) => {
              const active = personalization.bgTexture === tex.id;
              const previewStyle: React.CSSProperties | undefined =
                tex.id === 'dots'
                  ? {
                      backgroundImage:
                        'radial-gradient(color-mix(in srgb, var(--text-muted) 38%, transparent) 1.25px, transparent 1.25px)',
                      backgroundSize: '12px 12px',
                    }
                  : tex.id === 'grid'
                  ? {
                      backgroundImage:
                        'linear-gradient(to right, color-mix(in srgb, var(--border-strong) 55%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--border-strong) 55%, transparent) 1px, transparent 1px)',
                      backgroundSize: '14px 14px',
                    }
                  : tex.id === 'glow'
                  ? {
                      backgroundImage:
                        'radial-gradient(60px circle at 20% 25%, color-mix(in srgb, var(--accent) 26%, transparent), transparent 70%), radial-gradient(60px circle at 85% 75%, color-mix(in srgb, var(--info) 22%, transparent), transparent 70%)',
                    }
                  : undefined;

              return (
                <button
                  key={tex.id}
                  type="button"
                  onClick={() => onUpdatePersonalization({ bgTexture: tex.id })}
                  aria-pressed={active}
                  className={`p-3 rounded-xl border text-left transition-colors flex flex-col gap-2 min-w-0 ${
                    active
                      ? 'border-accent bg-accent-soft ring-1 ring-[var(--accent)]'
                      : 'border-subtle bg-canvas hover:bg-surface-hover'
                  }`}
                >
                  <div
                    className="w-full h-11 rounded-lg border border-subtle bg-canvas"
                    style={previewStyle}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-sm font-semibold text-primary truncate">
                        {tex.label}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                    </div>
                    <div className="text-xs text-muted truncate mt-0.5">{tex.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Effects & Sound Preferences */}
        <div className="pt-4 border-t border-subtle space-y-3">
          <div className="text-sm font-semibold text-primary">Efekt &amp; Ses Tercihleri</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Confetti Toggle */}
            <div className="p-3.5 rounded-xl border border-subtle bg-canvas flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-primary">Kutlama Konfetisi</div>
                <p className="text-xs text-muted mt-0.5 leading-snug">
                  Görev/test bitince veya Mini Quiz 4/5+ olunca mikro kutlama efekti
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={personalization.confettiEnabled}
                onClick={() =>
                  onUpdatePersonalization({
                    confettiEnabled: !personalization.confettiEnabled,
                  })
                }
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  personalization.confettiEnabled
                    ? 'bg-accent text-accent-fg border-accent'
                    : 'bg-surface text-secondary border-subtle hover:bg-surface-hover'
                }`}
              >
                {personalization.confettiEnabled ? 'Açık' : 'Kapalı'}
              </button>
            </div>

            {/* Mini Success Sound Toggle + Preview */}
            <div className="p-3.5 rounded-xl border border-subtle bg-canvas flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                  {personalization.soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-accent shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-muted shrink-0" />
                  )}
                  <span>Mini Başarı Sesi</span>
                </div>
                <p className="text-xs text-muted mt-0.5 leading-snug">
                  Görev bitişinde veya Mini Quiz doğrusunda hafif çınlama (varsayılan kapalı)
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => playSuccessDing(false)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium border border-subtle bg-surface text-primary hover:bg-surface-hover transition-colors whitespace-nowrap"
                >
                  Sesi Dene
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={personalization.soundEnabled}
                  onClick={() => {
                    const nextVal = !personalization.soundEnabled;
                    onUpdatePersonalization({ soundEnabled: nextVal });
                    if (nextVal) playSuccessDing(false);
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    personalization.soundEnabled
                      ? 'bg-accent text-accent-fg border-accent'
                      : 'bg-surface text-secondary border-subtle hover:bg-surface-hover'
                  }`}
                >
                  {personalization.soundEnabled ? 'Açık' : 'Kapalı'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Target LGS Date (Editable in Coach mode) */}
      <section className="bg-surface border border-subtle rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-accent" />
            <div>
              <h2 className="text-lg font-bold text-primary">Hedef LGS Tarihi</h2>
              <p className="text-sm text-muted mt-0.5">
                Üst bardaki geri sayım ({formatTurkishLongDate(data.settings.lgsDate)} ·{' '}
                {getDaysToLgs(data.settings.lgsDate)} gün) bu tarihe göre otomatik güncellenir.
              </p>
            </div>
          </div>
          {isCoach && data.settings.lgsDate !== '2028-06-11' && (
            <button
              type="button"
              onClick={handleResetLgsDate}
              className="text-sm text-accent hover:underline whitespace-nowrap shrink-0"
            >
              Varsayılana Dön (11 Haziran 2028)
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <input
            type="date"
            value={data.settings.lgsDate}
            disabled={!isCoach}
            onChange={(e) => handleLgsDateChange(e.target.value)}
            aria-label="Hedef LGS tarihi"
            className="px-3.5 py-2.5 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary disabled:opacity-60 disabled:cursor-not-allowed"
          />
          {isCoach && (
            <label className="inline-flex items-center gap-2 text-sm text-secondary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncSeason5WithLgs}
                onChange={(e) => setSyncSeason5WithLgs(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent)] rounded"
              />
              <span>Tarih değiştiğinde Sezon 5 bitiş tarihini de otomatik güncelle</span>
            </label>
          )}
        </div>
      </section>

      {/* 3. Weekly Goals & Pace Target Bands */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-surface border border-subtle rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-primary">Haftalık Genel Hedefler</h2>
          <div className="space-y-3.5">
            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Haftalık Çalışma Süresi Hedefi (dk)
              </label>
              <input
                type="text"
                inputMode="numeric"
                disabled={!isCoach}
                value={data.settings.weeklyGoals.totalMinutes}
                onChange={(e) => handleWeeklyGoalChange('totalMinutes', e.target.value)}
                className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Haftalık Soru Hedefi
              </label>
              <input
                type="text"
                inputMode="numeric"
                disabled={!isCoach}
                value={data.settings.weeklyGoals.totalQuestions}
                onChange={(e) => handleWeeklyGoalChange('totalQuestions', e.target.value)}
                className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Haftalık Kitap Okuma Hedefi (sayfa)
              </label>
              <input
                type="text"
                inputMode="numeric"
                disabled={!isCoach}
                value={data.settings.weeklyGoals.readingPages}
                onChange={(e) => handleWeeklyGoalChange('readingPages', e.target.value)}
                className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary disabled:opacity-60"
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
                Virgül veya nokta ile ondalık girebilirsiniz (ör. 1,5 veya 2,0).
              </p>
            </div>
            {isCoach && (
              <button
                type="button"
                onClick={handleResetPaceTargets}
                className="text-sm text-accent hover:underline whitespace-nowrap shrink-0"
              >
                Varsayılana Dön
              </button>
            )}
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
                    type="text"
                    inputMode="decimal"
                    disabled={!isCoach}
                    value={paceDrafts[subj] ?? formatTRNumber(data.settings.paceTargets[subj] ?? 1.0, 1)}
                    onChange={(e) => handlePaceDraftChange(subj, e.target.value)}
                    onBlur={() => handlePaceBlur(subj)}
                    aria-label={`${subj} hedef hız`}
                    className="w-16 px-2 py-1 text-right text-base font-mono tabular-nums rounded-md border border-subtle bg-surface text-primary disabled:opacity-60"
                  />
                  <span className="text-sm text-muted">dk</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 3a. Dynamic Weekly Free-Time Template & Percentage Density Thresholds (Coach PIN Protected) */}
      <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CalendarClock className="w-5 h-5 text-accent shrink-0" />
              <h2 className="text-lg font-bold text-primary">
                Günlük Serbest Zaman ve Yoğunluk Eşikleri
              </h2>
              {!isCoach && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-surface-muted text-muted border border-subtle">
                  <Lock className="w-3 h-3" />
                  <span>Ebeveyn PIN Korumalı</span>
                </span>
              )}
            </div>
            <p className="text-sm text-muted mt-1">
              Her günün okul dışı serbest çalışma/dinlenme kapasitesini belirleyin. Planlı çalışma + 10 dk geçiş araları bu süreye bölünerek günlük yoğunluk yüzdesi canlı hesaplanır.
            </p>
            <p className="text-xs text-secondary mt-1">
              Özel tarih belirlenmemiş tüm geçmiş ve gelecek haftalar bu şablonu kullanır.
            </p>
          </div>
          {isCoach && (
            <button
              type="button"
              onClick={handleResetWeeklyFreeTemplate}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Şablonu Varsayılana Dön</span>
            </button>
          )}
        </div>

        {/* 7-Day Free-Time Template */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-bold text-primary">
              Haftalık Varsayılan Serbest Zaman Şablonu
            </h3>
            <span className="px-3 py-1 rounded-lg bg-accent-soft text-accent text-xs sm:text-sm font-bold font-mono tabular-nums">
              Haftalık toplam: {formatMinutesReadable(weeklyFreeTimeTotalMin)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {DAYS_OF_WEEK.map((day) => {
              const mins = effectiveFreeTemplate[day];
              const isWeekend = day === 'Cumartesi' || day === 'Pazar';
              return (
                <div
                  key={day}
                  className="rounded-xl border border-subtle bg-canvas p-3.5 space-y-2.5 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-primary">{day}</span>
                      <span className="ml-1.5 text-[11px] font-medium text-muted">
                        ({DAY_SHORT_LABELS[day]}{isWeekend ? ' · Hafta sonu' : ''})
                      </span>
                    </div>
                    <span className="text-sm font-bold font-mono tabular-nums text-accent shrink-0">
                      {mins === 0 ? '0 dk (Mola)' : formatMinutesReadable(mins)}
                    </span>
                  </div>

                  {isCoach ? (
                    <>
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleStepTemplateDayFreeTime(day, -30)}
                          disabled={mins <= 0}
                          aria-label={`${day} serbest zamanı 30 dk azalt`}
                          className="min-h-[40px] flex-1 px-2 rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover disabled:opacity-40 inline-flex items-center justify-center gap-1 text-xs font-semibold"
                        >
                          <Minus className="w-3.5 h-3.5" />
                          <span>30 dk</span>
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={720}
                          step={30}
                          inputMode="numeric"
                          aria-label={`${day} serbest zaman dakika`}
                          value={mins}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') return;
                            const parsed = Number(raw);
                            if (Number.isFinite(parsed)) {
                              handleTemplateDayFreeTimeChange(day, parsed);
                            }
                          }}
                          className="w-16 min-h-[40px] px-1.5 py-1 rounded-lg border border-subtle bg-surface text-center text-xs font-mono tabular-nums text-primary"
                        />
                        <button
                          type="button"
                          onClick={() => handleStepTemplateDayFreeTime(day, 30)}
                          disabled={mins >= 720}
                          aria-label={`${day} serbest zamanı 30 dk artır`}
                          className="min-h-[40px] flex-1 px-2 rounded-lg border border-subtle bg-surface text-primary hover:bg-surface-hover disabled:opacity-40 inline-flex items-center justify-center gap-1 text-xs font-semibold"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>30 dk</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {[0, 60, 120, 180, 240, 300, 360, 480, 600].map((chipMin) => {
                          const active = mins === chipMin;
                          return (
                            <button
                              key={chipMin}
                              type="button"
                              onClick={() => handleTemplateDayFreeTimeChange(day, chipMin)}
                              className={`min-h-[32px] px-2 py-0.5 rounded-md border text-[11px] font-semibold font-mono tabular-nums transition-colors ${
                                active
                                  ? 'bg-accent text-accent-fg border-accent'
                                  : 'bg-surface text-secondary border-subtle hover:text-primary hover:bg-surface-hover'
                              }`}
                            >
                              {chipMin === 0 ? '0 (Mola)' : `${chipMin / 60} sa`}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-muted">
                      Günlük serbest kapasite (salt okunur)
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Percentage Density Thresholds */}
        <div className="pt-4 border-t border-subtle space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-primary">
                Yüzdesel Yoğunluk Eşikleri (%)
              </h3>
              <p className="text-xs sm:text-sm text-muted mt-0.5">
                Planlı yükün günlük serbest zamana oranına göre renk ve geri bildirim bantları (0 &lt; Rahat &lt; Dengeli &lt; Yoğun ≤ 100).
              </p>
            </div>
            {isCoach && (
              <button
                type="button"
                onClick={handleResetDensityPctThresholds}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-accent/40 bg-accent-soft text-accent text-xs sm:text-sm font-semibold hover:opacity-90 whitespace-nowrap"
              >
                Varsayılan (%30 / %55 / %75)
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label
                htmlFor="density-pct-relaxed-input"
                className="block text-sm font-medium text-secondary mb-1"
              >
                Rahat ≤ %
              </label>
              <input
                id="density-pct-relaxed-input"
                type="text"
                inputMode="numeric"
                disabled={!isCoach}
                value={relaxedPctDraft}
                onChange={(e) => {
                  setRelaxedPctDraft(e.target.value);
                  setDensityPctError(null);
                }}
                className="w-full min-h-[42px] px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            <div>
              <label
                htmlFor="density-pct-balanced-input"
                className="block text-sm font-medium text-secondary mb-1"
              >
                Dengeli ≤ %
              </label>
              <input
                id="density-pct-balanced-input"
                type="text"
                inputMode="numeric"
                disabled={!isCoach}
                value={balancedPctDraft}
                onChange={(e) => {
                  setBalancedPctDraft(e.target.value);
                  setDensityPctError(null);
                }}
                className="w-full min-h-[42px] px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            <div>
              <label
                htmlFor="density-pct-busy-input"
                className="block text-sm font-medium text-secondary mb-1"
              >
                Yoğun ≤ %
              </label>
              <input
                id="density-pct-busy-input"
                type="text"
                inputMode="numeric"
                disabled={!isCoach}
                value={busyPctDraft}
                onChange={(e) => {
                  setBusyPctDraft(e.target.value);
                  setDensityPctError(null);
                }}
                className="w-full min-h-[42px] px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            <div>
              {isCoach ? (
                <button
                  type="button"
                  onClick={handleSaveDensityPctThresholds}
                  className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Yüzde Eşiklerini Kaydet
                </button>
              ) : (
                <div className="text-xs text-muted py-2">
                  Değiştirmek için Ebeveyn/Koç kilidini açın.
                </div>
              )}
            </div>
          </div>

          {densityPctError && (
            <div
              className="px-3.5 py-2.5 rounded-lg border text-sm font-medium flex items-center gap-2"
              style={{
                backgroundColor: 'var(--danger-soft)',
                borderColor: 'var(--danger)',
                color: 'var(--danger)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{densityPctError}</span>
            </div>
          )}

          {/* Colored 6-band Preview (Theme-Safe across all 8 themes) */}
          <div className="rounded-xl bg-canvas border border-subtle p-3.5 flex flex-wrap items-center gap-2">
            {(
              [
                { level: 'empty' as const, label: 'Boş %0' },
                {
                  level: 'relaxed' as const,
                  label: `Rahat %1–${parsedDensityPctPreview.relaxedMaxPct}`,
                },
                {
                  level: 'balanced' as const,
                  label: `Dengeli %${parsedDensityPctPreview.relaxedMaxPct + 1}–${parsedDensityPctPreview.balancedMaxPct}`,
                },
                {
                  level: 'busy' as const,
                  label: `Yoğun %${parsedDensityPctPreview.balancedMaxPct + 1}–${parsedDensityPctPreview.busyMaxPct}`,
                },
                {
                  level: 'very_busy' as const,
                  label:
                    parsedDensityPctPreview.busyMaxPct < 100
                      ? `Çok Yoğun %${parsedDensityPctPreview.busyMaxPct + 1}–100`
                      : 'Çok Yoğun %100',
                },
                { level: 'exceeded' as const, label: 'Aşıldı >%100' },
              ]
            ).map((band) => {
              const st = getDensityVisualStyle(band.level, data.settings.theme);
              return (
                <span
                  key={band.level}
                  className="px-2.5 py-1 rounded-md border text-xs font-semibold font-mono tabular-nums"
                  style={{
                    backgroundColor: st.bg,
                    borderColor: st.border,
                    color: st.text,
                  }}
                >
                  {band.label}
                </span>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3b. Daily Capacity Thresholds (Rahat / Dengeli / Yoğun — Coach PIN Protected) */}
      <section className="bg-surface border border-subtle rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-primary">
                Günlük Yoğunluk Eşikleri (dk)
              </h2>
              {!isCoach && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-surface-muted text-muted border border-subtle">
                  <Lock className="w-3 h-3" />
                  <span>Ebeveyn PIN Korumalı</span>
                </span>
              )}
            </div>
            <p className="text-sm text-muted mt-0.5">
              Soru Bankaları Hedef Gün Seçici ve akıllı kaydırma için günlük yoğunluk renk
              sınırlarını belirleyin.
            </p>
            <p className="text-xs font-mono text-secondary mt-1">
              Günlük ortalama hedef:{' '}
              <strong className="text-primary">{dailyTargetMin} dk</strong> (Haftalık hedef{' '}
              {weeklyGoalMin} dk ÷ 7)
            </p>
          </div>

          {isCoach && (
            <button
              type="button"
              onClick={handleSuggestCapacityFromWeekly}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-accent/40 bg-accent-soft text-accent text-xs sm:text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              Haftalık Hedeften Öner (÷7)
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
          <div>
            <label
              htmlFor="capacity-rahat-input"
              className="block text-sm font-medium text-secondary mb-1"
            >
              Rahat üst sınırı (dk)
            </label>
            <input
              id="capacity-rahat-input"
              type="text"
              inputMode="numeric"
              disabled={!isCoach}
              value={rahatDraft}
              onChange={(e) => {
                setRahatDraft(e.target.value);
                setCapacityError(null);
              }}
              className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>

          <div>
            <label
              htmlFor="capacity-dengeli-input"
              className="block text-sm font-medium text-secondary mb-1"
            >
              Dengeli üst sınırı (dk)
            </label>
            <input
              id="capacity-dengeli-input"
              type="text"
              inputMode="numeric"
              disabled={!isCoach}
              value={dengeliDraft}
              onChange={(e) => {
                setDengeliDraft(e.target.value);
                setCapacityError(null);
              }}
              className="w-full px-3 py-2 text-base font-mono tabular-nums rounded-lg border border-subtle bg-canvas text-primary disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-1 flex items-center gap-2">
            {isCoach ? (
              <button
                type="button"
                onClick={handleSaveCapacityThresholds}
                className="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-lg bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold transition-colors whitespace-nowrap"
              >
                Eşikleri Kaydet
              </button>
            ) : (
              <div className="text-xs text-muted">
                Değiştirmek için Ebeveyn/Koç kilidini açın.
              </div>
            )}
          </div>
        </div>

        {capacityError && (
          <div
            className="px-3.5 py-2.5 rounded-lg border text-sm font-medium flex items-center gap-2"
            style={{
              backgroundColor: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)',
            }}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{capacityError}</span>
          </div>
        )}

        {/* Live Threshold Preview */}
        <div className="rounded-xl bg-canvas border border-subtle px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
          <span className="font-mono tabular-nums text-primary font-medium">
            0–{parsedCapacityPreview.rahatMaxMin} dk Rahat ·{' '}
            {parsedCapacityPreview.rahatMaxMin + 1}–{parsedCapacityPreview.dengeliMaxMin} dk
            Dengeli · {parsedCapacityPreview.dengeliMaxMin + 1}+ dk Yoğun
          </span>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="px-2 py-0.5 rounded-md border border-emerald-500/45 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
              Rahat
            </span>
            <span className="px-2 py-0.5 rounded-md border border-amber-500/55 bg-amber-500/10 text-amber-700 dark:text-amber-300">
              Dengeli
            </span>
            <span className="px-2 py-0.5 rounded-md border border-rose-500/55 bg-rose-500/10 text-rose-700 dark:text-rose-300">
              Yoğun
            </span>
          </div>
        </div>
      </section>

      {/* 4. Editable 5-Season Roadmap with Live Date Validation */}
      <section className="bg-surface border border-subtle rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-primary">5 Sezonluk Yol Haritası</h2>
            <p className="text-sm text-muted mt-0.5">
              Etap isimlerini, alt başlıklarını ve tarih aralıklarını ihtiyacınıza göre düzenleyin.
            </p>
          </div>
          {isCoach && (
            <button
              type="button"
              onClick={handleResetSeasons}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
            >
              <RotateCcw className="w-4 h-4" />
              Varsayılan Tarihlere Dön
            </button>
          )}
        </div>

        {seasonWarnings.length > 0 && (
          <div
            className="px-4 py-3 rounded-xl border text-sm font-medium flex items-start gap-2"
            style={{
              backgroundColor: 'var(--warning-soft)',
              color: 'var(--warning)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Sezon tarihlerinde {seasonWarnings.length} tutarsızlık veya çakışma tespit edildi. Lütfen aşağıdaki işaretli satırları kontrol edin.
            </span>
          </div>
        )}

        <div className="divide-y divide-[var(--border-subtle)]">
          {data.settings.seasons.map((season) => {
            const warnings = seasonWarningMap.get(season.id) || [];
            return (
              <div key={season.id} className="py-3.5 space-y-2">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <input
                    type="text"
                    disabled={!isCoach}
                    value={season.name}
                    onChange={(e) => handleSeasonChange(season.id, 'name', e.target.value)}
                    aria-label="Sezon adı"
                    className="md:col-span-4 px-3 py-2 text-base font-medium rounded-lg border border-subtle bg-canvas text-primary disabled:opacity-60"
                  />
                  <input
                    type="text"
                    disabled={!isCoach}
                    value={season.subtitle}
                    onChange={(e) => handleSeasonChange(season.id, 'subtitle', e.target.value)}
                    aria-label="Sezon alt başlığı"
                    className="md:col-span-4 px-3 py-2 text-base rounded-lg border border-subtle bg-canvas text-secondary disabled:opacity-60"
                  />
                  <input
                    type="date"
                    disabled={!isCoach}
                    value={season.startDate}
                    onChange={(e) => handleSeasonChange(season.id, 'startDate', e.target.value)}
                    aria-label="Başlangıç tarihi"
                    className={`md:col-span-2 px-2.5 py-2 text-sm font-mono tabular-nums rounded-lg border bg-canvas text-primary disabled:opacity-60 ${
                      warnings.length > 0 ? 'border-amber-500' : 'border-subtle'
                    }`}
                  />
                  <input
                    type="date"
                    disabled={!isCoach}
                    value={season.endDate}
                    onChange={(e) => handleSeasonChange(season.id, 'endDate', e.target.value)}
                    aria-label="Bitiş tarihi"
                    className={`md:col-span-2 px-2.5 py-2 text-sm font-mono tabular-nums rounded-lg border bg-canvas text-primary disabled:opacity-60 ${
                      warnings.length > 0 ? 'border-amber-500' : 'border-subtle'
                    }`}
                  />
                </div>
                {warnings.length > 0 && (
                  <div className="flex flex-col gap-1 text-xs font-medium" style={{ color: 'var(--warning)' }}>
                    {warnings.map((msg, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{msg}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Parent / Coach PIN Security (Coach mode only) */}
      {isCoach && (
        <section className="bg-surface border border-subtle rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-accent" />
              <div>
                <h2 className="text-lg font-bold text-primary">Ebeveyn / Koç PIN Güvenliği</h2>
                <p className="text-sm text-muted mt-0.5">
                  PIN yalnızca tuzlanmış SHA-256 özeti olarak saklanır; sekme kapandığında kilit otomatik devreye girer.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLockCoachSession}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover"
            >
              <Lock className="w-4 h-4" />
              <span>Şimdi Kilitle (Öğrenci Modu)</span>
            </button>
          </div>

          <form onSubmit={handleChangePin} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            {data.settings.parentPinHash && (
              <div>
                <label className="block text-sm font-medium text-secondary mb-1">
                  Mevcut PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="off"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(sanitizePinInput(e.target.value))}
                  placeholder="••••"
                  className="w-full px-3 py-2 text-base font-mono rounded-lg border border-subtle bg-canvas text-primary"
                />
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Yeni PIN (4–6 rakam)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoComplete="off"
                value={newPin}
                onChange={(e) => setNewPin(sanitizePinInput(e.target.value))}
                placeholder="••••"
                className="w-full px-3 py-2 text-base font-mono rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-secondary mb-1">
                Yeni PIN Tekrar
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoComplete="off"
                value={confirmNewPin}
                onChange={(e) => setConfirmNewPin(sanitizePinInput(e.target.value))}
                placeholder="••••"
                className="w-full px-3 py-2 text-base font-mono rounded-lg border border-subtle bg-canvas text-primary"
              />
            </div>
            <button
              type="submit"
              disabled={pinBusy}
              className="px-4 py-2 text-sm sm:text-base font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-60 transition-colors"
            >
              {pinBusy ? 'Kaydediliyor...' : 'PIN Değiştir'}
            </button>
          </form>

          <p className="text-xs text-muted leading-relaxed">
            Not: Bu PIN yalnızca arayüz koruması içindir. PIN unutulursa Firebase Console üzerinden{' '}
            <span className="font-mono text-secondary">kocumBenim/ortakAlan</span> dokümanındaki{' '}
            <span className="font-mono text-secondary">settings.parentPinHash</span> alanı silinerek sıfırlanabilir.
          </p>
        </section>
      )}

      {/* 6. Cloud Account, Backup Reminder & Data Management */}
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
            ? 'Verilerin Firebase Firestore ortak çalışma alanında (kocumBenim/ortakAlan) eşzamanlı yazma korumasıyla gerçek zamanlı senkronize edilir. Düzenli aralıklarla JSON yedeği alman önerilir.'
            : 'Şu an çevrimdışı yerel moddasın; verilerin yalnızca bu tarayıcıda (localStorage) saklanır. JSON yedeği alabilir veya Google hesabınla bulut senkronizasyonuna geçebilirsin.'}
        </p>

        {/* Single-line calm session persistence status */}
        <p className="text-xs sm:text-sm text-muted">
          Bu cihazda oturum durumu:{' '}
          <strong className="text-primary font-semibold">
            {rememberDevice
              ? 'Kalıcı (çıkış yapana kadar hatırlanır)'
              : 'Yalnızca bu oturum'}
          </strong>
        </p>

        {showIosSafariHint && (
          <div
            className="px-3.5 py-2.5 rounded-xl border border-subtle text-xs sm:text-sm flex items-start gap-2 leading-relaxed"
            style={{
              backgroundColor: 'var(--info-soft)',
              color: 'var(--info)',
            }}
          >
            <Smartphone className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              iPhone&apos;da daha kalıcı oturum için Paylaş → Ana Ekrana Ekle üzerinden açıp giriş yapın.
            </span>
          </div>
        )}

        {/* Subtle Backup Reminder */}
        {backupStatus.shouldRemind && (
          <div
            className="px-4 py-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-sm"
            style={{
              backgroundColor: 'var(--warning-soft)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--warning)',
            }}
          >
            <span className="font-medium">
              {backupStatus.daysSinceBackup === null
                ? 'Henüz JSON yedeği alınmadı — kayıtlarını güvenceye almak için yedek alabilirsin.'
                : `Son yedek: ${backupStatus.daysSinceBackup} gün önce — yeni kayıtların için güncel yedek alabilirsin.`}
            </span>
            <button
              type="button"
              onClick={onExportJSON}
              className="px-3 py-1 rounded-md text-xs sm:text-sm font-semibold border border-current hover:opacity-85 whitespace-nowrap"
            >
              Yedek Al
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExportJSON}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm sm:text-base font-medium rounded-lg bg-accent hover:bg-accent-hover text-accent-fg transition-colors"
          >
            <Download className="w-4 h-4" />
            Verileri JSON Olarak Dışa Aktar
          </button>

          {isCoach && (
            <>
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
                onChange={handleImportFileSelected}
                className="hidden"
              />
            </>
          )}
        </div>

        {/* Validated JSON Import Confirmation Summary */}
        {isCoach && importPreview && (
          <div className="p-4 rounded-xl bg-canvas border border-accent space-y-3">
            <div className="text-sm sm:text-base text-primary font-semibold">
              JSON Yedeği Doğrulandı — Yükleme Onayı
            </div>
            <p className="text-sm text-secondary leading-relaxed">
              Yedek dosyasında{' '}
              <strong className="text-primary">{importPreview.summary.studyCount} çalışma</strong>,{' '}
              <strong className="text-primary">{importPreview.summary.mockCount} deneme</strong>,{' '}
              <strong className="text-primary">{importPreview.summary.writtenCount} yazılı</strong>,{' '}
              <strong className="text-primary">{importPreview.summary.readingCount} okuma kaydı</strong>
              {importPreview.summary.completedBooksCount > 0 ? (
                <>
                  {' '}ve{' '}
                  <strong className="text-primary">
                    {importPreview.summary.completedBooksCount} bitirilen kitap
                  </strong>
                </>
              ) : null}{' '}
              bulundu. Mevcut verilerin üzerine yazılsın mı?
            </p>
            <p className="text-xs text-muted">
              Güvenlik gereği dosyadaki olası API anahtarı alanları otomatik temizlendi.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="px-3.5 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={confirmImportJSON}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg"
              >
                Evet, Üzerine Yaz
              </button>
            </div>
          </div>
        )}

        {/* Red-bordered Danger Zone (ONLY visible when PIN-unlocked in Coach mode) */}
        {isCoach && (
          <div className="mt-4 p-5 rounded-xl border-2 border-red-500/45 bg-red-500/5 space-y-4">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-red-700 dark:text-red-400">
                  Tehlikeli İşlemler (Yalnızca Ebeveyn / Koç)
                </h3>
                <p className="text-sm text-secondary mt-0.5">
                  Aşağıdaki işlemler mevcut çalışma ve sınav kayıtlarının tamamını değiştirir veya kalıcı olarak temizler. İşlem öncesi JSON yedeği almanız önerilir.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setCleanStep(0);
                  setConfirmDemo(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-red-500/40 bg-surface text-red-700 dark:text-red-400 hover:bg-red-500/10 transition-colors"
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
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-red-500/40 bg-surface text-red-700 dark:text-red-400 hover:bg-red-500/10 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Gerçek Kullanıma Başla (Verileri Temizle)
              </button>
            </div>

            {/* Inline confirmation for Demo Load */}
            {confirmDemo && (
              <div className="p-4 rounded-xl bg-surface border border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                    className="px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white"
                  >
                    Örnek Veriyi Yükle
                  </button>
                </div>
              </div>
            )}

            {/* 2-Step Double Confirmation for Smart Reset */}
            {cleanStep === 1 && (
              <div className="p-4 rounded-xl bg-surface border border-red-500/40 space-y-3">
                <div className="space-y-1.5 text-sm text-secondary leading-relaxed">
                  <div className="text-base font-bold text-primary">
                    1. Adım / 2 — Akıllı Sıfırlama Özeti
                  </div>
                  <p>
                    <strong className="text-primary">Temizlenecekler:</strong> Tüm çalışma ve okuma kayıtları, deneme sonuçları, okul yazılıları, haftalık plan görevleri, dinlenme günleri, koç notları, YZ sohbet geçmişi ve günlük enerji/seri geçmişi.
                  </p>
                  <p>
                    <strong className="text-primary">Korunacaklar:</strong> Seçili tema, PIN kilidin, 5 sezonluk yol haritası, hedef hız bantları, haftalık hedefler, hedef okul vizyon kartı, yerel Gemini API anahtarın ve tüm LGS Cephaneliği kartları (&ldquo;Yeni&rdquo; durumunda).
                  </p>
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
                    className="px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white"
                  >
                    Devam Et (Son Onay)
                  </button>
                </div>
              </div>
            )}

            {cleanStep === 2 && (
              <div className="p-4 rounded-xl border border-red-500 bg-red-500/10 space-y-3">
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
                    className="px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white"
                  >
                    Evet, Kalıcı Olarak Temizle
                  </button>
                </div>
              </div>
            )}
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

      {/* 7. Collapsed-by-default Advanced Local AI Connection (Moved to very bottom) */}
      <details className="group bg-surface border border-subtle rounded-xl">
        <summary className="cursor-pointer list-none px-6 py-4 flex items-center justify-between gap-3 select-none">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-5 h-5 text-accent shrink-0" />
            <span className="text-base sm:text-lg font-bold text-primary">
              Gelişmiş / Yerel Yapay Zeka Bağlantısı
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className="px-2.5 py-0.5 rounded-md text-xs font-semibold border"
              style={
                savedApiKeyExists
                  ? {
                      backgroundColor: 'var(--success-soft)',
                      color: 'var(--success)',
                      borderColor: 'var(--border-subtle)',
                    }
                  : {
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-muted)',
                      borderColor: 'var(--border-subtle)',
                    }
              }
            >
              {savedApiKeyExists ? 'Tanımlı' : 'Tanımlı değil'}
            </span>
            <ChevronDown className="w-4 h-4 text-muted transition-transform group-open:rotate-180" />
          </div>
        </summary>

        <div className="px-6 pb-6 pt-2 border-t border-subtle space-y-4">
          <p className="text-sm text-secondary leading-relaxed">
            Gemini YZ Koç, Hızlı Metin Ayrıştırma, Yazılı Stratejisti ve LGS Cephaneliği kart üretimi doğrudan tarayıcından çalışır. Anahtarın{' '}
            <strong className="text-primary font-semibold">
              yalnızca bu cihazın tarayıcısında (localStorage)
            </strong>{' '}
            saklanır; buluta (Firestore) veya JSON yedeklerine asla gönderilmez.
          </p>

          {isStandalone && !savedApiKeyExists && (
            <p className="text-xs text-muted leading-relaxed">
              Ana ekrandan uygulama (PWA) olarak açtığınızda tarayıcıdan ayrı bir yerel depolama alanı kullanılır; API anahtarını bu uygulama penceresinde bir kez daha girmeniz gerekir.
            </p>
          )}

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
        </div>
      </details>
    </div>
  );
};
