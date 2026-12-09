import {
  ChannelSubscription,
  PrivacySettings,
  ThemeConfig,
  WatchHistoryEntry,
} from '../types';
import { DEFAULT_THEME_CONFIG } from './themes';

const KEYS = {
  theme: 'libreview_theme_v1',
  privacy: 'libreview_privacy_v1',
  subscriptions: 'libreview_subscriptions_v1',
  history: 'libreview_history_v1',
};

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  stripTrackingParams: true,
  pauseWatchHistory: false,
  sponsorBlockEnabled: true,
  sponsorCategoryModes: {
    sponsor: 'auto',
    intro: 'auto',
    outro: 'manual',
    selfpromo: 'auto',
    interaction: 'manual',
    preview: 'show',
    music_offtopic: 'auto',
    filler: 'off',
  },
  backgroundAudioPreferred: true,
};

export function loadThemeConfig(): ThemeConfig {
  try {
    const raw = localStorage.getItem(KEYS.theme);
    if (!raw) return DEFAULT_THEME_CONFIG;
    return { ...DEFAULT_THEME_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_THEME_CONFIG;
  }
}

export function saveThemeConfig(config: ThemeConfig): void {
  localStorage.setItem(KEYS.theme, JSON.stringify(config));
}

export function loadPrivacySettings(): PrivacySettings {
  try {
    const raw = localStorage.getItem(KEYS.privacy);
    if (!raw) return DEFAULT_PRIVACY_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PRIVACY_SETTINGS,
      ...parsed,
      sponsorCategoryModes: {
        ...DEFAULT_PRIVACY_SETTINGS.sponsorCategoryModes,
        ...(parsed.sponsorCategoryModes || {}),
      },
    };
  } catch {
    return DEFAULT_PRIVACY_SETTINGS;
  }
}

export function savePrivacySettings(settings: PrivacySettings): void {
  localStorage.setItem(KEYS.privacy, JSON.stringify(settings));
}

export function loadSubscriptions(): ChannelSubscription[] {
  try {
    const raw = localStorage.getItem(KEYS.subscriptions);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveSubscriptions(subs: ChannelSubscription[]): void {
  localStorage.setItem(KEYS.subscriptions, JSON.stringify(subs));
}

export function loadWatchHistory(): WatchHistoryEntry[] {
  try {
    const raw = localStorage.getItem(KEYS.history);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveWatchHistory(history: WatchHistoryEntry[]): void {
  localStorage.setItem(KEYS.history, JSON.stringify(history.slice(0, 60)));
}

export function sanitizeCleanShareUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

export function exportLocalLibraryJson(): string {
  return JSON.stringify(
    {
      app: 'LibreView',
      exportedAt: new Date().toISOString(),
      theme: loadThemeConfig(),
      privacy: loadPrivacySettings(),
      subscriptions: loadSubscriptions(),
      history: loadWatchHistory(),
    },
    null,
    2
  );
}

export function wipeAllLocalStorage(): void {
  Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
}
