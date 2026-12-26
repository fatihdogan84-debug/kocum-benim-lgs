import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  BookMarked,
  BookOpenCheck,
  CalendarDays,
  Cloud,
  GraduationCap,
  Laptop,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import {
  applyAuthPersistence,
  auth,
  googleProvider,
  loadRememberDevicePref,
  saveRememberDevicePref,
} from './firebase';
import {
  AppData,
  MockExamTaskPrefill,
  NavTab,
  StudyType,
  Subject,
  UserRole,
} from './types';
import {
  applyLocalMutationMeta,
  cloudStorageService,
  sanitizeForFirestore,
  storageService,
} from './services/storageService';
import { createCleanData, createDemoData } from './data/demoData';
import {
  formatTurkishLongDate,
  getActiveSeasonInfo,
  getDaysToLgs,
  getTodayISO,
  resolvePlannerTaskDateISO,
} from './utils/calculations';
import {
  dispatchNtfyIntent,
  getTodayPlannedTasksStatus,
  NtfyPendingIntent,
} from './utils/ntfyService';
import {
  isCoachSessionUnlocked,
  isMobileDevice,
  isStandalonePWA,
  setCoachSessionUnlocked,
} from './utils/pinSecurity';
import { LoginScreen } from './components/LoginScreen';
import { ParentPinModal } from './components/ParentPinModal';
import { DashboardView } from './components/DashboardView';
import { StudyLogView } from './components/StudyLogView';
import { PlannerView } from './components/PlannerView';
import { QuestionBanksView } from './components/QuestionBanksView';
import { WrittenExamsView } from './components/WrittenExamsView';
import { MockExamsView } from './components/MockExamsView';
import { ArsenalView } from './components/ArsenalView';
import { AiCoachView } from './components/AiCoachView';
import { SettingsView } from './components/SettingsView';
import { PeriodSummaryModal } from './components/PeriodSummaryModal';
import { FocusTimerOverlay, FocusTimerState } from './components/FocusTimerOverlay';
import {
  TaskCompletionContext,
  TaskCompletionPayload,
} from './components/TaskCompletionModal';
import { CelebrationEvent, MicroCelebration } from './components/MicroCelebration';
import { syncCompleteTaskWithResultInAppData } from './services/questionBankSync';
import {
  applyThemeToDocument,
  CustomThemeConfig,
  DeviceUiPrefs,
  getAvatarOption,
  loadDeviceUiPrefs,
  loadPersonalizationPrefs,
  PersonalizationPrefs,
  PlannerDesktopViewMode,
  playSuccessDing,
  saveDeviceUiPrefs,
  savePersonalizationPrefs,
} from './utils/personalization';

type AppMode = 'loading' | 'login' | 'unauthorized' | 'onboarding' | 'cloud' | 'local';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Ana Panel', shortLabel: 'Özet', icon: LayoutDashboard },
  { id: 'study-log', label: 'Çalışma & Okuma', shortLabel: 'Kayıt', icon: NotebookPen },
  { id: 'planner', label: 'Haftalık Plan', shortLabel: 'Plan', icon: CalendarDays },
  { id: 'question-banks', label: 'Soru Bankaları', shortLabel: 'Banka', icon: BookMarked },
  { id: 'written-exams', label: 'Okul Yazılıları', shortLabel: 'Yazılı', icon: BookOpenCheck },
  { id: 'mock-exams', label: 'Deneme & Analiz', shortLabel: 'Deneme', icon: BarChart3 },
  { id: 'arsenal', label: 'LGS Cephaneliği', shortLabel: 'Cephane', icon: Layers },
  { id: 'ai-coach', label: 'Gemini YZ Koç', shortLabel: 'YZ Koç', icon: Sparkles },
  { id: 'settings', label: 'Ayarlar & Tema', shortLabel: 'Ayarlar', icon: Settings },
];

export default function App() {
  const [data, setData] = useState<AppData>(() => storageService.load());
  const [viewRole, setViewRole] = useState<UserRole>(() => {
    const initial = storageService.load();
    return isCoachSessionUnlocked() && Boolean(initial.settings.parentPinHash)
      ? 'coach'
      : 'student';
  });
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [periodSummaryOpen, setPeriodSummaryOpen] = useState(false);
  const [qbAssignedNonce, setQbAssignedNonce] = useState(0);
  const [readingArchiveNonce, setReadingArchiveNonce] = useState(0);
  const [focusWrittenExamId, setFocusWrittenExamId] = useState<string | null>(null);
  const [focusWrittenExamNonce, setFocusWrittenExamNonce] = useState(0);
  const [mockExamPrefill, setMockExamPrefill] = useState<MockExamTaskPrefill | null>(null);
  const [focusMockExamId, setFocusMockExamId] = useState<string | null>(null);
  const [focusMockExamNonce, setFocusMockExamNonce] = useState(0);
  const [celebration, setCelebration] = useState<CelebrationEvent | null>(null);
  const [rememberDevice, setRememberDevice] = useState<boolean>(() =>
    loadRememberDevicePref()
  );
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [cloudTransientNotice, setCloudTransientNotice] = useState<string | null>(null);

  const handleToggleRememberDevice = (next: boolean) => {
    setRememberDevice(next);
    saveRememberDevicePref(next);
  };
  const [personalization, setPersonalization] = useState<PersonalizationPrefs>(() =>
    loadPersonalizationPrefs()
  );
  const [deviceUiPrefs, setDeviceUiPrefs] = useState<DeviceUiPrefs>(() =>
    loadDeviceUiPrefs()
  );

  const handleUpdatePersonalization = (patch: Partial<PersonalizationPrefs>) => {
    setPersonalization((prev) => {
      const next = { ...prev, ...patch };
      savePersonalizationPrefs(next);
      return next;
    });
  };

  const handleUpdateDeviceUiPrefs = (patch: Partial<DeviceUiPrefs>) => {
    setDeviceUiPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveDeviceUiPrefs(next);
      return next;
    });
  };

  const handleCelebrate = (message: string, subtitle?: string) => {
    if (personalization.soundEnabled) {
      playSuccessDing(Boolean(subtitle));
    }
    if (personalization.confettiEnabled) {
      setCelebration({ id: Date.now() + Math.random(), message, subtitle });
    }
  };

  // In-memory Focus Timer state (never written to localStorage/Firestore on discard -> zero zombie lock)
  const [focusTimer, setFocusTimer] = useState<FocusTimerState>({
    seconds: 0,
    running: false,
    viewMode: 'closed',
    subject: 'Matematik',
    studyType: 'Test / Soru Çözümü',
    topic: '',
    taskContext: null,
  });
  const [transferredTimerDuration, setTransferredTimerDuration] = useState<{
    minutes: number;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    if (!focusTimer.running) return;
    const interval = window.setInterval(() => {
      setFocusTimer((prev) =>
        prev.running ? { ...prev, seconds: prev.seconds + 1 } : prev
      );
    }, 1000);
    return () => window.clearInterval(interval);
  }, [focusTimer.running]);

  const handleOpenFocusTimer = (ctx: {
    subject: Subject;
    studyType: StudyType;
    topic: string;
    startRunning?: boolean;
  }) => {
    setFocusTimer((prev) => ({
      ...prev,
      subject: ctx.subject,
      studyType: ctx.studyType,
      topic: ctx.topic,
      running: ctx.startRunning ?? true,
      viewMode: 'fullscreen',
      taskContext: null,
    }));
  };

  const handleStartTaskTimer = (ctx: TaskCompletionContext) => {
    const startKey = `${ctx.taskId || ctx.sourceTestId || ctx.taskTitle}::${getTodayISO()}`;
    if (!notifiedTaskStartKeysRef.current.has(startKey)) {
      notifiedTaskStartKeysRef.current.add(startKey);
      void dispatchNtfyIntent(
        {
          type: 'task_started',
          subject: ctx.subject,
          isMockExam: ctx.taskKind === 'mock_exam',
          taskTitle: ctx.taskTitle,
          estimatedMinutes: ctx.estimatedMinutes,
        },
        data,
        viewRole === 'coach'
      );
    }
    setFocusTimer({
      seconds: 0,
      running: true,
      viewMode: 'fullscreen',
      subject: ctx.subject,
      studyType: ctx.isWrittenExamPrep
        ? 'Yazılı Hazırlık / Açık Uçlu'
        : 'Test / Soru Çözümü',
      topic: ctx.taskTitle,
      taskContext: ctx,
    });
  };

  const handleDiscardFocusTimer = () => {
    setFocusTimer((prev) => ({
      ...prev,
      seconds: 0,
      running: false,
      viewMode: 'closed',
      taskContext: null,
    }));
  };

  const handleResetFocusTimer = () => {
    setFocusTimer((prev) => ({
      ...prev,
      seconds: 0,
      running: false,
    }));
  };

  const handleFinishFocusTimer = (minutes: number) => {
    const safeMinutes = Math.max(1, Math.round(minutes));
    setFocusTimer((prev) => ({
      ...prev,
      seconds: 0,
      running: false,
      viewMode: 'closed',
      taskContext: null,
    }));
    setTransferredTimerDuration({ minutes: safeMinutes, nonce: Date.now() });
    setActiveTab('study-log');
  };

  const handleCompleteTaskFromTimer = (payload: TaskCompletionPayload) => {
    const todayStatusBefore = getTodayPlannedTasksStatus(data);
    const matchedTask = data.plannerTasks.find(
      (t) =>
        (payload.context.taskId && t.id === payload.context.taskId) ||
        (payload.context.sourceTestId && t.sourceTestId === payload.context.sourceTestId)
    );
    const alreadyCompleted = Boolean(matchedTask?.completed);
    const taskDateISO =
      payload.context.assignedDateISO ||
      (matchedTask ? resolvePlannerTaskDateISO(matchedTask, todayStatusBefore.todayISO) : undefined);

    if (!alreadyCompleted) {
      handleQueueNtfyIntent({
        type: 'planned_task_completed',
        subject: payload.context.subject,
        taskTitle: payload.context.taskTitle,
        durationMinutes: payload.durationMinutes,
        correct: payload.correct,
        wrong: payload.wrong,
        blank: payload.blank,
        isNonQuestion: payload.isNonQuestion,
        taskDateISO,
        wasTodayAllDoneBefore: todayStatusBefore.allDone,
      });
    }

    handleUpdateData((prev) =>
      syncCompleteTaskWithResultInAppData(prev, {
        taskId: payload.context.taskId,
        sourceTestId: payload.context.sourceTestId,
        taskTitle: payload.context.taskTitle,
        subject: payload.context.subject,
        questionCount: payload.context.questionCount,
        durationMinutes: payload.durationMinutes,
        correct: payload.correct,
        wrong: payload.wrong,
        blank: payload.blank,
        isNonQuestion: payload.isNonQuestion,
        isWrittenExamPrep: payload.context.isWrittenExamPrep,
        testMeta: payload.context.testMeta,
      })
    );
    setFocusTimer((prev) => ({
      ...prev,
      seconds: 0,
      running: false,
      viewMode: 'closed',
      taskContext: null,
    }));
    const subtitle = payload.isNonQuestion
      ? `${payload.durationMinutes} dk çalışma kaydedildi`
      : `${payload.durationMinutes} dk · ${payload.correct ?? 0}D / ${payload.wrong ?? 0}Y kaydedildi`;
    handleCelebrate('Görev tamamlandı!', subtitle);
  };

  const handleOpenMockExams = (examId?: string) => {
    if (examId) {
      setFocusMockExamId(examId);
      setFocusMockExamNonce((n) => n + 1);
    }
    setActiveTab('mock-exams');
  };

  const handleOpenMockExamEntry = (prefill: Omit<MockExamTaskPrefill, 'nonce'>) => {
    setMockExamPrefill({
      ...prefill,
      nonce: Date.now(),
    });
    setActiveTab('mock-exams');
  };

  const handleFinishMockExamTaskFromTimer = (
    ctx: TaskCompletionContext,
    elapsedMinutes: number
  ) => {
    setFocusTimer((prev) => ({
      ...prev,
      seconds: 0,
      running: false,
      viewMode: 'closed',
      taskContext: null,
    }));
    handleOpenMockExamEntry({
      taskId: ctx.taskId,
      name: ctx.taskTitle,
      date: ctx.assignedDateISO || getTodayISO(),
      examType: ctx.examType || 'standard_lgs',
      plannedQuestions: ctx.questionCount,
      durationMinutes: Math.max(1, Math.round(elapsedMinutes)),
      note: ctx.note,
    });
  };

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [appMode, setAppMode] = useState<AppMode>('loading');
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Prevents Firestore onSnapshot echoes and premature pre-snapshot cloud writes
  const lastSyncedJsonRef = useRef<string>('');
  const initialSnapshotReceivedRef = useRef<boolean>(false);
  const pendingForceReplaceRef = useRef<boolean>(false);
  const localPreviewRequestedRef = useRef<boolean>(false);

  // Post-commit ntfy.sh notification queue (dispatched strictly after Firestore save succeeds)
  const pendingNtfyIntentsRef = useRef<
    Array<{ intent: NtfyPendingIntent; isParentUnlocked: boolean }>
  >([]);
  const notifiedTaskStartKeysRef = useRef<Set<string>>(new Set());

  const handleQueueNtfyIntent = (intent: NtfyPendingIntent) => {
    pendingNtfyIntentsRef.current.push({
      intent,
      isParentUnlocked: viewRole === 'coach',
    });
  };

  const handleImmediateNtfyIntent = (intent: NtfyPendingIntent) => {
    void dispatchNtfyIntent(intent, data, viewRole === 'coach');
  };

  const effectiveTheme = deviceUiPrefs.customThemeEnabled
    ? ('custom' as const)
    : data.settings.theme;

  // Keep document theme, custom CSS variables & browser theme-color synced immediately
  useEffect(() => {
    applyThemeToDocument(effectiveTheme, deviceUiPrefs.customTheme);
  }, [effectiveTheme, deviceUiPrefs.customTheme]);

  // Keep device-local background texture attribute synced
  useEffect(() => {
    document.documentElement.setAttribute('data-bg-texture', personalization.bgTexture);
  }, [personalization.bgTexture]);

  // If parentPinHash was removed (e.g., reset in Firebase Console), relock coach view safely
  useEffect(() => {
    if (!data.settings.parentPinHash && viewRole === 'coach') {
      setCoachSessionUnlocked(false);
      setViewRole('student');
    }
  }, [data.settings.parentPinHash, viewRole]);

  const isMobileOrPwa = useMemo(() => isStandalonePWA() || isMobileDevice(), []);
  const isIosSafariBrowser = useMemo(() => {
    try {
      if (typeof navigator === 'undefined') return false;
      const ua = navigator.userAgent || '';
      const isIos = /iPad|iPhone|iPod/.test(ua);
      return isIos && !isStandalonePWA();
    } catch {
      return false;
    }
  }, []);

  // Process returning Google signInWithRedirect result on mobile/PWA mount
  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      const code = (err as { code?: string })?.code || '';
      if (!code || code === 'auth/no-auth-event') return;
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'Bu alan adı Firebase yetkili alan adları listesinde değil. Canlı sitede (GitHub Pages) giriş yapabilir veya Yerel Modu kullanabilirsiniz.'
        );
      } else {
        setAuthError(
          'Yönlendirme ile giriş tamamlanamadı. Lütfen tekrar deneyin veya Yerel Modu kullanın.'
        );
      }
    });
  }, []);

  // Listen to Firebase Auth state & bind Firestore real-time listener for shared doc
  useEffect(() => {
    let unsubscribeFirestore: (() => void) | null = null;
    let settledInitialAuth = false;

    // Timeout safeguard so authLoading never deadlocks on restricted/offline environments
    const authReadyTimeout = window.setTimeout(() => {
      if (settledInitialAuth) return;
      settledInitialAuth = true;
      setAuthLoading(false);
      if (!auth.currentUser) {
        setAppMode(localPreviewRequestedRef.current ? 'local' : 'login');
      }
    }, 7000);

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (!settledInitialAuth) {
        settledInitialAuth = true;
        window.clearTimeout(authReadyTimeout);
        setAuthLoading(false);
      }

      if (unsubscribeFirestore) {
        unsubscribeFirestore();
        unsubscribeFirestore = null;
      }

      initialSnapshotReceivedRef.current = false;
      setFirebaseUser(user);
      setAuthError(null);
      setCloudTransientNotice(null);

      if (!user) {
        if (localPreviewRequestedRef.current) {
          setAppMode('local');
        } else {
          setAppMode('login');
        }
        return;
      }

      // Signed in -> subscribe to shared cloud document kocumBenim/ortakAlan
      localPreviewRequestedRef.current = false;
      setAppMode('loading');

      unsubscribeFirestore = cloudStorageService.subscribe({
        onData: (remoteData) => {
          initialSnapshotReceivedRef.current = true;
          lastSyncedJsonRef.current = JSON.stringify(sanitizeForFirestore(remoteData));
          setCloudTransientNotice(null);
          setData(remoteData);
          setAppMode('cloud');
        },
        onEmpty: () => {
          initialSnapshotReceivedRef.current = true;
          setCloudTransientNotice(null);
          setAppMode('onboarding');
        },
        onPermissionDenied: () => {
          initialSnapshotReceivedRef.current = false;
          setCloudTransientNotice(null);
          setAppMode('unauthorized');
        },
        onError: () => {
          // Never auto-sign-out or kick back to login on transient network/offline errors
          if (!initialSnapshotReceivedRef.current) {
            setData(storageService.load());
          }
          setCloudTransientNotice(
            'Bağlantı zayıf veya çevrimdışı — önbellekteki kayıtlar gösteriliyor; bağlantı gelince senkronizasyon devam eder.'
          );
          setAppMode('cloud');
        },
      });
    });

    return () => {
      window.clearTimeout(authReadyTimeout);
      if (unsubscribeFirestore) unsubscribeFirestore();
      unsubscribeAuth();
    };
  }, []);

  // Persist mutations cleanly depending on active mode (cloud vs local)
  useEffect(() => {
    if (appMode === 'local') {
      storageService.save(data);
      const queuedLocal = pendingNtfyIntentsRef.current.splice(0);
      for (const item of queuedLocal) {
        void dispatchNtfyIntent(item.intent, data, item.isParentUnlocked);
      }
      return;
    }

    // Never allow automatic cloud writes before the initial onSnapshot completes
    if (appMode === 'cloud' && initialSnapshotReceivedRef.current) {
      const currentJson = JSON.stringify(sanitizeForFirestore(data));
      if (currentJson === lastSyncedJsonRef.current) {
        return;
      }
      lastSyncedJsonRef.current = currentJson;
      const forceReplace = pendingForceReplaceRef.current;
      pendingForceReplaceRef.current = false;
      const queuedForCommit = pendingNtfyIntentsRef.current.splice(0);

      cloudStorageService
        .save(data, { forceReplace })
        .then((committed) => {
          const committedJson = JSON.stringify(sanitizeForFirestore(committed));
          lastSyncedJsonRef.current = committedJson;
          setData((prev) => {
            // Only update state if transaction merged newer remote changes or bumped _rev
            if (JSON.stringify(sanitizeForFirestore(prev)) === committedJson) {
              return prev;
            }
            return committed;
          });
          // Send ntfy notifications strictly AFTER Firestore save succeeds
          for (const item of queuedForCommit) {
            void dispatchNtfyIntent(item.intent, committed, item.isParentUnlocked);
          }
        })
        .catch((err) => {
          const code = (err as { code?: string })?.code;
          if (code === 'permission-denied') {
            setAppMode('unauthorized');
          }
        });
    }
  }, [data, appMode]);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await applyAuthPersistence(rememberDevice);
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError(
          'Google giriş penceresi kapatıldı. Tekrar deneyebilir veya mobil/PWA cihazdaysan "Yönlendirme ile Giriş Yap" seçeneğini kullanabilirsin.'
        );
      } else if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        if (isStandalonePWA() || isMobileDevice()) {
          try {
            await applyAuthPersistence(rememberDevice);
            await signInWithRedirect(auth, googleProvider);
            return;
          } catch {
            // Fall through to Turkish guidance
          }
        }
        setAuthError(
          'Tarayıcı açılır pencereyi engelledi. Alttaki "Yönlendirme ile Giriş Yap (Mobil / PWA)" butonunu deneyebilir veya test için Çevrimdışı Önizleme (Yerel Mod) kullanabilirsin.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'Bu alan adı Firebase Authentication yetkili alan adları listesinde değil. Canlı GitHub Pages alan adınızı Firebase Console > Authentication > Settings > Authorized domains bölümüne ekleyin; burada test için Yerel Modu kullanabilirsiniz.'
        );
      } else {
        setAuthError(
          err instanceof Error ? err.message : 'Google ile giriş sırasında bir hata oluştu.'
        );
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleRedirectLogin = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await applyAuthPersistence(rememberDevice);
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'Bu alan adı Firebase Authentication yetkili alan adları listesinde değil. Canlı GitHub Pages alan adında çalışır; burada test için Yerel Modu kullanabilirsin.'
        );
      } else {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Yönlendirme ile Google girişi başlatılamadı. Lütfen tekrar deneyin.'
        );
      }
      setAuthBusy(false);
    }
  };

  const handleUseLocalPreview = async () => {
    localPreviewRequestedRef.current = true;
    setAuthError(null);
    setCloudTransientNotice(null);
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore signOut error when switching to local preview
      }
    }
    setData(storageService.load());
    setAppMode('local');
  };

  const handleSignOut = async () => {
    localPreviewRequestedRef.current = false;
    initialSnapshotReceivedRef.current = false;
    setCloudTransientNotice(null);
    setCoachSessionUnlocked(false);
    setViewRole('student');
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setAppMode('login');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Çıkış yapılırken hata oluştu.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSwitchToCloudLogin = () => {
    localPreviewRequestedRef.current = false;
    setAuthError(null);
    setAppMode('login');
  };

  const handleSelectOnboardingData = async (choice: 'clean' | 'demo') => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const initialData = choice === 'clean' ? createCleanData() : createDemoData();
      initialData.settings.theme = data.settings.theme;
      const committed = await cloudStorageService.save(initialData, { forceReplace: true });
      initialSnapshotReceivedRef.current = true;
      lastSyncedJsonRef.current = JSON.stringify(sanitizeForFirestore(committed));
      setData(committed);
      setAppMode('cloud');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        setAppMode('unauthorized');
      } else {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Bulut çalışma alanı oluşturulurken bir hata oluştu.'
        );
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUpdateData = (updater: (prev: AppData) => AppData) => {
    setData((prev) => applyLocalMutationMeta(prev, updater(prev)));
  };

  const handleReplaceAllData = (next: AppData) => {
    pendingForceReplaceRef.current = true;
    setData((prev) => ({
      ...next,
      _rev: prev._rev ?? 0,
      _updatedAt: new Date().toISOString(),
      _deletedIds: [],
    }));
  };

  const handleRoleSwitch = (nextRole: UserRole) => {
    if (nextRole === 'student') {
      // Immediately clear Coach unlock state & sessionStorage flag; NEVER touch Firebase Auth session
      setCoachSessionUnlocked(false);
      setViewRole('student');
      return;
    }

    if (viewRole === 'coach') {
      return;
    }

    // Every transition into Ebeveyn / Koç view must re-verify PIN (never bypass via stale session flag)
    setCoachSessionUnlocked(false);
    setPinModalOpen(true);
  };

  const handlePinSetupComplete = (creds: { parentPinHash: string; parentPinSalt: string }) => {
    handleUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        parentPinHash: creds.parentPinHash,
        parentPinSalt: creds.parentPinSalt,
      },
    }));
    setCoachSessionUnlocked(true);
    setViewRole('coach');
    setPinModalOpen(false);
  };

  const handlePinVerified = () => {
    setCoachSessionUnlocked(true);
    setViewRole('coach');
    setPinModalOpen(false);
  };

  const handleLockCoachSession = () => {
    setCoachSessionUnlocked(false);
    setViewRole('student');
  };

  // Effective view data injects tab-local `viewRole` and device-local `effectiveTheme`
  // without leaking 'coach' or device-local 'custom' theme into Firestore
  const effectiveData = useMemo<AppData>(
    () => ({
      ...data,
      role: viewRole,
      settings: {
        ...data.settings,
        theme: effectiveTheme,
      },
    }),
    [data, viewRole, effectiveTheme]
  );

  const handleExportJSON = () => {
    const nowISO = new Date().toISOString();
    const json = storageService.exportJSON({
      ...data,
      lastBackupAt: nowISO,
    });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kocum-benim-yedek-${getTodayISO()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    handleUpdateData((prev) => ({
      ...prev,
      lastBackupAt: nowISO,
    }));
  };

  const daysToLgs = useMemo(
    () => getDaysToLgs(data.settings.lgsDate),
    [data.settings.lgsDate]
  );

  const formattedLgsDate = useMemo(
    () => formatTurkishLongDate(data.settings.lgsDate),
    [data.settings.lgsDate]
  );

  const activeSeason = useMemo(
    () => getActiveSeasonInfo(data.settings.seasons),
    [data.settings.seasons]
  );

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  // Gate view when loading, logged out, unauthorized, or choosing initial cloud seed
  if (
    authLoading ||
    appMode === 'loading' ||
    appMode === 'login' ||
    appMode === 'unauthorized' ||
    appMode === 'onboarding'
  ) {
    const screenMode: 'loading' | 'login' | 'unauthorized' | 'onboarding' =
      authLoading || appMode === 'cloud' || appMode === 'local'
        ? 'loading'
        : appMode;
    return (
      <LoginScreen
        mode={screenMode}
        userEmail={firebaseUser?.email}
        errorMessage={authError}
        busy={authBusy}
        isMobileOrPwa={isMobileOrPwa}
        rememberDevice={rememberDevice}
        onToggleRememberDevice={handleToggleRememberDevice}
        showIosSafariHint={isIosSafariBrowser}
        onGoogleLogin={handleGoogleLogin}
        onGoogleRedirectLogin={handleGoogleRedirectLogin}
        onUseLocalPreview={handleUseLocalPreview}
        onSignOut={handleSignOut}
        onSelectCleanStart={() => handleSelectOnboardingData('clean')}
        onSelectDemoStart={() => handleSelectOnboardingData('demo')}
      />
    );
  }

  const activeAvatar = getAvatarOption(personalization.avatarId);
  const ActiveAvatarIcon = activeAvatar.icon;
  const trimmedNickname = personalization.nickname.trim();

  return (
    <>
      <div
        className={`min-h-screen bg-canvas bg-canvas-textured text-primary flex ${
          periodSummaryOpen ? 'no-print' : ''
        }`}
      >
      {/* Desktop Left Sidebar (Collapsible to Icon Rail >= 1024px) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 bg-surface border-r border-subtle z-30 motion-safe:transition-[width] motion-safe:duration-200 ${
          deviceUiPrefs.sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-[272px]'
        }`}
      >
        <div
          className={`flex items-center border-b border-subtle shrink-0 ${
            deviceUiPrefs.sidebarCollapsed
              ? 'py-2.5 px-2 flex-col justify-center gap-1.5'
              : 'h-15 px-4 justify-between gap-2'
          }`}
        >
          {deviceUiPrefs.sidebarCollapsed ? (
            <>
              <span
                className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-accent"
                title="KOÇum Benim"
                aria-hidden="true"
              >
                <GraduationCap className="w-5 h-5 shrink-0" />
              </span>
              <button
                type="button"
                onClick={() => handleUpdateDeviceUiPrefs({ sidebarCollapsed: false })}
                title="Menüyü Genişlet"
                aria-label="Menüyü Genişlet"
                className="w-9 h-8 rounded-lg inline-flex items-center justify-center text-muted hover:text-primary hover:bg-surface-hover transition-colors"
              >
                <PanelLeftOpen className="w-4 h-4 shrink-0" />
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <GraduationCap className="w-5 h-5 text-accent shrink-0" />
                <span className="font-display font-bold text-xl tracking-tight text-primary whitespace-nowrap truncate">
                  KOÇum Benim
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleUpdateDeviceUiPrefs({ sidebarCollapsed: true })}
                title="Menüyü Daralt"
                aria-label="Menüyü Daralt"
                className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-muted hover:text-primary hover:bg-surface-hover transition-colors shrink-0"
              >
                <PanelLeftClose className="w-4 h-4 shrink-0" />
              </button>
            </>
          )}
        </div>

        {/* Device-local personal mascot & optional nickname badge */}
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          title={
            deviceUiPrefs.sidebarCollapsed
              ? `${trimmedNickname || activeAvatar.label} · Kişisel tarzını değiştir`
              : 'Kişisel tarzını ve maskotunu değiştir'
          }
          aria-label="Kişisel tarzını ve maskotunu değiştir"
          className={`mt-3 rounded-xl border border-subtle bg-canvas/70 hover:bg-surface-hover transition-colors flex items-center text-left min-w-0 ${
            deviceUiPrefs.sidebarCollapsed
              ? 'mx-auto w-11 h-11 justify-center p-0'
              : 'mx-3 px-3 py-2 gap-2.5'
          }`}
        >
          <span
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0"
            style={{ backgroundColor: activeAvatar.bg, color: activeAvatar.color }}
          >
            <ActiveAvatarIcon className="w-4 h-4" />
          </span>
          {!deviceUiPrefs.sidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-primary truncate">
                {trimmedNickname || activeAvatar.label}
              </div>
              <div className="text-[11px] text-muted truncate">
                {viewRole === 'coach' ? 'Ebeveyn / Koç Modu' : 'Kişisel Tarzım'}
              </div>
            </div>
          )}
        </button>

        <nav
          className={`flex-1 py-3 space-y-1 overflow-y-auto ${
            deviceUiPrefs.sidebarCollapsed ? 'px-2' : 'px-3'
          }`}
          aria-label="Ana menü"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                title={item.label}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center rounded-lg text-base font-medium transition-colors whitespace-nowrap ${
                  deviceUiPrefs.sidebarCollapsed
                    ? 'justify-center px-0 py-2.5 min-h-[42px]'
                    : 'gap-3 px-3 py-2.5'
                } ${
                  active
                    ? 'bg-accent-soft text-accent font-semibold'
                    : 'text-secondary hover:bg-surface-hover hover:text-primary'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!deviceUiPrefs.sidebarCollapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Subtle bottom season anchor + Cloud/Local account footer */}
        <div className="border-t border-subtle shrink-0">
          {activeSeason && (
            deviceUiPrefs.sidebarCollapsed ? (
              <div
                className="px-2.5 py-3 flex flex-col items-center gap-1.5"
                title={`${activeSeason.season.name} · %${activeSeason.progressPct}`}
              >
                <span className="text-[11px] font-mono tabular-nums font-semibold text-secondary">
                  %{activeSeason.progressPct}
                </span>
                <div className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${activeSeason.progressPct}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="p-4">
                <div className="text-sm font-medium text-primary truncate">
                  {activeSeason.season.name}
                </div>
                <div className="flex items-center justify-between text-xs text-muted mt-1 font-mono tabular-nums">
                  <span>
                    LGS 2028 · {data.settings.visionBoard.targetPercentile || '%0,5'} Vizyon
                  </span>
                  <span>%{activeSeason.progressPct}</span>
                </div>
                <div className="mt-2 h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${activeSeason.progressPct}%` }}
                  />
                </div>
              </div>
            )
          )}

          <div
            className={`border-t border-subtle flex items-center text-sm ${
              deviceUiPrefs.sidebarCollapsed
                ? 'px-2 py-3 justify-center'
                : 'px-4 py-3 justify-between gap-2'
            }`}
          >
            {appMode === 'cloud' ? (
              deviceUiPrefs.sidebarCollapsed ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  title={`Çıkış Yap (${firebaseUser?.email || ''})`}
                  aria-label="Çıkış Yap"
                  className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-muted hover:text-primary hover:bg-surface-hover transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 min-w-0 text-secondary">
                    <Cloud className="w-4 h-4 text-accent shrink-0" />
                    <span className="truncate font-mono text-xs" title={firebaseUser?.email || ''}>
                      {firebaseUser?.email}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    title="Çıkış Yap"
                    aria-label="Çıkış Yap"
                    className="p-1.5 rounded-md text-muted hover:text-primary hover:bg-surface-hover shrink-0"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </>
              )
            ) : deviceUiPrefs.sidebarCollapsed ? (
              <button
                type="button"
                onClick={handleSwitchToCloudLogin}
                title="Yerel Önizleme — Buluta Giriş Yap"
                aria-label="Buluta Giriş Yap"
                className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-accent hover:bg-surface-hover transition-colors"
              >
                <Laptop className="w-4 h-4" />
              </button>
            ) : (
              <>
                <div className="flex items-center gap-1.5 min-w-0 text-muted">
                  <Laptop className="w-4 h-4 shrink-0" />
                  <span className="truncate text-sm">Yerel Önizleme</span>
                </div>
                <button
                  type="button"
                  onClick={handleSwitchToCloudLogin}
                  className="text-accent text-sm font-medium hover:underline whitespace-nowrap shrink-0"
                >
                  Giriş Yap
                </button>
              </>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div
        className={`flex-1 flex flex-col min-w-0 overflow-x-clip motion-safe:transition-[padding] motion-safe:duration-200 ${
          deviceUiPrefs.sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-[272px]'
        }`}
      >
        {/* Top Bar (Clean 3-zone structure, compact height + iOS safe-area top support) */}
        <header className="sticky top-0 z-20 min-h-15 pt-[env(safe-area-inset-top)] bg-surface/95 backdrop-blur border-b border-subtle px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left Zone: Brand on mobile, current section on desktop */}
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="lg:hidden w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0"
              style={{ backgroundColor: activeAvatar.bg, color: activeAvatar.color }}
              aria-hidden="true"
            >
              <ActiveAvatarIcon className="w-4 h-4" />
            </span>
            <span className="font-display font-bold text-lg text-primary lg:hidden truncate">
              {trimmedNickname ? `${trimmedNickname}` : 'KOÇum Benim'}
            </span>
            <span className="hidden lg:inline text-base font-semibold text-primary whitespace-nowrap">
              {activeNavMeta.label}
            </span>
          </div>

          {/* Middle Zone: Calm, non-pressuring LGS Countdown */}
          <div className="hidden md:flex items-center text-sm text-secondary font-mono tabular-nums whitespace-nowrap shrink-0">
            {formattedLgsDate} LGS&apos;ye{' '}
            <strong className="mx-1 text-primary font-semibold">{daysToLgs}</strong> Gün
          </div>

          {/* Right Zone: Single-click Role Switch (PIN protected for Coach) + Mobile Settings */}
          <div className="flex items-center gap-2 shrink-0 py-1.5">
            <div
              className="inline-flex items-center p-0.5 rounded-lg bg-surface-muted border border-subtle"
              role="group"
              aria-label="Görünüm modu seçici"
            >
              <button
                type="button"
                onClick={() => handleRoleSwitch('student')}
                className={`inline-flex min-h-[38px] items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  viewRole === 'student'
                    ? 'bg-surface text-primary shadow-xs'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span>Öğrenci</span>
              </button>
              <button
                type="button"
                onClick={() => handleRoleSwitch('coach')}
                className={`inline-flex min-h-[38px] items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  viewRole === 'coach'
                    ? 'bg-surface text-primary shadow-xs'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                {viewRole === 'coach' ? (
                  <Users className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">Ebeveyn / Koç</span>
                <span className="sm:hidden">Koç</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              aria-label="Ayarlar ve Tema"
              className={`lg:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border transition-colors ${
                activeTab === 'settings'
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-subtle text-secondary hover:bg-surface-hover'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Transient Cloud Offline Notice (keeps user signed in without forced logout) */}
        {appMode === 'cloud' && cloudTransientNotice && (
          <div
            role="status"
            className="px-4 sm:px-6 lg:px-8 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-sm font-medium"
            style={{
              backgroundColor: 'var(--info-soft)',
              color: 'var(--info)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Cloud className="w-4 h-4 shrink-0" />
              <span>{cloudTransientNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setCloudTransientNotice(null)}
              className="text-xs underline whitespace-nowrap shrink-0"
            >
              Gizle
            </button>
          </div>
        )}

        {/* Prominent Offline / Local Mode Warning Banner */}
        {appMode === 'local' && (
          <div
            role="status"
            className="px-4 sm:px-6 lg:px-8 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-sm font-medium"
            style={{
              backgroundColor: 'var(--warning-soft)',
              color: 'var(--warning)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Bulut bağlantısı yok — kayıtlar diğer cihazla senkronize edilmiyor.
              </span>
            </div>
            <button
              type="button"
              onClick={handleSwitchToCloudLogin}
              className="px-3 py-1 rounded-md text-xs sm:text-sm font-semibold border border-current hover:opacity-85 transition-opacity whitespace-nowrap"
            >
              Buluta Bağlan
            </button>
          </div>
        )}

        {/* Mobile/Tablet quiet LGS countdown bar (non-sticky, flows with content) */}
        <div className="md:hidden px-4 py-2 bg-surface-muted/60 border-b border-subtle text-sm text-secondary font-mono tabular-nums flex items-center justify-between gap-2">
          <span className="truncate">
            {formattedLgsDate} LGS&apos;ye {daysToLgs} Gün
          </span>
          {activeSeason && <span className="shrink-0">%{activeSeason.progressPct} Etap</span>}
        </div>

        {/* Main Viewport */}
        <main
          className={`flex-1 w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-[calc(7.5rem+env(safe-area-inset-bottom))] sm:pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-10 ${
            activeTab === 'planner' ? 'max-w-[1440px]' : 'max-w-6xl'
          }`}
        >
          {activeTab === 'dashboard' && (
            <DashboardView
              data={effectiveData}
              onUpdateData={handleUpdateData}
              onNavigate={setActiveTab}
              onQuickExport={handleExportJSON}
              onOpenPeriodSummary={() => setPeriodSummaryOpen(true)}
              isCloudMode={appMode === 'cloud'}
              onOpenAssignedQuestionBanks={() => {
                setQbAssignedNonce((n) => n + 1);
                setActiveTab('question-banks');
              }}
              onOpenWrittenExam={(examId) => {
                setFocusWrittenExamId(examId);
                setFocusWrittenExamNonce((n) => n + 1);
                setActiveTab('written-exams');
              }}
              onOpenMockExams={handleOpenMockExams}
              onOpenMockExamEntry={handleOpenMockExamEntry}
              onOpenReadingArchive={() => {
                setReadingArchiveNonce((n) => n + 1);
                setActiveTab('study-log');
              }}
              onCelebrate={handleCelebrate}
              personalization={personalization}
              onStartTaskTimer={handleStartTaskTimer}
              onCompleteTaskDirect={handleCompleteTaskFromTimer}
              onNotifyNtfy={handleQueueNtfyIntent}
            />
          )}
          {activeTab === 'study-log' && (
            <StudyLogView
              data={effectiveData}
              onUpdateData={handleUpdateData}
              focusTimer={focusTimer}
              onOpenFocusTimer={handleOpenFocusTimer}
              onPauseFocusTimer={() =>
                setFocusTimer((prev) => ({ ...prev, running: false }))
              }
              onResetFocusTimer={handleResetFocusTimer}
              onDiscardFocusTimer={handleDiscardFocusTimer}
              onFinishFocusTimer={handleFinishFocusTimer}
              transferredDuration={transferredTimerDuration}
              focusReadingArchiveNonce={readingArchiveNonce}
              onCelebrate={handleCelebrate}
              onNotifyNtfy={handleQueueNtfyIntent}
            />
          )}
          {activeTab === 'planner' && (
            <PlannerView
              data={effectiveData}
              onUpdateData={handleUpdateData}
              onOpenPeriodSummary={() => setPeriodSummaryOpen(true)}
              isCloudMode={appMode === 'cloud'}
              onCelebrate={handleCelebrate}
              desktopViewPreference={deviceUiPrefs.plannerDesktopView}
              onChangeDesktopViewPreference={(mode: PlannerDesktopViewMode) =>
                handleUpdateDeviceUiPrefs({ plannerDesktopView: mode })
              }
              onOpenWrittenExam={(examId) => {
                setFocusWrittenExamId(examId);
                setFocusWrittenExamNonce((n) => n + 1);
                setActiveTab('written-exams');
              }}
              onOpenMockExams={handleOpenMockExams}
              onOpenMockExamEntry={handleOpenMockExamEntry}
              onStartTaskTimer={handleStartTaskTimer}
              onCompleteTaskDirect={handleCompleteTaskFromTimer}
              onNotifyNtfy={handleQueueNtfyIntent}
            />
          )}
          {activeTab === 'question-banks' && (
            <QuestionBanksView
              data={effectiveData}
              onUpdateData={handleUpdateData}
              isCloudMode={appMode === 'cloud'}
              focusAssignedNonce={qbAssignedNonce}
              onNavigate={setActiveTab}
              onCelebrate={handleCelebrate}
              onExportJSON={handleExportJSON}
              onNotifyNtfy={handleQueueNtfyIntent}
            />
          )}
          {activeTab === 'written-exams' && (
            <WrittenExamsView
              data={effectiveData}
              onUpdateData={handleUpdateData}
              focusExamId={focusWrittenExamId}
              focusExamNonce={focusWrittenExamNonce}
            />
          )}
          {activeTab === 'mock-exams' && (
            <MockExamsView
              data={effectiveData}
              onUpdateData={handleUpdateData}
              prefillRequest={mockExamPrefill}
              onClearPrefill={() => setMockExamPrefill(null)}
              focusExamId={focusMockExamId}
              focusExamNonce={focusMockExamNonce}
              onCelebrate={handleCelebrate}
              onNotifyNtfy={handleQueueNtfyIntent}
            />
          )}
          {activeTab === 'arsenal' && (
            <ArsenalView
              data={effectiveData}
              onUpdateData={handleUpdateData}
              onCelebrate={handleCelebrate}
              soundEnabled={personalization.soundEnabled}
              onNotifyImmediate={handleImmediateNtfyIntent}
            />
          )}
          {activeTab === 'ai-coach' && (
            <AiCoachView
              data={effectiveData}
              onUpdateData={handleUpdateData}
              onNavigate={setActiveTab}
              isCloudMode={appMode === 'cloud'}
              onRequestCoachUnlock={() => handleRoleSwitch('coach')}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsView
              data={effectiveData}
              onUpdateData={handleUpdateData}
              onReplaceAllData={handleReplaceAllData}
              onExportJSON={handleExportJSON}
              syncMode={appMode}
              userEmail={firebaseUser?.email}
              onSignOut={handleSignOut}
              onSwitchToCloudLogin={handleSwitchToCloudLogin}
              onRequestCoachUnlock={() => handleRoleSwitch('coach')}
              onLockCoachSession={handleLockCoachSession}
              personalization={personalization}
              onUpdatePersonalization={handleUpdatePersonalization}
              customThemeEnabled={deviceUiPrefs.customThemeEnabled}
              customTheme={deviceUiPrefs.customTheme}
              onSelectCustomThemeMode={(enabled) =>
                handleUpdateDeviceUiPrefs({ customThemeEnabled: enabled })
              }
              onUpdateCustomTheme={(next: CustomThemeConfig) =>
                handleUpdateDeviceUiPrefs({
                  customTheme: next,
                  customThemeEnabled: true,
                })
              }
              rememberDevice={rememberDevice}
              showIosSafariHint={isIosSafariBrowser}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (8 core modules in 2x4 on phones / 1x8 on tablets, zero horizontal overflow) */}
      <nav
        aria-label="Mobil alt menü"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-subtle grid grid-cols-4 sm:grid-cols-8 pb-[env(safe-area-inset-bottom)]"
      >
        {NAV_ITEMS.filter((item) => item.id !== 'settings').map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[46px] py-1 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium leading-tight transition-colors ${
                active ? 'text-accent' : 'text-muted hover:text-primary'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Parent / Coach PIN Modal */}
      <ParentPinModal
        isOpen={pinModalOpen}
        mode={data.settings.parentPinHash ? 'verify' : 'setup'}
        storedHash={data.settings.parentPinHash}
        storedSalt={data.settings.parentPinSalt}
        onClose={() => setPinModalOpen(false)}
        onSetupComplete={handlePinSetupComplete}
        onVerified={handlePinVerified}
      />
      </div>

      {/* Single-Screen Period Summary Modal (Weekly / Monthly / Seasonal + Print A4) */}
      <PeriodSummaryModal
        isOpen={periodSummaryOpen}
        data={effectiveData}
        isCloudMode={appMode === 'cloud'}
        onClose={() => setPeriodSummaryOpen(false)}
      />

      {/* Global Focus Mode Stopwatch Overlay & Minimized Floating Bar */}
      <FocusTimerOverlay
        timer={focusTimer}
        onToggleRunning={() =>
          setFocusTimer((prev) => ({ ...prev, running: !prev.running }))
        }
        onPause={() => setFocusTimer((prev) => ({ ...prev, running: false }))}
        onResume={() => setFocusTimer((prev) => ({ ...prev, running: true }))}
        onReset={handleResetFocusTimer}
        onMinimize={() =>
          setFocusTimer((prev) => ({ ...prev, viewMode: 'minimized' }))
        }
        onExpand={() =>
          setFocusTimer((prev) => ({ ...prev, viewMode: 'fullscreen' }))
        }
        onDiscardAndClose={handleDiscardFocusTimer}
        onSaveAndFinish={handleFinishFocusTimer}
        onCompleteTaskWithResult={handleCompleteTaskFromTimer}
        onFinishMockExamTask={handleFinishMockExamTaskFromTimer}
      />

      {/* Lightweight CSS/SVG Micro Celebration Overlay */}
      <MicroCelebration
        event={celebration}
        onDone={() => setCelebration(null)}
      />
    </>
  );
}
