import type { ExplorerSiteSettings } from '@/types/archive';

export const SITE_SETTINGS_STORAGE_KEY = 'nicosuko_site_settings_v1';

export const DEFAULT_EXPLORER_SITE_SETTINGS: ExplorerSiteSettings = {
  defaultSortOrder: 'newest',
  defaultShowTsLine: true,
  defaultShowChatLine: true,
  showIchinikoCard: true,
};

export function loadExplorerSiteSettings(): ExplorerSiteSettings {
  if (typeof window === 'undefined') return DEFAULT_EXPLORER_SITE_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SITE_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_EXPLORER_SITE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ExplorerSiteSettings>;
    return {
      ...DEFAULT_EXPLORER_SITE_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_EXPLORER_SITE_SETTINGS;
  }
}
