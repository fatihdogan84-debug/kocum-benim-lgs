import {
  doc,
  onSnapshot,
  runTransaction,
  FirestoreError,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  AppData,
  BookMetaOverride,
  ChatMessage,
  DailyCheckIn,
  QuestionBankProgressEntry,
} from '../types';
import { createCleanData, createDemoData } from '../data/demoData';
import { createSeedArsenalCards } from '../data/arsenalSeed';

const STORAGE_KEY = 'kocum_benim_app_data_v1';
const GEMINI_KEY_STORAGE = 'kocum_benim_gemini_api_key';
const AI_COACH_LOCAL_STORAGE_KEY = 'kocum_benim_ai_coach_local_v1';
const SHARED_COLLECTION = 'kocumBenim';
const SHARED_DOC_ID = 'ortakAlan';
const MAX_DELETED_IDS = 300;

export interface LocalAiCoachState {
  chatHistory: ChatMessage[];
  lastReport: string | null;
  lastReportGeneratedAt?: string | null;
}

/**
 * AI Coach chat history and generated reports are stored strictly in browser localStorage
 * to keep the shared Firestore document compact and well under the 1 MiB document limit.
 */
export function loadLocalAiCoachState(): LocalAiCoachState {
  try {
    const raw = window.localStorage.getItem(AI_COACH_LOCAL_STORAGE_KEY);
    if (!raw) {
      return { chatHistory: [], lastReport: null, lastReportGeneratedAt: null };
    }
    const parsed = JSON.parse(raw) as Partial<LocalAiCoachState>;
    return {
      chatHistory: Array.isArray(parsed.chatHistory) ? parsed.chatHistory.slice(-40) : [],
      lastReport: typeof parsed.lastReport === 'string' ? parsed.lastReport : null,
      lastReportGeneratedAt:
        typeof parsed.lastReportGeneratedAt === 'string' ? parsed.lastReportGeneratedAt : null,
    };
  } catch {
    return { chatHistory: [], lastReport: null, lastReportGeneratedAt: null };
  }
}

export function saveLocalAiCoachState(state: LocalAiCoachState): void {
  try {
    const safeState: LocalAiCoachState = {
      chatHistory: Array.isArray(state.chatHistory) ? state.chatHistory.slice(-40) : [],
      lastReport: typeof state.lastReport === 'string' ? state.lastReport : null,
      lastReportGeneratedAt: state.lastReportGeneratedAt ?? null,
    };
    window.localStorage.setItem(AI_COACH_LOCAL_STORAGE_KEY, JSON.stringify(safeState));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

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

export interface ImportPreviewResult {
  data: AppData;
  summary: {
    studyCount: number;
    mockCount: number;
    writtenCount: number;
    readingCount: number;
    completedBooksCount: number;
    taskCount: number;
  };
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

/**
 * Recursively sanitizes any payload before writing to Firestore or storing imported data:
 * - Drops keys with `undefined` values
 * - Converts `NaN`, `Infinity`, and `-Infinity` numbers safely to `0`
 * - Drops `undefined` elements from arrays
 * - Strips any accidental API key properties (`geminiApiKey`, `apiKey`)
 */
export function sanitizeForFirestore<T>(payload: T): T {
  const visit = (value: unknown): unknown => {
    if (value === null) return null;
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : 0;
    }
    if (typeof value === 'string' || typeof value === 'boolean') {
      return value;
    }
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (const item of value) {
        if (item !== undefined) {
          out.push(visit(item));
        }
      }
      return out;
    }
    if (typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v === undefined) continue;
        if (k === 'geminiApiKey' || k === 'apiKey') continue;
        out[k] = visit(v);
      }
      return out;
    }
    return undefined;
  };

  return visit(payload) as T;
}

export function isValidAppData(parsed: unknown): parsed is AppData {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.version !== 'number' || !Number.isFinite(obj.version)) return false;
  if (obj.version < 1 || obj.version > 2) return false;
  if (typeof obj.settings !== 'object' || obj.settings === null || Array.isArray(obj.settings)) {
    return false;
  }
  if (
    !Array.isArray(obj.studyLogs) ||
    !Array.isArray(obj.readingLogs) ||
    !Array.isArray(obj.writtenExams) ||
    !Array.isArray(obj.mockExams)
  ) {
    return false;
  }
  if (obj.plannerTasks !== undefined && !Array.isArray(obj.plannerTasks)) return false;
  if (obj.completedBooks !== undefined && !Array.isArray(obj.completedBooks)) return false;
  if (obj.coachObservations !== undefined && !Array.isArray(obj.coachObservations)) return false;
  if (obj.arsenalCards !== undefined && !Array.isArray(obj.arsenalCards)) return false;
  if (obj.wrongReviews !== undefined && !Array.isArray(obj.wrongReviews)) return false;
  if (
    obj.questionBankProgress !== undefined &&
    (typeof obj.questionBankProgress !== 'object' ||
      obj.questionBankProgress === null ||
      Array.isArray(obj.questionBankProgress))
  ) {
    return false;
  }
  if (obj.archivedBookIds !== undefined && !Array.isArray(obj.archivedBookIds)) return false;
  if (
    obj.bookMetaOverrides !== undefined &&
    (typeof obj.bookMetaOverrides !== 'object' ||
      obj.bookMetaOverrides === null ||
      Array.isArray(obj.bookMetaOverrides))
  ) {
    return false;
  }
  if (
    obj.dailyCheckIns !== undefined &&
    (typeof obj.dailyCheckIns !== 'object' ||
      obj.dailyCheckIns === null ||
      Array.isArray(obj.dailyCheckIns))
  ) {
    return false;
  }
  return true;
}

function capDeletedIds(ids: string[]): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (let i = ids.length - 1; i >= 0; i--) {
    const id = String(ids[i] || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
    if (unique.length >= MAX_DELETED_IDS) break;
  }
  return unique.reverse();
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
  const deletedIdSet = new Set(
    Array.isArray(parsed._deletedIds) ? parsed._deletedIds.map((x) => String(x)) : []
  );
  let mergedArsenal = hasArsenal ? parsed.arsenalCards : defaults.arsenalCards;
  if (hasArsenal) {
    const hasAnyAlmanca = mergedArsenal.some((c) => c.category === 'almanca');
    if (!hasAnyAlmanca) {
      const existingIds = new Set(mergedArsenal.map((c) => c.id));
      const almancaSeeds = createSeedArsenalCards(false).filter(
        (c) => c.category === 'almanca' && !existingIds.has(c.id) && !deletedIdSet.has(c.id)
      );
      if (almancaSeeds.length > 0) {
        mergedArsenal = [...mergedArsenal, ...almancaSeeds];
      }
    }
  }

  const rawSettings = (parsed.settings || {}) as AppData['settings'] & {
    geminiApiKey?: unknown;
    apiKey?: unknown;
  };
  const { geminiApiKey: _ignoreKey1, apiKey: _ignoreKey2, ...safeSettings } = rawSettings;

  const rawPace = safeSettings.paceTargets || {};
  const mergedPaceTargets: AppData['settings']['paceTargets'] = {
    ...defaults.settings.paceTargets,
  };
  for (const [subj, val] of Object.entries(rawPace)) {
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) {
      mergedPaceTargets[subj as keyof typeof mergedPaceTargets] = num;
    }
  }

  const normalized: AppData = {
    ...defaults,
    ...parsed,
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    studyLogs: normalizedLogs,
    readingLogs: Array.isArray(parsed.readingLogs) ? parsed.readingLogs : [],
    completedBooks: Array.isArray(parsed.completedBooks) ? parsed.completedBooks : [],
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
    arsenalCards: mergedArsenal,
    wrongReviews: Array.isArray(parsed.wrongReviews) ? parsed.wrongReviews : [],
    questionBankProgress:
      parsed.questionBankProgress &&
      typeof parsed.questionBankProgress === 'object' &&
      !Array.isArray(parsed.questionBankProgress)
        ? parsed.questionBankProgress
        : {},
    archivedBookIds: Array.isArray(parsed.archivedBookIds)
      ? Array.from(new Set(parsed.archivedBookIds.map((x) => String(x)).filter(Boolean)))
      : [],
    bookMetaOverrides:
      parsed.bookMetaOverrides &&
      typeof parsed.bookMetaOverrides === 'object' &&
      !Array.isArray(parsed.bookMetaOverrides)
        ? parsed.bookMetaOverrides
        : {},
    _rev:
      typeof parsed._rev === 'number' && Number.isFinite(parsed._rev) && parsed._rev >= 0
        ? Math.floor(parsed._rev)
        : 0,
    _updatedAt:
      typeof parsed._updatedAt === 'string' && parsed._updatedAt
        ? parsed._updatedAt
        : new Date().toISOString(),
    _deletedIds: Array.isArray(parsed._deletedIds)
      ? capDeletedIds(parsed._deletedIds.map((x) => String(x)))
      : [],
    ...(typeof parsed.lastBackupAt === 'string' && parsed.lastBackupAt
      ? { lastBackupAt: parsed.lastBackupAt }
      : {}),
    settings: {
      ...defaults.settings,
      ...safeSettings,
      dashboardCardOrder:
        safeSettings.dashboardCardOrder === 'vision-first' ||
        safeSettings.dashboardCardOrder === 'motivation-first'
          ? safeSettings.dashboardCardOrder
          : 'motivation-first',
      lgsDate:
        typeof safeSettings.lgsDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(safeSettings.lgsDate)
          ? safeSettings.lgsDate
          : defaults.settings.lgsDate,
      seasons:
        Array.isArray(safeSettings.seasons) && safeSettings.seasons.length > 0
          ? safeSettings.seasons
          : defaults.settings.seasons,
      paceTargets: mergedPaceTargets,
      weeklyGoals: {
        ...defaults.settings.weeklyGoals,
        ...(safeSettings.weeklyGoals || {}),
      },
      visionBoard: {
        ...defaults.settings.visionBoard,
        ...(safeSettings.visionBoard || {}),
        targetPercentile:
          typeof safeSettings.visionBoard?.targetPercentile === 'string' &&
          safeSettings.visionBoard.targetPercentile.trim()
            ? safeSettings.visionBoard.targetPercentile.trim()
            : defaults.settings.visionBoard.targetPercentile || '%0,5',
      },
    },
  };

  return sanitizeForFirestore(normalized);
}

/**
 * Validates and previews a JSON backup file before applying it.
 * Explicitly strips any API key fields and sanitizes undefined/NaN values.
 */
export function validateAndPreviewImportJSON(rawJson: string): ImportPreviewResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error(
      'Dosya geçerli bir JSON formatında değil. Lütfen bozulmamış bir KOÇum Benim yedek dosyası seçin.'
    );
  }

  if (!isValidAppData(parsed)) {
    throw new Error(
      'Geçersiz yedek dosyası şeması veya sürümü. Lütfen geçerli bir KOÇum Benim JSON yedeği seçin.'
    );
  }

  // Strip any accidental API key properties before normalizing
  const stripped = sanitizeForFirestore(parsed);
  const normalized = normalizeAppData(stripped);

  return {
    data: normalized,
    summary: {
      studyCount: normalized.studyLogs.length,
      mockCount: normalized.mockExams.length,
      writtenCount: normalized.writtenExams.length,
      readingCount: normalized.readingLogs.length,
      completedBooksCount: (normalized.completedBooks || []).length,
      taskCount: normalized.plannerTasks.length,
    },
  };
}

type IdCollectionKey =
  | 'studyLogs'
  | 'readingLogs'
  | 'completedBooks'
  | 'plannerTasks'
  | 'writtenExams'
  | 'mockExams'
  | 'coachObservations'
  | 'coachChatHistory'
  | 'arsenalCards'
  | 'wrongReviews';

const ID_COLLECTIONS: IdCollectionKey[] = [
  'studyLogs',
  'readingLogs',
  'completedBooks',
  'plannerTasks',
  'writtenExams',
  'mockExams',
  'coachObservations',
  'coachChatHistory',
  'arsenalCards',
  'wrongReviews',
];

interface IdentifiableItem {
  id: string;
  updatedAt?: string;
  createdAt?: string;
  timestamp?: string;
}

function getItemTimestamp(item: IdentifiableItem): string {
  return item.updatedAt || item.createdAt || item.timestamp || '';
}

/**
 * Automatically tracks deleted item IDs into `_deletedIds` and stamps `updatedAt`
 * on added or modified records so concurrent cloud transactions merge accurately.
 */
export function applyLocalMutationMeta(prev: AppData, next: AppData): AppData {
  const nowISO = new Date().toISOString();
  const deletedSet = new Set<string>(prev._deletedIds || []);
  const nextDeletedFromArg = next._deletedIds || [];
  for (const id of nextDeletedFromArg) {
    deletedSet.add(id);
  }

  const result: AppData = { ...next };

  for (const key of ID_COLLECTIONS) {
    const prevList = (prev[key] || []) as unknown as IdentifiableItem[];
    const nextList = (next[key] || []) as unknown as IdentifiableItem[];

    const prevMap = new Map<string, IdentifiableItem>();
    for (const item of prevList) {
      if (item && item.id) prevMap.set(item.id, item);
    }
    const nextIds = new Set<string>();
    const stampedList = nextList.map((item) => {
      if (!item || !item.id) return item;
      nextIds.add(item.id);
      // If an item with this ID was re-added, remove it from tombstones
      deletedSet.delete(item.id);

      const oldItem = prevMap.get(item.id);
      if (!oldItem || JSON.stringify(oldItem) !== JSON.stringify(item)) {
        // ChatMessage uses timestamp, other records use updatedAt
        if (key === 'coachChatHistory') {
          return item;
        }
        return { ...item, updatedAt: nowISO };
      }
      return item;
    });

    for (const oldItem of prevList) {
      if (oldItem && oldItem.id && !nextIds.has(oldItem.id)) {
        deletedSet.add(oldItem.id);
      }
    }

    (result as unknown as Record<string, unknown>)[key] = stampedList;
  }

  // Stamp modified dailyCheckIns with updatedAt
  const prevCheckIns = prev.dailyCheckIns || {};
  const nextCheckIns: Record<string, DailyCheckIn> = {};
  for (const [dateKey, checkIn] of Object.entries(next.dailyCheckIns || {})) {
    const oldCi = prevCheckIns[dateKey];
    if (!oldCi || JSON.stringify(oldCi) !== JSON.stringify(checkIn)) {
      nextCheckIns[dateKey] = { ...checkIn, updatedAt: nowISO };
    } else {
      nextCheckIns[dateKey] = checkIn;
    }
  }
  result.dailyCheckIns = nextCheckIns;
  result._deletedIds = capDeletedIds(Array.from(deletedSet));
  result._updatedAt = nowISO;

  return result;
}

function mergeById<T extends IdentifiableItem>(
  remoteList: T[],
  localList: T[],
  deletedSet: Set<string>
): T[] {
  const merged = new Map<string, T>();

  for (const item of remoteList) {
    if (!item || !item.id || deletedSet.has(item.id)) continue;
    merged.set(item.id, item);
  }

  for (const item of localList) {
    if (!item || !item.id || deletedSet.has(item.id)) continue;
    const existing = merged.get(item.id);
    if (!existing) {
      merged.set(item.id, item);
      continue;
    }
    const remoteTs = getItemTimestamp(existing);
    const localTs = getItemTimestamp(item);
    // Newer timestamp wins; on tie, local mutation wins
    if (!remoteTs || localTs >= remoteTs) {
      merged.set(item.id, item);
    }
  }

  return Array.from(merged.values());
}

/**
 * Merges a newer remote document with local edits inside a Firestore transaction
 * so concurrent edits from student and parent devices never silently overwrite each other.
 */
export function mergeAppDataForConflict(remote: AppData, local: AppData): AppData {
  const mergedDeletedIds = capDeletedIds([
    ...(remote._deletedIds || []),
    ...(local._deletedIds || []),
  ]);
  const deletedSet = new Set(mergedDeletedIds);

  const mergedCheckIns: Record<string, DailyCheckIn> = {
    ...(remote.dailyCheckIns || {}),
  };
  for (const [dateKey, localCi] of Object.entries(local.dailyCheckIns || {})) {
    const remoteCi = mergedCheckIns[dateKey];
    if (!remoteCi) {
      mergedCheckIns[dateKey] = localCi;
      continue;
    }
    const remoteTs = remoteCi.updatedAt || '';
    const localTs = localCi.updatedAt || '';
    mergedCheckIns[dateKey] = !remoteTs || localTs >= remoteTs ? localCi : remoteCi;
  }

  const mergedSettings: AppData['settings'] = {
    ...remote.settings,
    ...local.settings,
    parentPinHash: local.settings.parentPinHash || remote.settings.parentPinHash,
    parentPinSalt: local.settings.parentPinSalt || remote.settings.parentPinSalt,
  };

  const latestBackupAt =
    local.lastBackupAt && remote.lastBackupAt
      ? local.lastBackupAt >= remote.lastBackupAt
        ? local.lastBackupAt
        : remote.lastBackupAt
      : local.lastBackupAt || remote.lastBackupAt;

  const mergedQbProgress: Record<string, QuestionBankProgressEntry> = {
    ...(remote.questionBankProgress || {}),
  };
  for (const [testId, localEntry] of Object.entries(local.questionBankProgress || {})) {
    const remoteEntry = mergedQbProgress[testId];
    if (!remoteEntry) {
      mergedQbProgress[testId] = localEntry;
      continue;
    }
    const remoteU = Number(remoteEntry.u) || 0;
    const localU = Number(localEntry.u) || 0;
    mergedQbProgress[testId] = localU >= remoteU ? localEntry : remoteEntry;
  }

  const mergedBookMetaOverrides: Record<string, BookMetaOverride> = {
    ...(remote.bookMetaOverrides || {}),
  };
  for (const [bookId, localMeta] of Object.entries(local.bookMetaOverrides || {})) {
    const remoteMeta = mergedBookMetaOverrides[bookId];
    if (!remoteMeta) {
      mergedBookMetaOverrides[bookId] = localMeta;
      continue;
    }
    const remoteU = Number(remoteMeta.updatedAt) || 0;
    const localU = Number(localMeta.updatedAt) || 0;
    mergedBookMetaOverrides[bookId] = localU >= remoteU ? localMeta : remoteMeta;
  }

  return {
    ...remote,
    ...local,
    settings: mergedSettings,
    studyLogs: mergeById(remote.studyLogs, local.studyLogs, deletedSet),
    readingLogs: mergeById(remote.readingLogs, local.readingLogs, deletedSet),
    completedBooks: mergeById(
      remote.completedBooks || [],
      local.completedBooks || [],
      deletedSet
    ),
    plannerTasks: mergeById(remote.plannerTasks, local.plannerTasks, deletedSet),
    writtenExams: mergeById(remote.writtenExams, local.writtenExams, deletedSet),
    mockExams: mergeById(remote.mockExams, local.mockExams, deletedSet),
    coachObservations: mergeById(remote.coachObservations, local.coachObservations, deletedSet),
    coachChatHistory: mergeById(remote.coachChatHistory, local.coachChatHistory, deletedSet),
    arsenalCards: mergeById(remote.arsenalCards, local.arsenalCards, deletedSet),
    wrongReviews: mergeById(remote.wrongReviews || [], local.wrongReviews || [], deletedSet),
    questionBankProgress: mergedQbProgress,
    bookMetaOverrides: mergedBookMetaOverrides,
    archivedBookIds: local.archivedBookIds ?? remote.archivedBookIds ?? [],
    dailyCheckIns: mergedCheckIns,
    _deletedIds: mergedDeletedIds,
    ...(latestBackupAt ? { lastBackupAt: latestBackupAt } : {}),
  };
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
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeForFirestore(data)));
    } catch {
      // Ignore quota errors gracefully
    }
  }

  exportJSON(data: AppData): string {
    // Never include API keys or transient UI role escalation in JSON exports
    const cleanExport = sanitizeForFirestore({
      ...data,
      role: 'student' as const,
    });
    return JSON.stringify(cleanExport, null, 2);
  }

  importJSON(rawJson: string): AppData {
    const preview = validateAndPreviewImportJSON(rawJson);
    this.save(preview.data);
    return preview.data;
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
 * Uses Firestore transactions with revision checks and ID-level merging so
 * concurrent writes from Student & Parent/Coach devices never blindly overwrite each other.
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

  async save(
    data: AppData,
    options?: { forceReplace?: boolean }
  ): Promise<AppData> {
    const ref = this.getDocRef();
    const forceReplace = Boolean(options?.forceReplace);
    const localNormalized = normalizeAppData(data);

    const committed = await runTransaction(db, async (transaction) => {
      const remoteSnap = await transaction.get(ref);
      const nowISO = new Date().toISOString();
      let payloadToWrite: AppData = localNormalized;
      let remoteRev = 0;

      if (remoteSnap.exists()) {
        const remoteRaw = remoteSnap.data();
        if (isValidAppData(remoteRaw)) {
          const remoteNormalized = normalizeAppData(remoteRaw);
          remoteRev = remoteNormalized._rev ?? 0;
          const localRev = localNormalized._rev ?? 0;

          if (!forceReplace && remoteRev > localRev) {
            payloadToWrite = mergeAppDataForConflict(remoteNormalized, localNormalized);
          }
        }
      }

      const nextRev = Math.max(remoteRev, localNormalized._rev ?? 0) + 1;
      const finalDoc = sanitizeForFirestore<AppData>({
        ...payloadToWrite,
        // Never persist 'coach' into shared Firestore so another device never auto-unlocks
        role: 'student',
        // Keep AI coach chat history strictly in browser localStorage to protect Firestore 1 MiB limit
        coachChatHistory: [],
        _rev: nextRev,
        _updatedAt: nowISO,
      });

      transaction.set(ref, finalDoc);
      return finalDoc;
    });

    storageService.save(committed);
    return committed;
  },
};
