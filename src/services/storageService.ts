import { doc, onSnapshot, setDoc, FirestoreError } from 'firebase/firestore';
import { db } from '../firebase';
import { AppData } from '../types';
import { createCleanData, createDemoData } from '../data/demoData';

const STORAGE_KEY = 'kocum_benim_app_data_v1';
const GEMINI_KEY_STORAGE = 'kocum_benim_gemini_api_key';
const SHARED_COLLECTION = 'kocumBenim';
const SHARED_DOC_ID = 'ortakAlan';

/**
 * Gemini API key is strictly kept in browser localStorage per device
 * and is NEVER persisted to Firestore or JSON workspace exports.
 */
export function getStoredGeminiApiKey(): string {
  try {
    return (window.localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setStoredGeminiApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (!trimmed) {
      window.localStorage.removeItem(GEMINI_KEY_STORAGE);
    } else {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    }
  } catch {
    // Ignore storage access errors gracefully
  }
}

export function clearStoredGeminiApiKey(): void {
  try {
    window.localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // Ignore storage access errors gracefully
  }
}

export interface PersistenceAdapter {
  load(): AppData;
  save(data: AppData): void;
  exportJSON(data: AppData): string;
  importJSON(rawJson: string): AppData;
  resetToDemo(): AppData;
  resetToClean(
    preserveSettings?: AppData['settings'],
    existingArsenalCards?: AppData['arsenalCards']
  ): AppData;
}

export function isValidAppData(parsed: unknown): parsed is AppData {
  if (!parsed || typeof parsed !== 'object') return false;
  const obj = parsed as Record<string, unknown>;
  return (
    typeof obj.version === 'number' &&
    typeof obj.settings === 'object' &&
    obj.settings !== null &&
    Array.isArray(obj.studyLogs) &&
    Array.isArray(obj.readingLogs) &&
    Array.isArray(obj.writtenExams) &&
    Array.isArray(obj.mockExams)
  );
}

export function normalizeAppData(parsed: AppData): AppData {
  const defaults = createCleanData();
  const normalizedLogs = (parsed.studyLogs || []).map((log) => {
    const merged: string[] = [];
    if (Array.isArray(log.lessonsLearned)) {
      for (const item of log.lessonsLearned) {
        const t = String(item || '').trim();
        if (t && !merged.includes(t)) merged.push(t);
      }
    }
    if (log.lessonLearned && log.lessonLearned.trim()) {
      const t = log.lessonLearned.trim();
      if (!merged.includes(t)) merged.push(t);
    }
    return {
      ...log,
      lessonsLearned: merged,
    };
  });

  const hasArsenal =
    Array.isArray(parsed.arsenalCards) && parsed.arsenalCards.length > 0;

  return {
    ...defaults,
    ...parsed,
    studyLogs: normalizedLogs,
    readingLogs: Array.isArray(parsed.readingLogs) ? parsed.readingLogs : [],
    plannerTasks: Array.isArray(parsed.plannerTasks) ? parsed.plannerTasks : [],
    restDays: Array.isArray(parsed.restDays) ? parsed.restDays : [],
    weeklyRestDayKeys: Array.isArray(parsed.weeklyRestDayKeys)
      ? parsed.weeklyRestDayKeys
      : [],
    writtenExams: Array.isArray(parsed.writtenExams) ? parsed.writtenExams : [],
    mockExams: Array.isArray(parsed.mockExams) ? parsed.mockExams : [],
    dailyCheckIns:
      parsed.dailyCheckIns && typeof parsed.dailyCheckIns === 'object'
        ? parsed.dailyCheckIns
        : {},
    coachObservations: Array.isArray(parsed.coachObservations)
      ? parsed.coachObservations
      : [],
    coachChatHistory: Array.isArray(parsed.coachChatHistory)
      ? parsed.coachChatHistory
      : [],
    arsenalCards: hasArsenal ? parsed.arsenalCards : defaults.arsenalCards,
    settings: {
      ...defaults.settings,
      ...parsed.settings,
      paceTargets: {
        ...defaults.settings.paceTargets,
        ...(parsed.settings?.paceTargets || {}),
      },
      weeklyGoals: {
        ...defaults.settings.weeklyGoals,
        ...(parsed.settings?.weeklyGoals || {}),
      },
      visionBoard: {
        ...defaults.settings.visionBoard,
        ...(parsed.settings?.visionBoard || {}),
      },
    },
  };
}

/**
 * Strips undefined values recursively so Firestore setDoc never rejects payload objects.
 */
export function sanitizeForFirestore<T>(payload: T): T {
  return JSON.parse(JSON.stringify(payload)) as T;
}

class LocalStorageAdapter implements PersistenceAdapter {
  load(): AppData {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        const seeded = createDemoData();
        this.save(seeded);
        return seeded;
      }
      const parsed = JSON.parse(raw);
      if (isValidAppData(parsed)) {
        return normalizeAppData(parsed);
      }
    } catch {
      // Fallback to demo data if corrupted
    }
    const seeded = createDemoData();
    this.save(seeded);
    return seeded;
  }

  save(data: AppData): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota errors gracefully
    }
  }

  exportJSON(data: AppData): string {
    return JSON.stringify(data, null, 2);
  }

  importJSON(rawJson: string): AppData {
    const parsed = JSON.parse(rawJson);
    if (!isValidAppData(parsed)) {
      throw new Error(
        'Geçersiz yedek dosyası formatı. Lütfen KOÇum Benim JSON yedeği seçin.'
      );
    }
    const normalized = normalizeAppData(parsed);
    this.save(normalized);
    return normalized;
  }

  resetToDemo(): AppData {
    const demo = createDemoData();
    this.save(demo);
    return demo;
  }

  resetToClean(
    preserveSettings?: AppData['settings'],
    existingArsenalCards?: AppData['arsenalCards']
  ): AppData {
    const clean = createCleanData(preserveSettings, existingArsenalCards);
    this.save(clean);
    return clean;
  }
}

export const storageService: PersistenceAdapter = new LocalStorageAdapter();

/**
 * Shared Cloud Workspace Sync via Firestore (kocumBenim/ortakAlan).
 * Student & Parent/Coach accounts read and write to this shared document in real time.
 */
export const cloudStorageService = {
  getDocRef() {
    return doc(db, SHARED_COLLECTION, SHARED_DOC_ID);
  },

  subscribe(callbacks: {
    onData: (data: AppData) => void;
    onEmpty: () => void;
    onPermissionDenied: () => void;
    onError: (message: string) => void;
  }): () => void {
    const ref = this.getDocRef();
    return onSnapshot(
      ref,
      (snapshot) => {
        if (!snapshot.exists()) {
          callbacks.onEmpty();
          return;
        }
        const raw = snapshot.data();
        if (isValidAppData(raw)) {
          const normalized = normalizeAppData(raw);
          // Cache locally for fast resume & offline visibility
          storageService.save(normalized);
          callbacks.onData(normalized);
        } else {
          callbacks.onEmpty();
        }
      },
      (error: FirestoreError) => {
        if (error.code === 'permission-denied') {
          callbacks.onPermissionDenied();
        } else {
          callbacks.onError(
            error.message || 'Bulut senkronizasyonu sırasında bir bağlantı hatası oluştu.'
          );
        }
      }
    );
  },

  async save(data: AppData): Promise<void> {
    const ref = this.getDocRef();
    const sanitized = sanitizeForFirestore({
      ...data,
      updatedAt: new Date().toISOString(),
    });
    await setDoc(ref, sanitized);
    storageService.save(data);
  },
};
