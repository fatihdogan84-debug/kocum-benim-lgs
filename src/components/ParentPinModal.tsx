import React, { useEffect, useRef, useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';
import {
  createPinCredentials,
  isValidPinFormat,
  verifyPin,
} from '../utils/pinSecurity';

interface ParentPinModalProps {
  isOpen: boolean;
  mode: 'setup' | 'verify';
  storedHash?: string;
  storedSalt?: string;
  onClose: () => void;
  onSetupComplete: (creds: { parentPinHash: string; parentPinSalt: string }) => void;
  onVerified: () => void;
}

export const ParentPinModal: React.FC<ParentPinModalProps> = ({
  isOpen,
  mode,
  storedHash,
  storedSalt,
  onClose,
  onSetupComplete,
  onVerified,
}) => {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPin('');
    setConfirmPin('');
    setError(null);
    setBusy(false);
    if (!isOpen) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [isOpen, mode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sanitizeDigits = (val: string) => val.replace(/\D/g, '').slice(0, 6);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isValidPinFormat(pin)) {
      setError('PIN 4 ile 6 hane arasında yalnızca rakamlardan oluşmalıdır.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'setup') {
        if (pin !== confirmPin) {
          setError('Girdiğiniz PIN kodları eşleşmiyor. Lütfen tekrar kontrol edin.');
          setBusy(false);
          return;
        }
        const creds = await createPinCredentials(pin);
        setPin('');
        setConfirmPin('');
        onSetupComplete(creds);
      } else {
        if (!storedHash || !storedSalt) {
          setError('Kayıtlı PIN bilgisi bulunamadı.');
          setBusy(false);
          return;
        }
        const ok = await verifyPin(pin, storedHash, storedSalt);
        if (!ok) {
          setError('PIN hatalı. Lütfen tekrar deneyin.');
          setPin('');
          setBusy(false);
          inputRef.current?.focus();
          return;
        }
        setPin('');
        onVerified();
      }
    } catch {
      setError('PIN doğrulanırken beklenmeyen bir hata oluştu.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="parent-pin-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-surface border border-subtle rounded-2xl p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
              {mode === 'setup' ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2
                id="parent-pin-modal-title"
                className="text-lg font-bold text-primary leading-tight"
              >
                {mode === 'setup'
                  ? 'Ebeveyn / Koç PIN Oluştur'
                  : 'Ebeveyn / Koç Kilidini Aç'}
              </h2>
              <p className="text-sm text-muted mt-0.5">
                {mode === 'setup'
                  ? 'İlk geçiş için 4–6 haneli bir yönetim PIN kodu belirleyin.'
                  : 'Devam etmek için belirlediğiniz 4–6 haneli PIN kodunu girin.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg text-muted hover:text-primary hover:bg-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="coach-pin-input"
              className="block text-sm font-medium text-secondary mb-1.5"
            >
              {mode === 'setup' ? 'Yeni PIN (4–6 rakam)' : 'PIN Kodu'}
            </label>
            <input
              ref={inputRef}
              id="coach-pin-input"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(sanitizeDigits(e.target.value))}
              placeholder="••••"
              className="w-full px-4 py-2.5 text-center text-xl tracking-[0.4em] font-mono rounded-xl border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
            />
          </div>

          {mode === 'setup' && (
            <div>
              <label
                htmlFor="coach-pin-confirm"
                className="block text-sm font-medium text-secondary mb-1.5"
              >
                PIN Tekrar
              </label>
              <input
                id="coach-pin-confirm"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                maxLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(sanitizeDigits(e.target.value))}
                placeholder="••••"
                className="w-full px-4 py-2.5 text-center text-xl tracking-[0.4em] font-mono rounded-xl border border-subtle bg-canvas text-primary focus:outline-none focus:border-accent"
              />
            </div>
          )}

          {error && (
            <div
              className="px-3.5 py-2.5 rounded-lg text-sm font-medium border"
              style={{
                backgroundColor: 'var(--warning-soft)',
                color: 'var(--warning)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-subtle text-secondary hover:bg-surface-hover"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-accent hover:bg-accent-hover text-accent-fg disabled:opacity-60 transition-colors"
            >
              {busy
                ? 'İşleniyor...'
                : mode === 'setup'
                ? 'PIN Kaydet ve Geç'
                : 'Kilidi Aç'}
            </button>
          </div>
        </form>

        <p className="text-xs text-muted leading-relaxed pt-3 border-t border-subtle">
          Bu kilit yalnızca arayüz düzeyinde koruma sağlar ve sekme kapandığında otomatik kilitlenir. PIN unutulursa Firebase Console üzerinden{' '}
          <span className="font-mono text-secondary">kocumBenim/ortakAlan</span> dokümanındaki{' '}
          <span className="font-mono text-secondary">settings.parentPinHash</span> alanı silinerek sıfırlanabilir.
        </p>
      </div>
    </div>
  );
};
