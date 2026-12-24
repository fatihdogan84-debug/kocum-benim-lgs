import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyAW-zx7BZUtI9MX1ktx1_bRL7P_kxuTWh8',
  authDomain: 'kocum-benim-lgs.firebaseapp.com',
  projectId: 'kocum-benim-lgs',
  storageBucket: 'kocum-benim-lgs.firebasestorage.app',
  messagingSenderId: '849210162064',
  appId: '1:849210162064:web:5cbaeee29bb3ff26bc1115',
  measurementId: 'G-1ECH4WFXFJ',
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createPersistentAuth(): Auth {
  try {
    return initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    // Fallback if auth was already initialized (e.g., HMR or repeated module evaluation)
    return getAuth(app);
  }
}

export const auth = createPersistentAuth();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const db = getFirestore(app);

const REMEMBER_DEVICE_STORAGE_KEY = 'kocum_benim_remember_device_v1';

/**
 * Reads the device-local "keep me signed in" boolean preference.
 * Default is true (persistent session on trusted personal device).
 * Never stores passwords or OAuth tokens.
 */
export function loadRememberDevicePref(): boolean {
  try {
    const raw = window.localStorage.getItem(REMEMBER_DEVICE_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveRememberDevicePref(remember: boolean): void {
  try {
    window.localStorage.setItem(REMEMBER_DEVICE_STORAGE_KEY, remember ? '1' : '0');
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

/**
 * Applies Firebase Auth persistence before initiating Google login.
 * Persistent mode prefers IndexedDB and gracefully falls back to localStorage.
 * Non-persistent mode scopes the session to the current browser tab/window.
 */
export async function applyAuthPersistence(remember: boolean): Promise<void> {
  if (!remember) {
    try {
      await setPersistence(auth, browserSessionPersistence);
    } catch {
      // Proceed safely if browser restricts storage APIs
    }
    return;
  }

  try {
    await setPersistence(auth, indexedDBLocalPersistence);
  } catch {
    try {
      await setPersistence(auth, browserLocalPersistence);
    } catch {
      // Fallback safely if both IndexedDB and localStorage are restricted
    }
  }
}

