'use client';

import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useSearchParams, useRouter } from 'next/navigation';
import type { User } from 'firebase/auth';
import {
  FIREBASE_ACTIVATE_EVENT,
  FIREBASE_AUTH_HINT_KEY,
  getLoadedFirebaseClient,
  hasExistingFirebaseSession,
  isFirebaseConfigured,
  loadFirebaseClient,
  markFirebaseAuthHint,
} from '@/lib/firebaseLazy';
import {
  detachPushSubscriptionFromUser,
  getCurrentPushSubscriptionPayload,
  registerServiceWorker,
  syncPushSubscription,
} from '@/lib/pushSubscription';
import {
  clearAccountBookmarkCache,
  sanitizeBookmarkList,
  sanitizeFolderDescriptions,
  sanitizeFolderList,
} from '@/features/bookmarks/useBookmarks';
import {
  DEFAULT_SFX_VOLUME,
  DEFAULT_UI_STYLE,
  UI_STYLE_OPTIONS,
  normalizeSfxVolume,
  normalizeUiStyle,
  type UiStyle,
} from '@/lib/settings';
import { playEasterStepNote } from '@/lib/easterSfx';
import { formatUserDisplayLabel } from '@/lib/nicknameAuth';
import AnnouncementsView from '@/components/AnnouncementsView';
import SiteBackgroundDecor from '@/components/SiteBackgroundDecor';
import ToggleSwitch from '@/components/ToggleSwitch';
import ScrollToTopButton from '@/components/ScrollToTopButton';
import type { AnnouncementItem } from '@/types/archive';

const AuthModal = dynamic(() => import('@/components/AuthModal'), { ssr: false });

type SettingsTab = 'general' | 'archive' | 'ichiniko';
type ThemeMode = 'system' | 'light' | 'dark';
type ColorVisionMode = 'standard' | 'mild' | 'strong';

type SiteSettings = {
  themeMode: ThemeMode;
  colorVision: ColorVisionMode;
  uiStyle: UiStyle;
  sfxVolume: number;
  defaultSortOrder: 'newest' | 'oldest' | 'timestamps';
  defaultShowTsLine: boolean;
  defaultShowChatLine: boolean;
  showIchinikoCard: boolean;
  autoStopAtSceneEnd: boolean;
  ichinikoNotifyEnabled: boolean;
  notifyIchiniko: boolean;
  notifyUpdates: boolean;
  ichinikoNotifyHour: number;
  ichinikoNotifyMinute: number;
  ichinikoCustomTimeEnabled: boolean;
};

type IchinikoDocData = {
  themeMode?: ThemeMode;
  colorVision?: ColorVisionMode | 'cud';
  uiStyle?: UiStyle;
  sfxVolume?: number;
  defaultSortOrder?: 'newest' | 'oldest' | 'timestamps';
  defaultShowTsLine?: boolean;
  defaultShowChatLine?: boolean;
  showIchinikoCard?: boolean;
  autoStopAtSceneEnd?: boolean;
  ichinikoNotifyEnabled?: boolean;
  notifyIchiniko?: boolean;
  notifyUpdates?: boolean;
  ichinikoNotifyHour?: number;
  ichinikoNotifyMinute?: number;
  ichinikoNotifyTime?: string;
  ichinikoCustomTimeEnabled?: boolean;
};

const DEFAULT_NOTIFY_HOUR = 21;
const DEFAULT_NOTIFY_MINUTE = 0;

const DEFAULT_SITE_SETTINGS: SiteSettings = {
  themeMode: 'system',
  colorVision: 'standard',
  uiStyle: DEFAULT_UI_STYLE,
  sfxVolume: DEFAULT_SFX_VOLUME,
  defaultSortOrder: 'newest',
  defaultShowTsLine: true,
  defaultShowChatLine: true,
  showIchinikoCard: true,
  autoStopAtSceneEnd: true,
  ichinikoNotifyEnabled: false,
  notifyIchiniko: true,
  notifyUpdates: false,
  ichinikoNotifyHour: DEFAULT_NOTIFY_HOUR,
  ichinikoNotifyMinute: DEFAULT_NOTIFY_MINUTE,
  ichinikoCustomTimeEnabled: false,
};

const SITE_SETTINGS_STORAGE_KEY = 'nicosuko_site_settings_v1';
const READ_ANNOUNCEMENTS_STORAGE_KEY = 'nicosuko_read_announcement_ids_v1';

const THEME_OPTIONS: Array<{
  mode: ThemeMode;
  icon: string;
  label: string;
  desc: string;
}> = [
  {
    mode: 'light',
    icon: '☀️',
    label: 'ライトモード',
    desc: '常に明るい背景で表示します',
  },
  {
    mode: 'dark',
    icon: '🌙',
    label: 'ダークモード',
    desc: '常に暗い背景で表示します',
  },
  {
    mode: 'system',
    icon: '💻',
    label: '使用デバイスの設定に合わせる',
    desc: 'PC・スマホのOS外観設定に自動で合わせます',
  },
];

const COLOR_VISION_OPTIONS: Array<{
  mode: ColorVisionMode;
  icon: string;
  label: string;
  desc: string;
}> = [
  {
    mode: 'standard',
    icon: '🎨',
    label: '標準配色',
    desc: '通常のカラーパレットで表示します',
  },
  {
    mode: 'mild',
    icon: '🌿',
    label: '控えめ補正',
    desc: '画面全体の極端な色変化や太枠は抑え、赤・緑などの判別とコントラストだけを穏やかに整えます',
  },
  {
    mode: 'strong',
    icon: '👁️',
    label: 'しっかり補正',
    desc: '色の違いをはっきり出し、ボタンや入力欄の枠線・下線などの手がかりも強めに表示します',
  },
];

const TIME_SLOTS: Array<{ hour: number; label: string; sub: string }> = [
  { hour: 0, label: '0時台', sub: '0:00〜' },
  { hour: 7, label: '7時台', sub: '朝' },
  { hour: 8, label: '8時台', sub: '朝' },
  { hour: 9, label: '9時台', sub: '朝' },
  { hour: 12, label: '12時台', sub: '昼' },
  { hour: 15, label: '15時台', sub: '午後' },
  { hour: 18, label: '18時台', sub: '夕方' },
  { hour: 19, label: '19時台', sub: '夜' },
  { hour: 20, label: '20時台', sub: '夜' },
  { hour: 21, label: '21時台', sub: '夜' },
  { hour: 22, label: '22時台', sub: '夜' },
  { hour: 23, label: '23時台', sub: '深夜' },
];

const parseTabParam = (tab: string | null): SettingsTab => {
  if (tab === 'ichiniko' || tab === 'notifications') {
    return 'ichiniko';
  }
  if (tab === 'archive' || tab === 'general') {
    return tab;
  }
  return 'general';
};

const normalizeThemeMode = (value: unknown): ThemeMode => {
  if (value === 'light' || value === 'dark' || value === 'system') {
    return value;
  }
  return 'system';
};

const normalizeColorVision = (value: unknown): ColorVisionMode => {
  if (value === 'standard' || value === 'mild' || value === 'strong') {
    return value;
  }
  if (value === 'cud') {
    return 'strong';
  }
  return 'standard';
};

const resolveIsDark = (mode: ThemeMode): boolean => {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
};

const applyAppearanceToDocument = (
  mode: ThemeMode,
  vision: ColorVisionMode,
  uiStyle: UiStyle
): boolean => {
  const isDark = resolveIsDark(mode);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('cud-mode', vision !== 'standard');
    root.dataset.theme = isDark ? 'dark' : 'light';
    root.dataset.themeMode = mode;
    root.dataset.colorVision = vision;
    root.dataset.uiStyle = uiStyle;
    root.style.colorScheme = isDark ? 'dark' : 'light';
    try {
      const targetHref = '/icon-48.png?v=5';
      let link = document.getElementById('nico-dynamic-favicon') as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement('link');
        link.id = 'nico-dynamic-favicon';
        link.rel = 'icon';
        link.type = 'image/png';
        link.sizes = '48x48';
        document.head.appendChild(link);
      }
      if (link.getAttribute('href') !== targetHref) {
        link.setAttribute('href', targetHref);
      }
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('nicosuko-theme-change'));
  }
  return isDark;
};

const clampHour = (h: unknown): number => {
  const n = typeof h === 'number' ? h : Number.parseInt(String(h ?? ''), 10);
  if (!Number.isFinite(n)) return DEFAULT_NOTIFY_HOUR;
  return Math.min(23, Math.max(0, Math.floor(n)));
};

const clampMinute = (m: unknown): number => {
  const n = typeof m === 'number' ? m : Number.parseInt(String(m ?? ''), 10);
  if (!Number.isFinite(n)) return DEFAULT_NOTIFY_MINUTE;
  return Math.min(59, Math.max(0, Math.floor(n)));
};

const formatTimeHHMM = (hour: number, minute: number): string =>
  `${clampHour(hour).toString().padStart(2, '0')}:${clampMinute(minute)
    .toString()
    .padStart(2, '0')}`;

const parseTimeHHMM = (
  timeStr: unknown
): { hour: number; minute: number } | null => {
  if (typeof timeStr !== 'string') return null;
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(timeStr.trim());
  if (!match) return null;
  return {
    hour: clampHour(Number(match[1])),
    minute: clampMinute(Number(match[2])),
  };
};

function mergeIchinikoDocIntoSettings(
  prev: SiteSettings,
  data: IchinikoDocData
): SiteSettings {
  const parsedTime = parseTimeHHMM(data.ichinikoNotifyTime);
  const nextHour = clampHour(
    data.ichinikoNotifyHour ?? parsedTime?.hour ?? DEFAULT_NOTIFY_HOUR
  );
  const nextMinute = clampMinute(
    data.ichinikoNotifyMinute ?? parsedTime?.minute ?? DEFAULT_NOTIFY_MINUTE
  );
  const nextCustom =
    typeof data.ichinikoCustomTimeEnabled === 'boolean'
      ? data.ichinikoCustomTimeEnabled
      : nextMinute !== 0;

  return {
    ...prev,
    themeMode:
      data.themeMode !== undefined
        ? normalizeThemeMode(data.themeMode)
        : prev.themeMode,
    colorVision:
      data.colorVision !== undefined
        ? normalizeColorVision(data.colorVision)
        : prev.colorVision,
    uiStyle:
      data.uiStyle !== undefined
        ? normalizeUiStyle(data.uiStyle)
        : prev.uiStyle,
    sfxVolume:
      data.sfxVolume !== undefined
        ? normalizeSfxVolume(data.sfxVolume)
        : prev.sfxVolume,
    defaultSortOrder:
      data.defaultSortOrder === 'newest' ||
      data.defaultSortOrder === 'oldest' ||
      data.defaultSortOrder === 'timestamps'
        ? data.defaultSortOrder
        : prev.defaultSortOrder,
    defaultShowTsLine:
      typeof data.defaultShowTsLine === 'boolean'
        ? data.defaultShowTsLine
        : prev.defaultShowTsLine,
    defaultShowChatLine:
      typeof data.defaultShowChatLine === 'boolean'
        ? data.defaultShowChatLine
        : prev.defaultShowChatLine,
    showIchinikoCard:
      typeof data.showIchinikoCard === 'boolean'
        ? data.showIchinikoCard
        : prev.showIchinikoCard,
    autoStopAtSceneEnd:
      typeof data.autoStopAtSceneEnd === 'boolean'
        ? data.autoStopAtSceneEnd
        : prev.autoStopAtSceneEnd,
    ichinikoNotifyEnabled: Boolean(data.ichinikoNotifyEnabled),
    notifyIchiniko:
      typeof data.notifyIchiniko === 'boolean'
        ? data.notifyIchiniko
        : prev.notifyIchiniko,
    notifyUpdates:
      typeof data.notifyUpdates === 'boolean'
        ? data.notifyUpdates
        : prev.notifyUpdates,
    ichinikoNotifyHour: nextHour,
    ichinikoNotifyMinute: nextMinute,
    ichinikoCustomTimeEnabled: nextCustom,
  };
}

function SettingsPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialTab = parseTabParam(searchParams.get('tab'));

  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [isDarkActive, setIsDarkActive] = useState<boolean>(false);
  const [permissionState, setPermissionState] = useState<
    NotificationPermission | 'unsupported'
  >('default');
  const [syncingPush, setSyncingPush] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(() => isFirebaseConfigured);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [announcementsLoading, setAnnouncementsLoading] = useState(true);
  const [readAnnouncementIds, setReadAnnouncementIds] = useState<string[]>([]);
  const [unreadBannerIds, setUnreadBannerIds] = useState<string[]>([]);

  const isWritingRemoteRef = useRef(false);
  const settingsRef = useRef<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    const nextTab = parseTabParam(searchParams.get('tab'));
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) setActiveTab(nextTab);
    });
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    let initialReadIds: string[] = [];
    try {
      const raw = window.localStorage.getItem(READ_ANNOUNCEMENTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          initialReadIds = parsed.filter(
            (id): id is string => typeof id === 'string'
          );
        }
      }
    } catch {
      // ignore
    }

    fetch('/api/announcements')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { announcements?: AnnouncementItem[] } | null) => {
        if (cancelled) return;
        setReadAnnouncementIds(initialReadIds);
        if (Array.isArray(json?.announcements)) {
          setAnnouncements(json.announcements);
        }
      })
      .catch((err) => console.error('おしらせの取得に失敗しました:', err))
      .finally(() => {
        if (!cancelled) setAnnouncementsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const unreadAnnouncementIds = announcements
    .map((a) => a.id)
    .filter((id) => !readAnnouncementIds.includes(id));
  const unreadAnnouncementCount = unreadAnnouncementIds.length;
  const unreadBannerIdSet = new Set(unreadBannerIds);

  useEffect(() => {
    if (activeTab !== 'ichiniko') return;
    if (unreadAnnouncementIds.length === 0) return;
    const snapshot = [...unreadAnnouncementIds];
    const timerId = window.setTimeout(() => {
      setUnreadBannerIds(snapshot);
      setReadAnnouncementIds((prev) => {
        const next = Array.from(new Set([...prev, ...snapshot]));
        try {
          window.localStorage.setItem(
            READ_ANNOUNCEMENTS_STORAGE_KEY,
            JSON.stringify(next)
          );
        } catch {
          // ignore
        }
        return next;
      });
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [activeTab, unreadAnnouncementIds]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;

    registerServiceWorker().catch((err) =>
      console.error('Service Worker 登録に失敗しました:', err)
    );

    Promise.resolve().then(() => {
      if (cancelled) return;
      if ('Notification' in window) {
        setPermissionState(Notification.permission);
      } else {
        setPermissionState('unsupported');
      }

      const raw = localStorage.getItem(SITE_SETTINGS_STORAGE_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Partial<SiteSettings> & {
            ichinikoNotifyHours?: number[];
          };
          const legacyHour = Array.isArray(parsed.ichinikoNotifyHours)
            ? parsed.ichinikoNotifyHours[0]
            : undefined;
          const nextTheme = normalizeThemeMode(parsed.themeMode);
          const nextVision = normalizeColorVision(parsed.colorVision);
          const nextStyle = normalizeUiStyle(parsed.uiStyle);
          setSettings({
            ...DEFAULT_SITE_SETTINGS,
            ...parsed,
            themeMode: nextTheme,
            colorVision: nextVision,
            uiStyle: nextStyle,
            sfxVolume:
              parsed.sfxVolume !== undefined
                ? normalizeSfxVolume(parsed.sfxVolume)
                : DEFAULT_SFX_VOLUME,
            notifyIchiniko:
              typeof parsed.notifyIchiniko === 'boolean'
                ? parsed.notifyIchiniko
                : true,
            notifyUpdates:
              typeof parsed.notifyUpdates === 'boolean'
                ? parsed.notifyUpdates
                : false,
            ichinikoNotifyHour: clampHour(
              parsed.ichinikoNotifyHour ?? legacyHour ?? DEFAULT_NOTIFY_HOUR
            ),
            ichinikoNotifyMinute: clampMinute(
              parsed.ichinikoNotifyMinute ?? DEFAULT_NOTIFY_MINUTE
            ),
            ichinikoCustomTimeEnabled: Boolean(parsed.ichinikoCustomTimeEnabled),
          });
          setIsDarkActive(applyAppearanceToDocument(nextTheme, nextVision, nextStyle));
        } catch (e) {
          console.error('サイト設定の読み込みに失敗しました:', e);
          setIsDarkActive(
            applyAppearanceToDocument(
              DEFAULT_SITE_SETTINGS.themeMode,
              DEFAULT_SITE_SETTINGS.colorVision,
              DEFAULT_SITE_SETTINGS.uiStyle
            )
          );
        }
      } else {
        setIsDarkActive(
          applyAppearanceToDocument(
            DEFAULT_SITE_SETTINGS.themeMode,
            DEFAULT_SITE_SETTINGS.colorVision,
            DEFAULT_SITE_SETTINGS.uiStyle
          )
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    const isDark = applyAppearanceToDocument(
      settings.themeMode,
      settings.colorVision,
      settings.uiStyle
    );
    Promise.resolve().then(() => {
      if (!cancelled) setIsDarkActive(isDark);
    });

    if (settings.themeMode !== 'system' || !window.matchMedia) {
      return () => {
        cancelled = true;
      };
    }
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      setIsDarkActive(
        applyAppearanceToDocument('system', settings.colorVision, settings.uiStyle)
      );
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => {
      cancelled = true;
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, [settings.themeMode, settings.colorVision, settings.uiStyle]);

  const showSavedFeedback = useCallback((_text = '設定を保存しました') => {
    void _text;
  }, []);

  const persistLocalSettings = useCallback((next: SiteSettings) => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(SITE_SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch (err) {
      console.error('サイト設定の保存に失敗しました:', err);
    }
  }, []);

  const runSubscriptionSync = useCallback(
    async (
      enabled: boolean,
      hour: number,
      minute: number,
      targetUid?: string | null,
      options?: {
        propagateToAllUserDevices?: boolean;
        silent?: boolean;
        notifyIchiniko?: boolean;
        notifyUpdates?: boolean;
      }
    ) => {
      setSyncingPush(true);
      try {
        const safeHour = clampHour(hour);
        const safeMinute = clampMinute(minute);
        const resolvedNotifyIchiniko =
          options?.notifyIchiniko ?? settingsRef.current.notifyIchiniko;
        const resolvedNotifyUpdates =
          options?.notifyUpdates ?? settingsRef.current.notifyUpdates;
        const res = await syncPushSubscription({
          enabled,
          notifyHours: [safeHour],
          notifyTime: formatTimeHHMM(safeHour, safeMinute),
          notifyIchiniko: resolvedNotifyIchiniko,
          notifyUpdates: resolvedNotifyUpdates,
          uid: targetUid !== undefined ? targetUid : user?.uid ?? null,
          propagateToAllUserDevices: options?.propagateToAllUserDevices ?? true,
        });
        if (options?.silent) return;
        if (!res.ok && res.reason === 'missing_vapid_public_key') {
          showSavedFeedback(
            'ローカル設定は保存しました（サーバー側のPush通知設定が未構成のため端末登録は保留されました）'
          );
        } else if (!res.ok) {
          showSavedFeedback('ローカル設定は保存しました（端末のPush購読は未完了です）');
        } else {
          const isLinked = Boolean(
            targetUid !== undefined ? targetUid : user?.uid
          );
          showSavedFeedback(
            enabled
              ? isLinked
                ? `通知設定（${formatTimeHHMM(safeHour, safeMinute)} JST）を全同期端末へ保存しました`
                : `通知設定（${formatTimeHHMM(safeHour, safeMinute)} JST）をこの端末に保存しました`
              : isLinked
              ? '通知をオフにしました（同期端末にも反映）'
              : '通知をオフにしました'
          );
        }
      } catch (err) {
        console.error('Push購読同期エラー:', err);
        if (!options?.silent) {
          showSavedFeedback('ローカル設定は保存しました（購読通信でエラー）');
        }
      } finally {
        setSyncingPush(false);
      }
    },
    [showSavedFeedback, user]
  );

  const persistUserIchinikoSettings = useCallback(
    async (uid: string, next: SiteSettings) => {
      const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
      if (!fb) return;
      isWritingRemoteRef.current = true;
      try {
        const notifyTime = formatTimeHHMM(
          next.ichinikoNotifyHour,
          next.ichinikoNotifyMinute
        );
        await fb.firestoreMod.setDoc(
          fb.firestoreMod.doc(fb.db, 'users', uid, 'settings', 'ichiniko'),
          {
            themeMode: next.themeMode,
            colorVision: next.colorVision,
            uiStyle: next.uiStyle,
            defaultSortOrder: next.defaultSortOrder,
            defaultShowTsLine: next.defaultShowTsLine,
            defaultShowChatLine: next.defaultShowChatLine,
            showIchinikoCard: next.showIchinikoCard,
            autoStopAtSceneEnd: next.autoStopAtSceneEnd,
            sfxVolume: next.sfxVolume,
            ichinikoNotifyEnabled: next.ichinikoNotifyEnabled,
            notifyIchiniko: next.notifyIchiniko,
            notifyUpdates: next.notifyUpdates,
            ichinikoNotifyHour: next.ichinikoNotifyHour,
            ichinikoNotifyMinute: next.ichinikoNotifyMinute,
            ichinikoNotifyTime: notifyTime,
            ichinikoCustomTimeEnabled: next.ichinikoCustomTimeEnabled,
            updatedAtMs: Date.now(),
            updatedAt: fb.firestoreMod.serverTimestamp(),
          },
          { merge: true }
        );
      } finally {
        window.setTimeout(() => {
          isWritingRemoteRef.current = false;
        }, 250);
      }
    },
    []
  );

  useEffect(() => {
    if (!isFirebaseConfigured) {
      return;
    }

    let cancelled = false;
    let activated = false;
    let unsubscribe: (() => void) | null = null;

    const activateAuth = async () => {
      if (activated || cancelled) return;
      activated = true;

      const fb = await loadFirebaseClient();
      if (!fb || cancelled) {
        if (!cancelled) setAuthLoading(false);
        return;
      }

      unsubscribe = fb.authMod.onAuthStateChanged(fb.auth, (currentUser) => {
        if (cancelled) return;
        markFirebaseAuthHint(Boolean(currentUser));
        setUser(currentUser);
        setAuthLoading(false);
      });
    };

    const handleActivateEvent = () => {
      void activateAuth();
    };
    const handleStorageActivate = (event: StorageEvent) => {
      if (event.key === FIREBASE_AUTH_HINT_KEY && event.newValue === '1') {
        void activateAuth();
      }
    };

    window.addEventListener(FIREBASE_ACTIVATE_EVENT, handleActivateEvent);
    window.addEventListener('storage', handleStorageActivate);

    hasExistingFirebaseSession()
      .then((hasSession) => {
        if (cancelled) return;
        if (hasSession) {
          void activateAuth();
        } else {
          setAuthLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setAuthLoading(false);
      });

    return () => {
      cancelled = true;
      window.removeEventListener(FIREBASE_ACTIVATE_EVENT, handleActivateEvent);
      window.removeEventListener('storage', handleStorageActivate);
      if (unsubscribe) unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    (async () => {
      const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
      if (!fb || cancelled) return;

      const settingsDocRef = fb.firestoreMod.doc(
        fb.db,
        'users',
        user.uid,
        'settings',
        'ichiniko'
      );
      let isInitialSnapshot = true;

      unsubscribe = fb.firestoreMod.onSnapshot(
        settingsDocRef,
        async (snap) => {
          if (cancelled) return;
          if (!snap.exists()) {
            isInitialSnapshot = false;
            return;
          }
          if (snap.metadata.hasPendingWrites || isWritingRemoteRef.current) {
            isInitialSnapshot = false;
            return;
          }

          const data = snap.data() as IchinikoDocData;
          const nextMerged = mergeIchinikoDocIntoSettings(settingsRef.current, data);
          settingsRef.current = nextMerged;
          setSettings(nextMerged);
          persistLocalSettings(nextMerged);

          const canSyncThisDevice =
            !nextMerged.ichinikoNotifyEnabled ||
            (typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted');

          if (canSyncThisDevice) {
            await runSubscriptionSync(
              nextMerged.ichinikoNotifyEnabled,
              nextMerged.ichinikoNotifyHour,
              nextMerged.ichinikoNotifyMinute,
              user.uid,
              {
                propagateToAllUserDevices: false,
                silent: isInitialSnapshot,
                notifyIchiniko: nextMerged.notifyIchiniko,
                notifyUpdates: nextMerged.notifyUpdates,
              }
            );
          }

          if (!isInitialSnapshot) {
            showSavedFeedback(
              `別端末の設定変更を同期しました（${formatTimeHHMM(
                nextMerged.ichinikoNotifyHour,
                nextMerged.ichinikoNotifyMinute
              )}）`
            );
          }
          isInitialSnapshot = false;
        },
        (err) => {
          console.error('ユーザー通知設定のリアルタイム同期エラー:', err);
        }
      );

      fb.firestoreMod
        .getDoc(settingsDocRef)
        .catch((err) => console.error('ユーザー通知設定の初期読み込みエラー:', err));
    })();

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [user, persistLocalSettings, runSubscriptionSync, showSavedFeedback]);

  const updateSettings = useCallback(
    async (patch: Partial<SiteSettings>, noticeText = '設定を保存しました') => {
      const next: SiteSettings = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      setSettings(next);
      persistLocalSettings(next);
      if (user) {
        try {
          await persistUserIchinikoSettings(user.uid, next);
        } catch (err) {
          console.error('Firestoreへの設定保存に失敗しました:', err);
        }
      }
      showSavedFeedback(noticeText);
    },
    [persistLocalSettings, persistUserIchinikoSettings, showSavedFeedback, user]
  );

  const selectThemeMode = async (mode: ThemeMode) => {
    const label =
      THEME_OPTIONS.find((opt) => opt.mode === mode)?.label ?? '表示テーマ';
    const next: SiteSettings = { ...settingsRef.current, themeMode: mode };
    settingsRef.current = next;
    setSettings(next);
    persistLocalSettings(next);
    setIsDarkActive(
      applyAppearanceToDocument(mode, next.colorVision, next.uiStyle)
    );
    if (user) {
      try {
        await persistUserIchinikoSettings(user.uid, next);
      } catch (err) {
        console.error('テーマ設定のクラウド保存に失敗しました:', err);
      }
    }
    showSavedFeedback(`外観を「${label}」に変更しました`);
  };

  const selectColorVision = async (vision: ColorVisionMode) => {
    const label =
      COLOR_VISION_OPTIONS.find((opt) => opt.mode === vision)?.label ?? '配色モード';
    const next: SiteSettings = { ...settingsRef.current, colorVision: vision };
    settingsRef.current = next;
    setSettings(next);
    persistLocalSettings(next);
    setIsDarkActive(
      applyAppearanceToDocument(next.themeMode, vision, next.uiStyle)
    );
    if (user) {
      try {
        await persistUserIchinikoSettings(user.uid, next);
      } catch (err) {
        console.error('色覚設定のクラウド保存に失敗しました:', err);
      }
    }
    showSavedFeedback(`色覚サポートを「${label}」に変更しました`);
  };

  const selectUiStyle = async (style: UiStyle) => {
    const label =
      UI_STYLE_OPTIONS.find((opt) => opt.id === style)?.label ?? 'UIスタイル';
    const next: SiteSettings = { ...settingsRef.current, uiStyle: style };
    settingsRef.current = next;
    setSettings(next);
    persistLocalSettings(next);
    setIsDarkActive(
      applyAppearanceToDocument(next.themeMode, next.colorVision, style)
    );
    if (user) {
      try {
        await persistUserIchinikoSettings(user.uid, next);
      } catch (err) {
        console.error('UIスタイル設定のクラウド保存に失敗しました:', err);
      }
    }
    showSavedFeedback(`UIスタイルを「${label}」に変更しました`);
  };

  const toggleNotifyEnabled = async (nextEnabled: boolean) => {
    if (typeof window === 'undefined') return;

    if (nextEnabled) {
      if (!('Notification' in window)) {
        await updateSettings(
          { ichinikoNotifyEnabled: true },
          'このブラウザは通知に非対応です（設定のみ保存しました）'
        );
        return;
      }

      if (Notification.permission === 'default') {
        try {
          const result = await Notification.requestPermission();
          setPermissionState(result);
          if (result !== 'granted') {
            showSavedFeedback('通知が許可されませんでした（ブラウザ設定を確認してください）');
            return;
          }
        } catch (err) {
          console.error('通知許可リクエストに失敗:', err);
        }
      } else {
        setPermissionState(Notification.permission);
      }
    }

    const nextSettings: SiteSettings = {
      ...settingsRef.current,
      ichinikoNotifyEnabled: nextEnabled,
    };
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    persistLocalSettings(nextSettings);
    if (user) {
      try {
        await persistUserIchinikoSettings(user.uid, nextSettings);
      } catch (err) {
        console.error('Firestoreへの設定保存に失敗しました:', err);
      }
    }

    if (!nextEnabled || Notification.permission === 'granted') {
      await runSubscriptionSync(
        nextEnabled,
        nextSettings.ichinikoNotifyHour,
        nextSettings.ichinikoNotifyMinute,
        user?.uid ?? null,
        {
          notifyIchiniko: nextSettings.notifyIchiniko,
          notifyUpdates: nextSettings.notifyUpdates,
        }
      );
    } else {
      showSavedFeedback('設定を保存しました');
    }
  };

  const toggleNotificationCategory = async (
    kind: 'ichiniko' | 'updates',
    nextValue: boolean
  ) => {
    const nextSettings: SiteSettings = {
      ...settingsRef.current,
      ...(kind === 'ichiniko'
        ? { notifyIchiniko: nextValue }
        : { notifyUpdates: nextValue }),
    };
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    persistLocalSettings(nextSettings);

    if (user) {
      try {
        await persistUserIchinikoSettings(user.uid, nextSettings);
      } catch (err) {
        console.error('Firestoreへの通知種別設定保存に失敗しました:', err);
      }
    }

    const label =
      kind === 'ichiniko' ? '今日のいちニコ通知' : 'アップデート・おしらせ通知';
    if (
      nextSettings.ichinikoNotifyEnabled &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      await runSubscriptionSync(
        true,
        nextSettings.ichinikoNotifyHour,
        nextSettings.ichinikoNotifyMinute,
        user?.uid ?? null,
        {
          notifyIchiniko: nextSettings.notifyIchiniko,
          notifyUpdates: nextSettings.notifyUpdates,
          silent: true,
        }
      );
      showSavedFeedback(`${label}を${nextValue ? 'オン' : 'オフ'}にしました`);
    } else {
      showSavedFeedback(
        nextValue && !nextSettings.ichinikoNotifyEnabled
          ? `${label}をオンにしました（上の「プッシュ通知を受け取る」をオンにすると届きます）`
          : `${label}を${nextValue ? 'オン' : 'オフ'}にしました`
      );
    }
  };

  const selectPresetHour = async (hour: number) => {
    const safeHour = clampHour(hour);
    const nextSettings: SiteSettings = {
      ...settingsRef.current,
      ichinikoNotifyHour: safeHour,
      ichinikoNotifyMinute: 0,
      ichinikoCustomTimeEnabled: false,
    };
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    persistLocalSettings(nextSettings);
    if (user) {
      try {
        await persistUserIchinikoSettings(user.uid, nextSettings);
      } catch (err) {
        console.error('Firestoreへの設定保存に失敗しました:', err);
      }
    }

    if (nextSettings.ichinikoNotifyEnabled) {
      await runSubscriptionSync(true, safeHour, 0, user?.uid ?? null);
    } else {
      showSavedFeedback(`通知時刻を ${formatTimeHHMM(safeHour, 0)} に設定しました`);
    }
  };

  const toggleCustomTime = async (enabled: boolean) => {
    const current = settingsRef.current;
    const nextMinute = enabled ? current.ichinikoNotifyMinute : 0;
    const nextSettings: SiteSettings = {
      ...current,
      ichinikoCustomTimeEnabled: enabled,
      ichinikoNotifyMinute: nextMinute,
    };
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    persistLocalSettings(nextSettings);
    if (user) {
      try {
        await persistUserIchinikoSettings(user.uid, nextSettings);
      } catch (err) {
        console.error('Firestoreへの設定保存に失敗しました:', err);
      }
    }

    if (nextSettings.ichinikoNotifyEnabled) {
      await runSubscriptionSync(
        true,
        nextSettings.ichinikoNotifyHour,
        nextMinute,
        user?.uid ?? null
      );
    } else {
      showSavedFeedback(
        enabled
          ? `「その他」の時刻指定（${formatTimeHHMM(nextSettings.ichinikoNotifyHour, nextMinute)}）を有効にしました`
          : `通知時刻を ${formatTimeHHMM(nextSettings.ichinikoNotifyHour, 0)} に設定しました`
      );
    }
  };

  const updateCustomHourMinute = async (nextHourRaw: number, nextMinuteRaw: number) => {
    const safeHour = clampHour(nextHourRaw);
    const safeMinute = clampMinute(nextMinuteRaw);
    const nextSettings: SiteSettings = {
      ...settingsRef.current,
      ichinikoCustomTimeEnabled: true,
      ichinikoNotifyHour: safeHour,
      ichinikoNotifyMinute: safeMinute,
    };
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    persistLocalSettings(nextSettings);
    if (user) {
      try {
        await persistUserIchinikoSettings(user.uid, nextSettings);
      } catch (err) {
        console.error('Firestoreへの設定保存に失敗しました:', err);
      }
    }

    if (nextSettings.ichinikoNotifyEnabled) {
      await runSubscriptionSync(true, safeHour, safeMinute, user?.uid ?? null);
    } else {
      showSavedFeedback(`通知時刻を ${formatTimeHHMM(safeHour, safeMinute)} に設定しました`);
    }
  };

  const handleSendTestNotification = async () => {
    if (typeof window === 'undefined') return;
    if (!('Notification' in window)) {
      showSavedFeedback('このブラウザは通知に非対応です');
      return;
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
      setPermissionState(perm);
    }

    if (perm !== 'granted') {
      showSavedFeedback('通知がブロックまたは未許可になっています');
      return;
    }

    const reg = await registerServiceWorker();
    if (reg) {
      await reg.showNotification('✨ 今日のいちニコ（テスト通知）', {
        body: 'タップするとニコすこ！の「今日のいちニコ」をすぐ再生します',
        icon: '/icon.png?v=6',
        badge: '/badge-96.png?v=2',
        data: { url: '/?ichiniko=1&play=1' },
      });
    } else {
      new Notification('✨ 今日のいちニコ（テスト通知）', {
        body: 'タップするとニコすこ！の「今日のいちニコ」を開きます',
        icon: '/icon.png?v=6',
      });
    }
    showSavedFeedback('ローカルテスト通知を送信しました');
  };

  const handleSendServerTestPush = async () => {
    if (typeof window === 'undefined') return;
    if (!('Notification' in window)) {
      showSavedFeedback('このブラウザは通知に非対応です');
      return;
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
      setPermissionState(perm);
    }
    if (perm !== 'granted') {
      showSavedFeedback('通知がブロックまたは未許可になっています');
      return;
    }

    setSyncingPush(true);
    try {
      await syncPushSubscription({
        enabled: true,
        notifyHours: [clampHour(settings.ichinikoNotifyHour)],
        notifyTime: formatTimeHHMM(
          settings.ichinikoNotifyHour,
          settings.ichinikoNotifyMinute
        ),
        notifyIchiniko: settings.notifyIchiniko,
        notifyUpdates: settings.notifyUpdates,
        uid: user?.uid ?? null,
        propagateToAllUserDevices: false,
        markScheduleUpdated: false,
      });

      const subPayload = await getCurrentPushSubscriptionPayload();
      if (!subPayload) {
        showSavedFeedback('この端末の Push 購読を取得できませんでした');
        return;
      }

      const res = await fetch('/api/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: subPayload }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !json?.ok) {
        showSavedFeedback(json?.error || 'サーバーテスト通知の送信に失敗しました');
        return;
      }
      showSavedFeedback('本番サーバーからテスト通知を送信しました！数秒以内に届きます');
    } catch (err) {
      console.error('サーバーテスト通知エラー:', err);
      showSavedFeedback('サーバーテスト通知で通信エラーが発生しました');
    } finally {
      setSyncingPush(false);
    }
  };

  const handleExportBackup = () => {
    if (typeof window === 'undefined') return;
    try {
      const safeParse = (key: string, fallback: unknown) => {
        try {
          const raw = window.localStorage.getItem(key);
          return raw ? JSON.parse(raw) : fallback;
        } catch {
          return fallback;
        }
      };

      const backupPayload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        siteSettings: settings,
        bookmarks: safeParse('my_clip_bookmarks', []),
        bookmarkFolders: safeParse('nicosuko_bookmark_folders_v1', []),
        folderDescriptions: safeParse('nicosuko_bookmark_folder_descs_v1', {}),
      };

      const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `nicosuko-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showSavedFeedback('バックアップ（JSON）を保存しました');
    } catch (err) {
      console.error('バックアップ書き出しエラー:', err);
      showSavedFeedback('バックアップの保存に失敗しました');
    }
  };

  const handleImportBackupFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || typeof window === 'undefined') return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        showSavedFeedback('バックアップファイルの形式が正しくありません');
        return;
      }

      const hasKnownField =
        'siteSettings' in parsed ||
        'bookmarks' in parsed ||
        'bookmarkFolders' in parsed ||
        'folderDescriptions' in parsed;
      if (!hasKnownField) {
        showSavedFeedback('ニコすこ！のバックアップデータが見つかりませんでした');
        return;
      }

      let restoredSomething = false;

      if (
        parsed.siteSettings &&
        typeof parsed.siteSettings === 'object' &&
        !Array.isArray(parsed.siteSettings)
      ) {
        const rawS = parsed.siteSettings as Record<string, unknown>;
        const cur = settingsRef.current;
        const nextTheme = normalizeThemeMode(rawS.themeMode ?? cur.themeMode);
        const nextVision = normalizeColorVision(rawS.colorVision ?? cur.colorVision);
        const nextStyle = normalizeUiStyle(rawS.uiStyle ?? cur.uiStyle);
        const nextSort =
          rawS.defaultSortOrder === 'newest' ||
          rawS.defaultSortOrder === 'oldest' ||
          rawS.defaultSortOrder === 'timestamps'
            ? rawS.defaultSortOrder
            : cur.defaultSortOrder;
        const restored: SiteSettings = {
          themeMode: nextTheme,
          colorVision: nextVision,
          uiStyle: nextStyle,
          sfxVolume:
            rawS.sfxVolume !== undefined
              ? normalizeSfxVolume(rawS.sfxVolume)
              : cur.sfxVolume,
          defaultSortOrder: nextSort,
          defaultShowTsLine:
            typeof rawS.defaultShowTsLine === 'boolean'
              ? rawS.defaultShowTsLine
              : cur.defaultShowTsLine,
          defaultShowChatLine:
            typeof rawS.defaultShowChatLine === 'boolean'
              ? rawS.defaultShowChatLine
              : cur.defaultShowChatLine,
          showIchinikoCard:
            typeof rawS.showIchinikoCard === 'boolean'
              ? rawS.showIchinikoCard
              : cur.showIchinikoCard,
          autoStopAtSceneEnd:
            typeof rawS.autoStopAtSceneEnd === 'boolean'
              ? rawS.autoStopAtSceneEnd
              : cur.autoStopAtSceneEnd,
          ichinikoNotifyEnabled:
            typeof rawS.ichinikoNotifyEnabled === 'boolean'
              ? rawS.ichinikoNotifyEnabled
              : cur.ichinikoNotifyEnabled,
          notifyIchiniko:
            typeof rawS.notifyIchiniko === 'boolean'
              ? rawS.notifyIchiniko
              : cur.notifyIchiniko,
          notifyUpdates:
            typeof rawS.notifyUpdates === 'boolean'
              ? rawS.notifyUpdates
              : cur.notifyUpdates,
          ichinikoNotifyHour: clampHour(
            rawS.ichinikoNotifyHour ?? cur.ichinikoNotifyHour
          ),
          ichinikoNotifyMinute: clampMinute(
            rawS.ichinikoNotifyMinute ?? cur.ichinikoNotifyMinute
          ),
          ichinikoCustomTimeEnabled:
            typeof rawS.ichinikoCustomTimeEnabled === 'boolean'
              ? rawS.ichinikoCustomTimeEnabled
              : cur.ichinikoCustomTimeEnabled,
        };
        settingsRef.current = restored;
        setSettings(restored);
        persistLocalSettings(restored);
        setIsDarkActive(applyAppearanceToDocument(nextTheme, nextVision, nextStyle));
        if (user) {
          await persistUserIchinikoSettings(user.uid, restored).catch(console.error);
        }
        restoredSomething = true;
      }

      if (Array.isArray(parsed.bookmarks)) {
        const cleanedBookmarks = sanitizeBookmarkList(parsed.bookmarks);
        window.localStorage.setItem(
          'my_clip_bookmarks',
          JSON.stringify(cleanedBookmarks)
        );
        if (!user) {
          window.localStorage.setItem('nicosuko_guest_bookmarks_dirty_v1', '1');
        } else if (cleanedBookmarks.length > 0) {
          const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
          if (fb) {
            for (let i = 0; i < cleanedBookmarks.length; i += 450) {
              const chunk = cleanedBookmarks.slice(i, i + 450);
              const batch = fb.firestoreMod.writeBatch(fb.db);
              chunk.forEach((bm) => {
                batch.set(
                  fb.firestoreMod.doc(fb.db, 'users', user.uid, 'bookmarks', bm.id),
                  bm,
                  { merge: true }
                );
              });
              await batch.commit().catch(console.error);
            }
          }
        }
        restoredSomething = true;
      }

      let restoredFolders: string[] | null = null;
      let restoredDescs: Record<string, string> | null = null;

      if (Array.isArray(parsed.bookmarkFolders)) {
        restoredFolders = sanitizeFolderList(parsed.bookmarkFolders);
        window.localStorage.setItem(
          'nicosuko_bookmark_folders_v1',
          JSON.stringify(restoredFolders)
        );
        restoredSomething = true;
      }
      if (
        parsed.folderDescriptions &&
        typeof parsed.folderDescriptions === 'object' &&
        !Array.isArray(parsed.folderDescriptions)
      ) {
        restoredDescs = sanitizeFolderDescriptions(parsed.folderDescriptions);
        window.localStorage.setItem(
          'nicosuko_bookmark_folder_descs_v1',
          JSON.stringify(restoredDescs)
        );
        restoredSomething = true;
      }

      if (user && (restoredFolders !== null || restoredDescs !== null)) {
        const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
        if (fb) {
          await fb.firestoreMod
            .setDoc(
              fb.firestoreMod.doc(fb.db, 'users', user.uid, 'settings', 'ichiniko'),
              {
                ...(restoredFolders !== null ? { bookmarkFolders: restoredFolders } : {}),
                ...(restoredDescs !== null ? { folderDescriptions: restoredDescs } : {}),
                updatedAtMs: Date.now(),
                updatedAt: fb.firestoreMod.serverTimestamp(),
              },
              { merge: true }
            )
            .catch(console.error);
        }
      }

      showSavedFeedback(
        restoredSomething
          ? 'バックアップから設定とニコすこ！スタンプを復元しました！'
          : '復元できるデータが含まれていませんでした'
      );
    } catch (err) {
      console.error('バックアップ読み込みエラー:', err);
      showSavedFeedback('JSONの読み込みに失敗しました');
    }
  };

  const handleLogout = async () => {
    if (!window.confirm('マルチ端末連携を解除（ログアウト）しますか？')) return;
    try {
      const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
      if (!fb) return;
      await detachPushSubscriptionFromUser();
      clearAccountBookmarkCache();
      markFirebaseAuthHint(false);
      await fb.authMod.signOut(fb.auth);
      showSavedFeedback('ログアウトしました');
    } catch (err) {
      console.error('ログアウトに失敗しました:', err);
    }
  };

  const resetSettings = useCallback(async () => {
    if (!window.confirm('サイト設定を初期値に戻しますか？')) return;
    setSettings(DEFAULT_SITE_SETTINGS);
    setIsDarkActive(
      applyAppearanceToDocument(
        DEFAULT_SITE_SETTINGS.themeMode,
        DEFAULT_SITE_SETTINGS.colorVision,
        DEFAULT_SITE_SETTINGS.uiStyle
      )
    );
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(SITE_SETTINGS_STORAGE_KEY);
      } catch (err) {
        console.error('サイト設定のリセットに失敗しました:', err);
      }
    }
    if (user) {
      try {
        await persistUserIchinikoSettings(user.uid, DEFAULT_SITE_SETTINGS);
      } catch (err) {
        console.error('Firestoreへのリセット保存に失敗しました:', err);
      }
    }
    await runSubscriptionSync(
      false,
      DEFAULT_SITE_SETTINGS.ichinikoNotifyHour,
      DEFAULT_SITE_SETTINGS.ichinikoNotifyMinute,
      user?.uid ?? null
    );
    showSavedFeedback('初期値に戻しました');
  }, [persistUserIchinikoSettings, runSubscriptionSync, showSavedFeedback, user]);

  const handleTabSwitch = (tab: SettingsTab) => {
    setActiveTab(tab);
    router.replace(`/settings?tab=${tab}`);
  };

  const formattedNotifyTime = formatTimeHHMM(
    settings.ichinikoNotifyHour,
    settings.ichinikoNotifyMinute
  );

  const visionStatusLabel =
    settings.colorVision === 'strong'
      ? 'しっかり補正'
      : settings.colorVision === 'mild'
      ? '控えめ補正'
      : '標準配色';

  const uiStyleStatusLabel =
    UI_STYLE_OPTIONS.find((opt) => opt.id === settings.uiStyle)?.label ??
    'ノーマルゲーム風';

  return (
    <main
      className={`nico-page-bg relative min-h-screen font-sans pb-16 transition-colors dark:bg-[#1B1724] dark:text-[#F6F3FA] ${
        isDarkActive ? 'bg-[#1B1724] text-[#F6F3FA]' : 'bg-nico-base text-nico-navy'
      }`}
    >
      <SiteBackgroundDecor />
      <header
        className={`nico-header border-b-2 sticky top-0 z-30 shadow-xs transition-colors dark:bg-[#252031] dark:border-nico-sub/40 ${
          isDarkActive
            ? 'bg-[#252031] border-nico-sub/40'
            : 'bg-nico-base/95 backdrop-blur-xs border-nico-sub'
        }`}
      >
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="nico-emoji text-xl shrink-0" aria-hidden="true">⚙️</span>
            <h1
              className={`font-heading font-normal text-base sm:text-lg tracking-wide truncate dark:text-[#F6F3FA] ${
                isDarkActive ? 'text-[#F6F3FA]' : 'text-nico-navy'
              }`}
            >
              ニコすこ！ サイト設定
            </h1>
          </div>

          <Link
            href="/"
            className="nico-btn-sub text-xs sm:text-sm font-extrabold bg-nico-sub hover:bg-nico-sub/90 !text-[#352C4E] ring-1 ring-nico-navy/15 px-3.5 py-1.5 rounded-full shrink-0"
          >
            ← トップへ戻る
          </Link>
        </div>
      </header>

      <div className="relative z-10 max-w-3xl mx-auto px-4 pt-5 sm:pt-6 space-y-5">
        <div
          className={`grid grid-cols-3 gap-1.5 p-1.5 rounded-xl transition-colors dark:bg-[#2D2638] ${
            isDarkActive ? 'bg-[#2D2638]' : 'bg-nico-main/55'
          }`}
        >
          <button
            type="button"
            onClick={() => handleTabSwitch('general')}
            className={`py-2.5 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-sm font-extrabold whitespace-nowrap transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
              activeTab === 'general'
                ? isDarkActive
                  ? 'bg-[#252031] text-nico-sub shadow-xs'
                  : 'bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15 shadow-xs'
                : isDarkActive
                ? 'text-slate-400 hover:text-slate-200'
                : 'text-nico-navy/70 hover:text-nico-navy'
            }`}
          >
            <span className="nico-emoji" aria-hidden="true">🌐</span>
            <span>全体の設定</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('archive')}
            className={`py-2.5 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-sm font-extrabold whitespace-nowrap transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
              activeTab === 'archive'
                ? isDarkActive
                  ? 'bg-[#252031] text-nico-sub shadow-xs'
                  : 'bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15 shadow-xs'
                : isDarkActive
                ? 'text-slate-400 hover:text-slate-200'
                : 'text-nico-navy/70 hover:text-nico-navy'
            }`}
          >
            <span className="nico-emoji" aria-hidden="true">📊</span>
            <span className="sm:hidden">解析所</span>
            <span className="hidden sm:inline">アーカイブ解析所</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('ichiniko')}
            className={`py-2.5 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-sm font-extrabold whitespace-nowrap transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
              activeTab === 'ichiniko'
                ? isDarkActive
                  ? 'bg-[#252031] text-nico-sub shadow-xs'
                  : 'bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15 shadow-xs'
                : isDarkActive
                ? 'text-slate-400 hover:text-slate-200'
                : 'text-nico-navy/70 hover:text-nico-navy'
            }`}
          >
            <span className="nico-emoji" aria-hidden="true">🔔</span>
            <span>通知・おしらせ</span>
            {unreadAnnouncementCount > 0 && (
              <span className="font-mono text-[9px] font-extrabold bg-nico-coral text-nico-navy px-1.5 py-0.5 rounded-full leading-none">
                NEW
              </span>
            )}
          </button>
        </div>

        {activeTab === 'general' ? (
          <section
            className={`nico-panel border rounded-2xl p-4 sm:p-6 shadow-sm space-y-6 transition-colors ${
              isDarkActive
                ? 'bg-[#252031] border-white/10'
                : 'bg-nico-base border-nico-navy/15'
            }`}
          >
            <div
              className={`border-b pb-3 ${
                isDarkActive ? 'border-white/10' : 'border-nico-navy/10'
              }`}
            >
              <h2
                className={`font-heading font-normal text-base flex items-center gap-2 ${
                  isDarkActive ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                <span className="nico-emoji" aria-hidden="true">🌐</span>
                <span className="nico-heading-accent">全体の設定</span>
              </h2>
              <p
                className={`text-xs mt-1 ${
                  isDarkActive ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                UIスタイル（着せ替え）・外観テーマ・色覚サポートをまとめて管理できます。
              </p>
            </div>

            {/* UIスタイル（ゲーム風デザイン着せ替え） */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm font-bold ${
                    isDarkActive ? 'text-slate-200' : 'text-slate-800'
                  }`}
                >
                  UIスタイル（サイトのデザイン着せ替え）
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                    isDarkActive
                      ? 'bg-[#2D2638] text-[#DCD6E8]'
                      : 'bg-nico-main text-nico-navy'
                  }`}
                >
                  現在: {uiStyleStatusLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {UI_STYLE_OPTIONS.map((opt) => {
                  const selected = settings.uiStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => selectUiStyle(opt.id)}
                      className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                        selected
                          ? 'nico-btn-sub bg-nico-sub text-nico-navy border-nico-navy/25'
                          : isDarkActive
                          ? 'nico-btn-soft bg-[#2D2638] border-white/10 text-slate-200 hover:bg-[#362E44]'
                          : 'nico-btn-soft bg-nico-base border-nico-navy/15 text-nico-navy hover:bg-nico-main/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="nico-emoji text-base" aria-hidden="true">{opt.icon}</span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                              selected
                                ? 'bg-nico-navy/12 text-nico-navy'
                                : isDarkActive
                                ? 'bg-white/10 text-slate-300'
                                : 'bg-nico-main text-nico-navy/80'
                            }`}
                          >
                            {opt.badge}
                          </span>
                        </div>
                        {selected && (
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-nico-navy text-white">
                            選択中
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-extrabold mt-2">{opt.label}</div>
                      <div
                        className={`text-[11px] mt-1 leading-snug ${
                          selected
                            ? 'text-nico-navy/85'
                            : isDarkActive
                            ? 'text-slate-400'
                            : 'text-nico-navy/70'
                        }`}
                      >
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 外観テーマ */}
            <div
              className={`space-y-2.5 pt-5 border-t ${
                isDarkActive ? 'border-white/10' : 'border-nico-navy/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm font-bold ${
                    isDarkActive ? 'text-[#F6F3FA]' : 'text-nico-navy'
                  }`}
                >
                  外観テーマ（ライト・ダーク・デバイス設定）
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                    isDarkActive
                      ? 'bg-[#2D2638] text-[#DCD6E8]'
                      : 'bg-nico-main text-nico-navy'
                  }`}
                >
                  現在: {isDarkActive ? 'ダーク表示中' : 'ライト表示中'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {THEME_OPTIONS.map((opt) => {
                  const selected = settings.themeMode === opt.mode;
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() => selectThemeMode(opt.mode)}
                      className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                        selected
                          ? 'nico-btn-sub bg-nico-sub text-nico-navy border-nico-navy/25'
                          : isDarkActive
                          ? 'nico-btn-soft bg-[#2D2638] border-white/10 text-slate-200 hover:bg-[#362E44]'
                          : 'nico-btn-soft bg-nico-base border-nico-navy/15 text-nico-navy hover:bg-nico-main/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="nico-emoji text-base" aria-hidden="true">{opt.icon}</span>
                        {selected && (
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-nico-navy text-white">
                            選択中
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-extrabold mt-2">{opt.label}</div>
                      <div
                        className={`text-[11px] mt-0.5 leading-snug ${
                          selected
                            ? 'text-nico-navy/85'
                            : isDarkActive
                            ? 'text-slate-400'
                            : 'text-nico-navy/70'
                        }`}
                      >
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 色覚サポート */}
            <div
              className={`space-y-2.5 pt-5 border-t ${
                isDarkActive ? 'border-white/10' : 'border-nico-navy/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm font-bold ${
                    isDarkActive ? 'text-[#F6F3FA]' : 'text-nico-navy'
                  }`}
                >
                  色覚サポート（カラーユニバーサル表示）
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                    isDarkActive
                      ? 'bg-[#2D2638] text-[#DCD6E8]'
                      : 'bg-nico-main text-nico-navy'
                  }`}
                >
                  現在: {visionStatusLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {COLOR_VISION_OPTIONS.map((opt) => {
                  const selected = settings.colorVision === opt.mode;
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() => selectColorVision(opt.mode)}
                      className={`p-3.5 rounded-xl border text-left cursor-pointer ${
                        selected
                          ? 'nico-btn-sub bg-nico-sub text-nico-navy border-nico-navy/25'
                          : isDarkActive
                          ? 'nico-btn-soft bg-[#2D2638] border-white/10 text-slate-200 hover:bg-[#362E44]'
                          : 'nico-btn-soft bg-nico-base border-nico-navy/15 text-nico-navy hover:bg-nico-main/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="nico-emoji text-base" aria-hidden="true">{opt.icon}</span>
                        {selected && (
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-nico-navy text-white">
                            選択中
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-extrabold mt-2">{opt.label}</div>
                      <div
                        className={`text-[11px] mt-0.5 leading-snug ${
                          selected
                            ? 'text-nico-navy/85'
                            : isDarkActive
                            ? 'text-slate-400'
                            : 'text-nico-navy/70'
                        }`}
                      >
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 配色プレビュー */}
              <div
                className={`p-3 rounded-xl border text-xs space-y-2 ${
                  isDarkActive
                    ? 'bg-[#2D2638] border-white/10'
                    : 'bg-nico-main/45 border-nico-navy/15'
                }`}
              >
                <div
                  className={`font-bold ${
                    isDarkActive ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  配色プレビュー（ステータス・アクセント色の見え方）
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-md font-bold bg-emerald-50 border border-emerald-200 text-emerald-700">
                    ● 正常・許可
                  </span>
                  <span className="px-2.5 py-1 rounded-md font-bold bg-red-600 text-white">
                    ● 強調・警告
                  </span>
                  <span className="px-2.5 py-1 rounded-md font-bold bg-blue-600 text-white">
                    ● リンク・選択
                  </span>
                  <span className="px-2.5 py-1 rounded-md font-bold bg-amber-500 text-white">
                    ● ピックアップ
                  </span>
                </div>
              </div>
            </div>

            {/* 効果音（SE）の音量設定 */}
            <div
              className={`space-y-3 pt-5 border-t ${
                isDarkActive ? 'border-white/10' : 'border-nico-navy/10'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span
                    className={`text-sm font-bold inline-flex items-center gap-1.5 ${
                      isDarkActive ? 'text-[#F6F3FA]' : 'text-nico-navy'
                    }`}
                  >
                    <span className="nico-emoji" aria-hidden="true">
                      {settings.sfxVolume === 0 ? '🔇' : '🔊'}
                    </span>
                    <span>効果音（SE）の音量</span>
                  </span>
                  <p
                    className={`text-xs mt-0.5 ${
                      isDarkActive ? 'text-slate-400' : 'text-nico-navy/65'
                    }`}
                  >
                    サイト内の効果音の大きさを調整します（0%で消音）。
                  </p>
                </div>
                <span
                  className={`font-mono tabular-nums text-xs font-extrabold px-2.5 py-1 rounded-full ${
                    settings.sfxVolume === 0
                      ? isDarkActive
                        ? 'bg-white/10 text-slate-300'
                        : 'bg-nico-navy/10 text-nico-navy/65'
                      : 'bg-nico-sub text-nico-navy'
                  }`}
                >
                  {settings.sfxVolume === 0 ? 'ミュート (0%)' : `${settings.sfxVolume}%`}
                </span>
              </div>

              <div
                className={`p-3.5 rounded-xl border space-y-3 ${
                  isDarkActive
                    ? 'bg-[#2D2638] border-white/10'
                    : 'bg-nico-main/45 border-nico-navy/15'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[11px] opacity-65 shrink-0">0%</span>
                  <input
                    id="sfx-volume-slider"
                    name="sfxVolume"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={settings.sfxVolume}
                    aria-label="効果音の音量"
                    onChange={(e) => {
                      const nextVol = normalizeSfxVolume(Number(e.target.value));
                      const next: SiteSettings = { ...settingsRef.current, sfxVolume: nextVol };
                      settingsRef.current = next;
                      setSettings(next);
                      persistLocalSettings(next);
                    }}
                    onPointerUp={() => {
                      void updateSettings(
                        { sfxVolume: settingsRef.current.sfxVolume },
                        settingsRef.current.sfxVolume === 0
                          ? '効果音をミュートにしました'
                          : `効果音の音量を ${settingsRef.current.sfxVolume}% に保存しました`
                      );
                    }}
                    onKeyUp={() => {
                      void updateSettings(
                        { sfxVolume: settingsRef.current.sfxVolume },
                        settingsRef.current.sfxVolume === 0
                          ? '効果音をミュートにしました'
                          : `効果音の音量を ${settingsRef.current.sfxVolume}% に保存しました`
                      );
                    }}
                    className="flex-1 h-2 rounded-lg accent-[#F2D47E] cursor-pointer"
                  />
                  <span className="font-mono text-[11px] opacity-65 shrink-0">100%</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: 'ミュート', value: 0 },
                      { label: '控えめ (50%)', value: 50 },
                      { label: '大きめ (100%)', value: 100 },
                    ].map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => {
                          void updateSettings(
                            { sfxVolume: preset.value },
                            preset.value === 0
                              ? '効果音をミュートにしました'
                              : `効果音の音量を ${preset.value}% に変更しました`
                          );
                          if (preset.value > 0) {
                            playEasterStepNote(0, preset.value);
                          }
                        }}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                          settings.sfxVolume === preset.value
                            ? 'nico-btn-sub bg-nico-sub text-nico-navy border-nico-navy/20'
                            : isDarkActive
                            ? 'bg-[#252031] text-slate-200 border-white/15 hover:bg-white/10'
                            : 'bg-nico-base text-nico-navy border-nico-navy/15 hover:bg-nico-main/70'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={settings.sfxVolume === 0}
                    onClick={() => playEasterStepNote(0, settings.sfxVolume)}
                    className="nico-btn-soft bg-nico-base hover:bg-nico-main/70 disabled:opacity-45 disabled:cursor-not-allowed text-nico-navy border border-nico-navy/20 text-[11px] font-bold px-3 py-1 rounded-lg cursor-pointer inline-flex items-center gap-1"
                  >
                    <span>▶ テスト再生</span>
                  </button>
                </div>
              </div>
            </div>

            {/* マルチ端末連携＆バックアップ（任意） */}
            <div
              className={`space-y-3 pt-5 border-t ${
                isDarkActive ? 'border-white/10' : 'border-nico-navy/10'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span
                    className={`text-sm font-bold ${
                      isDarkActive ? 'text-[#F6F3FA]' : 'text-nico-navy'
                    }`}
                  >
                    マルチ端末連携・バックアップ（任意）
                  </span>
                  <p
                    className={`text-xs mt-0.5 ${
                      isDarkActive ? 'text-slate-400' : 'text-nico-navy/65'
                    }`}
                  >
                    連携なしでも全機能使えます。PC・スマホ同期や機種変更時のデータ保護にお使いください。
                  </p>
                </div>
              </div>

              <div
                className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                  isDarkActive
                    ? 'bg-[#2D2638] border-white/10'
                    : 'bg-nico-main/45 border-nico-navy/15'
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-extrabold">
                    {user
                      ? `マルチ端末連携中: ${formatUserDisplayLabel(user)}`
                      : '現在は未連携（このブラウザ内のみ保存）'}
                  </div>
                  <div
                    className={
                      isDarkActive ? 'text-slate-400' : 'text-nico-navy/65'
                    }
                  >
                    ニックネーム＋パスワード（メアド不要）または Google アカウントで他端末と同期できます。
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 !text-[#352C4E] font-extrabold px-3.5 py-2 rounded-lg cursor-pointer shrink-0 inline-flex items-center gap-1"
                >
                  <span className="nico-emoji" aria-hidden="true">☁️</span>
                  <span>{user ? '連携状態を確認' : 'マルチ端末連携を開く'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="nico-btn-soft bg-nico-base hover:bg-nico-main/60 text-nico-navy border border-nico-navy/20 text-xs font-bold px-3.5 py-2 rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                >
                  <span className="nico-emoji" aria-hidden="true">💾</span>
                  <span>バックアップを保存（JSON）</span>
                </button>
                <button
                  type="button"
                  onClick={() => backupFileInputRef.current?.click()}
                  className="nico-btn-soft bg-nico-base hover:bg-nico-main/60 text-nico-navy border border-nico-navy/20 text-xs font-bold px-3.5 py-2 rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                >
                  <span className="nico-emoji" aria-hidden="true">📂</span>
                  <span>バックアップから復元</span>
                </button>
                <input
                  id="backup-import-file"
                  name="backupImportFile"
                  ref={backupFileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportBackupFile}
                  className="hidden"
                />
              </div>
            </div>
          </section>
        ) : activeTab === 'archive' ? (
          <section
            className={`nico-panel border rounded-2xl p-4 sm:p-6 shadow-sm space-y-5 transition-colors ${
              isDarkActive
                ? 'bg-[#252031] border-white/10'
                : 'bg-nico-base border-nico-navy/15'
            }`}
          >
            <div
              className={`border-b pb-3 ${
                isDarkActive ? 'border-white/10' : 'border-nico-navy/10'
              }`}
            >
              <h2
                className={`font-heading font-normal text-base flex items-center gap-2 ${
                  isDarkActive ? 'text-[#F6F3FA]' : 'text-nico-navy'
                }`}
              >
                <span className="nico-emoji" aria-hidden="true">📊</span>
                <span className="nico-heading-accent">アーカイブ解析所の設定</span>
              </h2>
              <p
                className={`text-xs mt-1 ${
                  isDarkActive ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                配信の解析グラフの初期表示を設定します。
              </p>
            </div>

            <div className="space-y-3">
              <div
                className={`text-sm font-bold ${
                  isDarkActive ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                配信の盛り上がりグラフの初期表示
              </div>

              <div
                className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                  isDarkActive
                    ? 'border-white/10 hover:bg-[#2D2638]'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div>
                  <div
                    className={`text-sm font-bold ${
                      isDarkActive ? 'text-slate-100' : 'text-slate-800'
                    }`}
                  >
                    赤棒：全タイムスタンプ
                  </div>
                  <div
                    className={`text-xs ${
                      isDarkActive ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    視聴者が付けたタイムスタンプ位置を棒グラフで表示します
                  </div>
                </div>
                <ToggleSwitch
                  id="toggle-default-ts-line"
                  checked={settings.defaultShowTsLine}
                  onChange={(next) =>
                    updateSettings({ defaultShowTsLine: next })
                  }
                  ariaLabel="赤棒：全タイムスタンプを初期表示する"
                />
              </div>

              <div
                className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                  isDarkActive
                    ? 'border-white/10 hover:bg-[#2D2638]'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div>
                  <div
                    className={`text-sm font-bold ${
                      isDarkActive ? 'text-slate-100' : 'text-slate-800'
                    }`}
                  >
                    青線：ライブチャット量（毎分）
                  </div>
                  <div
                    className={`text-xs ${
                      isDarkActive ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    配信中のコメント速度の盛り上がりを折れ線で表示します
                  </div>
                </div>
                <ToggleSwitch
                  id="toggle-default-chat-line"
                  checked={settings.defaultShowChatLine}
                  onChange={(next) =>
                    updateSettings({ defaultShowChatLine: next })
                  }
                  ariaLabel="青線：ライブチャット量を初期表示する"
                />
              </div>
            </div>

            <div
              className={`space-y-3 pt-4 border-t ${
                isDarkActive ? 'border-white/10' : 'border-nico-navy/10'
              }`}
            >
              <div
                className={`text-sm font-bold ${
                  isDarkActive ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                動画プレイヤーの再生動作
              </div>

              <div
                className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                  isDarkActive
                    ? 'border-white/10 hover:bg-[#2D2638]'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div>
                  <div
                    className={`text-sm font-bold flex items-center gap-1.5 ${
                      isDarkActive ? 'text-slate-100' : 'text-slate-800'
                    }`}
                  >
                    <span>見どころ終了で自動停止</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-nico-sub/80 text-nico-navy">
                      初期ON
                    </span>
                  </div>
                  <div
                    className={`text-xs mt-0.5 leading-relaxed ${
                      isDarkActive ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    いちニコやタイムスタンプ再生時、次の見どころやチャットの盛り上がりが落ち着いたタイミングで自動停止します（続けて本編を流し見したい方はOFF）
                  </div>
                </div>
                <ToggleSwitch
                  id="toggle-auto-stop-scene-end"
                  checked={settings.autoStopAtSceneEnd}
                  onChange={(next) =>
                    updateSettings({ autoStopAtSceneEnd: next })
                  }
                  ariaLabel="見どころ終了で自動停止する"
                />
              </div>
            </div>
          </section>
        ) : (
          <div className="space-y-5">
            {/* 📢 運営からのおしらせ */}
            <section
              className={`nico-panel border rounded-2xl p-4 sm:p-6 shadow-sm space-y-4 transition-colors ${
                isDarkActive
                  ? 'bg-[#252031] border-white/10'
                  : 'bg-nico-base border-nico-navy/15'
              }`}
            >
              <div
                className={`border-b pb-3 ${
                  isDarkActive ? 'border-white/10' : 'border-nico-navy/10'
                }`}
              >
                <h2
                  className={`font-heading font-normal text-base flex items-center gap-2 ${
                    isDarkActive ? 'text-[#F6F3FA]' : 'text-nico-navy'
                  }`}
                >
                  <span className="nico-emoji" aria-hidden="true">📢</span>
                  <span className="nico-heading-accent">運営からのおしらせ</span>
                </h2>
              </div>

              <AnnouncementsView
                announcements={announcements}
                loading={announcementsLoading}
                unreadIdSet={unreadBannerIdSet}
              />
            </section>

            <section
              className={`nico-panel border rounded-2xl p-4 sm:p-6 shadow-sm space-y-5 transition-colors ${
                isDarkActive
                  ? 'bg-[#252031] border-white/10'
                  : 'bg-nico-base border-nico-navy/15'
              }`}
            >
              <div
                className={`border-b pb-3 ${
                  isDarkActive ? 'border-white/10' : 'border-nico-navy/10'
                }`}
              >
                <h2
                  className={`font-heading font-normal text-base flex items-center gap-2 ${
                    isDarkActive ? 'text-[#F6F3FA]' : 'text-nico-navy'
                  }`}
                >
                  <span className="nico-emoji" aria-hidden="true">🔔</span>
                  <span className="nico-heading-accent">プッシュ通知の設定</span>
                </h2>
                <p
                  className={`text-xs mt-1 ${
                    isDarkActive ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  「今日のいちニコ」と「アップデート・おしらせ」のプッシュ通知を設定します。
                </p>
              </div>

            {authLoading ? (
              <div
                className={`p-3.5 rounded-xl border text-xs font-bold ${
                  isDarkActive
                    ? 'bg-[#2D2638] border-white/10 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                アカウント状態を確認中...
              </div>
            ) : !user ? (
              <div
                className={`px-3.5 py-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
                  isDarkActive
                    ? 'bg-[#2D2638] border-white/10 text-[#DCD6E8]'
                    : 'bg-nico-main/50 border-nico-navy/15 text-nico-navy'
                }`}
              >
                <div className="leading-relaxed">
                  <strong>ログインなしでもこの端末で通知を受け取れます。</strong>
                  PCとスマホの通知時刻を揃えたい場合のみ「マルチ端末連携」をご利用ください。
                </div>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="nico-btn-soft text-xs font-bold bg-nico-base hover:bg-nico-main/60 text-nico-navy border border-nico-navy/20 px-3 py-1.5 rounded-lg cursor-pointer shrink-0"
                >
                  マルチ端末連携
                </button>
              </div>
            ) : (
              <div
                className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                  isDarkActive
                    ? 'bg-[#2D2638] border-white/10'
                    : 'bg-nico-main/45 border-nico-navy/15'
                }`}
              >
                <div
                  className={`font-bold truncate ${
                    isDarkActive ? 'text-slate-300' : 'text-nico-navy/80'
                  }`}
                >
                  マルチ端末連携中:{' '}
                  <span className={isDarkActive ? 'text-white' : 'text-nico-navy'}>
                    {formatUserDisplayLabel(user)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className={`font-bold underline cursor-pointer shrink-0 ${
                    isDarkActive
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-nico-navy/65 hover:text-nico-navy'
                  }`}
                >
                  解除（ログアウト）
                </button>
              </div>
            )}

            <div
              className={`space-y-4 pt-3 border-t ${
                isDarkActive ? 'border-white/10' : 'border-nico-navy/10'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div
                    className={`text-sm font-extrabold flex items-center gap-1.5 ${
                      isDarkActive ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    <span className="nico-emoji" aria-hidden="true">🔔</span>
                    <span>プッシュ通知を受け取る</span>
                  </div>
                  <div
                    className={`text-xs mt-0.5 ${
                      isDarkActive ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    この端末への Web Push 通知を有効にします（登録不要・いつでもオフ可）
                  </div>
                </div>

                <ToggleSwitch
                  id="toggle-ichiniko-notify"
                  checked={settings.ichinikoNotifyEnabled}
                  onChange={(next) => toggleNotifyEnabled(next)}
                  ariaLabel="プッシュ通知を受け取る"
                />
              </div>

              {/* 受け取る通知の種類（デフォルト：いちニコON / アップデートOFF） */}
              <div
                className={`rounded-xl border divide-y transition-opacity ${
                  settings.ichinikoNotifyEnabled ? '' : 'opacity-65'
                } ${
                  isDarkActive
                    ? 'bg-[#2D2638] border-white/10 divide-white/10'
                    : 'bg-nico-main/40 border-nico-navy/15 divide-nico-navy/10'
                }`}
              >
                <div className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div
                      className={`text-xs sm:text-sm font-extrabold flex items-center gap-1.5 ${
                        isDarkActive ? 'text-slate-100' : 'text-nico-navy'
                      }`}
                    >
                      <span className="nico-emoji" aria-hidden="true">✨</span>
                      <span>「今日のいちニコ」通知</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-nico-sub/80 text-nico-navy">
                        初期ON
                      </span>
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        isDarkActive ? 'text-slate-400' : 'text-nico-navy/70'
                      }`}
                    >
                      1日1回、指定した時刻に今日のピックアップシーンをお届けします（タップで即再生）
                    </div>
                  </div>
                  <ToggleSwitch
                    id="toggle-notify-cat-ichiniko"
                    checked={settings.notifyIchiniko}
                    onChange={(next) => toggleNotificationCategory('ichiniko', next)}
                    ariaLabel="今日のいちニコ通知を受け取る"
                  />
                </div>

                <div className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div
                      className={`text-xs sm:text-sm font-extrabold flex items-center gap-1.5 ${
                        isDarkActive ? 'text-slate-100' : 'text-nico-navy'
                      }`}
                    >
                      <span className="nico-emoji" aria-hidden="true">📢</span>
                      <span>アップデート・おしらせ通知</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          isDarkActive
                            ? 'bg-white/10 text-slate-300'
                            : 'bg-nico-navy/10 text-nico-navy/70'
                        }`}
                      >
                        初期OFF
                      </span>
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        isDarkActive ? 'text-slate-400' : 'text-nico-navy/70'
                      }`}
                    >
                      運営から新機能アップデートや重要なおしらせが公開されたときに通知します
                    </div>
                  </div>
                  <ToggleSwitch
                    id="toggle-notify-cat-updates"
                    checked={settings.notifyUpdates}
                    onChange={(next) => toggleNotificationCategory('updates', next)}
                    ariaLabel="アップデート・おしらせ通知を受け取る"
                  />
                </div>
              </div>

              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                  isDarkActive
                    ? 'bg-[#2D2638] border-white/10'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <span
                  className={`font-bold ${
                    isDarkActive ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  ブラウザ通知の許可状態:{' '}
                  <span
                    className={
                      permissionState === 'granted'
                        ? isDarkActive
                          ? 'text-emerald-400'
                          : 'text-emerald-700'
                        : permissionState === 'denied'
                        ? isDarkActive
                          ? 'text-red-400'
                          : 'text-red-600'
                        : isDarkActive
                        ? 'text-amber-400'
                        : 'text-amber-700'
                    }
                  >
                    {permissionState === 'granted'
                      ? '許可済み'
                      : permissionState === 'denied'
                      ? 'ブロック中'
                      : permissionState === 'unsupported'
                      ? '非対応'
                      : '未設定'}
                  </span>
                </span>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={syncingPush}
                    onClick={handleSendServerTestPush}
                    className="nico-btn-sub font-extrabold text-nico-navy bg-nico-sub hover:bg-nico-sub/90 ring-1 ring-nico-navy/15 disabled:opacity-50 px-3 py-1 rounded-lg cursor-pointer inline-flex items-center gap-1"
                  >
                    <span className="nico-emoji" aria-hidden="true">🔔</span>
                    <span>本番プッシュテスト</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSendTestNotification}
                    className="nico-btn-soft font-bold text-nico-navy bg-nico-main hover:bg-nico-sub/45 border border-nico-navy/15 px-3 py-1 rounded-lg cursor-pointer inline-flex items-center gap-1"
                  >
                    <span className="nico-emoji" aria-hidden="true">📲</span>
                    <span>ローカルテスト</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-extrabold ${
                      isDarkActive ? 'text-slate-200' : 'text-slate-800'
                    }`}
                  >
                    通知する時刻（単一選択・JST）
                  </span>
                  <span
                    className={`text-xs border px-2 py-0.5 rounded-md font-mono font-bold ${
                      isDarkActive
                        ? 'text-amber-300 bg-amber-950/60 border-amber-800'
                        : 'text-amber-800 bg-amber-50 border-amber-200'
                    }`}
                  >
                    {formattedNotifyTime}
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {TIME_SLOTS.map((slot) => {
                    const selected =
                      !settings.ichinikoCustomTimeEnabled &&
                      settings.ichinikoNotifyHour === slot.hour;
                    return (
                      <button
                        key={slot.hour}
                        type="button"
                        disabled={!settings.ichinikoNotifyEnabled}
                        onClick={() => selectPresetHour(slot.hour)}
                        className={`py-2 px-2.5 rounded-xl border text-left cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          selected
                            ? 'nico-btn-sub bg-nico-sub text-nico-navy border-nico-navy/25'
                            : isDarkActive
                            ? 'nico-btn-soft bg-[#2D2638] hover:bg-[#362E44] text-slate-200 border-white/10'
                            : 'nico-btn-soft bg-nico-base hover:bg-nico-main/50 text-nico-navy border-nico-navy/15'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{slot.label}</div>
                        <div
                          className={`text-[10px] ${
                            selected
                              ? 'text-nico-navy/75'
                              : isDarkActive
                              ? 'text-slate-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {slot.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div
                  className={`p-3.5 rounded-xl border transition-all space-y-3 ${
                    settings.ichinikoCustomTimeEnabled
                      ? isDarkActive
                        ? 'bg-amber-950/40 border-amber-500'
                        : 'bg-amber-50/70 border-amber-400'
                      : isDarkActive
                      ? 'bg-[#2D2638] border-white/10'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div
                        className={`text-xs font-extrabold ${
                          isDarkActive ? 'text-slate-100' : 'text-slate-900'
                        }`}
                      >
                        その他（何時何分を指定）
                      </div>
                      <div
                        className={`text-[11px] ${
                          isDarkActive ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        分単位まで細かく通知時刻を指定したい場合に選びます
                      </div>
                    </div>
                    <ToggleSwitch
                      id="toggle-custom-notify-time"
                      disabled={!settings.ichinikoNotifyEnabled}
                      checked={settings.ichinikoCustomTimeEnabled}
                      onChange={(next) => toggleCustomTime(next)}
                      ariaLabel="分単位まで細かく通知時刻を指定する"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <select
                      id="ichiniko-notify-hour"
                      name="ichinikoNotifyHour"
                      aria-label="通知する時"
                      disabled={!settings.ichinikoNotifyEnabled}
                      value={settings.ichinikoNotifyHour}
                      onChange={(e) =>
                        updateCustomHourMinute(
                          Number(e.target.value),
                          settings.ichinikoNotifyMinute
                        )
                      }
                      className={`border rounded-lg px-2.5 py-1.5 text-xs font-bold disabled:opacity-40 ${
                        isDarkActive
                          ? 'bg-[#1F1A2A] border-white/15 text-[#F6F3FA]'
                          : 'bg-white border-slate-300 text-slate-800'
                      }`}
                    >
                      {Array.from({ length: 24 }, (_, h) => (
                        <option key={h} value={h}>
                          {h.toString().padStart(2, '0')}時
                        </option>
                      ))}
                    </select>

                    <span
                      className={`text-xs font-extrabold ${
                        isDarkActive ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      :
                    </span>

                    <select
                      id="ichiniko-notify-minute"
                      name="ichinikoNotifyMinute"
                      aria-label="通知する分"
                      disabled={!settings.ichinikoNotifyEnabled}
                      value={settings.ichinikoNotifyMinute}
                      onChange={(e) =>
                        updateCustomHourMinute(
                          settings.ichinikoNotifyHour,
                          Number(e.target.value)
                        )
                      }
                      className={`border rounded-lg px-2.5 py-1.5 text-xs font-bold disabled:opacity-40 ${
                        isDarkActive
                          ? 'bg-[#1F1A2A] border-white/15 text-[#F6F3FA]'
                          : 'bg-white border-slate-300 text-slate-800'
                      }`}
                    >
                      {Array.from({ length: 60 }, (_, m) => (
                        <option key={m} value={m}>
                          {m.toString().padStart(2, '0')}分
                        </option>
                      ))}
                    </select>

                    <span
                      className={`text-xs font-bold ml-1 ${
                        isDarkActive ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      （JST）
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div
              className={`border rounded-xl p-4 text-xs space-y-1.5 ${
                isDarkActive
                  ? 'bg-amber-950/30 border-amber-900/70 text-amber-200'
                  : 'bg-amber-50/80 border-amber-200 text-amber-950'
              }`}
            >
              <div className="font-extrabold">💡 「今日のいちニコ」の仕様</div>
              <ul
                className={`list-disc pl-4 space-y-1 leading-relaxed ${
                  isDarkActive ? 'text-amber-300/90' : 'text-amber-900'
                }`}
              >
                <li>日本時間（JST）の毎日 0:00 に全ユーザー共通で1シーンが選ばれます。</li>
                <li>「配信開始」「おつニコ」などの始まり・終わりの挨拶は自動で除外されます。</li>
                <li>通知時刻や ON/OFF はログイン中のアカウントで同期され、同じアカウントで登録した別端末にも自動で反映されます。</li>
                <li>設定した時刻になると1日1回自動で通知が届きます（通信状況により数秒〜1分ほど前後する場合があります）。</li>
                <li>「▶ 再生する」を押すと解析グラフを開かず該当の秒数から直接再生します。</li>
                <li>iPhone（iOS）でプッシュ通知を受け取るには、ブラウザから「ホーム画面に追加」してから通知を許可するのが確実です。</li>
              </ul>
            </div>
          </section>
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={resetSettings}
            className={`text-xs sm:text-sm font-bold px-3 py-2 rounded-lg transition-colors cursor-pointer ${
              isDarkActive
                ? 'text-slate-400 hover:text-nico-teal hover:bg-nico-teal/15'
                : 'text-nico-navy/65 hover:text-nico-teal hover:bg-nico-teal/10'
            }`}
          >
            初期値に戻す
          </button>

          <Link
            href="/"
            className="nico-btn-cta text-xs sm:text-sm font-extrabold px-5 py-2.5 rounded-xl bg-nico-coral hover:bg-nico-coral/95 text-nico-navy"
          >
            完了してトップへ戻る
          </Link>
        </div>
      </div>

      {authModalOpen && (
        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
        />
      )}

      <ScrollToTopButton />
    </main>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-nico-base flex items-center justify-center text-sm text-nico-navy/65">
          設定を読み込み中...
        </div>
      }
    >
      <SettingsPageContent />
    </Suspense>
  );
}