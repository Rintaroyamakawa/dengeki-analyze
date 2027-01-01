import type { ExplorerSiteSettings, TimestampItem } from '@/types/archive';

const VIEW_STATE_KEY = 'nicosuko_explorer_view_state_v1';
const SCROLL_Y_KEY = 'nicosuko_explorer_scroll_y_v1';

export type ExplorerSortOrder = 'newest' | 'oldest' | 'timestamps';
export type ExplorerSection = 'archives' | 'notifications';
export type NotificationSubTab = 'ichiniko' | 'announcements';

export type PersistedModalState = {
  videoId: string;
  videoTitle: string;
  item: TimestampItem;
};

export type PersistedExplorerViewState = {
  activeSection: ExplorerSection;
  notificationTab: NotificationSubTab;
  selectedCategory: string;
  selectedBookmarkFolder: string;
  isCategoryMenuOpen: boolean;
  timestampQuery: string;
  sortOrder: ExplorerSortOrder;
  showTsLine: boolean;
  showChatLine: boolean;
  openVideoId: string;
  openVideoTitle: string;
  activeModal: PersistedModalState | null;
  settingsSnapshot: {
    defaultSortOrder: ExplorerSortOrder;
    defaultShowTsLine: boolean;
    defaultShowChatLine: boolean;
  };
};

function isValidSortOrder(v: unknown): v is ExplorerSortOrder {
  return v === 'newest' || v === 'oldest' || v === 'timestamps';
}

function normalizeSection(v: unknown): ExplorerSection {
  if (v === 'notifications' || v === 'ichiniko') return 'notifications';
  return 'archives';
}

function normalizeNotificationTab(v: unknown): NotificationSubTab {
  return v === 'announcements' ? 'announcements' : 'ichiniko';
}

function isValidTimestampItem(v: unknown): v is TimestampItem {
  if (!v || typeof v !== 'object') return false;
  const obj = v as Record<string, unknown>;
  return (
    typeof obj.time === 'string' &&
    typeof obj.seconds === 'number' &&
    Number.isFinite(obj.seconds) &&
    typeof obj.label === 'string'
  );
}

export function loadPersistedExplorerViewState(): PersistedExplorerViewState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(VIEW_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const snap =
      parsed.settingsSnapshot && typeof parsed.settingsSnapshot === 'object'
        ? (parsed.settingsSnapshot as Record<string, unknown>)
        : {};

    let activeModal: PersistedModalState | null = null;
    if (parsed.activeModal && typeof parsed.activeModal === 'object') {
      const m = parsed.activeModal as Record<string, unknown>;
      if (
        typeof m.videoId === 'string' &&
        m.videoId.trim() &&
        typeof m.videoTitle === 'string' &&
        isValidTimestampItem(m.item)
      ) {
        activeModal = {
          videoId: m.videoId.trim(),
          videoTitle: m.videoTitle,
          item: {
            time: m.item.time,
            seconds: Math.max(0, Math.floor(m.item.seconds)),
            label: m.item.label,
            source: typeof m.item.source === 'string' ? m.item.source : 'タイムスタンプ',
            authors: Array.isArray(m.item.authors)
              ? m.item.authors.filter((a): a is string => typeof a === 'string')
              : [],
            count:
              typeof m.item.count === 'number' && m.item.count > 0 ? m.item.count : 1,
          },
        };
      }
    }

    return {
      activeSection: normalizeSection(parsed.activeSection),
      notificationTab: normalizeNotificationTab(parsed.notificationTab),
      selectedCategory:
        typeof parsed.selectedCategory === 'string' && parsed.selectedCategory.trim()
          ? parsed.selectedCategory
          : 'all',
      selectedBookmarkFolder:
        typeof parsed.selectedBookmarkFolder === 'string' &&
        parsed.selectedBookmarkFolder.trim()
          ? parsed.selectedBookmarkFolder
          : 'all',
      isCategoryMenuOpen:
        typeof parsed.isCategoryMenuOpen === 'boolean'
          ? parsed.isCategoryMenuOpen
          : true,
      timestampQuery:
        typeof parsed.timestampQuery === 'string' ? parsed.timestampQuery : '',
      sortOrder: isValidSortOrder(parsed.sortOrder) ? parsed.sortOrder : 'newest',
      showTsLine: typeof parsed.showTsLine === 'boolean' ? parsed.showTsLine : true,
      showChatLine:
        typeof parsed.showChatLine === 'boolean' ? parsed.showChatLine : true,
      openVideoId:
        typeof parsed.openVideoId === 'string' ? parsed.openVideoId.trim() : '',
      openVideoTitle:
        typeof parsed.openVideoTitle === 'string' ? parsed.openVideoTitle : '',
      activeModal,
      settingsSnapshot: {
        defaultSortOrder: isValidSortOrder(snap.defaultSortOrder)
          ? snap.defaultSortOrder
          : 'newest',
        defaultShowTsLine:
          typeof snap.defaultShowTsLine === 'boolean' ? snap.defaultShowTsLine : true,
        defaultShowChatLine:
          typeof snap.defaultShowChatLine === 'boolean' ? snap.defaultShowChatLine : true,
      },
    };
  } catch {
    return null;
  }
}

export function savePersistedExplorerViewState(
  state: PersistedExplorerViewState
): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(VIEW_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

export function loadPersistedScrollY(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SCROLL_Y_KEY);
    if (raw === null) return null;
    const val = Number.parseInt(raw, 10);
    return Number.isFinite(val) && val >= 0 ? val : null;
  } catch {
    return null;
  }
}

export function savePersistedScrollY(y: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SCROLL_Y_KEY, String(Math.max(0, Math.round(y))));
  } catch {
    // ignore
  }
}

export function createSettingsSnapshot(settings: ExplorerSiteSettings) {
  return {
    defaultSortOrder: settings.defaultSortOrder,
    defaultShowTsLine: settings.defaultShowTsLine,
    defaultShowChatLine: settings.defaultShowChatLine,
  };
}
