import { ThemeConfig, ThemeId } from '../types';

export interface ThemePalette {
  id: ThemeId;
  name: string;
  description: string;
  isDark: boolean;
  canvas: string;
  surface: string;
  elevated: string;
  border: string;
  text: string;
  textMuted: string;
  defaultAccent: string;
}

export const THEME_PALETTES: Record<ThemeId, ThemePalette> = {
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian OLED',
    description: 'Pure low-glare black canvas tuned for night viewing',
    isDark: true,
    canvas: '#09090B',
    surface: '#121216',
    elevated: '#1B1B21',
    border: 'rgba(255, 255, 255, 0.09)',
    text: '#F4F4F5',
    textMuted: '#A1A1AA',
    defaultAccent: '#EF4444',
  },
  paper: {
    id: 'paper',
    name: 'Paper Daylight',
    description: 'High-contrast matte white surface for bright rooms',
    isDark: false,
    canvas: '#F7F7F8',
    surface: '#FFFFFF',
    elevated: '#EFEFF2',
    border: 'rgba(15, 23, 42, 0.10)',
    text: '#111827',
    textMuted: '#52525B',
    defaultAccent: '#DC2626',
  },
  slate: {
    id: 'slate',
    name: 'Nordic Slate',
    description: 'Cool deep-blue slate tones with crisp contrast',
    isDark: true,
    canvas: '#0B1120',
    surface: '#131C2E',
    elevated: '#1C2841',
    border: 'rgba(148, 163, 184, 0.15)',
    text: '#F1F5F9',
    textMuted: '#94A3B8',
    defaultAccent: '#0EA5E9',
  },
  moss: {
    id: 'moss',
    name: 'Forest Moss',
    description: 'Deep botanical charcoal with calm emerald highlights',
    isDark: true,
    canvas: '#0C120E',
    surface: '#131C16',
    elevated: '#1B271F',
    border: 'rgba(167, 243, 208, 0.12)',
    text: '#ECFDF5',
    textMuted: '#9CA3AF',
    defaultAccent: '#10B981',
  },
  amber: {
    id: 'amber',
    name: 'Amber Cinema',
    description: 'Warm dark-room screening palette for long sessions',
    isDark: true,
    canvas: '#120E0B',
    surface: '#1B1511',
    elevated: '#261E18',
    border: 'rgba(251, 191, 36, 0.14)',
    text: '#FAF5F0',
    textMuted: '#B8A99A',
    defaultAccent: '#F59E0B',
  },
};

export const ACCENT_SWATCHES = [
  { name: 'Crimson', value: '#EF4444' },
  { name: 'Coral', value: '#F97316' },
  { name: 'Amber', value: '#F59E0B' },
  { name: 'Emerald', value: '#10B981' },
  { name: 'Sky', value: '#0EA5E9' },
  { name: 'Indigo', value: '#6366F1' },
];

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  id: 'obsidian',
  name: 'Obsidian OLED',
  accentColor: '#EF4444',
  compactDensity: false,
  cornerStyle: 'balanced',
};

function getContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#09090B' : '#FFFFFF';
}

export function applyThemeToDocument(config: ThemeConfig): void {
  const palette = THEME_PALETTES[config.id] || THEME_PALETTES.obsidian;
  const root = document.documentElement;

  if (palette.isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const radiusMap = {
    sharp: { lg: '6px', sm: '4px' },
    balanced: { lg: '12px', sm: '8px' },
    soft: { lg: '18px', sm: '12px' },
  };
  const radii = radiusMap[config.cornerStyle] || radiusMap.balanced;
  const accent = config.accentColor || palette.defaultAccent;

  root.style.setProperty('--lv-canvas', palette.canvas);
  root.style.setProperty('--lv-surface', palette.surface);
  root.style.setProperty('--lv-elevated', palette.elevated);
  root.style.setProperty('--lv-border', palette.border);
  root.style.setProperty('--lv-text', palette.text);
  root.style.setProperty('--lv-text-muted', palette.textMuted);
  root.style.setProperty('--lv-accent', accent);
  root.style.setProperty('--lv-accent-fg', getContrastText(accent));
  root.style.setProperty('--lv-radius', radii.lg);
  root.style.setProperty('--lv-radius-sm', radii.sm);
}
