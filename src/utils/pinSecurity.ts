const COACH_UNLOCK_SESSION_KEY = 'kocum_benim_coach_unlocked_v1';

/**
 * Validates that a PIN consists strictly of 4 to 6 digits.
 */
export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

/**
 * Generates a cryptographically strong random hex salt.
 */
export function generateSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Computes a salted SHA-256 hex digest using the browser Web Crypto API.
 */
export async function hashPinWithSalt(pin: string, salt: string): Promise<string> {
  const normalized = `${salt}:${pin.trim()}`;
  const encoded = new TextEncoder().encode(normalized);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', encoded);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Creates a new random salt + SHA-256 hash pair for storing in settings.
 * Plaintext PIN is never stored anywhere.
 */
export async function createPinCredentials(
  pin: string
): Promise<{ parentPinHash: string; parentPinSalt: string }> {
  if (!isValidPinFormat(pin)) {
    throw new Error('PIN yalnızca 4 ile 6 hane arasında rakamlardan oluşmalıdır.');
  }
  const parentPinSalt = generateSaltHex(16);
  const parentPinHash = await hashPinWithSalt(pin, parentPinSalt);
  return { parentPinHash, parentPinSalt };
}

/**
 * Constant-time string equality comparison for hex hash verification.
 */
function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verifies a candidate PIN against the stored salted SHA-256 hash.
 */
export async function verifyPin(
  pin: string,
  storedHash: string,
  storedSalt: string
): Promise<boolean> {
  if (!isValidPinFormat(pin) || !storedHash || !storedSalt) return false;
  const computed = await hashPinWithSalt(pin, storedSalt);
  return safeEqualHex(computed, storedHash);
}

/**
 * Session-only unlock state: stored strictly in sessionStorage so closing the tab
 * always resets the app back to locked Student view.
 */
export function isCoachSessionUnlocked(): boolean {
  try {
    return window.sessionStorage.getItem(COACH_UNLOCK_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function setCoachSessionUnlocked(unlocked: boolean): void {
  try {
    if (unlocked) {
      window.sessionStorage.setItem(COACH_UNLOCK_SESSION_KEY, '1');
    } else {
      window.sessionStorage.removeItem(COACH_UNLOCK_SESSION_KEY);
    }
  } catch {
    // Ignore storage access errors gracefully
  }
}

/**
 * Detects whether the app is currently running as an installed standalone PWA.
 */
export function isStandalonePWA(): boolean {
  try {
    const mediaStandalone =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone =
      typeof navigator !== 'undefined' &&
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    return mediaStandalone || iosStandalone;
  } catch {
    return false;
  }
}

/**
 * Detects mobile/tablet browsers where OAuth popups are often blocked or unreliable.
 */
export function isMobileDevice(): boolean {
  try {
    if (typeof navigator === 'undefined') return false;
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );
  } catch {
    return false;
  }
}
