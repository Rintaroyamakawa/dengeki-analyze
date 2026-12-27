'use client';

import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import {
  getCurrentPushSubscriptionPayload,
  registerServiceWorker,
  syncPushSubscription,
} from '@/lib/pushSubscription';
import {
  DEFAULT_UI_STYLE,
  UI_STYLE_OPTIONS,
  normalizeUiStyle,
  type UiStyle,
} from '@/lib/settings';
import AuthModal from '@/components/AuthModal';

type SettingsTab = 'general' | 'archive' | 'ichiniko';
type ThemeMode = 'system' | 'light' | 'dark';
type ColorVisionMode = 'standard' | 'mild' | 'strong';

type SiteSettings = {
  themeMode: ThemeMode;
  colorVision: ColorVisionMode;
  uiStyle: UiStyle;
  defaultSortOrder: 'newest' | 'oldest' | 'timestamps';
  defaultShowTsLine: boolean;
  defaultShowChatLine: boolean;
  showIchinikoCard: boolean;
  ichinikoNotifyEnabled: boolean;
  ichinikoNotifyHour: number;
  ichinikoNotifyMinute: number;
  ichinikoCustomTimeEnabled: boolean;
};

type IchinikoDocData = {
  themeMode?: ThemeMode;
  colorVision?: ColorVisionMode | 'cud';
  uiStyle?: UiStyle;
  defaultSortOrder?: 'newest' | 'oldest' | 'timestamps';
  defaultShowTsLine?: boolean;
  defaultShowChatLine?: boolean;
  showIchinikoCard?: boolean;
  ichinikoNotifyEnabled?: boolean;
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
  defaultSortOrder: 'newest',
  defaultShowTsLine: true,
  defaultShowChatLine: true,
  showIchinikoCard: true,
  ichinikoNotifyEnabled: false,
  ichinikoNotifyHour: DEFAULT_NOTIFY_HOUR,
  ichinikoNotifyMinute: DEFAULT_NOTIFY_MINUTE,
  ichinikoCustomTimeEnabled: false,
};

const SITE_SETTINGS_STORAGE_KEY = 'nicosuko_site_settings_v1';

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
  if (tab === 'ichiniko' || tab === 'archive' || tab === 'general') {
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
    ichinikoNotifyEnabled: Boolean(data.ichinikoNotifyEnabled),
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
  const [savedNotice, setSavedNotice] = useState<string>('');
  const [permissionState, setPermissionState] = useState<
    NotificationPermission | 'unsupported'
  >('default');
  const [syncingPush, setSyncingPush] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const isWritingRemoteRef = useRef(false);

  useEffect(() => {
    setActiveTab(parseTabParam(searchParams.get('tab')));
  }, [searchParams]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    registerServiceWorker().catch((err) =>
      console.error('Service Worker 登録に失敗しました:', err)
    );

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
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsDarkActive(
      applyAppearanceToDocument(
        settings.themeMode,
        settings.colorVision,
        settings.uiStyle
      )
    );

    if (settings.themeMode !== 'system' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      setIsDarkActive(
        applyAppearanceToDocument('system', settings.colorVision, settings.uiStyle)
      );
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [settings.themeMode, settings.colorVision, settings.uiStyle]);

  const showSavedFeedback = useCallback((text = '設定を保存しました') => {
    setSavedNotice(text);
    window.setTimeout(() => {
      setSavedNotice((prev) => (prev === text ? '' : prev));
    }, 2600);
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
      options?: { propagateToAllUserDevices?: boolean; silent?: boolean }
    ) => {
      setSyncingPush(true);
      try {
        const safeHour = clampHour(hour);
        const safeMinute = clampMinute(minute);
        const res = await syncPushSubscription({
          enabled,
          notifyHours: [safeHour],
          notifyTime: formatTimeHHMM(safeHour, safeMinute),
          uid: targetUid !== undefined ? targetUid : user?.uid ?? null,
          propagateToAllUserDevices: options?.propagateToAllUserDevices ?? true,
        });
        if (options?.silent) return;
        if (!res.ok && res.reason === 'missing_vapid_public_key') {
          showSavedFeedback(
            'ローカル設定は保存しました（VAPID公開鍵未設定のためサーバー登録はStep 3で有効化）'
          );
        } else if (!res.ok) {
          showSavedFeedback('ローカル設定は保存しました（端末のPush購読は未完了です）');
        } else {
          showSavedFeedback(
            enabled
              ? `通知設定（${formatTimeHHMM(safeHour, safeMinute)} JST）を全同期端末へ保存しました`
              : '通知をオフにしました（同期端末にも反映）'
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
    [showSavedFeedback, user?.uid]
  );

  const persistUserIchinikoSettings = useCallback(
    async (uid: string, next: SiteSettings) => {
      if (!db) return;
      isWritingRemoteRef.current = true;
      try {
        const notifyTime = formatTimeHHMM(
          next.ichinikoNotifyHour,
          next.ichinikoNotifyMinute
        );
        await setDoc(
          doc(db, 'users', uid, 'settings', 'ichiniko'),
          {
            themeMode: next.themeMode,
            colorVision: next.colorVision,
            uiStyle: next.uiStyle,
            defaultSortOrder: next.defaultSortOrder,
            defaultShowTsLine: next.defaultShowTsLine,
            defaultShowChatLine: next.defaultShowChatLine,
            showIchinikoCard: next.showIchinikoCard,
            ichinikoNotifyEnabled: next.ichinikoNotifyEnabled,
            ichinikoNotifyHour: next.ichinikoNotifyHour,
            ichinikoNotifyMinute: next.ichinikoNotifyMinute,
            ichinikoNotifyTime: notifyTime,
            ichinikoCustomTimeEnabled: next.ichinikoCustomTimeEnabled,
            updatedAtMs: Date.now(),
            updatedAt: serverTimestamp(),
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
    if (!auth) {
      setAuthLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);

      if (!currentUser) {
        setSettings((prev) => {
          const resetState: SiteSettings = {
            ...prev,
            ichinikoNotifyEnabled: false,
          };
          persistLocalSettings(resetState);
          return resetState;
        });
      }
    });

    return () => unsubscribe();
  }, [persistLocalSettings]);

  useEffect(() => {
    if (!user || !db) return;

    const settingsDocRef = doc(db, 'users', user.uid, 'settings', 'ichiniko');
    let isInitialSnapshot = true;

    const unsubscribe = onSnapshot(
      settingsDocRef,
      async (snap) => {
        if (!snap.exists()) {
          isInitialSnapshot = false;
          return;
        }
        if (snap.metadata.hasPendingWrites || isWritingRemoteRef.current) {
          isInitialSnapshot = false;
          return;
        }

        const data = snap.data() as IchinikoDocData;
        let nextMerged: SiteSettings = DEFAULT_SITE_SETTINGS;
        setSettings((prev) => {
          nextMerged = mergeIchinikoDocIntoSettings(prev, data);
          persistLocalSettings(nextMerged);
          return nextMerged;
        });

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

    getDoc(settingsDocRef).catch((err) =>
      console.error('ユーザー通知設定の初期読み込みエラー:', err)
    );

    return () => unsubscribe();
  }, [user, persistLocalSettings, runSubscriptionSync, showSavedFeedback]);

  const updateSettings = useCallback(
    async (patch: Partial<SiteSettings>, noticeText = '設定を保存しました') => {
      let updatedSnapshot: SiteSettings | null = null;
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        updatedSnapshot = next;
        persistLocalSettings(next);
        return next;
      });
      if (user && updatedSnapshot) {
        try {
          await persistUserIchinikoSettings(user.uid, updatedSnapshot);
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
    const next: SiteSettings = { ...settings, themeMode: mode };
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
    const next: SiteSettings = { ...settings, colorVision: vision };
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
    const next: SiteSettings = { ...settings, uiStyle: style };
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
    if (!user) {
      setAuthModalOpen(true);
      return;
    }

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
      ...settings,
      ichinikoNotifyEnabled: nextEnabled,
    };
    setSettings(nextSettings);
    persistLocalSettings(nextSettings);
    try {
      await persistUserIchinikoSettings(user.uid, nextSettings);
    } catch (err) {
      console.error('Firestoreへの設定保存に失敗しました:', err);
    }

    if (!nextEnabled || Notification.permission === 'granted') {
      await runSubscriptionSync(
        nextEnabled,
        nextSettings.ichinikoNotifyHour,
        nextSettings.ichinikoNotifyMinute,
        user.uid
      );
    } else {
      showSavedFeedback('設定を保存しました');
    }
  };

  const selectPresetHour = async (hour: number) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }

    const safeHour = clampHour(hour);
    const nextSettings: SiteSettings = {
      ...settings,
      ichinikoNotifyHour: safeHour,
      ichinikoNotifyMinute: 0,
      ichinikoCustomTimeEnabled: false,
    };
    setSettings(nextSettings);
    persistLocalSettings(nextSettings);
    try {
      await persistUserIchinikoSettings(user.uid, nextSettings);
    } catch (err) {
      console.error('Firestoreへの設定保存に失敗しました:', err);
    }

    if (settings.ichinikoNotifyEnabled) {
      await runSubscriptionSync(true, safeHour, 0, user.uid);
    } else {
      showSavedFeedback(`通知時刻を ${formatTimeHHMM(safeHour, 0)} に設定しました`);
    }
  };

  const toggleCustomTime = async (enabled: boolean) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }

    const nextMinute = enabled ? settings.ichinikoNotifyMinute : 0;
    const nextSettings: SiteSettings = {
      ...settings,
      ichinikoCustomTimeEnabled: enabled,
      ichinikoNotifyMinute: nextMinute,
    };
    setSettings(nextSettings);
    persistLocalSettings(nextSettings);
    try {
      await persistUserIchinikoSettings(user.uid, nextSettings);
    } catch (err) {
      console.error('Firestoreへの設定保存に失敗しました:', err);
    }

    if (settings.ichinikoNotifyEnabled) {
      await runSubscriptionSync(true, nextSettings.ichinikoNotifyHour, nextMinute, user.uid);
    } else {
      showSavedFeedback(
        enabled
          ? `「その他」の時刻指定（${formatTimeHHMM(nextSettings.ichinikoNotifyHour, nextMinute)}）を有効にしました`
          : `通知時刻を ${formatTimeHHMM(nextSettings.ichinikoNotifyHour, 0)} に設定しました`
      );
    }
  };

  const updateCustomHourMinute = async (nextHourRaw: number, nextMinuteRaw: number) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }

    const safeHour = clampHour(nextHourRaw);
    const safeMinute = clampMinute(nextMinuteRaw);
    const nextSettings: SiteSettings = {
      ...settings,
      ichinikoCustomTimeEnabled: true,
      ichinikoNotifyHour: safeHour,
      ichinikoNotifyMinute: safeMinute,
    };
    setSettings(nextSettings);
    persistLocalSettings(nextSettings);
    try {
      await persistUserIchinikoSettings(user.uid, nextSettings);
    } catch (err) {
      console.error('Firestoreへの設定保存に失敗しました:', err);
    }

    if (settings.ichinikoNotifyEnabled) {
      await runSubscriptionSync(true, safeHour, safeMinute, user.uid);
    } else {
      showSavedFeedback(`通知時刻を ${formatTimeHHMM(safeHour, safeMinute)} に設定しました`);
    }
  };

  const handleSendTestNotification = async () => {
    if (typeof window === 'undefined') return;
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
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
        body: 'タップするとニコすこ！の「今日のいちニコ」を開きます',
        icon: '/icon.png',
        data: { url: '/?ichiniko=1' },
      });
    } else {
      new Notification('✨ 今日のいちニコ（テスト通知）', {
        body: 'タップするとニコすこ！の「今日のいちニコ」を開きます',
        icon: '/icon.png',
      });
    }
    showSavedFeedback('ローカルテスト通知を送信しました');
  };

  const handleSendServerTestPush = async () => {
    if (typeof window === 'undefined') return;
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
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
        uid: user.uid,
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

  const handleLogout = async () => {
    if (!auth) return;
    try {
      await runSubscriptionSync(
        false,
        settings.ichinikoNotifyHour,
        settings.ichinikoNotifyMinute,
        user?.uid ?? null,
        { propagateToAllUserDevices: false, silent: true }
      );
      await signOut(auth);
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
      className={`nico-page-bg min-h-screen font-sans pb-16 transition-colors ${
        isDarkActive ? 'bg-[#1B1724] text-[#F6F3FA]' : 'bg-nico-base text-nico-navy'
      }`}
    >
      <header
        className={`nico-header border-b-2 sticky top-0 z-30 shadow-xs transition-colors ${
          isDarkActive
            ? 'bg-[#252031] border-nico-sub/40'
            : 'bg-nico-base/95 backdrop-blur-xs border-nico-sub'
        }`}
      >
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="nico-emoji text-xl shrink-0" aria-hidden="true">⚙️</span>
            <h1
              className={`font-heading font-normal text-base sm:text-lg tracking-wide truncate ${
                isDarkActive ? 'text-[#F6F3FA]' : 'text-nico-navy'
              }`}
            >
              ニコすこ！ サイト設定
            </h1>
          </div>

          <Link
            href="/"
            className="nico-btn-sub text-xs sm:text-sm font-extrabold bg-nico-sub hover:bg-nico-sub/90 text-nico-navy ring-1 ring-nico-navy/15 px-3.5 py-1.5 rounded-full shrink-0"
          >
            ← トップへ戻る
          </Link>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 pt-5 sm:pt-6 space-y-5">
        <div
          className={`grid grid-cols-3 gap-1.5 p-1.5 rounded-xl transition-colors ${
            isDarkActive ? 'bg-[#2D2638]' : 'bg-nico-main/55'
          }`}
        >
          <button
            type="button"
            onClick={() => handleTabSwitch('general')}
            className={`py-2.5 px-2.5 rounded-lg text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
              activeTab === 'general'
                ? isDarkActive
                  ? 'bg-[#252031] text-nico-sub shadow-xs'
                  : 'bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15 shadow-xs'
                : isDarkActive
                ? 'text-slate-400 hover:text-slate-200'
                : 'text-nico-navy/70 hover:text-nico-navy'
            }`}
          >
            <span className="nico-emoji mr-1" aria-hidden="true">🌐</span>
            <span>全体の設定</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('archive')}
            className={`py-2.5 px-2.5 rounded-lg text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
              activeTab === 'archive'
                ? isDarkActive
                  ? 'bg-[#252031] text-nico-sub shadow-xs'
                  : 'bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15 shadow-xs'
                : isDarkActive
                ? 'text-slate-400 hover:text-slate-200'
                : 'text-nico-navy/70 hover:text-nico-navy'
            }`}
          >
            <span className="nico-emoji mr-1" aria-hidden="true">📊</span>
            <span>アーカイブ集計所</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('ichiniko')}
            className={`py-2.5 px-2.5 rounded-lg text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
              activeTab === 'ichiniko'
                ? isDarkActive
                  ? 'bg-[#252031] text-nico-sub shadow-xs'
                  : 'bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15 shadow-xs'
                : isDarkActive
                ? 'text-slate-400 hover:text-slate-200'
                : 'text-nico-navy/70 hover:text-nico-navy'
            }`}
          >
            <span className="nico-emoji mr-1" aria-hidden="true">✨</span>
            <span>今日のいちニコ</span>
          </button>
        </div>

        {(savedNotice || syncingPush) && (
          <div
            className={`border text-xs sm:text-sm font-bold px-4 py-2.5 rounded-xl ${
              isDarkActive
                ? 'bg-emerald-950/70 border-emerald-800 text-emerald-300'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {syncingPush ? '🔄 端末の通知購読を同期中...' : `✅ ${savedNotice}`}
          </div>
        )}

        {activeTab === 'general' ? (
          <section
            className={`nico-panel border rounded-2xl p-4 sm:p-6 shadow-sm space-y-6 transition-colors ${
              isDarkActive
                ? 'bg-slate-900 border-slate-800'
                : 'bg-white border-slate-200'
            }`}
          >
            <div
              className={`border-b pb-3 ${
                isDarkActive ? 'border-slate-800' : 'border-slate-100'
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
                      ? 'bg-slate-800 text-slate-300'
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
                isDarkActive ? 'border-slate-800' : 'border-slate-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm font-bold ${
                    isDarkActive ? 'text-slate-200' : 'text-slate-800'
                  }`}
                >
                  外観テーマ（ライト・ダーク・デバイス設定）
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                    isDarkActive
                      ? 'bg-slate-800 text-slate-300'
                      : 'bg-slate-100 text-slate-600'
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
                      className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                        selected
                          ? isDarkActive
                            ? 'bg-indigo-950/70 border-indigo-500 text-indigo-200 shadow-sm'
                            : 'bg-indigo-50 border-indigo-600 text-indigo-950 shadow-sm'
                          : isDarkActive
                          ? 'bg-slate-800/60 border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="nico-emoji text-base" aria-hidden="true">{opt.icon}</span>
                        {selected && (
                          <span
                            className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                              isDarkActive
                                ? 'bg-indigo-500 text-white'
                                : 'bg-indigo-600 text-white'
                            }`}
                          >
                            選択中
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-extrabold mt-2">{opt.label}</div>
                      <div
                        className={`text-[11px] mt-0.5 leading-snug ${
                          selected
                            ? isDarkActive
                              ? 'text-indigo-300/90'
                              : 'text-indigo-800'
                            : isDarkActive
                            ? 'text-slate-400'
                            : 'text-slate-500'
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
                isDarkActive ? 'border-slate-800' : 'border-slate-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm font-bold ${
                    isDarkActive ? 'text-slate-200' : 'text-slate-800'
                  }`}
                >
                  色覚サポート（カラーユニバーサル表示）
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                    isDarkActive
                      ? 'bg-slate-800 text-slate-300'
                      : 'bg-slate-100 text-slate-600'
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
                      className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                        selected
                          ? isDarkActive
                            ? 'bg-indigo-950/70 border-indigo-500 text-indigo-200 shadow-sm'
                            : 'bg-indigo-50 border-indigo-600 text-indigo-950 shadow-sm'
                          : isDarkActive
                          ? 'bg-slate-800/60 border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="nico-emoji text-base" aria-hidden="true">{opt.icon}</span>
                        {selected && (
                          <span
                            className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                              isDarkActive
                                ? 'bg-indigo-500 text-white'
                                : 'bg-indigo-600 text-white'
                            }`}
                          >
                            選択中
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-extrabold mt-2">{opt.label}</div>
                      <div
                        className={`text-[11px] mt-0.5 leading-snug ${
                          selected
                            ? isDarkActive
                              ? 'text-indigo-300/90'
                              : 'text-indigo-800'
                            : isDarkActive
                            ? 'text-slate-400'
                            : 'text-slate-500'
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
                    ? 'bg-slate-800/50 border-slate-700'
                    : 'bg-slate-50 border-slate-200'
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
          </section>
        ) : activeTab === 'archive' ? (
          <section
            className={`border rounded-2xl p-4 sm:p-6 shadow-sm space-y-5 transition-colors ${
              isDarkActive
                ? 'bg-slate-900 border-slate-800'
                : 'bg-white border-slate-200'
            }`}
          >
            <div
              className={`border-b pb-3 ${
                isDarkActive ? 'border-slate-800' : 'border-slate-100'
              }`}
            >
              <h2
                className={`font-heading font-normal text-base flex items-center gap-2 ${
                  isDarkActive ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                <span>📊</span>
                <span>アーカイブ集計所の設定</span>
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

              <label
                className={`flex items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer select-none transition-colors ${
                  isDarkActive
                    ? 'border-slate-800 hover:bg-slate-800/60'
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
                <input
                  type="checkbox"
                  checked={settings.defaultShowTsLine}
                  onChange={(e) =>
                    updateSettings({ defaultShowTsLine: e.target.checked })
                  }
                  className="w-5 h-5 text-blue-600 rounded border-slate-300 cursor-pointer shrink-0"
                />
              </label>

              <label
                className={`flex items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer select-none transition-colors ${
                  isDarkActive
                    ? 'border-slate-800 hover:bg-slate-800/60'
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
                <input
                  type="checkbox"
                  checked={settings.defaultShowChatLine}
                  onChange={(e) =>
                    updateSettings({ defaultShowChatLine: e.target.checked })
                  }
                  className="w-5 h-5 text-blue-600 rounded border-slate-300 cursor-pointer shrink-0"
                />
              </label>
            </div>
          </section>
        ) : (
          <section
            className={`border rounded-2xl p-4 sm:p-6 shadow-sm space-y-5 transition-colors ${
              isDarkActive
                ? 'bg-slate-900 border-slate-800'
                : 'bg-white border-slate-200'
            }`}
          >
            <div
              className={`border-b pb-3 ${
                isDarkActive ? 'border-slate-800' : 'border-slate-100'
              }`}
            >
              <h2
                className={`font-heading font-normal text-base flex items-center gap-2 ${
                  isDarkActive ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                <span>✨</span>
                <span>今日のいちニコの設定</span>
              </h2>
              <p
                className={`text-xs mt-1 ${
                  isDarkActive ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                トップ画面の表示設定と、同一アカウント端末間で同期される通知スケジュールを設定します。
              </p>
            </div>

            <label
              className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border cursor-pointer select-none transition-colors ${
                isDarkActive
                  ? 'border-slate-800 hover:bg-slate-800/60'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div>
                <div
                  className={`text-sm font-bold ${
                    isDarkActive ? 'text-slate-100' : 'text-slate-800'
                  }`}
                >
                  「今日のいちニコ」カードを表示する
                </div>
                <div
                  className={`text-xs mt-0.5 ${
                    isDarkActive ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  オフにするとトップ画面のピックアップカードを非表示にします
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.showIchinikoCard}
                onChange={(e) =>
                  updateSettings({ showIchinikoCard: e.target.checked })
                }
                className="w-5 h-5 text-amber-500 rounded border-slate-300 cursor-pointer shrink-0"
              />
            </label>

            {authLoading ? (
              <div
                className={`p-3.5 rounded-xl border text-xs font-bold ${
                  isDarkActive
                    ? 'bg-slate-800/60 border-slate-700 text-slate-400'
                    : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                アカウント状態を確認中...
              </div>
            ) : !user ? (
              <div
                className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isDarkActive
                    ? 'bg-amber-950/40 border-amber-800'
                    : 'bg-amber-50/90 border-amber-200'
                }`}
              >
                <div
                  className={`text-xs sm:text-sm font-bold ${
                    isDarkActive ? 'text-amber-200' : 'text-amber-950'
                  }`}
                >
                  この機能を使うにはログインしてください
                </div>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="text-xs sm:text-sm font-extrabold bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-xl transition-colors cursor-pointer shrink-0"
                >
                  ログイン
                </button>
              </div>
            ) : (
              <div
                className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                  isDarkActive
                    ? 'bg-slate-800/60 border-slate-700'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div
                  className={`font-bold truncate ${
                    isDarkActive ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  ログイン中:{' '}
                  <span className={isDarkActive ? 'text-white' : 'text-slate-900'}>
                    {user.displayName || user.email || 'アカウント'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className={`font-bold underline cursor-pointer shrink-0 ${
                    isDarkActive
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  ログアウト
                </button>
              </div>
            )}

            <div
              className={`space-y-4 pt-3 border-t ${
                isDarkActive ? 'border-slate-800' : 'border-slate-100'
              } ${!user ? 'opacity-50 pointer-events-none select-none' : ''}`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div
                    className={`text-sm font-extrabold flex items-center gap-1.5 ${
                      isDarkActive ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    <span>🔔</span>
                    <span>「今日のいちニコ」通知</span>
                  </div>
                  <div
                    className={`text-xs mt-0.5 ${
                      isDarkActive ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    1日1回、指定した時刻に通知が届くようにします（デフォルト 21:00）
                  </div>
                </div>

                <input
                  type="checkbox"
                  disabled={!user}
                  checked={settings.ichinikoNotifyEnabled}
                  onChange={(e) => toggleNotifyEnabled(e.target.checked)}
                  aria-label="今日のいちニコ通知をオンにする"
                  className="w-5 h-5 text-amber-500 rounded border-slate-300 cursor-pointer shrink-0"
                />
              </div>

              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                  isDarkActive
                    ? 'bg-slate-800/60 border-slate-700'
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
                    disabled={!user || syncingPush}
                    onClick={handleSendServerTestPush}
                    className="nico-btn-sub font-extrabold text-nico-navy bg-nico-sub hover:bg-nico-sub/90 ring-1 ring-nico-navy/15 disabled:opacity-50 px-3 py-1 rounded-lg cursor-pointer inline-flex items-center gap-1"
                  >
                    <span className="nico-emoji" aria-hidden="true">🔔</span>
                    <span>本番プッシュテスト</span>
                  </button>
                  <button
                    type="button"
                    disabled={!user}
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
                        disabled={!user || !settings.ichinikoNotifyEnabled}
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
                      ? 'bg-slate-800/60 border-slate-700'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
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
                    <input
                      type="checkbox"
                      disabled={!user || !settings.ichinikoNotifyEnabled}
                      checked={settings.ichinikoCustomTimeEnabled}
                      onChange={(e) => toggleCustomTime(e.target.checked)}
                      className="w-4 h-4 text-amber-500 rounded border-slate-300 cursor-pointer shrink-0"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <select
                      aria-label="通知する時"
                      disabled={!user || !settings.ichinikoNotifyEnabled}
                      value={settings.ichinikoNotifyHour}
                      onChange={(e) =>
                        updateCustomHourMinute(
                          Number(e.target.value),
                          settings.ichinikoNotifyMinute
                        )
                      }
                      className={`border rounded-lg px-2.5 py-1.5 text-xs font-bold disabled:opacity-40 ${
                        isDarkActive
                          ? 'bg-slate-900 border-slate-700 text-slate-100'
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
                      aria-label="通知する分"
                      disabled={!user || !settings.ichinikoNotifyEnabled}
                      value={settings.ichinikoNotifyMinute}
                      onChange={(e) =>
                        updateCustomHourMinute(
                          settings.ichinikoNotifyHour,
                          Number(e.target.value)
                        )
                      }
                      className={`border rounded-lg px-2.5 py-1.5 text-xs font-bold disabled:opacity-40 ${
                        isDarkActive
                          ? 'bg-slate-900 border-slate-700 text-slate-100'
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

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />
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