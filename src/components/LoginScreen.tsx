import React from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Cloud,
  GraduationCap,
  Laptop,
  LogOut,
  ShieldAlert,
  Sparkles,
  FilePlus2,
  Database,
  Smartphone,
} from 'lucide-react';

export type AuthScreenState = 'loading' | 'login' | 'unauthorized' | 'onboarding';

interface LoginScreenProps {
  mode: AuthScreenState;
  userEmail?: string | null;
  errorMessage?: string | null;
  busy?: boolean;
  isMobileOrPwa?: boolean;
  rememberDevice?: boolean;
  onToggleRememberDevice?: (next: boolean) => void;
  showIosSafariHint?: boolean;
  onGoogleLogin: () => void;
  onGoogleRedirectLogin: () => void;
  onUseLocalPreview: () => void;
  onSignOut: () => void;
  onSelectCleanStart: () => void;
  onSelectDemoStart: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  mode,
  userEmail,
  errorMessage,
  busy = false,
  isMobileOrPwa = false,
  rememberDevice = true,
  onToggleRememberDevice,
  showIosSafariHint = false,
  onGoogleLogin,
  onGoogleRedirectLogin,
  onUseLocalPreview,
  onSignOut,
  onSelectCleanStart,
  onSelectDemoStart,
}) => {
  return (
    <div className="min-h-screen bg-canvas text-primary flex items-center justify-center p-4 sm:p-6 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md bg-surface border border-subtle rounded-2xl p-6 sm:p-8 space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="w-12 h-12 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-primary">
              KOÇum Benim
            </h1>
            <p className="text-sm text-muted mt-1">
              LGS 2028 Hazırlık · Öğrenci &amp; Ebeveyn/Koç Ortak Çalışma Alanı
            </p>
          </div>
        </div>

        {/* LOADING */}
        {mode === 'loading' && (
          <div className="py-8 text-center space-y-3">
            <div className="w-7 h-7 mx-auto rounded-full border-2 border-subtle border-t-[var(--accent)] animate-spin" />
            <p className="text-base font-medium text-secondary">
              Oturum kontrol ediliyor...
            </p>
          </div>
        )}

        {/* LOGIN */}
        {mode === 'login' && (
          <div className="space-y-5">
            <div className="p-4 rounded-xl bg-canvas border border-subtle space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                <Cloud className="w-4 h-4 text-accent shrink-0" />
                <span>Gerçek Zamanlı Bulut Senkronizasyonu</span>
              </div>
              <p className="text-sm text-secondary leading-relaxed">
                Yetkili Google hesabınla giriş yaparak çalışma kayıtlarını, yazılı takvimini ve LGS Cephaneliği ilerlemeni tüm cihazlardan anlık senkronize edebilirsin.
              </p>
            </div>

            {errorMessage && (
              <div
                className="px-3.5 py-3 rounded-xl border text-sm flex items-start gap-2 leading-relaxed"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  color: 'var(--warning)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Persistent session toggle (default ON, device-local boolean preference only) */}
            {onToggleRememberDevice && (
              <label className="flex items-start gap-3 p-3.5 min-h-[44px] rounded-xl bg-canvas border border-subtle cursor-pointer select-none hover:bg-surface-hover/40 transition-colors">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  disabled={busy}
                  onChange={(e) => onToggleRememberDevice(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-[var(--accent)] shrink-0 cursor-pointer"
                />
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-sm font-semibold text-primary leading-snug">
                    Bu cihazda oturumumu açık tut (güvenli cihaz)
                  </span>
                  <span className="block text-xs text-muted leading-relaxed">
                    Ortak veya yabancı cihazlarda kapatın; çıkış yapana kadar oturum korunur.
                  </span>
                </span>
              </label>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={onGoogleLogin}
                className="w-full min-h-[44px] flex items-center justify-center gap-2.5 px-4 py-3 text-base font-semibold rounded-xl bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-50 transition-colors"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.48-1.71 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.1 14.68 3.2 12.17 3.2 7.21 3.2 3.2 7.21 3.2 12.17s4.01 8.97 8.97 8.97c5.18 0 8.61-3.64 8.61-8.77 0-.59-.07-1.04-.15-1.27z"
                  />
                </svg>
                <span>{busy ? 'Giriş Yapılıyor...' : 'Google ile Giriş Yap'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={onGoogleRedirectLogin}
                className={`w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl border transition-colors disabled:opacity-50 ${
                  isMobileOrPwa || errorMessage
                    ? 'border-accent bg-accent-soft text-accent hover:opacity-90'
                    : 'border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover'
                }`}
              >
                <ArrowUpRight className="w-4 h-4 shrink-0" />
                <span>Yönlendirme ile Giriş Yap (Mobil / PWA)</span>
              </button>
              {isMobileOrPwa && (
                <p className="text-xs text-muted text-center leading-relaxed">
                  Telefon veya ana ekran (PWA) kullanımında açılır pencere engellenirse üstteki yönlendirme butonunu kullanabilirsin.
                </p>
              )}
              {showIosSafariHint && (
                <div
                  className="px-3.5 py-2.5 rounded-xl border border-subtle text-xs flex items-start gap-2 leading-relaxed"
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
            </div>

            <div className="pt-3 border-t border-subtle text-center space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={onUseLocalPreview}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 text-sm font-medium text-secondary hover:text-primary transition-colors py-2 px-3 rounded-lg hover:bg-surface-hover"
              >
                <Laptop className="w-4 h-4" />
                <span>Çevrimdışı Önizleme (Yerel Mod)</span>
              </button>
              <p className="text-xs text-muted">
                Yerel modda veriler yalnızca bu tarayıcıda saklanır.
              </p>
            </div>
          </div>
        )}

        {/* UNAUTHORIZED (Firestore permission-denied) */}
        {mode === 'unauthorized' && (
          <div className="space-y-5">
            <div
              className="p-4 rounded-xl border space-y-2"
              style={{
                backgroundColor: 'var(--warning-soft)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div
                className="flex items-center gap-2 text-base font-bold"
                style={{ color: 'var(--warning)' }}
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Bu Google hesabı bu çalışma alanına yetkili değil</span>
              </div>
              {userEmail && (
                <p className="text-sm text-secondary font-mono break-all">
                  Oturum açılan hesap: {userEmail}
                </p>
              )}
              <p className="text-sm text-secondary leading-relaxed">
                Bu ortak çalışma alanı yalnızca tanımlı öğrenci ve ebeveyn/koç hesaplarına açıktır. Lütfen yetkili Google hesabınızla tekrar giriş yapın.
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={onSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-base font-semibold rounded-xl bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-50 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Çıkış Yap ve Başka Hesap Seç</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={onUseLocalPreview}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-xl border border-subtle bg-canvas text-secondary hover:text-primary hover:bg-surface-hover transition-colors"
              >
                <Laptop className="w-4 h-4" />
                <span>Çevrimdışı Önizleme (Yerel Mod)</span>
              </button>
            </div>
          </div>
        )}

        {/* EMPTY CLOUD ONBOARDING */}
        {mode === 'onboarding' && (
          <div className="space-y-5">
            <div className="text-center space-y-1">
              <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent">
                <Sparkles className="w-4 h-4" />
                <span>Bulut Çalışma Alanı Hazır</span>
              </div>
              <h2 className="text-lg font-bold text-primary">
                Nasıl başlamak istersin?
              </h2>
              <p className="text-sm text-secondary leading-relaxed">
                Ortak bulut alanında henüz kayıt bulunmuyor. Aşağıdaki iki seçenekten biriyle ilk kurulumu tamamla.
              </p>
            </div>

            {errorMessage && (
              <div
                className="px-3.5 py-3 rounded-xl border text-sm flex items-start gap-2"
                style={{
                  backgroundColor: 'var(--warning-soft)',
                  color: 'var(--warning)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={onSelectCleanStart}
                className="w-full p-4 rounded-xl border border-accent bg-accent-soft hover:opacity-95 text-left transition-opacity disabled:opacity-50"
              >
                <div className="flex items-center gap-2.5 text-base font-bold text-primary">
                  <FilePlus2 className="w-4 h-4 text-accent shrink-0" />
                  <span>Sıfırdan Boş Başla</span>
                </div>
                <p className="text-sm text-secondary mt-1.5 leading-relaxed">
                  Tüm çalışma, yazılı ve deneme listeleri boş başlar; 5 sezonluk LGS 2028 yol haritası ve 60 kartlık LGS Cephaneliği hazır gelir.
                </p>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={onSelectDemoStart}
                className="w-full p-4 rounded-xl border border-subtle bg-canvas hover:bg-surface-hover text-left transition-colors disabled:opacity-50"
              >
                <div className="flex items-center gap-2.5 text-base font-bold text-primary">
                  <Database className="w-4 h-4 text-accent shrink-0" />
                  <span>1 Haftalık Örnek Veriyi Yükle</span>
                </div>
                <p className="text-sm text-secondary mt-1.5 leading-relaxed">
                  Grafikleri, hız analizini ve yazılı planlayıcıyı görmek için örnek 7. sınıf kayıtlarıyla başla (istediğin zaman Ayarlar&apos;dan temizleyebilirsin).
                </p>
              </button>
            </div>

            <div className="pt-2 border-t border-subtle flex items-center justify-between text-sm text-muted">
              <span className="truncate max-w-[210px] font-mono text-xs">{userEmail}</span>
              <button
                type="button"
                disabled={busy}
                onClick={onSignOut}
                className="inline-flex items-center gap-1 text-secondary hover:text-primary shrink-0"
              >
                <LogOut className="w-4 h-4" />
                <span>Çıkış Yap</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
