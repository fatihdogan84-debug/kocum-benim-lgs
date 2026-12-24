import {
  Rocket,
  Star,
  GraduationCap,
  Zap,
  Trophy,
  Target,
  Globe,
  Compass,
  BookOpen,
  Cat,
  type LucideIcon,
} from 'lucide-react';
import { ThemeId } from '../types';

export type AvatarId =
  | 'rocket'
  | 'star'
  | 'scholar'
  | 'zap'
  | 'trophy'
  | 'target'
  | 'planet'
  | 'compass'
  | 'book'
  | 'cat';

export type BgTextureId = 'plain' | 'dots' | 'grid' | 'glow';

export interface PersonalizationPrefs {
  avatarId: AvatarId;
  nickname: string;
  bgTexture: BgTextureId;
  confettiEnabled: boolean;
  soundEnabled: boolean;
}

export interface AvatarOption {
  id: AvatarId;
  label: string;
  icon: LucideIcon;
  bg: string;
  color: string;
}

export interface BgTextureOption {
  id: BgTextureId;
  label: string;
  desc: string;
}

export interface ThemeCatalogItem {
  id: ThemeId;
  name: string;
  desc: string;
  mode: 'light' | 'dark';
  isNew?: boolean;
  themeColor: string;
  preview: {
    canvas: string;
    sidebar: string;
    surface: string;
    border: string;
    accent: string;
    accentSoft: string;
    text: string;
    muted: string;
  };
}

export const PERSONALIZATION_STORAGE_KEY = 'kocum_benim_personalization_v1';
export const UI_PREFS_STORAGE_KEY = 'kocum_benim_ui_prefs_v1';
export const MAX_NICKNAME_LENGTH = 20;

export type PlannerDesktopViewMode = 'board' | 'daily';

export interface DeviceUiPrefs {
  sidebarCollapsed: boolean;
  plannerDesktopView: PlannerDesktopViewMode;
}

export const DEFAULT_DEVICE_UI_PREFS: DeviceUiPrefs = {
  sidebarCollapsed: false,
  plannerDesktopView: 'board',
};

export function loadDeviceUiPrefs(): DeviceUiPrefs {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DEVICE_UI_PREFS };
    const parsed = JSON.parse(raw) as Partial<DeviceUiPrefs>;
    const sidebarCollapsed =
      typeof parsed.sidebarCollapsed === 'boolean'
        ? parsed.sidebarCollapsed
        : DEFAULT_DEVICE_UI_PREFS.sidebarCollapsed;
    const plannerDesktopView: PlannerDesktopViewMode =
      parsed.plannerDesktopView === 'board' || parsed.plannerDesktopView === 'daily'
        ? parsed.plannerDesktopView
        : DEFAULT_DEVICE_UI_PREFS.plannerDesktopView;
    return { sidebarCollapsed, plannerDesktopView };
  } catch {
    return { ...DEFAULT_DEVICE_UI_PREFS };
  }
}

export function saveDeviceUiPrefs(patch: Partial<DeviceUiPrefs>): void {
  try {
    let existing: Record<string, unknown> = {};
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        existing = parsed as Record<string, unknown>;
      }
    }
    const next = {
      ...existing,
      ...(typeof patch.sidebarCollapsed === 'boolean'
        ? { sidebarCollapsed: patch.sidebarCollapsed }
        : {}),
      ...(patch.plannerDesktopView === 'board' || patch.plannerDesktopView === 'daily'
        ? { plannerDesktopView: patch.plannerDesktopView }
        : {}),
    };
    window.localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

export const DEFAULT_PERSONALIZATION: PersonalizationPrefs = {
  avatarId: 'rocket',
  nickname: '',
  bgTexture: 'plain',
  confettiEnabled: true,
  soundEnabled: false,
};

export const AVATAR_OPTIONS: AvatarOption[] = [
  {
    id: 'rocket',
    label: 'Roket',
    icon: Rocket,
    bg: 'rgba(37, 99, 235, 0.14)',
    color: '#2563eb',
  },
  {
    id: 'star',
    label: 'Yıldız',
    icon: Star,
    bg: 'rgba(217, 119, 6, 0.15)',
    color: '#d97706',
  },
  {
    id: 'scholar',
    label: 'Bilge',
    icon: GraduationCap,
    bg: 'rgba(124, 58, 237, 0.14)',
    color: '#7c3aed',
  },
  {
    id: 'zap',
    label: 'Şimşek',
    icon: Zap,
    bg: 'rgba(234, 88, 12, 0.15)',
    color: '#ea580c',
  },
  {
    id: 'trophy',
    label: 'Kupa',
    icon: Trophy,
    bg: 'rgba(202, 138, 4, 0.15)',
    color: '#ca8a04',
  },
  {
    id: 'target',
    label: 'Hedef',
    icon: Target,
    bg: 'rgba(225, 29, 72, 0.14)',
    color: '#e11d48',
  },
  {
    id: 'planet',
    label: 'Gezegen',
    icon: Globe,
    bg: 'rgba(8, 145, 178, 0.14)',
    color: '#0891b2',
  },
  {
    id: 'compass',
    label: 'Pusula',
    icon: Compass,
    bg: 'rgba(5, 150, 105, 0.14)',
    color: '#059669',
  },
  {
    id: 'book',
    label: 'Kitap',
    icon: BookOpen,
    bg: 'rgba(79, 70, 229, 0.14)',
    color: '#4f46e5',
  },
  {
    id: 'cat',
    label: 'Pati',
    icon: Cat,
    bg: 'rgba(219, 39, 119, 0.14)',
    color: '#db2777',
  },
];

export const BG_TEXTURE_OPTIONS: BgTextureOption[] = [
  {
    id: 'plain',
    label: 'Sade',
    desc: 'Temiz düz arka plan',
  },
  {
    id: 'dots',
    label: 'Noktalı Defter',
    desc: 'Hafif nokta ızgarası',
  },
  {
    id: 'grid',
    label: 'Kareli Defter',
    desc: 'İnce defter çizgileri',
  },
  {
    id: 'glow',
    label: 'Yumuşak Parıltı',
    desc: 'Köşelerde zarif ışık',
  },
];

export const THEME_CATALOG: ThemeCatalogItem[] = [
  {
    id: 'minimal-light',
    name: 'Minimal Aydınlık',
    desc: 'Ferah beyaz ve sakin mavi odak',
    mode: 'light',
    themeColor: '#f8fafc',
    preview: {
      canvas: '#f8fafc',
      sidebar: '#ffffff',
      surface: '#ffffff',
      border: '#e2e8f0',
      accent: '#2563eb',
      accentSoft: '#eff6ff',
      text: '#0f172a',
      muted: '#94a3b8',
    },
  },
  {
    id: 'deep-space',
    name: 'Derin Uzay',
    desc: 'Göz yormayan gece laciverti',
    mode: 'dark',
    themeColor: '#0b1120',
    preview: {
      canvas: '#0b1120',
      sidebar: '#131c31',
      surface: '#131c31',
      border: '#26344f',
      accent: '#38bdf8',
      accentSoft: '#162b46',
      text: '#f1f5f9',
      muted: '#64748b',
    },
  },
  {
    id: 'forest-focus',
    name: 'Orman & Odak',
    desc: 'Sakin adaçayı ve kağıt dokusu',
    mode: 'light',
    themeColor: '#f3f6f2',
    preview: {
      canvas: '#f3f6f2',
      sidebar: '#fbfcf9',
      surface: '#fbfcf9',
      border: '#dce5d9',
      accent: '#15803d',
      accentSoft: '#e4f0e5',
      text: '#1c2b21',
      muted: '#687f70',
    },
  },
  {
    id: 'dynamic-academy',
    name: 'Dinamik Akademi',
    desc: 'Modern indigo ve canlı vurgu',
    mode: 'light',
    themeColor: '#f7f6fb',
    preview: {
      canvas: '#f7f6fb',
      sidebar: '#ffffff',
      surface: '#ffffff',
      border: '#e6e2f2',
      accent: '#4f46e5',
      accentSoft: '#eef2ff',
      text: '#1e1b4b',
      muted: '#7c79a1',
    },
  },
  {
    id: 'sunset-warm',
    name: 'Gün Batımı',
    desc: 'Sıcak krem-şeftali ve mercan enerji',
    mode: 'light',
    isNew: true,
    themeColor: '#fff7f2',
    preview: {
      canvas: '#fff7f2',
      sidebar: '#fffcfa',
      surface: '#ffffff',
      border: '#f2ded2',
      accent: '#ea580c',
      accentSoft: '#ffedd5',
      text: '#2d1c16',
      muted: '#8c6b5d',
    },
  },
  {
    id: 'lavender-pastel',
    name: 'Lavanta & Pastel',
    desc: 'Açık buz-lila, zarif mor ve nane',
    mode: 'light',
    isNew: true,
    themeColor: '#f8f6ff',
    preview: {
      canvas: '#f8f6ff',
      sidebar: '#fdfcff',
      surface: '#ffffff',
      border: '#e5def7',
      accent: '#7c3aed',
      accentSoft: '#f1ecfe',
      text: '#231b38',
      muted: '#7c7099',
    },
  },
  {
    id: 'ocean-mint',
    name: 'Okyanus & Nane',
    desc: 'Ferah buz-mavi ve turkuaz netlik',
    mode: 'light',
    isNew: true,
    themeColor: '#f2f9fc',
    preview: {
      canvas: '#f2f9fc',
      sidebar: '#fafdff',
      surface: '#ffffff',
      border: '#d6eaf2',
      accent: '#0284c7',
      accentSoft: '#e0f2fe',
      text: '#0f2537',
      muted: '#5e7e94',
    },
  },
  {
    id: 'cyber-night',
    name: 'Siber Gece',
    desc: 'Koyu antrasit, yumuşak camgöbeği',
    mode: 'dark',
    isNew: true,
    themeColor: '#12101f',
    preview: {
      canvas: '#12101f',
      sidebar: '#1b1830',
      surface: '#1b1830',
      border: '#312c52',
      accent: '#22d3ee',
      accentSoft: '#163547',
      text: '#f3f1ff',
      muted: '#9b95be',
    },
  },
];

const VALID_AVATAR_IDS = new Set<AvatarId>(AVATAR_OPTIONS.map((item) => item.id));
const VALID_TEXTURE_IDS = new Set<BgTextureId>(BG_TEXTURE_OPTIONS.map((item) => item.id));

export function getAvatarOption(avatarId: AvatarId): AvatarOption {
  return AVATAR_OPTIONS.find((item) => item.id === avatarId) || AVATAR_OPTIONS[0];
}

export function getThemeCatalogItem(themeId: ThemeId): ThemeCatalogItem {
  return THEME_CATALOG.find((item) => item.id === themeId) || THEME_CATALOG[0];
}

export function sanitizeNickname(raw: string): string {
  return raw.replace(/\s+/g, ' ').slice(0, MAX_NICKNAME_LENGTH);
}

export function loadPersonalizationPrefs(): PersonalizationPrefs {
  try {
    const raw = window.localStorage.getItem(PERSONALIZATION_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSONALIZATION };
    const parsed = JSON.parse(raw) as Partial<PersonalizationPrefs>;
    const avatarId: AvatarId =
      parsed.avatarId && VALID_AVATAR_IDS.has(parsed.avatarId)
        ? parsed.avatarId
        : DEFAULT_PERSONALIZATION.avatarId;
    const bgTexture: BgTextureId =
      parsed.bgTexture && VALID_TEXTURE_IDS.has(parsed.bgTexture)
        ? parsed.bgTexture
        : DEFAULT_PERSONALIZATION.bgTexture;
    const nickname =
      typeof parsed.nickname === 'string'
        ? sanitizeNickname(parsed.nickname)
        : DEFAULT_PERSONALIZATION.nickname;
    const confettiEnabled =
      typeof parsed.confettiEnabled === 'boolean'
        ? parsed.confettiEnabled
        : DEFAULT_PERSONALIZATION.confettiEnabled;
    const soundEnabled =
      typeof parsed.soundEnabled === 'boolean'
        ? parsed.soundEnabled
        : DEFAULT_PERSONALIZATION.soundEnabled;

    return {
      avatarId,
      nickname,
      bgTexture,
      confettiEnabled,
      soundEnabled,
    };
  } catch {
    return { ...DEFAULT_PERSONALIZATION };
  }
}

export function savePersonalizationPrefs(prefs: PersonalizationPrefs): void {
  try {
    const sanitized: PersonalizationPrefs = {
      avatarId: VALID_AVATAR_IDS.has(prefs.avatarId)
        ? prefs.avatarId
        : DEFAULT_PERSONALIZATION.avatarId,
      nickname: sanitizeNickname(prefs.nickname),
      bgTexture: VALID_TEXTURE_IDS.has(prefs.bgTexture)
        ? prefs.bgTexture
        : DEFAULT_PERSONALIZATION.bgTexture,
      confettiEnabled: Boolean(prefs.confettiEnabled),
      soundEnabled: Boolean(prefs.soundEnabled),
    };
    window.localStorage.setItem(PERSONALIZATION_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioContext) {
      sharedAudioContext = new AudioCtx();
    }
    if (sharedAudioContext.state === 'suspended') {
      void sharedAudioContext.resume().catch(() => {});
    }
    return sharedAudioContext;
  } catch {
    return null;
  }
}

/**
 * Plays a gentle, short dual-tone chime via pure Web Audio API.
 * Safe no-op if the browser blocks or lacks Web Audio support.
 */
export function playSuccessDing(isGrand = false): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = isGrand ? [587.33, 783.99, 1046.5] : [587.33, 880];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.075);

      const start = now + idx * 0.075;
      const duration = isGrand && idx === notes.length - 1 ? 0.28 : 0.19;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.07, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + duration + 0.02);
    });
  } catch {
    // Silent fallback when audio cannot play
  }
}
