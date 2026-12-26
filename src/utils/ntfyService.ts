import {
  AppData,
  MockExamType,
  NotificationEventSettings,
  NotificationSettings,
  NtfyEventKey,
  StudyType,
  Subject,
} from '../types';
import {
  formatTRNumber,
  getTodayISO,
  resolvePlannerTaskDateISO,
} from './calculations';

const NTFY_TIMEOUT_MS = 10000;
const TOPIC_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const SECURE_TOPIC_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export const DEFAULT_NOTIFICATION_EVENTS: NotificationEventSettings = {
  plannedTaskCompleted: true,
  allDailyTasksCompleted: true,
  mockExamSaved: true,
  bookCompleted: true,
  freeStudySaved: true,
  readingSessionSaved: false,
  miniQuizCompleted: false,
  taskStarted: false,
};

export const RECOMMENDED_NOTIFICATION_EVENTS: NotificationEventSettings = {
  ...DEFAULT_NOTIFICATION_EVENTS,
};

export const ALL_OFF_NOTIFICATION_EVENTS: NotificationEventSettings = {
  plannedTaskCompleted: false,
  allDailyTasksCompleted: false,
  mockExamSaved: false,
  bookCompleted: false,
  freeStudySaved: false,
  readingSessionSaved: false,
  miniQuizCompleted: false,
  taskStarted: false,
};

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: false,
  ntfyTopic: '',
  relayUrl: '',
  onlyInStudentMode: true,
  events: { ...DEFAULT_NOTIFICATION_EVENTS },
};

export interface NtfyNotificationPayload {
  title: string;
  message: string;
  priority?: 1 | 2 | 3 | 4 | 5;
  tags?: string[];
  click?: string;
}

export interface NtfySendResult {
  ok: boolean;
  error?: string;
}

export interface NtfyTopicValidation {
  valid: boolean;
  normalized: string;
  error?: string;
}

export interface NtfyRelayUrlValidation {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function normalizeNotificationSettings(
  raw?: Partial<NotificationSettings> | null
): NotificationSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      events: { ...DEFAULT_NOTIFICATION_EVENTS },
    };
  }

  const rawEvents = (raw.events || {}) as Partial<NotificationEventSettings>;
  const events: NotificationEventSettings = {
    plannedTaskCompleted:
      typeof rawEvents.plannedTaskCompleted === 'boolean'
        ? rawEvents.plannedTaskCompleted
        : DEFAULT_NOTIFICATION_EVENTS.plannedTaskCompleted,
    allDailyTasksCompleted:
      typeof rawEvents.allDailyTasksCompleted === 'boolean'
        ? rawEvents.allDailyTasksCompleted
        : DEFAULT_NOTIFICATION_EVENTS.allDailyTasksCompleted,
    mockExamSaved:
      typeof rawEvents.mockExamSaved === 'boolean'
        ? rawEvents.mockExamSaved
        : DEFAULT_NOTIFICATION_EVENTS.mockExamSaved,
    bookCompleted:
      typeof rawEvents.bookCompleted === 'boolean'
        ? rawEvents.bookCompleted
        : DEFAULT_NOTIFICATION_EVENTS.bookCompleted,
    freeStudySaved:
      typeof rawEvents.freeStudySaved === 'boolean'
        ? rawEvents.freeStudySaved
        : DEFAULT_NOTIFICATION_EVENTS.freeStudySaved,
    readingSessionSaved:
      typeof rawEvents.readingSessionSaved === 'boolean'
        ? rawEvents.readingSessionSaved
        : DEFAULT_NOTIFICATION_EVENTS.readingSessionSaved,
    miniQuizCompleted:
      typeof rawEvents.miniQuizCompleted === 'boolean'
        ? rawEvents.miniQuizCompleted
        : DEFAULT_NOTIFICATION_EVENTS.miniQuizCompleted,
    taskStarted:
      typeof rawEvents.taskStarted === 'boolean'
        ? rawEvents.taskStarted
        : DEFAULT_NOTIFICATION_EVENTS.taskStarted,
  };

  return {
    enabled: Boolean(raw.enabled),
    ntfyTopic: typeof raw.ntfyTopic === 'string' ? raw.ntfyTopic.trim() : '',
    relayUrl: typeof raw.relayUrl === 'string' ? raw.relayUrl.trim() : '',
    onlyInStudentMode:
      typeof raw.onlyInStudentMode === 'boolean'
        ? raw.onlyInStudentMode
        : DEFAULT_NOTIFICATION_SETTINGS.onlyInStudentMode,
    events,
    ...(typeof raw.updatedAt === 'string' && raw.updatedAt
      ? { updatedAt: raw.updatedAt }
      : {}),
  };
}

export function countEnabledNotificationEvents(
  settings: NotificationSettings | undefined
): number {
  const norm = normalizeNotificationSettings(settings);
  return Object.values(norm.events).filter(Boolean).length;
}

export function generateSecureNtfyTopic(): string {
  const length = 18;
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = '';
  for (let i = 0; i < length; i += 1) {
    suffix += SECURE_TOPIC_ALPHABET[bytes[i] % SECURE_TOPIC_ALPHABET.length];
  }
  return `kb-${suffix}`;
}

export function validateNtfyTopic(topic: string): NtfyTopicValidation {
  const normalized = (topic || '').trim();
  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: 'Lütfen bir ntfy kanal adı girin veya rastgele güvenli kanal üretin.',
    };
  }
  if (/\s/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Kanal adında boşluk bulunamaz.',
    };
  }
  if (normalized.length < 8) {
    return {
      valid: false,
      normalized,
      error: 'Kanal adı en az 8 karakter olmalıdır (güvenlik için en az 12 karakter önerilir).',
    };
  }
  if (normalized.length > 64) {
    return {
      valid: false,
      normalized,
      error: 'Kanal adı en fazla 64 karakter olabilir.',
    };
  }
  if (!TOPIC_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Kanal adı yalnızca İngilizce harf, rakam, tire (-) ve alt çizgi (_) içerebilir.',
    };
  }
  return { valid: true, normalized };
}

export function validateRelayUrl(url: string): NtfyRelayUrlValidation {
  const normalized = (url || '').trim();
  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: 'Önce Bildirim Köprü Adresini (/exec URL) girin.',
    };
  }
  if (!normalized.startsWith('https://')) {
    return {
      valid: false,
      normalized,
      error:
        'Bildirim Köprü Adresi https:// ile başlamalıdır (ör. https://script.google.com/macros/s/.../exec).',
    };
  }
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
      return {
        valid: false,
        normalized,
        error: 'Geçerli bir https:// Bildirim Köprü Adresi girin.',
      };
    }
    return { valid: true, normalized };
  } catch {
    return {
      valid: false,
      normalized,
      error: 'Geçerli bir https:// Bildirim Köprü Adresi girin.',
    };
  }
}

function getAppClickUrl(): string | undefined {
  try {
    if (typeof window === 'undefined' || !window.location) return undefined;
    const { origin, pathname } = window.location;
    if (!origin || origin === 'null') return undefined;
    return `${origin}${pathname || '/'}`;
  } catch {
    return undefined;
  }
}

async function postToNtfy(
  relayUrl: string,
  topic: string,
  payload: NtfyNotificationPayload
): Promise<NtfySendResult> {
  const controller = new AbortController();
  const timeoutId =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), NTFY_TIMEOUT_MS)
      : setTimeout(() => controller.abort(), NTFY_TIMEOUT_MS);

  try {
    const clickUrl = payload.click ?? getAppClickUrl();
    const bodyObj: Record<string, unknown> = {
      topic,
      title: payload.title,
      message: payload.message,
      priority: payload.priority ?? 3,
      ...(payload.tags && payload.tags.length > 0 ? { tags: payload.tags } : {}),
      ...(clickUrl ? { click: clickUrl } : {}),
    };

    // Simple CORS POST (`text/plain; charset=utf-8`) + `redirect: 'follow'` (no `keepalive`)
    // so Google Apps Script Web App 302 redirects resolve cleanly without CORS preflight.
    const response = await fetch(relayUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body: JSON.stringify(bodyObj),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsedJson: Record<string, unknown> | null = null;
    if (rawText.trim()) {
      try {
        const parsed = JSON.parse(rawText);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          parsedJson = parsed as Record<string, unknown>;
        }
      } catch {
        parsedJson = null;
      }
    }

    if (!response.ok) {
      const serverErr =
        parsedJson && typeof parsedJson.error === 'string' && parsedJson.error.trim()
          ? parsedJson.error.trim()
          : parsedJson && typeof parsedJson.message === 'string' && parsedJson.message.trim()
            ? parsedJson.message.trim()
            : `Sunucu yanıtı: HTTP ${response.status}`;
      return { ok: false, error: serverErr };
    }

    if (parsedJson) {
      if (parsedJson.ok === true) {
        return { ok: true };
      }
      if (parsedJson.ok === false) {
        const relayErr =
          typeof parsedJson.error === 'string' && parsedJson.error.trim()
            ? parsedJson.error.trim()
            : typeof parsedJson.message === 'string' && parsedJson.message.trim()
              ? parsedJson.message.trim()
              : 'Köprü sunucusu bildirimi iletemedi.';
        return { ok: false, error: relayErr };
      }
    }

    return {
      ok: false,
      error:
        'Köprü adresinden beklenen { "ok": true } JSON yanıtı alınamadı. Apps Script Web App erişiminin "Herkes (Anyone)" olduğunu doğrulayın.',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        error: 'İstek zaman aşımına uğradı (10 sn). Köprü adresini ve internet bağlantısını kontrol edin.',
      };
    }
    return {
      ok: false,
      error:
        err instanceof Error && err.message
          ? err.message
          : 'Bildirim köprü adresine ulaşılamadı.',
    };
  } finally {
    if (typeof window !== 'undefined') {
      window.clearTimeout(timeoutId);
    } else {
      clearTimeout(timeoutId);
    }
  }
}

/**
 * Common gated dispatcher for real app events.
 * Always fails silently so student workflow and Firestore writes are never interrupted.
 */
export async function sendNtfyEvent(
  settings: NotificationSettings | undefined,
  isParentUnlocked: boolean,
  eventKey: NtfyEventKey,
  payload: NtfyNotificationPayload
): Promise<void> {
  try {
    const norm = normalizeNotificationSettings(settings);
    if (!norm.enabled) return;

    const relayCheck = validateRelayUrl(norm.relayUrl || '');
    if (!relayCheck.valid) return;

    const topicCheck = validateNtfyTopic(norm.ntfyTopic);
    if (!topicCheck.valid) return;

    if (norm.onlyInStudentMode && isParentUnlocked) return;
    if (!norm.events[eventKey]) return;

    await postToNtfy(relayCheck.normalized, topicCheck.normalized, payload);
  } catch {
    // Silent by design: never surface network errors to the student or affect saved data
  }
}

/**
 * Explicit test button for Parent/Coach settings card.
 * Bypasses `onlyInStudentMode` and event toggles so parents can immediately verify their phone setup.
 */
export async function sendTestNotification(
  relayUrl: string,
  topic: string
): Promise<NtfySendResult> {
  const relayCheck = validateRelayUrl(relayUrl);
  if (!relayCheck.valid) {
    return {
      ok: false,
      error: relayCheck.error || 'Önce Bildirim Köprü Adresini (/exec URL) girin.',
    };
  }

  const topicCheck = validateNtfyTopic(topic);
  if (!topicCheck.valid) {
    return { ok: false, error: topicCheck.error || 'Geçersiz kanal adı.' };
  }

  return postToNtfy(relayCheck.normalized, topicCheck.normalized, {
    title: 'KOÇum Benim · Test Bildirimi',
    message:
      'ntfy.sh bağlantısı hazır! Öğrenci görevleri tamamladıkça bildirimler buraya düşecek.',
    priority: 3,
    tags: ['bell', 'white_check_mark'],
  });
}

// ============================================================================
// Structured Event Intents & Post-Commit Payload Builders
// ============================================================================

export type NtfyPendingIntent =
  | {
      type: 'planned_task_completed';
      subject: Subject;
      taskTitle: string;
      durationMinutes: number;
      correct?: number;
      wrong?: number;
      blank?: number;
      isNonQuestion: boolean;
      taskDateISO?: string | null;
      wasTodayAllDoneBefore: boolean;
    }
  | {
      type: 'mock_exam_saved';
      examType?: MockExamType;
      name: string;
      totalNet: number;
      successPct: number | null;
      durationMinutes?: number;
      completedTaskDateISO?: string | null;
      wasTodayAllDoneBefore?: boolean;
    }
  | {
      type: 'book_completed';
      title: string;
      totalPages?: number;
      totalMinutes?: number;
      totalBooksCount: number;
    }
  | {
      type: 'free_study_saved';
      subject: Subject;
      studyType: StudyType;
      topic: string;
      note?: string;
      durationMinutes: number;
      totalQuestions: number;
      correct: number;
      wrong: number;
      blank: number;
    }
  | {
      type: 'reading_session_saved';
      bookTitle: string;
      pages: number;
      durationMinutes: number;
    }
  | {
      type: 'mini_quiz_completed';
      correctCount: number;
      totalQuestions: number;
    }
  | {
      type: 'task_started';
      subject: Subject;
      isMockExam: boolean;
      taskTitle: string;
      estimatedMinutes?: number;
    };

export function getTodayPlannedTasksStatus(data: AppData): {
  todayISO: string;
  total: number;
  completed: number;
  allDone: boolean;
  totalMinutes: number;
  totalQuestions: number;
} {
  const todayISO = getTodayISO();
  const todayTasks = (data.plannerTasks || []).filter(
    (t) => t.day !== 'pool' && resolvePlannerTaskDateISO(t, todayISO) === todayISO
  );
  const total = todayTasks.length;
  const completed = todayTasks.filter((t) => t.completed).length;

  let totalMinutes = 0;
  let totalQuestions = 0;
  for (const t of todayTasks) {
    const mins =
      typeof t.completedDurationMinutes === 'number' && t.completedDurationMinutes > 0
        ? t.completedDurationMinutes
        : t.estimatedMinutes || 0;
    totalMinutes += mins;

    const counted =
      (t.completedCorrect ?? 0) + (t.completedWrong ?? 0) + (t.completedBlank ?? 0);
    if (counted > 0) {
      totalQuestions += counted;
    } else if (typeof t.targetQuestions === 'number' && t.targetQuestions > 0) {
      totalQuestions += t.targetQuestions;
    }
  }

  return {
    todayISO,
    total,
    completed,
    allDone: total >= 1 && completed === total,
    totalMinutes,
    totalQuestions,
  };
}

function formatDurationPart(durationMinutes: number): string {
  const safe = Math.max(0, Math.round(durationMinutes || 0));
  return safe > 0 ? `${safe} dk` : 'Süre girilmedi';
}

/**
 * Executes a queued notification intent against the committed AppData snapshot.
 * Runs silently in the background after Firestore persistence succeeds.
 */
export async function dispatchNtfyIntent(
  intent: NtfyPendingIntent,
  committedData: AppData,
  isParentUnlocked: boolean
): Promise<void> {
  try {
    const norm = normalizeNotificationSettings(committedData.notificationSettings);
    if (!norm.enabled) return;
    if (norm.onlyInStudentMode && isParentUnlocked) return;
    const relayCheck = validateRelayUrl(norm.relayUrl || '');
    if (!relayCheck.valid) return;
    const topicCheck = validateNtfyTopic(norm.ntfyTopic);
    if (!topicCheck.valid) return;

    if (intent.type === 'planned_task_completed') {
      const todayStatus = getTodayPlannedTasksStatus(committedData);
      const isTodayTask =
        !intent.taskDateISO || intent.taskDateISO === todayStatus.todayISO;
      const justFinishedToday =
        isTodayTask && !intent.wasTodayAllDoneBefore && todayStatus.allDone;

      const wantTask = norm.events.plannedTaskCompleted;
      const wantAllToday = norm.events.allDailyTasksCompleted && justFinishedToday;

      if (!wantTask && !wantAllToday) return;

      if (wantTask) {
        const c = Math.max(0, Math.round(intent.correct ?? 0));
        const w = Math.max(0, Math.round(intent.wrong ?? 0));
        const b = Math.max(0, Math.round(intent.blank ?? 0));
        const counted = c + w + b;
        const durPart = formatDurationPart(intent.durationMinutes);

        let message: string;
        if (!intent.isNonQuestion && counted > 0) {
          const net = c - w / 3;
          const acc = (c / counted) * 100;
          message = `${intent.taskTitle} | ${c}D ${w}Y ${b}B (${formatTRNumber(
            net,
            2
          )} Net · %${formatTRNumber(acc, 1)}) | ${durPart}`;
        } else {
          message = `${intent.taskTitle} | ${durPart}`;
        }

        if (wantAllToday) {
          message += `\nGünün planı tamamlandı (${todayStatus.total}/${todayStatus.total}) · Toplam ${todayStatus.totalMinutes} dk`;
        }

        await sendNtfyEvent(norm, isParentUnlocked, 'plannedTaskCompleted', {
          title: `Görev Tamamlandı · ${intent.subject}`,
          message,
          priority: 3,
          tags: wantAllToday ? ['white_check_mark', 'tada'] : ['white_check_mark'],
        });
        return;
      }

      // Only allDailyTasksCompleted is enabled
      await sendNtfyEvent(norm, isParentUnlocked, 'allDailyTasksCompleted', {
        title: 'Günün Planı Tamamlandı',
        message: `Bugünün tüm görevleri bitti (${todayStatus.total}/${todayStatus.total}) · Toplam ${todayStatus.totalMinutes} dk · ${todayStatus.totalQuestions} soru`,
        priority: 3,
        tags: ['tada'],
      });
      return;
    }

    if (intent.type === 'mock_exam_saved') {
      const todayStatus = getTodayPlannedTasksStatus(committedData);
      const justFinishedToday =
        Boolean(intent.completedTaskDateISO) &&
        intent.completedTaskDateISO === todayStatus.todayISO &&
        !intent.wasTodayAllDoneBefore &&
        todayStatus.allDone;

      const wantMock = norm.events.mockExamSaved;
      const wantAllToday = norm.events.allDailyTasksCompleted && justFinishedToday;

      if (!wantMock && !wantAllToday) return;

      if (wantMock) {
        const typeLabel =
          intent.examType === 'standard_lgs' ? 'Standart LGS' : 'AGİS / Özel';
        const pctPart =
          intent.successPct !== null
            ? ` (%${formatTRNumber(intent.successPct, 1)})`
            : '';
        const durPart =
          typeof intent.durationMinutes === 'number' && intent.durationMinutes > 0
            ? `Süre: ${Math.round(intent.durationMinutes)} dk`
            : 'Süresiz';

        let message = `${intent.name} | ${formatTRNumber(
          intent.totalNet,
          2
        )} Net${pctPart} | ${durPart}`;

        if (wantAllToday) {
          message += `\nGünün planı tamamlandı (${todayStatus.total}/${todayStatus.total}) · Toplam ${todayStatus.totalMinutes} dk`;
        }

        await sendNtfyEvent(norm, isParentUnlocked, 'mockExamSaved', {
          title: `Deneme Kaydedildi · ${typeLabel}`,
          message,
          priority: 3,
          tags: wantAllToday ? ['bar_chart', 'tada'] : ['bar_chart'],
        });
        return;
      }

      await sendNtfyEvent(norm, isParentUnlocked, 'allDailyTasksCompleted', {
        title: 'Günün Planı Tamamlandı',
        message: `Bugünün tüm görevleri bitti (${todayStatus.total}/${todayStatus.total}) · Toplam ${todayStatus.totalMinutes} dk · ${todayStatus.totalQuestions} soru`,
        priority: 3,
        tags: ['tada'],
      });
      return;
    }

    if (intent.type === 'book_completed') {
      const statParts: string[] = [];
      if (typeof intent.totalPages === 'number' && intent.totalPages > 0) {
        statParts.push(`${Math.round(intent.totalPages)} sayfa`);
      }
      if (typeof intent.totalMinutes === 'number' && intent.totalMinutes > 0) {
        statParts.push(`${Math.round(intent.totalMinutes)} dk`);
      }
      const statsStr = statParts.length > 0 ? ` | ${statParts.join(' · ')}` : '';
      await sendNtfyEvent(norm, isParentUnlocked, 'bookCompleted', {
        title: 'Kitap Tamamlandı',
        message: `${intent.title}${statsStr} (Toplam ${intent.totalBooksCount}. kitap)`,
        priority: 3,
        tags: ['books', 'tada'],
      });
      return;
    }

    if (intent.type === 'free_study_saved') {
      const durPart = formatDurationPart(intent.durationMinutes);
      const isTest = intent.studyType === 'Test / Soru Çözümü' && intent.totalQuestions > 0;
      let message: string;
      if (isTest) {
        const c = Math.max(0, Math.round(intent.correct));
        const w = Math.max(0, Math.round(intent.wrong));
        const b = Math.max(0, Math.round(intent.blank));
        const counted = c + w + b;
        if (counted > 0) {
          const net = c - w / 3;
          const acc = (c / counted) * 100;
          message = `${intent.totalQuestions} soru | ${c}D ${w}Y ${b}B (${formatTRNumber(
            net,
            2
          )} Net · %${formatTRNumber(acc, 1)}) | ${durPart}`;
        } else {
          message = `${intent.totalQuestions} soru | ${durPart}`;
        }
      } else {
        const label = intent.topic.trim() || intent.note?.trim() || intent.studyType;
        message = `${label} | ${durPart}`;
      }

      await sendNtfyEvent(norm, isParentUnlocked, 'freeStudySaved', {
        title: `Çalışma Kaydı · ${intent.subject}`,
        message,
        priority: 3,
        tags: ['memo'],
      });
      return;
    }

    if (intent.type === 'reading_session_saved') {
      await sendNtfyEvent(norm, isParentUnlocked, 'readingSessionSaved', {
        title: 'Okuma Kaydı',
        message: `${intent.bookTitle} | ${Math.max(1, Math.round(intent.pages))} sayfa · ${formatDurationPart(
          intent.durationMinutes
        )}`,
        priority: 3,
        tags: ['book'],
      });
      return;
    }

    if (intent.type === 'mini_quiz_completed') {
      const total = Math.max(1, Math.round(intent.totalQuestions));
      const correct = Math.max(0, Math.round(intent.correctCount));
      await sendNtfyEvent(norm, isParentUnlocked, 'miniQuizCompleted', {
        title: 'Mini Quiz Tamamlandı',
        message: `${total} Soruluk Mini Quiz | ${correct}/${total} Doğru`,
        priority: 3,
        tags: ['zap'],
      });
      return;
    }

    if (intent.type === 'task_started') {
      const scopeLabel = intent.isMockExam ? 'Deneme' : intent.subject;
      const estPart =
        typeof intent.estimatedMinutes === 'number' && intent.estimatedMinutes > 0
          ? ` (Tahmini ${Math.round(intent.estimatedMinutes)} dk)`
          : '';
      await sendNtfyEvent(norm, isParentUnlocked, 'taskStarted', {
        title: `Çalışma Başladı · ${scopeLabel}`,
        message: `${intent.taskTitle}${estPart}`,
        priority: 3,
        tags: ['stopwatch'],
      });
    }
  } catch {
    // Silent safeguard
  }
}
