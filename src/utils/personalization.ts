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

export type CustomThemeBaseMode = 'light' | 'dark';

export interface CustomThemeConfig {
  baseMode: CustomThemeBaseMode;
  canvas: string;
  surface: string;
  accent: string;
  secondaryAccent: string;
  text: string;
}

export interface CustomThemePreset {
  id: string;
  name: string;
  config: CustomThemeConfig;
}

export const DEFAULT_CUSTOM_THEME: CustomThemeConfig = {
  baseMode: 'light',
  canvas: '#f8f6f2',
  surface: '#ffffff',
  accent: '#2563eb',
  secondaryAccent: '#0d9488',
  text: '#1e293b',
};

export const CUSTOM_THEME_PRESETS: CustomThemePreset[] = [
  {
    id: 'warm-cream',
    name: 'Sıcak Krem',
    config: {
      baseMode: 'light',
      canvas: '#faf5ee',
      surface: '#ffffff',
      accent: '#c2410c',
      secondaryAccent: '#0f766e',
      text: '#291d14',
    },
  },
  {
    id: 'night-emerald',
    name: 'Gece Zümrüt',
    config: {
      baseMode: 'dark',
      canvas: '#0b1614',
      surface: '#122421',
      accent: '#10b981',
      secondaryAccent: '#38bdf8',
      text: '#ecfdf5',
    },
  },
  {
    id: 'watermelon-navy',
    name: 'Karpuz & Lacivert',
    config: {
      baseMode: 'light',
      canvas: '#f4f7fc',
      surface: '#ffffff',
      accent: '#1d4ed8',
      secondaryAccent: '#e11d48',
      text: '#0f172a',
    },
  },
];

export type TimerVisualStyle = 'minimal' | 'ring' | 'flip' | 'pie' | 'bar';
export type TimerVisualSize = 'sm' | 'md' | 'lg' | 'xl';

export interface TimerDisplayPrefs {
  timerStyle: TimerVisualStyle;
  timerSize: TimerVisualSize;
  timerHideSeconds: boolean;
}

export const UI_PREFS_UPDATED_EVENT = 'kocum-ui-prefs-updated';

const VALID_TIMER_STYLES = new Set<TimerVisualStyle>(['minimal', 'ring', 'flip', 'pie', 'bar']);
const VALID_TIMER_SIZES = new Set<TimerVisualSize>(['sm', 'md', 'lg', 'xl']);

export function sanitizeTimerStyle(val: unknown): TimerVisualStyle {
  return typeof val === 'string' && VALID_TIMER_STYLES.has(val as TimerVisualStyle)
    ? (val as TimerVisualStyle)
    : 'minimal';
}

export function sanitizeTimerSize(val: unknown): TimerVisualSize {
  return typeof val === 'string' && VALID_TIMER_SIZES.has(val as TimerVisualSize)
    ? (val as TimerVisualSize)
    : 'md';
}

export interface DeviceUiPrefs {
  sidebarCollapsed: boolean;
  plannerDesktopView: PlannerDesktopViewMode;
  customThemeEnabled: boolean;
  customTheme: CustomThemeConfig;
  timerStyle: TimerVisualStyle;
  timerSize: TimerVisualSize;
  timerHideSeconds: boolean;
}

export const DEFAULT_DEVICE_UI_PREFS: DeviceUiPrefs = {
  sidebarCollapsed: false,
  plannerDesktopView: 'board',
  customThemeEnabled: false,
  customTheme: { ...DEFAULT_CUSTOM_THEME },
  timerStyle: 'minimal',
  timerSize: 'md',
  timerHideSeconds: false,
};

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function sanitizeCustomThemeConfig(raw?: Partial<CustomThemeConfig> | null): CustomThemeConfig {
  const baseMode: CustomThemeBaseMode = raw?.baseMode === 'dark' ? 'dark' : 'light';
  return {
    baseMode,
    canvas: normalizeHexColor(raw?.canvas, DEFAULT_CUSTOM_THEME.canvas),
    surface: normalizeHexColor(raw?.surface, DEFAULT_CUSTOM_THEME.surface),
    accent: normalizeHexColor(raw?.accent, DEFAULT_CUSTOM_THEME.accent),
    secondaryAccent: normalizeHexColor(raw?.secondaryAccent, DEFAULT_CUSTOM_THEME.secondaryAccent),
    text: normalizeHexColor(raw?.text, DEFAULT_CUSTOM_THEME.text),
  };
}

export function loadDeviceUiPrefs(): DeviceUiPrefs {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DEVICE_UI_PREFS, customTheme: { ...DEFAULT_CUSTOM_THEME } };
    const parsed = JSON.parse(raw) as Partial<DeviceUiPrefs>;
    const sidebarCollapsed =
      typeof parsed.sidebarCollapsed === 'boolean'
        ? parsed.sidebarCollapsed
        : DEFAULT_DEVICE_UI_PREFS.sidebarCollapsed;
    const plannerDesktopView: PlannerDesktopViewMode =
      parsed.plannerDesktopView === 'board' || parsed.plannerDesktopView === 'daily'
        ? parsed.plannerDesktopView
        : DEFAULT_DEVICE_UI_PREFS.plannerDesktopView;
    const customThemeEnabled =
      typeof parsed.customThemeEnabled === 'boolean'
        ? parsed.customThemeEnabled
        : false;
    const customTheme = sanitizeCustomThemeConfig(parsed.customTheme);
    const timerStyle = sanitizeTimerStyle(parsed.timerStyle);
    const timerSize = sanitizeTimerSize(parsed.timerSize);
    const timerHideSeconds =
      typeof parsed.timerHideSeconds === 'boolean'
        ? parsed.timerHideSeconds
        : DEFAULT_DEVICE_UI_PREFS.timerHideSeconds;
    return {
      sidebarCollapsed,
      plannerDesktopView,
      customThemeEnabled,
      customTheme,
      timerStyle,
      timerSize,
      timerHideSeconds,
    };
  } catch {
    return { ...DEFAULT_DEVICE_UI_PREFS, customTheme: { ...DEFAULT_CUSTOM_THEME } };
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
      ...(typeof patch.customThemeEnabled === 'boolean'
        ? { customThemeEnabled: patch.customThemeEnabled }
        : {}),
      ...(patch.customTheme
        ? { customTheme: sanitizeCustomThemeConfig(patch.customTheme) }
        : {}),
      ...(patch.timerStyle !== undefined
        ? { timerStyle: sanitizeTimerStyle(patch.timerStyle) }
        : {}),
      ...(patch.timerSize !== undefined
        ? { timerSize: sanitizeTimerSize(patch.timerSize) }
        : {}),
      ...(typeof patch.timerHideSeconds === 'boolean'
        ? { timerHideSeconds: patch.timerHideSeconds }
        : {}),
    };
    window.localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(next));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(UI_PREFS_UPDATED_EVENT, { detail: loadDeviceUiPrefs() }));
    }
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex, '#000000').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const w = Math.max(0, Math.min(1, weightB));
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(
    r1 + (r2 - r1) * w,
    g1 + (g2 - g1) * w,
    b1 + (b2 - b1) * w
  );
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(2)})`;
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Picks `#ffffff` or `#0f172a` based on WCAG contrast ratio against `bgHex`
 * so button labels remain legible on every custom accent color.
 */
export function getAutoReadableForeground(bgHex: string): '#ffffff' | '#0f172a' {
  const whiteContrast = getContrastRatio(bgHex, '#ffffff');
  const darkContrast = getContrastRatio(bgHex, '#0f172a');
  return whiteContrast >= darkContrast ? '#ffffff' : '#0f172a';
}

export function evaluateCustomThemeContrast(cfg: CustomThemeConfig): {
  canvasRatio: number;
  surfaceRatio: number;
  minRatio: number;
  isLowContrast: boolean;
} {
  const canvasRatio = getContrastRatio(cfg.canvas, cfg.text);
  const surfaceRatio = getContrastRatio(cfg.surface, cfg.text);
  const minRatio = Math.min(canvasRatio, surfaceRatio);
  return {
    canvasRatio,
    surfaceRatio,
    minRatio,
    isLowContrast: minRatio < 4.5,
  };
}

/**
 * Automatically adjusts text (and gently harmonizes canvas/surface if they disagree on polarity)
 * so both canvas and card surfaces meet WCAG AA (>= 4.5:1) contrast with the main text color.
 */
export function fixCustomThemeContrast(cfg: CustomThemeConfig): CustomThemeConfig {
  const isDark = cfg.baseMode === 'dark';
  let nextCanvas = cfg.canvas;
  let nextSurface = cfg.surface;

  // Ensure both canvas and surface match the chosen baseMode luminance band if heavily mismatched
  if (isDark) {
    if (getRelativeLuminance(nextCanvas) > 0.22) {
      nextCanvas = mixHex(nextCanvas, '#0b1120', 0.8);
    }
    if (getRelativeLuminance(nextSurface) > 0.28) {
      nextSurface = mixHex(nextSurface, '#131d31', 0.78);
    }
  } else {
    if (getRelativeLuminance(nextCanvas) < 0.45) {
      nextCanvas = mixHex(nextCanvas, '#f8fafc', 0.82);
    }
    if (getRelativeLuminance(nextSurface) < 0.5) {
      nextSurface = mixHex(nextSurface, '#ffffff', 0.85);
    }
  }

  const preferredText = isDark ? '#f8fafc' : '#0f172a';
  const altText = isDark ? '#0f172a' : '#f8fafc';
  const prefMin = Math.min(
    getContrastRatio(nextCanvas, preferredText),
    getContrastRatio(nextSurface, preferredText)
  );
  const altMin = Math.min(
    getContrastRatio(nextCanvas, altText),
    getContrastRatio(nextSurface, altText)
  );

  return {
    ...cfg,
    canvas: nextCanvas,
    surface: nextSurface,
    text: prefMin >= altMin ? preferredText : altText,
  };
}

const CUSTOM_THEME_CSS_VAR_KEYS = [
  '--bg-canvas',
  '--bg-surface',
  '--bg-surface-muted',
  '--bg-surface-hover',
  '--border-subtle',
  '--border-strong',
  '--text-primary',
  '--text-secondary',
  '--text-muted',
  '--accent',
  '--accent-hover',
  '--accent-soft',
  '--accent-fg',
  '--accent-text',
  '--success',
  '--success-soft',
  '--warning',
  '--warning-soft',
  '--info',
  '--info-soft',
  '--chart-grid',
  '--chart-axis',
] as const;

export function deriveCustomThemeCssVars(cfg: CustomThemeConfig): Record<string, string> {
  const safe = sanitizeCustomThemeConfig(cfg);
  const isDark = safe.baseMode === 'dark';

  const surfaceMuted = mixHex(safe.surface, isDark ? '#ffffff' : '#0f172a', isDark ? 0.06 : 0.045);
  const surfaceHover = mixHex(safe.surface, isDark ? '#ffffff' : '#0f172a', isDark ? 0.11 : 0.085);
  const borderSubtle = mixHex(safe.surface, safe.text, isDark ? 0.16 : 0.14);
  const borderStrong = mixHex(safe.surface, safe.text, isDark ? 0.28 : 0.25);

  const textSecondary = mixHex(safe.text, safe.surface, isDark ? 0.2 : 0.24);
  const textMuted = mixHex(safe.text, safe.surface, isDark ? 0.36 : 0.4);

  const accentHover = mixHex(safe.accent, isDark ? '#ffffff' : '#000000', 0.14);
  const accentSoft = isDark
    ? hexToRgba(safe.accent, 0.16)
    : mixHex(safe.surface, safe.accent, 0.11);
  const accentFg = getAutoReadableForeground(safe.accent);

  let accentText = safe.accent;
  if (getContrastRatio(safe.surface, accentText) < 4.2) {
    accentText = mixHex(safe.accent, isDark ? '#ffffff' : '#0f172a', 0.32);
  }

  let infoColor = safe.secondaryAccent;
  if (getContrastRatio(safe.surface, infoColor) < 3.6) {
    infoColor = mixHex(safe.secondaryAccent, isDark ? '#ffffff' : '#0f172a', 0.28);
  }
  const infoSoft = isDark
    ? hexToRgba(safe.secondaryAccent, 0.16)
    : mixHex(safe.surface, safe.secondaryAccent, 0.12);

  return {
    '--bg-canvas': safe.canvas,
    '--bg-surface': safe.surface,
    '--bg-surface-muted': surfaceMuted,
    '--bg-surface-hover': surfaceHover,
    '--border-subtle': borderSubtle,
    '--border-strong': borderStrong,
    '--text-primary': safe.text,
    '--text-secondary': textSecondary,
    '--text-muted': textMuted,
    '--accent': safe.accent,
    '--accent-hover': accentHover,
    '--accent-soft': accentSoft,
    '--accent-fg': accentFg,
    '--accent-text': accentText,
    '--success': isDark ? '#4ade80' : '#15803d',
    '--success-soft': isDark ? 'rgba(74, 222, 128, 0.14)' : '#f0fdf4',
    '--warning': isDark ? '#fbbf24' : '#b45309',
    '--warning-soft': isDark ? 'rgba(251, 191, 36, 0.14)' : '#fffbeb',
    '--info': infoColor,
    '--info-soft': infoSoft,
    '--chart-grid': borderSubtle,
    '--chart-axis': textMuted,
  };
}

export function applyThemeToDocument(themeId: ThemeId, customTheme: CustomThemeConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', themeId);

  let metaTag = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!metaTag) {
    metaTag = document.createElement('meta');
    metaTag.name = 'theme-color';
    document.head.appendChild(metaTag);
  }

  if (themeId === 'custom') {
    const safe = sanitizeCustomThemeConfig(customTheme);
    const vars = deriveCustomThemeCssVars(safe);
    root.setAttribute('data-theme-mode', safe.baseMode);
    root.style.colorScheme = safe.baseMode;
    for (const [k, v] of Object.entries(vars)) {
      root.style.setProperty(k, v);
    }
    metaTag.content = safe.canvas;
    return;
  }

  // Preset theme: remove any inline custom overrides so stylesheet tokens apply cleanly
  for (const key of CUSTOM_THEME_CSS_VAR_KEYS) {
    root.style.removeProperty(key);
  }
  root.style.removeProperty('color-scheme');
  const themeMeta = getThemeCatalogItem(themeId);
  root.setAttribute('data-theme-mode', themeMeta.mode);
  metaTag.content = themeMeta.themeColor;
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
