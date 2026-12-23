import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  BarChart3,
  BookOpenCheck,
  CalendarDays,
  Cloud,
  GraduationCap,
  Laptop,
  Layers,
  LayoutDashboard,
  LogOut,
  NotebookPen,
  Settings,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import { AppData, NavTab, UserRole } from './types';
import {
  cloudStorageService,
  sanitizeForFirestore,
  storageService,
} from './services/storageService';
import { createCleanData, createDemoData } from './data/demoData';
import { getActiveSeasonInfo, getDaysToLgs, getTodayISO } from './utils/calculations';
import { LoginScreen } from './components/LoginScreen';
import { DashboardView } from './components/DashboardView';
import { StudyLogView } from './components/StudyLogView';
import { PlannerView } from './components/PlannerView';
import { WrittenExamsView } from './components/WrittenExamsView';
import { MockExamsView } from './components/MockExamsView';
import { ArsenalView } from './components/ArsenalView';
import { AiCoachView } from './components/AiCoachView';
import { SettingsView } from './components/SettingsView';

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
  { id: 'written-exams', label: 'Okul Yazılıları', shortLabel: 'Yazılı', icon: BookOpenCheck },
  { id: 'mock-exams', label: 'Deneme & Analiz', shortLabel: 'Deneme', icon: BarChart3 },
  { id: 'arsenal', label: 'LGS Cephaneliği', shortLabel: 'Cephane', icon: Layers },
  { id: 'ai-coach', label: 'Gemini YZ Koç', shortLabel: 'YZ Koç', icon: Sparkles },
  { id: 'settings', label: 'Ayarlar & Tema', shortLabel: 'Ayarlar', icon: Settings },
];

export default function App() {
  const [data, setData] = useState<AppData>(() => storageService.load());
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [appMode, setAppMode] = useState<AppMode>('loading');
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Prevents Firestore onSnapshot echoes from writing back the exact same payload
  const lastSyncedJsonRef = useRef<string>('');
  const localPreviewRequestedRef = useRef<boolean>(false);

  // Keep document theme synced immediately (even on Login / Onboarding screens)
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', data.settings.theme);
  }, [data.settings.theme]);

  // Listen to Firebase Auth state & bind Firestore real-time listener for shared doc
  useEffect(() => {
    let unsubscribeFirestore: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (unsubscribeFirestore) {
        unsubscribeFirestore();
        unsubscribeFirestore = null;
      }

      setFirebaseUser(user);
      setAuthError(null);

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
          lastSyncedJsonRef.current = JSON.stringify(sanitizeForFirestore(remoteData));
          setData(remoteData);
          setAppMode('cloud');
        },
        onEmpty: () => {
          setAppMode('onboarding');
        },
        onPermissionDenied: () => {
          setAppMode('unauthorized');
        },
        onError: (msg) => {
          setAuthError(msg);
          setAppMode('login');
        },
      });
    });

    return () => {
      if (unsubscribeFirestore) unsubscribeFirestore();
      unsubscribeAuth();
    };
  }, []);

  // Persist mutations cleanly depending on active mode (cloud vs local)
  useEffect(() => {
    if (appMode === 'local') {
      storageService.save(data);
      return;
    }

    if (appMode === 'cloud') {
      const currentJson = JSON.stringify(sanitizeForFirestore(data));
      if (currentJson === lastSyncedJsonRef.current) {
        return;
      }
      lastSyncedJsonRef.current = currentJson;
      cloudStorageService.save(data).catch((err) => {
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
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Google giriş penceresi kapatıldı. Tekrar deneyebilirsin.');
      } else if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        setAuthError(
          'Tarayıcı açılır pencereyi engelledi veya bu önizleme ortamı Google pop-up girişine izin vermiyor. Canlı sitede (GitHub Pages) doğrudan çalışır; burada test etmek için alttaki Çevrimdışı Önizleme (Yerel Mod) seçeneğini kullanabilirsin.'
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

  const handleUseLocalPreview = async () => {
    localPreviewRequestedRef.current = true;
    setAuthError(null);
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
      // Preserve currently selected theme
      initialData.settings.theme = data.settings.theme;
      lastSyncedJsonRef.current = JSON.stringify(sanitizeForFirestore(initialData));
      await cloudStorageService.save(initialData);
      setData(initialData);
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
    setData((prev) => updater(prev));
  };

  const handleReplaceAllData = (next: AppData) => {
    setData(next);
  };

  const handleRoleSwitch = (nextRole: UserRole) => {
    setData((prev) => ({ ...prev, role: nextRole }));
  };

  const handleExportJSON = () => {
    const json = storageService.exportJSON(data);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kocum-benim-yedek-${getTodayISO()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const daysToLgs = useMemo(
    () => getDaysToLgs(data.settings.lgsDate),
    [data.settings.lgsDate]
  );

  const activeSeason = useMemo(
    () => getActiveSeasonInfo(data.settings.seasons),
    [data.settings.seasons]
  );

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  // Gate view when loading, logged out, unauthorized, or choosing initial cloud seed
  if (
    appMode === 'loading' ||
    appMode === 'login' ||
    appMode === 'unauthorized' ||
    appMode === 'onboarding'
  ) {
    return (
      <LoginScreen
        mode={appMode}
        userEmail={firebaseUser?.email}
        errorMessage={authError}
        busy={authBusy}
        onGoogleLogin={handleGoogleLogin}
        onUseLocalPreview={handleUseLocalPreview}
        onSignOut={handleSignOut}
        onSelectCleanStart={() => handleSelectOnboardingData('clean')}
        onSelectDemoStart={() => handleSelectOnboardingData('demo')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-primary flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[272px] lg:fixed lg:inset-y-0 bg-surface border-r border-subtle z-30">
        <div className="h-15 px-5 flex items-center gap-2.5 border-b border-subtle">
          <GraduationCap className="w-5 h-5 text-accent shrink-0" />
          <span className="font-display font-bold text-xl tracking-tight text-primary whitespace-nowrap">
            KOÇum Benim
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Ana menü">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-base font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-accent-soft text-accent font-semibold'
                    : 'text-secondary hover:bg-surface-hover hover:text-primary'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Subtle bottom season anchor + Cloud/Local account footer */}
        <div className="border-t border-subtle">
          {activeSeason && (
            <div className="p-4">
              <div className="text-sm font-medium text-primary truncate">
                {activeSeason.season.name}
              </div>
              <div className="flex items-center justify-between text-xs text-muted mt-1 font-mono tabular-nums">
                <span>LGS 2028 · %0,5 Vizyon</span>
                <span>%{activeSeason.progressPct}</span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${activeSeason.progressPct}%` }}
                />
              </div>
            </div>
          )}

          <div className="px-4 py-3 border-t border-subtle flex items-center justify-between gap-2 text-sm">
            {appMode === 'cloud' ? (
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
                  className="p-1.5 rounded-md text-muted hover:text-primary hover:bg-surface-hover shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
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
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[272px]">
        {/* Top Bar (Clean 3-zone structure, compact height) */}
        <header className="sticky top-0 z-20 h-15 bg-surface/95 backdrop-blur border-b border-subtle px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left Zone: Brand on mobile, current section on desktop */}
          <div className="flex items-center gap-2 min-w-0">
            <GraduationCap className="w-5 h-5 text-accent lg:hidden shrink-0" />
            <span className="font-display font-bold text-lg text-primary lg:hidden whitespace-nowrap">
              KOÇum Benim
            </span>
            <span className="hidden lg:inline text-base font-semibold text-primary whitespace-nowrap">
              {activeNavMeta.label}
            </span>
          </div>

          {/* Middle Zone: Calm, non-pressuring LGS Countdown */}
          <div className="hidden md:flex items-center text-sm text-secondary font-mono tabular-nums whitespace-nowrap shrink-0">
            11 Haziran 2028 LGS&apos;ye{' '}
            <strong className="mx-1 text-primary font-semibold">{daysToLgs}</strong> Gün
          </div>

          {/* Right Zone: Single-click Role Switch + Mobile Settings Shortcut */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className="inline-flex items-center p-0.5 rounded-lg bg-surface-muted border border-subtle"
              role="group"
              aria-label="Görünüm modu seçici"
            >
              <button
                type="button"
                onClick={() => handleRoleSwitch('student')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  data.role === 'student'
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
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  data.role === 'coach'
                    ? 'bg-surface text-primary shadow-xs'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Ebeveyn / Koç</span>
                <span className="sm:hidden">Koç</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              aria-label="Ayarlar ve Tema"
              className={`lg:hidden p-2 rounded-lg border transition-colors ${
                activeTab === 'settings'
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-subtle text-secondary hover:bg-surface-hover'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Mobile/Tablet quiet LGS countdown bar (non-sticky, flows with content) */}
        <div className="md:hidden px-4 py-2 bg-surface-muted/60 border-b border-subtle text-sm text-secondary font-mono tabular-nums flex items-center justify-between gap-2">
          <span className="truncate">11 Haziran 2028 LGS&apos;ye {daysToLgs} Gün</span>
          {activeSeason && <span className="shrink-0">%{activeSeason.progressPct} Etap</span>}
        </div>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {activeTab === 'dashboard' && (
            <DashboardView
              data={data}
              onUpdateData={handleUpdateData}
              onNavigate={setActiveTab}
              onQuickExport={handleExportJSON}
            />
          )}
          {activeTab === 'study-log' && (
            <StudyLogView data={data} onUpdateData={handleUpdateData} />
          )}
          {activeTab === 'planner' && (
            <PlannerView data={data} onUpdateData={handleUpdateData} />
          )}
          {activeTab === 'written-exams' && (
            <WrittenExamsView data={data} onUpdateData={handleUpdateData} />
          )}
          {activeTab === 'mock-exams' && (
            <MockExamsView data={data} onUpdateData={handleUpdateData} />
          )}
          {activeTab === 'arsenal' && (
            <ArsenalView data={data} onUpdateData={handleUpdateData} />
          )}
          {activeTab === 'ai-coach' && (
            <AiCoachView data={data} onUpdateData={handleUpdateData} />
          )}
          {activeTab === 'settings' && (
            <SettingsView
              data={data}
              onUpdateData={handleUpdateData}
              onReplaceAllData={handleReplaceAllData}
              onExportJSON={handleExportJSON}
              syncMode={appMode}
              userEmail={firebaseUser?.email}
              onSignOut={handleSignOut}
              onSwitchToCloudLogin={handleSwitchToCloudLogin}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (7 core modules; Settings is in top bar) */}
      <nav
        aria-label="Mobil alt menü"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-15 bg-surface border-t border-subtle grid grid-cols-7"
      >
        {NAV_ITEMS.filter((item) => item.id !== 'settings').map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium leading-tight transition-colors ${
                active ? 'text-accent' : 'text-muted hover:text-primary'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
