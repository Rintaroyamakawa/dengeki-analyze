'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useDeferredValue,
  useRef,
} from 'react';
import dynamic from 'next/dynamic';
import IchinikoView from '@/components/IchinikoView';
import SideNavigation, { MobileBottomNavigation } from '@/components/SideNavigation';
import BrandLogoMark, { BrandTitleLogo } from '@/components/BrandLogoMark';
import MascotLoader from '@/components/MascotLoader';
import ScrollToTopButton from '@/components/ScrollToTopButton';
import SiteBackgroundDecor from '@/components/SiteBackgroundDecor';
import ToastSnackbar, { type SnackbarState } from '@/components/ToastSnackbar';
import HighlightGraph from '@/features/graph/HighlightGraph';
import VideoPlayerModal from '@/features/player/VideoPlayerModal';
import BookmarkSection from '@/features/bookmarks/BookmarkSection';
import { useBookmarks, type BookmarkToastEvent } from '@/features/bookmarks/useBookmarks';
import CategoryFilterBar from '@/features/archives/CategoryFilterBar';
import DigestView from '@/features/archives/DigestView';
import SeriesHeatmapPanel from '@/features/archives/SeriesHeatmapPanel';
import PopularRankingView from '@/features/archives/PopularRankingView';
import CrossSearchPanel, {
  prepareSearchIndexEntries,
  type PreparedSearchEntry,
} from '@/features/archives/CrossSearchPanel';
import ArchiveCard from '@/features/archives/ArchiveCard';
import {
  buildArchiveDigestClips,
  buildStarterCourseDigestClips,
  type DigestClipItem,
  type DigestStarterCourse,
} from '@/lib/digestBuilder';
import {
  MOOD_PRESETS,
  matchesMoodPreset,
  type MoodPresetId,
} from '@/lib/moodPresets';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CATEGORY_CONFIG,
  DEFAULT_SERIES_MAP,
  SERIES_OPTIONS,
  createMultiCategoryClassifier,
  normalizeLegacyCategoryName,
} from '@/lib/categoryClassifier';
import {
  initEasterSfxWarmup,
  playEasterStepNote,
  playEasterSuccessSfx,
  playEasterThanksVoice,
  prefetchEasterStepRaw,
  preloadAllEasterSfx,
  stopEasterStepNote,
  warmUpEasterSfxOnGesture,
} from '@/lib/easterSfx';
import { splitLeadingEmoji } from '@/lib/emojiStrip';
import { formatSecondsToTimestamp, parseArchiveTimestamp } from '@/lib/format';
import {
  createSearchMatcher,
  normalizeSearchText,
  toHiraganaNormalized,
} from '@/lib/search';
import {
  DEFAULT_EXPLORER_SITE_SETTINGS,
  loadExplorerSiteSettings,
} from '@/lib/settings';
import {
  createSettingsSnapshot,
  loadPersistedExplorerViewState,
  loadPersistedScrollY,
  savePersistedExplorerViewState,
  savePersistedScrollY,
  type ExplorerSection,
} from '@/lib/viewState';
import type {
  AnnouncementItem,
  ArchiveDetail,
  ArchiveItem,
  CategoryConfigData,
  CrossTimestampHit,
  ExplorerSiteSettings,
  IchinikoItem,
  IchinikoPlayPayload,
  SearchIndexPayload,
  TimestampItem,
} from '@/types/archive';

const AuthModal = dynamic(() => import('@/components/AuthModal'), { ssr: false });
const ContactModal = dynamic(() => import('@/components/ContactModal'), { ssr: false });
const CreditModal = dynamic(() => import('@/components/CreditModal'), { ssr: false });
const ThanksEasterEggModal = dynamic(
  () => import('@/components/ThanksEasterEggModal'),
  { ssr: false }
);

const INITIAL_ARCHIVE_PAGE_SIZE = 24;
const ARCHIVE_PAGE_STEP = 24;
const READ_ANNOUNCEMENTS_STORAGE_KEY = 'nicosuko_read_announcement_ids_v1';

export type { ArchiveItem };

type ArchiveExplorerProps = {
  initialArchives?: ArchiveItem[];
  initialCategoryConfig?: CategoryConfigData;
};

export default function ArchiveExplorer({
  initialArchives = [],
  initialCategoryConfig,
}: ArchiveExplorerProps) {
  const safeInitialArchives = Array.isArray(initialArchives) ? initialArchives : [];
  const initCfg = initialCategoryConfig ?? DEFAULT_CATEGORY_CONFIG;

  const [archives, setArchives] = useState<ArchiveItem[]>(safeInitialArchives);
  const [categories, setCategories] = useState<string[]>(
    initCfg.categories.length > 0 ? initCfg.categories : DEFAULT_CATEGORIES
  );
  const [seriesMap, setSeriesMap] = useState<Record<string, string>>(
    initCfg.seriesMap ?? DEFAULT_SERIES_MAP
  );
  const [manualAssignments, setManualAssignments] = useState<Record<string, string>>(
    initCfg.manualAssignments ?? {}
  );
  const [categoryKeywords, setCategoryKeywords] = useState<Record<string, string[]>>(
    initCfg.categoryKeywords ?? {}
  );
  const [loadingArchives, setLoadingArchives] = useState(safeInitialArchives.length === 0);

  const [timestampQuery, setTimestampQuery] = useState('');
  const [activeMoodId, setActiveMoodId] = useState<MoodPresetId | null>(null);
  const deferredQuery = useDeferredValue(timestampQuery);
  const [searchEntries, setSearchEntries] = useState<PreparedSearchEntry[]>([]);
  const searchEntriesRef = useRef<PreparedSearchEntry[]>([]);
  const [isLoadingSearchIndex, setIsLoadingSearchIndex] = useState(false);
  const searchIndexRequestedRef = useRef(false);
  const searchIndexPromiseRef = useRef<Promise<PreparedSearchEntry[]> | null>(null);
  const detailCacheRef = useRef<Map<string, ArchiveDetail>>(new Map());
  const lastLiveCommentCheckAtRef = useRef<Map<string, number>>(new Map());
  const handledDeepLinkRef = useRef(false);
  const hasRestoredViewStateRef = useRef(false);
  const pendingOpenVideoIdRef = useRef<string>('');
  const pendingScrollYRef = useRef<number | null>(null);

  const [activeSection, setActiveSection] = useState<ExplorerSection>('archives');
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [readAnnouncementIds, setReadAnnouncementIds] = useState<string[]>([]);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [autoPlayIchinikoToday, setAutoPlayIchinikoToday] = useState<boolean>(false);
  const [autoPlayIchinikoDate, setAutoPlayIchinikoDate] = useState<string>('');
  const [isModalFromNotification, setIsModalFromNotification] =
    useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState<boolean>(false);
  const [visibleArchiveCount, setVisibleArchiveCount] = useState<number>(
    INITIAL_ARCHIVE_PAGE_SIZE
  );
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'timestamps'>('newest');

  const handleSelectCategory = useCallback((cat: string) => {
    setSelectedCategory(cat);
    setVisibleArchiveCount(INITIAL_ARCHIVE_PAGE_SIZE);
    if (cat === 'bookmarks') {
      setIsCategoryMenuOpen(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rafId = window.requestAnimationFrame(() => {
      if (window.innerWidth < 768) {
        setIsCategoryMenuOpen(false);
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);
  const [isLocal, setIsLocal] = useState(false);
  const [lastUpdatedTime, setLastUpdatedTime] = useState<string>(
    safeInitialArchives.length > 0 ? '初期データ反映済' : '読込中...'
  );

  const [siteSettings, setSiteSettings] = useState<ExplorerSiteSettings>(
    DEFAULT_EXPLORER_SITE_SETTINGS
  );
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [isCreditModalOpen, setIsCreditModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isThanksEggOpen, setIsThanksEggOpen] = useState(false);
  const [isHeaderLogoLocked, setIsHeaderLogoLocked] = useState(false);
  const headerLogoVisualRef = useRef<HTMLSpanElement | null>(null);
  const headerLogoFlashRef = useRef<HTMLSpanElement | null>(null);
  const headerLogoAnimRef = useRef<Animation | null>(null);
  const headerLogoFlashAnimRef = useRef<Animation | null>(null);
  const headerLogoHoverAnimRef = useRef<Animation | null>(null);
  const isHeaderLogoHoveredRef = useRef<boolean>(false);
  const headerLogoTapRef = useRef<{
    count: number;
    lastAt: number;
    locked: boolean;
    confirmTimerId: number | null;
  }>({
    count: 0,
    lastAt: 0,
    locked: false,
    confirmTimerId: null,
  });

  const [analyzing, setAnalyzing] = useState(false);
  const [activeArchiveTitle, setActiveArchiveTitle] = useState<string>('');
  const [data, setData] = useState<ArchiveDetail | null>(null);
  const [error, setError] = useState('');
  const [liveCommentNotice, setLiveCommentNotice] = useState<{
    videoId: string;
    status: 'idle' | 'checking' | 'updated' | 'up_to_date';
    addedCount: number;
  } | null>(null);

  const [activeItem, setActiveItem] = useState<TimestampItem | null>(null);
  const [modalVideoId, setModalVideoId] = useState<string>('');
  const [modalVideoTitle, setModalVideoTitle] = useState<string>('');
  const [modalDetail, setModalDetail] = useState<ArchiveDetail | null>(null);
  const [digestQueue, setDigestQueue] = useState<DigestClipItem[]>([]);
  const [digestIndex, setDigestIndex] = useState<number>(-1);
  const [digestTitle, setDigestTitle] = useState<string>('');
  const [loadingDigestCourseId, setLoadingDigestCourseId] = useState<string | null>(null);
  const [loadingDigestVideoId, setLoadingDigestVideoId] = useState<string | null>(null);

  const [showTsLine, setShowTsLine] = useState(true);
  const [showChatLine, setShowChatLine] = useState(true);

  const archiveRequestSeqRef = useRef(0);
  const siteSettingsRef = useRef<ExplorerSiteSettings>(DEFAULT_EXPLORER_SITE_SETTINGS);
  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);
  const snackbarTimerRef = useRef<number | null>(null);
  const restoreBookmarksRef = useRef<((items: import('@/types/archive').MyBookmark[]) => void) | null>(null);

  const handleBookmarkToast = useCallback((event: BookmarkToastEvent) => {
    const undoItems = event.undoItems;
    // 下部ポップアップは「ニコすこ！スタンプを削除したときの取り消す」のみ表示する
    if (!undoItems || undoItems.length === 0) {
      return;
    }
    const id = Date.now();
    setSnackbar({
      id,
      message: event.message,
      actionLabel: '取り消す',
      onAction: () => {
        restoreBookmarksRef.current?.(undoItems);
      },
    });
    if (snackbarTimerRef.current !== null) {
      window.clearTimeout(snackbarTimerRef.current);
    }
    snackbarTimerRef.current = window.setTimeout(() => {
      setSnackbar((prev) => (prev?.id === id ? null : prev));
    }, 5000);
  }, []);

  const bookmarks = useBookmarks({ onToast: handleBookmarkToast });

  useEffect(() => {
    restoreBookmarksRef.current = bookmarks.restoreBookmarks;
  }, [bookmarks.restoreBookmarks]);

  useEffect(() => {
    return () => {
      if (snackbarTimerRef.current !== null) {
        window.clearTimeout(snackbarTimerRef.current);
      }
    };
  }, []);

  // 検索欄にフォーカス／入力・気分タグ・ダイジェスト起動時に軽量検索インデックスを1回だけ取得
  const ensureSearchIndexLoaded = useCallback(async (): Promise<PreparedSearchEntry[]> => {
    if (searchEntriesRef.current.length > 0) {
      return searchEntriesRef.current;
    }
    if (searchIndexPromiseRef.current) {
      return searchIndexPromiseRef.current;
    }
    searchIndexRequestedRef.current = true;
    setIsLoadingSearchIndex(true);

    const promise = (async () => {
      try {
        const res = await fetch('/data/search-index.json');
        if (res.ok) {
          const payload = (await res.json()) as SearchIndexPayload;
          if (Array.isArray(payload.items)) {
            const prepared = prepareSearchIndexEntries(payload.items);
            searchEntriesRef.current = prepared;
            setSearchEntries(prepared);
            return prepared;
          }
        }
        searchIndexRequestedRef.current = false;
        return [];
      } catch (e) {
        console.error('検索インデックスの読み込みに失敗しました:', e);
        searchIndexRequestedRef.current = false;
        return [];
      } finally {
        searchIndexPromiseRef.current = null;
        setIsLoadingSearchIndex(false);
      }
    })();

    searchIndexPromiseRef.current = promise;
    return promise;
  }, []);

  const fetchArchiveDetail = useCallback(async (videoId: string): Promise<ArchiveDetail | null> => {
    const cached = detailCacheRef.current.get(videoId);
    if (cached) return cached;

    // 1. 静的ファイル（CDN配信）を優先取得
    try {
      const staticRes = await fetch(`/data/${encodeURIComponent(videoId)}.json`);
      if (staticRes.ok) {
        const json = (await staticRes.json()) as ArchiveDetail;
        detailCacheRef.current.set(videoId, json);
        return json;
      }
    } catch {
      // フォールバックへ
    }

    // 2. API フォールバック
    try {
      const apiRes = await fetch(`/api/data?videoId=${encodeURIComponent(videoId)}`);
      if (apiRes.ok) {
        const json = (await apiRes.json()) as ArchiveDetail;
        detailCacheRef.current.set(videoId, json);
        return json;
      }
    } catch {
      // 解析APIへ
    }

    return null;
  }, []);

  // 閲覧中アーカイブの最新YouTubeコメントを裏で自動取得し、新しく増えたタイムスタンプを即座にマージ反映
  const refreshLiveCommentsForVideo = useCallback(
    async (videoId: string) => {
      if (!videoId) return;
      const nowMs = Date.now();
      const lastCheckedAt = lastLiveCommentCheckAtRef.current.get(videoId) ?? 0;
      // 同一動画は5分以内なら再通信しない（API側の5分キャッシュと揃えて軽量化）
      if (nowMs - lastCheckedAt < 5 * 60 * 1000) return;
      lastLiveCommentCheckAtRef.current.set(videoId, nowMs);

      setLiveCommentNotice({ videoId, status: 'checking', addedCount: 0 });
      try {
        const res = await fetch(
          `/api/data/live-comments?videoId=${encodeURIComponent(videoId)}`
        );
        if (!res.ok) {
          setLiveCommentNotice((prev) =>
            prev?.videoId === videoId ? null : prev
          );
          return;
        }
        const payload = (await res.json()) as {
          timestamps?: TimestampItem[];
          maxCount?: number;
          addedCount?: number;
          changed?: boolean;
        };

        if (Array.isArray(payload.timestamps) && payload.changed) {
          const nextTimestamps = payload.timestamps;
          const nextMaxCount = payload.maxCount ?? 1;

          const cached = detailCacheRef.current.get(videoId);
          if (cached) {
            detailCacheRef.current.set(videoId, {
              ...cached,
              timestamps: nextTimestamps,
              maxCount: nextMaxCount,
            });
          }

          setData((prev) => {
            if (!prev || prev.videoId !== videoId) return prev;
            return {
              ...prev,
              timestamps: nextTimestamps,
              maxCount: nextMaxCount,
            };
          });

          setArchives((prev) =>
            prev.map((arch) =>
              arch.videoId === videoId
                ? { ...arch, timestampCount: nextTimestamps.length }
                : arch
            )
          );

          setLiveCommentNotice({
            videoId,
            status: 'updated',
            addedCount: payload.addedCount ?? 0,
          });
        } else {
          setLiveCommentNotice((prev) =>
            prev?.videoId === videoId ? { videoId, status: 'idle', addedCount: 0 } : prev
          );
        }
      } catch {
        setLiveCommentNotice((prev) =>
          prev?.videoId === videoId ? null : prev
        );
      }
    },
    []
  );

  // 初回クライアント設定読込（SSRで初期データがある場合は /api/data の二重取得をスキップ）
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;

    const hydrateClient = async () => {
      if (cancelled) return;
      const savedView = loadPersistedExplorerViewState();
      const savedScrollY = loadPersistedScrollY();
      const urlParams = new URLSearchParams(window.location.search);
      const hasDeepLinkVideo = /^[A-Za-z0-9_-]{6,20}$/.test(
        urlParams.get('v')?.trim() ?? ''
      );
      const hasIchinikoLink = urlParams.get('ichiniko') === '1';
      const hasIchinikoAutoPlay = hasIchinikoLink && urlParams.get('play') === '1';
      const ichinikoDateParam = urlParams.get('date')?.trim() ?? '';
      const validIchinikoDate = /^\d{4}-\d{2}-\d{2}$/.test(ichinikoDateParam)
        ? ichinikoDateParam
        : '';
      const notificationsParam = urlParams.get('notifications');

      if (savedView) {
        setIsCategoryMenuOpen(savedView.isCategoryMenuOpen);
      } else {
        setIsCategoryMenuOpen(false);
      }

      const hostname = window.location.hostname;
      const runningLocal = hostname === 'localhost' || hostname === '127.0.0.1';
      setIsLocal(runningLocal);

      const loadedSettings = loadExplorerSiteSettings();
      siteSettingsRef.current = loadedSettings;
      setSiteSettings(loadedSettings);

      if (notificationsParam === 'announcements') {
        window.location.replace('/settings?tab=ichiniko');
        return;
      } else if (notificationsParam === 'ichiniko' || hasIchinikoLink) {
        setActiveSection('ichiniko');
        if (hasIchinikoAutoPlay) {
          setAutoPlayIchinikoDate(validIchinikoDate);
          setAutoPlayIchinikoToday(true);
        }
      } else if (hasDeepLinkVideo) {
        setActiveSection('archives');
      } else if (savedView) {
        setActiveSection(savedView.activeSection);
      }

      if (savedView) {
        setSelectedCategory(savedView.selectedCategory);
        bookmarks.setSelectedBookmarkFolder(savedView.selectedBookmarkFolder);
        setTimestampQuery(savedView.timestampQuery);
        if (savedView.timestampQuery.trim()) {
          ensureSearchIndexLoaded();
        }

        // /settings でデフォルト値自体が変更された場合は新しい設定を優先、未変更なら直前画面の状態を維持
        const sortDefaultUnchanged =
          loadedSettings.defaultSortOrder ===
          savedView.settingsSnapshot.defaultSortOrder;
        const tsDefaultUnchanged =
          loadedSettings.defaultShowTsLine ===
          savedView.settingsSnapshot.defaultShowTsLine;
        const chatDefaultUnchanged =
          loadedSettings.defaultShowChatLine ===
          savedView.settingsSnapshot.defaultShowChatLine;

        setSortOrder(
          sortDefaultUnchanged ? savedView.sortOrder : loadedSettings.defaultSortOrder
        );
        setShowTsLine(
          tsDefaultUnchanged ? savedView.showTsLine : loadedSettings.defaultShowTsLine
        );
        setShowChatLine(
          chatDefaultUnchanged
            ? savedView.showChatLine
            : loadedSettings.defaultShowChatLine
        );

        if (!hasDeepLinkVideo) {
          if (savedView.openVideoId) {
            pendingOpenVideoIdRef.current = savedView.openVideoId;
            if (savedView.openVideoTitle) {
              setActiveArchiveTitle(savedView.openVideoTitle);
            }
          }
          if (savedView.activeModal) {
            setModalVideoId(savedView.activeModal.videoId);
            setModalVideoTitle(savedView.activeModal.videoTitle);
            setActiveItem(savedView.activeModal.item);
          }
          if (savedScrollY !== null && savedScrollY >= 160) {
            pendingScrollYRef.current = savedScrollY;
          } else {
            if ('scrollRestoration' in window.history) {
              window.history.scrollRestoration = 'manual';
            }
            window.scrollTo(0, 0);
          }
        }
      } else {
        if ('scrollRestoration' in window.history) {
          window.history.scrollRestoration = 'manual';
        }
        window.scrollTo(0, 0);
        setSortOrder(loadedSettings.defaultSortOrder);
        setShowTsLine(loadedSettings.defaultShowTsLine);
        setShowChatLine(loadedSettings.defaultShowChatLine);
      }

      hasRestoredViewStateRef.current = true;

      // ローカル開発時のみ localStorage のカスタムカテゴリ編集をマージ
      if (runningLocal) {
        try {
          const savedCategories = localStorage.getItem('custom_categories');
          if (savedCategories) {
            const parsed = JSON.parse(savedCategories);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setCategories((prev) =>
                Array.from(
                  new Set([
                    ...prev,
                    ...parsed
                      .filter((c: unknown): c is string => typeof c === 'string')
                      .map(normalizeLegacyCategoryName),
                  ])
                )
              );
            }
          }
          const savedSeriesMap = localStorage.getItem('category_series_map');
          if (savedSeriesMap) {
            const parsed = JSON.parse(savedSeriesMap);
            if (parsed && typeof parsed === 'object') {
              setSeriesMap((prev) => ({ ...prev, ...parsed }));
            }
          }
          const savedAssignments = localStorage.getItem('manual_assignments');
          if (savedAssignments) {
            const parsed = JSON.parse(savedAssignments) as Record<string, string>;
            const normalized: Record<string, string> = {};
            Object.entries(parsed).forEach(([k, v]) => {
              if (typeof v === 'string') normalized[k] = normalizeLegacyCategoryName(v);
            });
            setManualAssignments((prev) => ({ ...prev, ...normalized }));
          }
          const savedKeywords = localStorage.getItem('category_keywords');
          if (savedKeywords) {
            const parsedKw = JSON.parse(savedKeywords);
            if (parsedKw && typeof parsedKw === 'object') {
              setCategoryKeywords((prev) => ({ ...prev, ...parsedKw }));
            }
          }
        } catch (e) {
          console.error('ローカルカテゴリ設定の読み込みに失敗しました:', e);
        }
      }

      const needArchives = safeInitialArchives.length === 0;
      const needConfig = !initialCategoryConfig || runningLocal;
      const videoIdToRestore = pendingOpenVideoIdRef.current;

      const restoreOpenArchive = async () => {
        if (!videoIdToRestore) return;
        setAnalyzing(true);
        try {
          const detail = await fetchArchiveDetail(videoIdToRestore);
          if (cancelled) return;
          if (detail) {
            setData(detail);
            if (detail.title) setActiveArchiveTitle(detail.title);
          }
        } catch (e) {
          console.error('直前のアーカイブ復元に失敗しました:', e);
        } finally {
          if (!cancelled) {
            pendingOpenVideoIdRef.current = '';
            setAnalyzing(false);
          }
        }
      };

      const restoreScrollPosition = () => {
        const targetY = pendingScrollYRef.current;
        if (targetY === null || targetY <= 0) return;
        pendingScrollYRef.current = null;
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            if (!cancelled) {
              window.scrollTo({ top: targetY, behavior: 'auto' });
            }
          });
        });
      };

      if (!needArchives && !needConfig) {
        setLoadingArchives(false);
        await restoreOpenArchive();
        if (!cancelled) restoreScrollPosition();
        return;
      }

      try {
        const [dataRes, cfgRes] = await Promise.all([
          needArchives ? fetch('/api/data') : Promise.resolve(null),
          needConfig ? fetch('/api/category-config') : Promise.resolve(null),
          restoreOpenArchive(),
        ]);
        if (cancelled) return;

        if (cfgRes?.ok) {
          const serverCfg = (await cfgRes.json()) as Partial<CategoryConfigData>;
          if (Array.isArray(serverCfg.categories) && serverCfg.categories.length > 0) {
            setCategories(
              Array.from(
                new Set(
                  serverCfg.categories
                    .filter((c): c is string => typeof c === 'string')
                    .map(normalizeLegacyCategoryName)
                )
              )
            );
          }
          if (serverCfg.seriesMap && typeof serverCfg.seriesMap === 'object') {
            setSeriesMap((prev) => ({ ...prev, ...serverCfg.seriesMap }));
          }
          if (serverCfg.manualAssignments && typeof serverCfg.manualAssignments === 'object') {
            const normalized: Record<string, string> = {};
            Object.entries(serverCfg.manualAssignments).forEach(([k, v]) => {
              if (typeof v === 'string') normalized[k] = normalizeLegacyCategoryName(v);
            });
            setManualAssignments((prev) => ({ ...prev, ...normalized }));
          }
          if (serverCfg.categoryKeywords && typeof serverCfg.categoryKeywords === 'object') {
            setCategoryKeywords((prev) => ({ ...prev, ...serverCfg.categoryKeywords }));
          }
        }

        if (dataRes?.ok) {
          const list = await dataRes.json();
          if (Array.isArray(list)) {
            setArchives(list);
          } else if (Array.isArray(list?.archives)) {
            setArchives(list.archives);
          }
          setLastUpdatedTime(
            new Date().toLocaleTimeString('ja-JP', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })
          );
        }
      } catch (e) {
        console.error('初期データの取得に失敗しました:', e);
      } finally {
        if (!cancelled) {
          setLoadingArchives(false);
          restoreScrollPosition();
        }
      }
    };

    Promise.resolve().then(hydrateClient);

    const handleSettingsChange = () => {
      if (cancelled) return;
      const prev = siteSettingsRef.current;
      const updated = loadExplorerSiteSettings();
      siteSettingsRef.current = updated;
      setSiteSettings(updated);
      // 既定値そのものが変わった項目だけ反映し、テーマ/通知変更で閲覧中の並び順等を上書きしない
      if (updated.defaultSortOrder !== prev.defaultSortOrder) {
        setSortOrder(updated.defaultSortOrder);
      }
      if (updated.defaultShowTsLine !== prev.defaultShowTsLine) {
        setShowTsLine(updated.defaultShowTsLine);
      }
      if (updated.defaultShowChatLine !== prev.defaultShowChatLine) {
        setShowChatLine(updated.defaultShowChatLine);
      }
    };
    window.addEventListener('nicosuko-settings-change', handleSettingsChange);

    return () => {
      cancelled = true;
      window.removeEventListener('nicosuko-settings-change', handleSettingsChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // コンパイル済み複数カテゴリ判定関数（設定変更時のみ再構築）
  const classifyVideoCategories = useMemo(
    () =>
      createMultiCategoryClassifier({
        categories,
        seriesMap,
        manualAssignments,
        categoryKeywords,
      }),
    [categories, seriesMap, manualAssignments, categoryKeywords]
  );

  // 全動画のカテゴリ分類・カテゴリ別件数・最古配信日を O(N) で1回だけ計算（複数カテゴリ対応）
  const { categoriesByVideoId, categoryCounts, oldestTimeByCategory } = useMemo(() => {
    const byId = new Map<string, string[]>();
    const counts = new Map<string, number>();
    const oldest = new Map<string, number>();

    for (const item of archives) {
      const cats = classifyVideoCategories(item.videoId, item.title);
      byId.set(item.videoId, cats);
      const ms = parseArchiveTimestamp(item);

      for (const cat of cats) {
        counts.set(cat, (counts.get(cat) ?? 0) + 1);
        if (ms !== null) {
          const prev = oldest.get(cat);
          if (prev === undefined || ms < prev) {
            oldest.set(cat, ms);
          }
        }
      }
    }

    return {
      categoriesByVideoId: byId,
      categoryCounts: counts,
      oldestTimeByCategory: oldest,
    };
  }, [archives, classifyVideoCategories]);

  const groupedCategorySections = useMemo(() => {
    const allKnownCats = Array.from(
      new Set([...DEFAULT_CATEGORIES, ...categories].map(normalizeLegacyCategoryName))
    );

    return SERIES_OPTIONS.map((groupTitle) => {
      const matchedCats = allKnownCats.filter((cat) => {
        const assignedSeries = seriesMap[cat] ?? DEFAULT_SERIES_MAP[cat] ?? 'その他';
        return assignedSeries === groupTitle;
      });

      const uniqueCats = Array.from(new Set(matchedCats));
      uniqueCats.sort((a, b) => {
        const timeA = oldestTimeByCategory.get(a);
        const timeB = oldestTimeByCategory.get(b);
        if (timeA === undefined && timeB === undefined) return 0;
        if (timeA === undefined) return 1;
        if (timeB === undefined) return -1;
        return timeA - timeB;
      });

      return {
        title: groupTitle,
        categories: uniqueCats,
      };
    });
  }, [categories, seriesMap, oldestTimeByCategory]);

  const filteredArchives = useMemo(() => {
    let result = Array.isArray(archives) ? [...archives] : [];

    if (selectedCategory !== 'all' && selectedCategory !== 'bookmarks') {
      const normalizedSelected = normalizeLegacyCategoryName(selectedCategory);
      result = result.filter((item) =>
        (categoriesByVideoId.get(item.videoId) ?? []).includes(normalizedSelected)
      );
    }

    if (selectedCategory !== 'bookmarks') {
      const matcher = createSearchMatcher(deferredQuery);
      if (matcher || activeMoodId) {
        const matchedVideoIdsByTs = new Set<string>();
        for (const entry of searchEntries) {
          for (const ts of entry.timestamps) {
            const textOk = matcher ? matcher.matches(ts.hiraLabel, ts.normLabel) : true;
            const moodOk = activeMoodId
              ? matchesMoodPreset(activeMoodId, ts.label, ts.moodMask)
              : true;
            if (textOk && moodOk) {
              matchedVideoIdsByTs.add(entry.videoId);
              break;
            }
          }
        }
        result = result.filter((item) => {
          if (matchedVideoIdsByTs.has(item.videoId)) return true;
          if (activeMoodId && !matcher) {
            // 気分タグ読み込み中（searchEntries空）の間は一時的に一覧を維持
            return searchEntries.length === 0;
          }
          if (matcher && !activeMoodId) {
            const hiraTitle = toHiraganaNormalized(item.title || '');
            const normTitle = normalizeSearchText(item.title || '');
            return matcher.matches(hiraTitle, normTitle);
          }
          return false;
        });
      }
    }

    result.sort((a, b) => {
      if (sortOrder === 'timestamps') {
        const countA = a.timestampCount ?? 0;
        const countB = b.timestampCount ?? 0;
        if (countB !== countA) return countB - countA;
      }
      const dateA = new Date(a.publishedAt || a.updatedAt || 0).getTime();
      const dateB = new Date(b.publishedAt || b.updatedAt || 0).getTime();
      return sortOrder === 'oldest' ? dateA - dateB : dateB - dateA;
    });

    return result;
  }, [
    archives,
    selectedCategory,
    sortOrder,
    categoriesByVideoId,
    deferredQuery,
    activeMoodId,
    searchEntries,
  ]);

  const handleSelectArchive = useCallback(
    async (videoId: string, title?: string) => {
      const reqSeq = ++archiveRequestSeqRef.current;
      setAnalyzing(true);
      setError('');
      setData(null);
      setActiveItem(null);
      setModalVideoId(videoId);
      if (title) {
        setActiveArchiveTitle(title);
        setModalVideoTitle(title);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });

      try {
        const detail = await fetchArchiveDetail(videoId);
        if (reqSeq !== archiveRequestSeqRef.current) return;
        if (detail) {
          setData(detail);
          if (detail.title) setModalVideoTitle(detail.title);
          return;
        }

        const analyzeRes = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${videoId}` }),
        });
        const analyzeJson = await analyzeRes.json();
        if (reqSeq !== archiveRequestSeqRef.current) return;
        if (!analyzeRes.ok) throw new Error(analyzeJson.error || 'エラーが発生しました');
        detailCacheRef.current.set(videoId, analyzeJson);
        setData(analyzeJson);
        if (analyzeJson.title) setModalVideoTitle(analyzeJson.title);
      } catch (err: unknown) {
        if (reqSeq !== archiveRequestSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'エラーが発生しました');
      } finally {
        if (reqSeq === archiveRequestSeqRef.current) {
          setAnalyzing(false);
        }
      }
    },
    [fetchArchiveDetail]
  );

  const handleOpenCrossHit = useCallback(
    async (hit: CrossTimestampHit) => {
      const reqSeq = ++archiveRequestSeqRef.current;
      setActiveArchiveTitle(hit.videoTitle);
      setModalVideoId(hit.videoId);
      setModalVideoTitle(hit.videoTitle);
      setError('');
      setActiveItem(hit.item);

      const cached = detailCacheRef.current.get(hit.videoId);
      if (cached) {
        setData(cached);
        return;
      }

      // まずモーダルを即座に開き、裏で詳細グラフデータを読み込む
      const loaded = await fetchArchiveDetail(hit.videoId);
      if (reqSeq !== archiveRequestSeqRef.current) return;
      if (loaded) {
        setData(loaded);
      } else {
        setData({
          videoId: hit.videoId,
          title: hit.videoTitle,
          publishedAt: hit.publishedAt,
          duration: 0,
          timestamps: [hit.item],
          heatmapData: [],
          maxCount: 1,
        });
      }
    },
    [fetchArchiveDetail]
  );

  const handlePlayIchinikoClip = useCallback((payload: IchinikoPlayPayload) => {
    setError('');
    setDigestQueue([]);
    setDigestIndex(-1);
    setDigestTitle('');
    setIsModalFromNotification(Boolean(payload.fromNotification));
    setModalVideoId(payload.videoId);
    setModalVideoTitle(payload.videoTitle);
    setActiveItem({
      time: payload.time,
      seconds: payload.seconds,
      label: payload.label,
      source: '今日のいちニコ',
      authors: ['いちニコ'],
      count: 1,
    });
  }, []);

  const handleStartDigestQueue = useCallback(
    (clips: DigestClipItem[], title: string) => {
      if (clips.length === 0) return;
      const first = clips[0];
      setError('');
      setIsModalFromNotification(false);
      setDigestQueue(clips);
      setDigestIndex(0);
      setDigestTitle(title);
      setModalVideoId(first.videoId);
      setModalVideoTitle(first.videoTitle);
      setActiveItem({
        time: first.time,
        seconds: first.seconds,
        label: first.label,
        source: title || '3分ダイジェスト',
        authors: [],
        count: first.voteCount,
      });
    },
    []
  );

  const handlePlayDigestForDetail = useCallback(
    (detail: ArchiveDetail) => {
      const clips = buildArchiveDigestClips(detail, 6);
      if (clips.length === 0) return;
      handleStartDigestQueue(clips, '3分ダイジェスト');
    },
    [handleStartDigestQueue]
  );

  const handlePlayDigestForArchive = useCallback(
    async (archive: ArchiveItem) => {
      setLoadingDigestVideoId(archive.videoId);
      try {
        const detail = await fetchArchiveDetail(archive.videoId);
        if (!detail) {
          setError('ダイジェスト用の配信データを読み込めませんでした。');
          return;
        }
        const clips = buildArchiveDigestClips(detail, 6);
        if (clips.length === 0) {
          setError('この配信にはダイジェスト対象の見どころがありませんでした。');
          return;
        }
        handleStartDigestQueue(clips, '3分ダイジェスト');
      } finally {
        setLoadingDigestVideoId(null);
      }
    },
    [fetchArchiveDetail, handleStartDigestQueue]
  );

  const handlePlayStarterCourse = useCallback(
    async (course: DigestStarterCourse) => {
      setLoadingDigestCourseId(course.id);
      try {
        const entries = await ensureSearchIndexLoaded();
        const clips = buildStarterCourseDigestClips(course, archives, entries, 6);
        if (clips.length === 0) return;
        handleStartDigestQueue(clips, course.title);
      } finally {
        setLoadingDigestCourseId(null);
      }
    },
    [archives, ensureSearchIndexLoaded, handleStartDigestQueue]
  );

  const handleSelectDigestIndex = useCallback(
    (nextIndex: number) => {
      const target = digestQueue[nextIndex];
      if (!target) return;
      setDigestIndex(nextIndex);
      setModalVideoId(target.videoId);
      setModalVideoTitle(target.videoTitle);
      setActiveItem({
        time: target.time,
        seconds: target.seconds,
        label: target.label,
        source: digestTitle || '3分ダイジェスト',
        authors: [],
        count: target.voteCount,
      });
    },
    [digestQueue, digestTitle]
  );

  const handleExitDigestMode = useCallback(() => {
    setDigestQueue([]);
    setDigestIndex(-1);
    setDigestTitle('');
  }, []);

  // おしらせ一覧の読み込み＆既読状態復元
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
      // ignore storage errors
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
      .catch((err) => console.error('おしらせの取得に失敗しました:', err));

    return () => {
      cancelled = true;
    };
  }, []);

  const unreadAnnouncementCount = useMemo(() => {
    const readSet = new Set(readAnnouncementIds);
    return announcements.filter((a) => !readSet.has(a.id)).length;
  }, [announcements, readAnnouncementIds]);

  // 通知タップ（/?ichiniko=1&play=1&date=YYYY-MM-DD）時は履歴30日分を待たず軽量APIで即モーダル再生
  useEffect(() => {
    if (!autoPlayIchinikoToday) return;
    let cancelled = false;

    const apiUrl = autoPlayIchinikoDate
      ? `/api/ichiniko?date=${encodeURIComponent(autoPlayIchinikoDate)}`
      : '/api/ichiniko';

    fetch(apiUrl)
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { item?: IchinikoItem | null } | null) => {
        if (cancelled) return;
        const pickup = json?.item;
        if (!pickup?.videoId) return;
        const seconds = Math.max(0, Math.floor(pickup.seconds ?? 0));
        handlePlayIchinikoClip({
          videoId: pickup.videoId,
          videoTitle: pickup.videoTitle || pickup.title || 'アーカイブ配信',
          seconds,
          time: pickup.time || formatSecondsToTimestamp(seconds),
          label: pickup.label || '今日のピックアップシーン',
          fromNotification: true,
        });
        setAutoPlayIchinikoToday(false);
        setAutoPlayIchinikoDate('');
      })
      .catch((err) => {
        console.error('通知からのいちニコ即再生に失敗:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [autoPlayIchinikoToday, autoPlayIchinikoDate, handlePlayIchinikoClip]);

  // 共有URL（/?v=動画ID&t=秒数）で開かれたときに該当見どころモーダルを自動起動
  // 収録済みアーカイブのみ許可し、不正IDによる任意YouTube埋め込みやsessionStorage汚染を防ぐ
  useEffect(() => {
    if (typeof window === 'undefined' || handledDeepLinkRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const sharedVideoId = params.get('v')?.trim() ?? '';
    if (!/^[A-Za-z0-9_-]{11}$/.test(sharedVideoId)) return;

    handledDeepLinkRef.current = true;
    const rawSec = Number.parseInt(params.get('t') ?? '0', 10);
    const targetSec = Number.isFinite(rawSec) && rawSec >= 0 ? rawSec : 0;
    const formattedTime = formatSecondsToTimestamp(targetSec);

    let cancelled = false;
    const matchedArchive = archives.find((a) => a.videoId === sharedVideoId);

    Promise.resolve().then(async () => {
      if (cancelled) return;
      const detail = await fetchArchiveDetail(sharedVideoId);
      if (cancelled) return;

      if (!detail && !matchedArchive) {
        setError('指定された共有リンクの配信アーカイブが見つかりませんでした。');
        return;
      }

      const resolvedTitle =
        detail?.title || matchedArchive?.title || `配信アーカイブ #${sharedVideoId}`;
      setError('');
      setActiveArchiveTitle(resolvedTitle);
      setModalVideoId(sharedVideoId);
      setModalVideoTitle(resolvedTitle);

      if (detail) {
        setData(detail);
      }

      // 秒数が近い（±3秒以内）タイムスタンプがあれば正式なラベル・件数を反映
      const nearTs = detail?.timestamps.find(
        (ts) => Math.abs((ts.seconds ?? 0) - targetSec) <= 3
      );
      setActiveItem(
        nearTs
          ? {
              ...nearTs,
              seconds: targetSec,
              time: formattedTime,
            }
          : {
              time: formattedTime,
              seconds: targetSec,
              label: `${formattedTime} の共有シーン`,
              source: '共有リンク',
              authors: [],
              count: 1,
            }
      );
    });

    return () => {
      cancelled = true;
    };
  }, [archives, fetchArchiveDetail]);

  // アーカイブ詳細を開いた直後＆閲覧中（5分ごと・タブ復帰時）に裏で最新コメントを自動確認し、新規タイムスタンプを即反映する
  const currentOpenVideoId = data?.videoId ?? '';
  useEffect(() => {
    if (!currentOpenVideoId) return;

    const triggerCheck = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      refreshLiveCommentsForVideo(currentOpenVideoId);
    };

    Promise.resolve().then(triggerCheck);
    const intervalId = window.setInterval(triggerCheck, 5 * 60 * 1000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerCheck();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentOpenVideoId, refreshLiveCommentsForVideo]);

  const handleOpenModalFromGraph = useCallback(
    (item: TimestampItem) => {
      if (data?.videoId) {
        setModalVideoId(data.videoId);
        setModalVideoTitle(data.title || activeArchiveTitle);
      }
      setActiveItem(item);
    },
    [data, activeArchiveTitle]
  );

  const currentModalVideoId = modalVideoId || data?.videoId || '';
  const currentModalVideoTitle =
    modalVideoTitle || data?.title || activeArchiveTitle || '無題の配信';
  const isCurrentModalBookmarked = Boolean(
    activeItem &&
      currentModalVideoId &&
      bookmarks.bookmarkedIdSet.has(`${currentModalVideoId}_${activeItem.seconds}`)
  );

  // ランキング・いちニコ・スタンプ・ダイジェスト等から直接再生しても、裏で詳細JSONを読み込み
  // モーダル内のチャプター送り＆ミニ盛り上がり波形バーを常に使えるようにする
  useEffect(() => {
    if (!activeItem || !currentModalVideoId) return;
    if (data?.videoId === currentModalVideoId) return;
    let cancelled = false;

    const cached = detailCacheRef.current.get(currentModalVideoId);
    if (cached) {
      Promise.resolve().then(() => {
        if (!cancelled) setModalDetail(cached);
      });
      return () => {
        cancelled = true;
      };
    }

    fetchArchiveDetail(currentModalVideoId)
      .then((loaded) => {
        if (!cancelled && loaded) {
          setModalDetail(loaded);
        }
      })
      .catch(() => {
        // ignore background prefetch failures
      });

    return () => {
      cancelled = true;
    };
  }, [activeItem, currentModalVideoId, data?.videoId, fetchArchiveDetail]);

  const activeModalDetail =
    data?.videoId === currentModalVideoId
      ? data
      : modalDetail?.videoId === currentModalVideoId
      ? modalDetail
      : null;

  // 直前の表示状態（開いていたグラフ・モーダル・カテゴリ・フォルダ・検索語など）をタブ内セッションへ保存
  useEffect(() => {
    if (!hasRestoredViewStateRef.current) return;
    const openVideoId = data?.videoId || pendingOpenVideoIdRef.current || '';
    const openVideoTitle = data?.title || activeArchiveTitle || '';
    const activeModal =
      activeItem && currentModalVideoId
        ? {
            videoId: currentModalVideoId,
            videoTitle: currentModalVideoTitle,
            item: activeItem,
          }
        : null;

    savePersistedExplorerViewState({
      activeSection,
      selectedCategory,
      selectedBookmarkFolder: bookmarks.selectedBookmarkFolder,
      isCategoryMenuOpen,
      timestampQuery,
      sortOrder,
      showTsLine,
      showChatLine,
      openVideoId,
      openVideoTitle,
      activeModal,
      settingsSnapshot: createSettingsSnapshot(siteSettings),
    });
  }, [
    activeSection,
    selectedCategory,
    bookmarks.selectedBookmarkFolder,
    isCategoryMenuOpen,
    timestampQuery,
    sortOrder,
    showTsLine,
    showChatLine,
    data?.videoId,
    data?.title,
    activeArchiveTitle,
    activeItem,
    currentModalVideoId,
    currentModalVideoTitle,
    siteSettings,
  ]);

  // スクロール位置をスロットリング保存し、リロード後も同じ位置を維持する
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let timerId: number | null = null;

    const persistNow = () => {
      if (!hasRestoredViewStateRef.current || pendingScrollYRef.current !== null) return;
      savePersistedScrollY(window.scrollY);
    };

    const handleScroll = () => {
      if (timerId !== null) return;
      timerId = window.setTimeout(() => {
        timerId = null;
        persistNow();
      }, 150);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('pagehide', persistNow);
    window.addEventListener('beforeunload', persistNow);

    return () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      persistNow();
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pagehide', persistNow);
      window.removeEventListener('beforeunload', persistNow);
    };
  }, []);

  const handleOpenArchiveFromIchiniko = useCallback(
    (videoId: string, title?: string) => {
      setActiveSection('archives');
      setSelectedCategory((prev) => (prev === 'bookmarks' ? 'all' : prev));
      handleSelectArchive(videoId, title);
    },
    [handleSelectArchive]
  );

  const handleSelectArchivesNav = useCallback(() => {
    setActiveSection('archives');
    setSelectedCategory((prev) => (prev === 'bookmarks' ? 'all' : prev));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const cleanupWarmup = initEasterSfxWarmup();
    const tapRef = headerLogoTapRef;
    return () => {
      cleanupWarmup();
      if (tapRef.current.confirmTimerId !== null) {
        window.clearTimeout(tapRef.current.confirmTimerId);
      }
      headerLogoAnimRef.current?.cancel();
      headerLogoFlashAnimRef.current?.cancel();
      headerLogoHoverAnimRef.current?.cancel();
      stopEasterStepNote();
    };
  }, []);

  const startHeaderLogoHoverLoop = useCallback((initialDelayMs = 0) => {
    const el = headerLogoVisualRef.current;
    if (!el || typeof el.animate !== 'function') return;
    if (!isHeaderLogoHoveredRef.current || headerLogoTapRef.current.locked) return;

    headerLogoHoverAnimRef.current?.cancel();
    // 約1.1秒周期のうち前半でそっと1回揺れ、後半は静かに休む（約1秒に1回の静かな揺れ）
    headerLogoHoverAnimRef.current = el.animate(
      [
        { transform: 'translateX(0) rotate(0deg)', offset: 0 },
        { transform: 'translateX(-0.5px) rotate(-0.3deg)', offset: 0.16 },
        { transform: 'translateX(0.4px) rotate(0.24deg)', offset: 0.34 },
        { transform: 'translateX(0) rotate(0deg)', offset: 0.48 },
        { transform: 'translateX(0) rotate(0deg)', offset: 1 },
      ],
      {
        duration: 1100,
        delay: initialDelayMs,
        iterations: Infinity,
        easing: 'ease-in-out',
      }
    );
  }, []);

  const triggerHeaderLogoHoverRustle = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      prefetchEasterStepRaw();
      if (e.pointerType === 'touch') return;
      isHeaderLogoHoveredRef.current = true;
      if (headerLogoTapRef.current.locked) return;
      if (headerLogoAnimRef.current?.playState === 'running') return;
      startHeaderLogoHoverLoop(0);
    },
    [startHeaderLogoHoverLoop]
  );

  const handleHeaderLogoPointerLeave = useCallback(() => {
    isHeaderLogoHoveredRef.current = false;
    headerLogoHoverAnimRef.current?.cancel();
    headerLogoHoverAnimRef.current = null;
  }, []);

  const triggerHeaderLogoBounce = useCallback(
    (tapCount: number, isJackpot: boolean) => {
      const el = headerLogoVisualRef.current;
      if (!el || typeof el.animate !== 'function') return;

      headerLogoHoverAnimRef.current?.cancel();
      headerLogoHoverAnimRef.current = null;
      headerLogoAnimRef.current?.cancel();

      const dir = tapCount % 2 === 1 ? -1 : 1;
      if (isJackpot) {
        headerLogoAnimRef.current = el.animate(
          [
            {
              transform: 'translateX(0) rotate(0deg) scale(1)',
              filter: 'brightness(1) saturate(1)',
            },
            {
              transform: 'translateX(-6px) rotate(-3.2deg) scale(0.95, 1.05)',
              filter:
                'brightness(1.35) saturate(1.5) drop-shadow(0 0 8px rgba(255, 255, 255, 0.95)) drop-shadow(0 0 18px rgba(255, 198, 36, 1)) drop-shadow(0 0 28px rgba(255, 124, 96, 0.9))',
              offset: 0.16,
            },
            {
              transform: 'translateX(6.5px) rotate(3.4deg) scale(1.12, 1.12)',
              filter:
                'brightness(1.55) saturate(1.8) drop-shadow(0 0 12px rgba(255, 255, 255, 1)) drop-shadow(0 0 26px rgba(255, 204, 30, 1)) drop-shadow(0 0 42px rgba(255, 124, 96, 0.95))',
              offset: 0.38,
            },
            {
              transform: 'translateX(-4px) rotate(-2deg) scale(1.06)',
              filter:
                'brightness(1.3) saturate(1.4) drop-shadow(0 0 10px rgba(255, 224, 90, 0.95)) drop-shadow(0 0 24px rgba(255, 124, 96, 0.75))',
              offset: 0.64,
            },
            {
              transform: 'translateX(2px) rotate(1deg) scale(1.02)',
              filter:
                'brightness(1.1) drop-shadow(0 0 10px rgba(242, 212, 126, 0.6))',
              offset: 0.84,
            },
            {
              transform: 'translateX(0) rotate(0deg) scale(1)',
              filter: 'brightness(1) saturate(1)',
            },
          ],
          {
            duration: 320,
            easing: 'ease-in-out',
          }
        );

        const flashEl = headerLogoFlashRef.current;
        if (flashEl && typeof flashEl.animate === 'function') {
          headerLogoFlashAnimRef.current?.cancel();
          headerLogoFlashAnimRef.current = flashEl.animate(
            [
              { opacity: 0, transform: 'scale(0.6)' },
              { opacity: 1, transform: 'scale(1.18)', offset: 0.28 },
              { opacity: 0.75, transform: 'scale(1.35)', offset: 0.6 },
              { opacity: 0, transform: 'scale(1.55)' },
            ],
            {
              duration: 340,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }
          );
        }
        return;
      }

      // クリック数が増えるにつれて揺れ幅・勢い・後半の黄色オーラが段階的に強くなる
      const progress = Math.min(1, Math.max(0, (tapCount - 1) / 23));
      const curve = Math.pow(progress, 1.25);
      const ampX = 0.9 + curve * 3.7;
      const ampRot = 0.45 + curve * 2.05;
      const ampScale = 0.006 + curve * 0.032;
      const duration = Math.round(320 - curve * 80);

      const glowStrength = tapCount >= 15 ? Math.min(1, (tapCount - 14) / 10) : 0;
      const peakGlow =
        glowStrength > 0
          ? `drop-shadow(0 0 ${(4 + glowStrength * 7).toFixed(1)}px rgba(242, 212, 126, ${(0.28 + glowStrength * 0.52).toFixed(2)}))`
          : 'none';
      const midGlow =
        glowStrength > 0
          ? `drop-shadow(0 0 ${(2 + glowStrength * 4).toFixed(1)}px rgba(242, 212, 126, ${(0.16 + glowStrength * 0.3).toFixed(2)}))`
          : 'none';

      const keyframes: Keyframe[] = [
        { transform: 'translateX(0) rotate(0deg) scale(1)', filter: 'none' },
        {
          transform: `translateX(${(dir * ampX).toFixed(2)}px) rotate(${(dir * ampRot).toFixed(2)}deg) scale(${(1 - ampScale).toFixed(3)}, ${(1 + ampScale).toFixed(3)})`,
          filter: peakGlow,
          offset: 0.15,
        },
        {
          transform: `translateX(${(dir * -ampX * 0.92).toFixed(2)}px) rotate(${(dir * -ampRot * 0.92).toFixed(2)}deg) scale(${(1 + ampScale).toFixed(3)}, ${(1 - ampScale).toFixed(3)})`,
          filter: peakGlow,
          offset: 0.34,
        },
        {
          transform: `translateX(${(dir * ampX * 0.68).toFixed(2)}px) rotate(${(dir * ampRot * 0.68).toFixed(2)}deg) scale(${(1 - ampScale * 0.5).toFixed(3)}, ${(1 + ampScale * 0.5).toFixed(3)})`,
          filter: midGlow,
          offset: 0.54,
        },
        {
          transform: `translateX(${(dir * -ampX * 0.44).toFixed(2)}px) rotate(${(dir * -ampRot * 0.44).toFixed(2)}deg) scale(1)`,
          filter: midGlow,
          offset: 0.72,
        },
        {
          transform: `translateX(${(dir * ampX * 0.2).toFixed(2)}px) rotate(${(dir * ampRot * 0.2).toFixed(2)}deg) scale(1)`,
          filter: 'none',
          offset: 0.87,
        },
        { transform: 'translateX(0) rotate(0deg) scale(1)', filter: 'none' },
      ];

      const anim = el.animate(keyframes, {
        duration,
        easing: 'ease-in-out',
      });
      anim.onfinish = () => {
        if (headerLogoAnimRef.current === anim && isHeaderLogoHoveredRef.current) {
          startHeaderLogoHoverLoop(750);
        }
      };
      headerLogoAnimRef.current = anim;
    },
    [startHeaderLogoHoverLoop]
  );

  const handleHeaderLogoClick = useCallback(() => {
    const now = Date.now();
    const prev = headerLogoTapRef.current;

    // 25回目到達後はモーダル表示完了までクリックを完全無効化（連打事故防止）
    if (prev.locked) {
      return;
    }

    if (prev.confirmTimerId !== null) {
      window.clearTimeout(prev.confirmTimerId);
    }
    const nextCount = now - prev.lastAt <= 3000 ? prev.count + 1 : 1;

    // 1回目クリック時に全効果音を Web Audio PCM バッファへ事前デコードして 0ms 遅延再生
    if (nextCount === 1) {
      preloadAllEasterSfx();
    }

    let confirmTimerId: number | null = null;
    let locked = false;
    if (nextCount >= 25) {
      // 25回目を踏んだ瞬間に成功ファンファーレ＋クリック完全ロック→0.3秒後にボイス＆イラスト表示
      // ロックはイラストモーダルの「閉じる」ボタンを押すまで維持する
      locked = true;
      setIsHeaderLogoLocked(true);
      isHeaderLogoHoveredRef.current = false;
      headerLogoHoverAnimRef.current?.cancel();
      headerLogoHoverAnimRef.current = null;
      triggerHeaderLogoBounce(nextCount, true);
      playEasterSuccessSfx();
      confirmTimerId = window.setTimeout(() => {
        headerLogoTapRef.current = {
          count: 0,
          lastAt: 0,
          locked: true,
          confirmTimerId: null,
        };
        playEasterThanksVoice();
        setIsThanksEggOpen(true);
      }, 300);
    } else {
      // 1〜24回目：前の音を即カットして半音ずつ（2^(n/12)）上げて単音再生
      triggerHeaderLogoBounce(nextCount, false);
      playEasterStepNote(nextCount - 1);
    }
    headerLogoTapRef.current = {
      count: nextCount,
      lastAt: now,
      locked,
      confirmTimerId,
    };
    handleSelectArchivesNav();
  }, [handleSelectArchivesNav, triggerHeaderLogoBounce]);

  const handleSelectDigestNav = useCallback(() => {
    setActiveSection('digest');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectRankingNav = useCallback(() => {
    setActiveSection('ranking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectIchinikoNav = useCallback(() => {
    setActiveSection('ichiniko');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectBookmarksNav = useCallback(() => {
    archiveRequestSeqRef.current += 1;
    setActiveSection('archives');
    setSelectedCategory('bookmarks');
    setData(null);
    setAnalyzing(false);
    setError('');
    setActiveArchiveTitle('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const fallbackPublishedAtForData = useMemo(() => {
    if (!data?.videoId) return null;
    return archives.find((a) => a.videoId === data.videoId)?.publishedAt ?? null;
  }, [archives, data]);

  const selectedCategoryParts = useMemo(() => {
    if (selectedCategory === 'all' || selectedCategory === 'bookmarks') {
      return null;
    }
    return splitLeadingEmoji(selectedCategory);
  }, [selectedCategory]);

  return (
    <main className="nico-page-bg relative min-h-screen bg-nico-base text-nico-navy font-sans pb-24 lg:pb-16">
      <SiteBackgroundDecor />
      <header className="nico-header bg-nico-base/95 backdrop-blur-xs border-b-2 border-nico-sub sticky top-0 z-30 shadow-xs">
        <div className="max-w-[1800px] mx-auto px-2 sm:px-3 py-1.5 sm:py-2 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="メニューを開く"
              aria-expanded={isMobileMenuOpen}
              className="lg:hidden w-8 h-8 rounded-lg border border-nico-navy/15 bg-nico-main/60 hover:bg-nico-main text-nico-navy flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <span className="text-sm leading-none font-bold" aria-hidden="true">
                ☰
              </span>
            </button>

            <button
              type="button"
              disabled={isHeaderLogoLocked}
              onPointerEnter={triggerHeaderLogoHoverRustle}
              onPointerLeave={handleHeaderLogoPointerLeave}
              onPointerDown={warmUpEasterSfxOnGesture}
              onClick={handleHeaderLogoClick}
              className={`relative flex items-center gap-2 sm:gap-2.5 min-w-0 text-left select-none group rounded-xl px-1 -mx-1 ${
                isHeaderLogoLocked
                  ? 'pointer-events-none cursor-default'
                  : 'cursor-pointer'
              }`}
            >
              <span
                ref={headerLogoFlashRef}
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-4 -inset-y-2 rounded-full opacity-0 bg-[radial-gradient(ellipse_at_center,rgba(255,250,210,0.95)_0%,rgba(255,204,48,0.82)_38%,rgba(255,124,96,0.45)_68%,rgba(255,124,96,0)_100%)] blur-md"
              />
              <h1 className="sr-only">
                ニコすこ！｜電撃ニコ 見どころアーカイブ解析所
              </h1>

              <span
                ref={headerLogoVisualRef}
                className={`relative z-10 inline-flex items-center gap-2 sm:gap-2.5 min-w-0 origin-center transition-transform duration-75 ${
                  isHeaderLogoLocked
                    ? ''
                    : 'group-active:scale-[0.985] group-active:translate-y-[0.5px]'
                }`}
              >
                {/* 通常系スタイル：自作横長タイトルロゴ（ライト／ダーク専用版） */}
                <span className="nico-header-title-graphic inline-flex items-center gap-2 sm:gap-3 min-w-0">
                  <BrandTitleLogo className="h-11 sm:h-14 lg:h-16 w-auto max-w-[215px] sm:max-w-none group-hover:scale-[1.02] transition-transform" />
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-nico-sub/90 text-nico-navy border border-nico-navy/20 leading-none shrink-0"
                    title="ベータ公開中"
                  >
                    β
                  </span>
                  <span className="hidden md:inline text-xs lg:text-sm font-bold text-nico-navy/65 border-l border-nico-navy/20 pl-3 whitespace-nowrap">
                    電撃ニコ 見どころアーカイブ解析所
                  </span>
                </span>

                {/* コンテンポラリ（ミニマル）時：モノクロマーク＋ゴシック表記 */}
                <span className="nico-header-title-minimal hidden items-center gap-2 sm:gap-2.5 min-w-0">
                  <BrandLogoMark
                    variant="compact"
                    className="w-8 h-8 sm:w-9 sm:h-9 group-hover:scale-105 transition-transform"
                  />
                  <span className="font-heading font-normal text-lg sm:text-xl lg:text-2xl tracking-wide text-nico-navy whitespace-nowrap">
                    <span className="sm:hidden">ニコすこ！</span>
                    <span className="hidden sm:inline">
                      ニコすこ！｜電撃ニコ 見どころアーカイブ解析所
                    </span>
                  </span>
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-nico-sub/90 text-nico-navy border border-nico-navy/20 leading-none shrink-0"
                    title="ベータ公開中"
                  >
                    β
                  </span>
                </span>
              </span>
            </button>
          </div>
        </div>
      </header>

      <div className="relative z-10 max-w-[1800px] mx-auto px-2 sm:px-3 pt-3 sm:pt-4 lg:grid lg:grid-cols-[max-content_minmax(0,1fr)] lg:items-start lg:gap-3 xl:gap-4">
        <SideNavigation
          activeSection={activeSection}
          unreadAnnouncementCount={unreadAnnouncementCount}
          isBookmarksSelected={selectedCategory === 'bookmarks'}
          bookmarkCount={bookmarks.myBookmarks.length}
          isLocal={isLocal}
          isSynced={Boolean(bookmarks.currentUser)}
          lastUpdatedTime={lastUpdatedTime}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
          onSelectArchives={handleSelectArchivesNav}
          onSelectDigest={handleSelectDigestNav}
          onSelectRanking={handleSelectRankingNav}
          onSelectIchiniko={handleSelectIchinikoNav}
          onSelectBookmarks={handleSelectBookmarksNav}
          onOpenSyncModal={() => setIsAuthModalOpen(true)}
          onOpenContact={() => setIsContactModalOpen(true)}
          onOpenCredit={() => setIsCreditModalOpen(true)}
        />

        <div className="min-w-0 space-y-6 sm:space-y-7">
          {activeSection === 'digest' ? (
            <DigestView
              archives={archives}
              loadingCourseId={loadingDigestCourseId}
              loadingVideoId={loadingDigestVideoId}
              onPlayStarterCourse={handlePlayStarterCourse}
              onPlayArchiveDigest={handlePlayDigestForArchive}
              onSelectArchive={handleOpenArchiveFromIchiniko}
            />
          ) : activeSection === 'ranking' ? (
            <PopularRankingView
              archives={archives}
              searchEntries={searchEntries}
              isLoadingSearchIndex={isLoadingSearchIndex}
              onEnsureSearchIndex={ensureSearchIndexLoaded}
              bookmarkedClipIds={bookmarks.bookmarkedClipIds}
              onToggleBookmark={(payload) =>
                bookmarks.toggleBookmarkForTarget(payload.videoId, payload.videoTitle, {
                  time: payload.time,
                  seconds: payload.seconds,
                  label: payload.label,
                })
              }
              onSelectArchive={handleOpenArchiveFromIchiniko}
              onPlayClip={handlePlayIchinikoClip}
            />
          ) : activeSection === 'ichiniko' ? (
            <IchinikoView
              onPlayTimestamp={handlePlayIchinikoClip}
              onOpenArchive={handleOpenArchiveFromIchiniko}
              bookmarkedClipIds={bookmarks.bookmarkedClipIds}
              onToggleBookmark={(payload) =>
                bookmarks.toggleBookmarkForTarget(payload.videoId, payload.videoTitle, {
                  time: payload.time,
                  seconds: payload.seconds,
                  label: payload.label,
                })
              }
              autoPlayToday={autoPlayIchinikoToday}
              onAutoPlayHandled={() => setAutoPlayIchinikoToday(false)}
            />
          ) : (
            <>
              <HighlightGraph
                data={data}
                analyzing={analyzing}
                error={error}
                activeArchiveTitle={activeArchiveTitle}
                fallbackPublishedAt={fallbackPublishedAtForData}
                showTsLine={showTsLine}
                showChatLine={showChatLine}
                onToggleTsLine={() => setShowTsLine((prev) => !prev)}
                onToggleChatLine={() => setShowChatLine((prev) => !prev)}
                onClose={() => {
                  pendingOpenVideoIdRef.current = '';
                  setData(null);
                  setActiveArchiveTitle('');
                }}
                onPlayTimestamp={(item) => {
                  handleExitDigestMode();
                  handleOpenModalFromGraph(item);
                }}
                onPlayDigest={handlePlayDigestForDetail}
                bookmarkedIdSet={bookmarks.bookmarkedIdSet}
                onToggleBookmark={(item) => {
                  if (!data?.videoId) return;
                  bookmarks.toggleBookmarkForTarget(
                    data.videoId,
                    data.title || activeArchiveTitle,
                    {
                      time: item.time,
                      seconds: item.seconds,
                      label: item.label,
                    }
                  );
                }}
                liveCommentNotice={
                  data?.videoId && liveCommentNotice?.videoId === data.videoId
                    ? liveCommentNotice
                    : null
                }
              />

              <section className="space-y-4">
                <div className="nico-panel bg-nico-base border border-nico-navy/15 border-l-4 border-l-nico-sub rounded-xl p-3.5 sm:p-4 shadow-xs space-y-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {selectedCategory === 'bookmarks' ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src="/lottie/nicosuko_bookmark_on_picture.png"
                        alt=""
                        aria-hidden="true"
                        className="nico-emoji w-10 h-10 sm:w-12 sm:h-12 object-contain shrink-0 select-none pointer-events-none rounded-xl dark:bg-[#F8F2E4]/90 dark:p-[3px] dark:ring-1 dark:ring-nico-sub/30"
                      />
                    ) : (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src="/logo/analytics-mark.png"
                        alt=""
                        aria-hidden="true"
                        className="nico-emoji w-10 h-10 sm:w-12 sm:h-12 object-contain shrink-0 select-none pointer-events-none rounded-xl dark:bg-[#F8F2E4]/90 dark:p-[3px] dark:ring-1 dark:ring-nico-sub/30"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-heading font-normal text-xl sm:text-2xl text-nico-navy leading-tight">
                          <span className="nico-heading-accent">
                            {selectedCategory === 'bookmarks'
                              ? 'ニコすこ！スタンプ'
                              : 'アーカイブ解析所'}
                          </span>
                        </h2>
                        <span className="font-mono tabular-nums text-[11px] font-extrabold bg-nico-sub/70 text-nico-navy border border-nico-navy/15 px-2.5 py-0.5 rounded-full shrink-0">
                          {selectedCategory === 'bookmarks'
                            ? `${bookmarks.myBookmarks.length}件保存中`
                            : `${filteredArchives.length}配信`}
                        </span>
                      </div>
                      <p className="text-xs text-nico-navy/75 mt-1 leading-snug">
                        {selectedCategory === 'bookmarks'
                          ? 'お気に入りの名場面をフォルダ分け＆メモして、いつでもすぐ見返せます！'
                          : '配信を選ぶと、盛り上がりグラフと名場面がひと目で見つかります！'}
                      </p>
                    </div>
                  </div>

                  {selectedCategory !== 'bookmarks' && (
                    <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-nico-navy/10">
                      <div className="order-1 flex-1 sm:flex-none inline-flex items-center gap-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => setIsCategoryMenuOpen(true)}
                          className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-extrabold border transition-all active:translate-y-[1px] active:shadow-none cursor-pointer shadow-[0_2px_0_rgba(53,44,78,0.18)] ${
                            selectedCategoryParts
                              ? 'nico-btn-sub bg-nico-sub text-nico-navy border-nico-navy/25 ring-1 ring-nico-navy/15'
                              : 'nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy border-nico-navy/25'
                          }`}
                        >
                          {selectedCategoryParts?.emoji ? (
                            <span className="nico-emoji" aria-hidden="true">
                              {selectedCategoryParts.emoji}
                            </span>
                          ) : (
                            <svg
                              className="w-3.5 h-3.5 shrink-0"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.3"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                            </svg>
                          )}
                          <span className="max-w-[160px] truncate">
                            {selectedCategoryParts
                              ? selectedCategoryParts.label
                              : 'ジャンルで探す'}
                          </span>
                          <span className="text-[10px] opacity-75" aria-hidden="true">
                            ▾
                          </span>
                        </button>
                        {selectedCategoryParts && (
                          <button
                            type="button"
                            onClick={() => handleSelectCategory('all')}
                            aria-label="カテゴリ絞り込みを解除"
                            title="すべて表示に戻す"
                            className="w-7 h-7 sm:w-6 sm:h-6 rounded-full bg-nico-main hover:bg-nico-coral/25 border border-nico-navy/15 text-nico-navy text-[11px] font-bold flex items-center justify-center cursor-pointer transition-colors shrink-0"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      <div className="order-3 sm:order-2 basis-full sm:basis-auto sm:flex-1 sm:min-w-[180px] relative">
                        <span className="nico-emoji absolute left-3 top-1/2 -translate-y-1/2 text-nico-navy/50 text-xs pointer-events-none" aria-hidden="true">
                          🔍
                        </span>
                        <input
                          id="archive-search-input"
                          name="timestampQuery"
                          aria-label="見どころ・配信を検索"
                          type="text"
                          value={timestampQuery}
                          onFocus={ensureSearchIndexLoaded}
                          onChange={(e) => {
                            ensureSearchIndexLoaded();
                            setTimestampQuery(e.target.value);
                          }}
                          placeholder="見どころ・配信を検索"
                          className="nico-search-input border border-nico-navy/25 bg-nico-base text-nico-navy pl-8 pr-8 py-2 sm:py-1.5 rounded-xl text-xs sm:text-sm w-full focus:outline-none focus:ring-2 focus:ring-nico-sub"
                        />
                        {timestampQuery && (
                          <button
                            type="button"
                            onClick={() => setTimestampQuery('')}
                            className="nico-icon-btn absolute right-2.5 top-1/2 -translate-y-1/2 text-nico-navy/50 hover:text-nico-navy text-xs cursor-pointer"
                            aria-label="検索をクリア"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      <select
                        id="archive-sort-select"
                        name="sortOrder"
                        aria-label="アーカイブの並び替え"
                        value={sortOrder}
                        onChange={(e) => {
                          setSortOrder(e.target.value as 'newest' | 'oldest' | 'timestamps');
                          setVisibleArchiveCount(INITIAL_ARCHIVE_PAGE_SIZE);
                        }}
                        className="order-2 sm:order-3 flex-1 sm:flex-none border border-nico-navy/25 bg-nico-base px-2.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold text-nico-navy shrink-0 focus:outline-none focus:ring-2 focus:ring-nico-sub"
                      >
                        <option value="newest">新しい順</option>
                        <option value="oldest">古い順</option>
                        <option value="timestamps">見どころが多い順</option>
                      </select>

                      {/* 気分ワンタップ6タグ（1行横スクロール・押しやすさ重視） */}
                      <div className="order-4 basis-full flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-1">
                        <span className="text-[11px] font-extrabold text-nico-navy/60 shrink-0 whitespace-nowrap">
                          気分:
                        </span>
                        {MOOD_PRESETS.map((preset) => {
                          const isSelected = activeMoodId === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              aria-pressed={isSelected}
                              title={preset.description}
                              onClick={() => {
                                if (isSelected) {
                                  setActiveMoodId(null);
                                } else {
                                  void ensureSearchIndexLoaded();
                                  setActiveMoodId(preset.id);
                                  setVisibleArchiveCount(INITIAL_ARCHIVE_PAGE_SIZE);
                                }
                              }}
                              className={`shrink-0 whitespace-nowrap text-[11px] font-extrabold px-2.5 py-1 rounded-full cursor-pointer inline-flex items-center gap-1 transition-all ${
                                isSelected
                                  ? 'nico-btn-sub bg-nico-sub text-nico-navy ring-1 ring-nico-navy/20'
                                  : 'nico-btn-soft bg-nico-main/55 hover:bg-nico-sub/55 text-nico-navy border border-nico-navy/15'
                              }`}
                            >
                              <span className="nico-emoji" aria-hidden="true">
                                {preset.emoji}
                              </span>
                              <span>{preset.shortLabel}</span>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={handleSelectDigestNav}
                          className="lg:hidden shrink-0 whitespace-nowrap text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-nico-sub/85 hover:bg-nico-sub text-nico-navy border border-nico-navy/20 cursor-pointer inline-flex items-center gap-1 ml-auto"
                        >
                          <span className="nico-emoji" aria-hidden="true">⚡</span>
                          <span>3分ダイジェスト</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {selectedCategory !== 'bookmarks' && (
                  <CrossSearchPanel
                    rawQuery={timestampQuery}
                    deferredQuery={deferredQuery}
                    activeMoodId={activeMoodId}
                    sortOrder={sortOrder}
                    entries={searchEntries}
                    isLoadingIndex={isLoadingSearchIndex}
                    onSelectHit={(hit) => {
                      handleExitDigestMode();
                      void handleOpenCrossHit(hit);
                    }}
                    onSelectArchive={handleSelectArchive}
                    onClearQuery={() => setTimestampQuery('')}
                    onClearMood={() => setActiveMoodId(null)}
                  />
                )}

                {selectedCategory !== 'all' &&
                  selectedCategory !== 'bookmarks' &&
                  filteredArchives.length >= 2 && (
                    <SeriesHeatmapPanel
                      key={selectedCategory}
                      categoryLabel={selectedCategory}
                      archives={filteredArchives}
                      activeVideoId={data?.videoId ?? null}
                      onSelectArchive={handleSelectArchive}
                      onPlayClip={(clip) =>
                        handleOpenCrossHit({
                          videoId: clip.videoId,
                          videoTitle: clip.videoTitle,
                          item: {
                            time: clip.time,
                            seconds: clip.seconds,
                            label: clip.label,
                            source: 'シリーズ最高潮',
                            authors: [],
                            count: 1,
                          },
                        })
                      }
                    />
                  )}

                {selectedCategory === 'bookmarks' ? (
                  <BookmarkSection
                    isAuthReady={bookmarks.isAuthReady}
                    currentUser={bookmarks.currentUser}
                    myBookmarks={bookmarks.myBookmarks}
                    visibleBookmarks={bookmarks.visibleBookmarks}
                    bookmarkFolders={bookmarks.bookmarkFolders}
                    selectedBookmarkFolder={bookmarks.selectedBookmarkFolder}
                    folderDescriptions={bookmarks.folderDescriptions}
                    selectedBookmarkIds={bookmarks.selectedBookmarkIds}
                    dismissingBookmarkIds={bookmarks.dismissingBookmarkIds}
                    onOpenAuthModal={() => setIsAuthModalOpen(true)}
                    onSelectFolder={bookmarks.setSelectedBookmarkFolder}
                    onAddFolder={bookmarks.addBookmarkFolder}
                    onDeleteFolder={bookmarks.deleteBookmarkFolder}
                    onToggleSelectBookmark={bookmarks.toggleSelectBookmark}
                    onToggleSelectAll={bookmarks.toggleSelectAllBookmarks}
                    onBulkRemove={bookmarks.handleBulkRemoveBookmarks}
                    onRemoveBookmark={bookmarks.removeBookmark}
                    onUpdateBookmarkMeta={bookmarks.updateBookmarkMeta}
                    onSelectArchive={handleSelectArchive}
                    onPlayClip={handlePlayIchinikoClip}
                    onGoToArchives={handleSelectArchivesNav}
                  />
                ) : loadingArchives ? (
                  <MascotLoader label="アーカイブを読み込み中..." className="py-12" />
                ) : filteredArchives.length === 0 ? (
                  <div className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl p-8 text-center text-nico-navy/70 text-sm space-y-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/logo/question-mascot.png"
                      alt=""
                      aria-hidden="true"
                      className="nico-emoji w-20 h-20 sm:w-24 sm:h-24 mx-auto object-contain select-none pointer-events-none"
                    />
                    <p className="font-bold">該当するアーカイブが見つかりませんでした。</p>
                    <button
                      type="button"
                      onClick={() => {
                        setTimestampQuery('');
                        setActiveMoodId(null);
                        handleSelectCategory('all');
                      }}
                      className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy font-extrabold text-xs sm:text-sm px-5 py-2 rounded-xl border border-nico-navy/15 cursor-pointer"
                    >
                      すべての配信を見る
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
                      {filteredArchives.slice(0, visibleArchiveCount).map((item) => (
                        <ArchiveCard
                          key={item.videoId}
                          item={item}
                          isSelected={data?.videoId === item.videoId}
                          onSelect={handleSelectArchive}
                        />
                      ))}
                    </div>

                    {filteredArchives.length > visibleArchiveCount && (
                      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleArchiveCount((prev) => prev + ARCHIVE_PAGE_STEP)
                          }
                          className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy font-extrabold text-xs sm:text-sm px-5 py-2.5 rounded-xl cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <span>
                            もっと見る（残り{' '}
                            {filteredArchives.length - visibleArchiveCount} 件）
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setVisibleArchiveCount(filteredArchives.length)}
                          className="nico-btn-soft bg-nico-base hover:bg-nico-main/60 text-nico-navy border border-nico-navy/20 font-bold text-xs px-4 py-2.5 rounded-xl cursor-pointer"
                        >
                          すべて表示（全{filteredArchives.length}件）
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      <CategoryFilterBar
        totalArchiveCount={archives.length}
        selectedCategory={selectedCategory}
        isMenuOpen={isCategoryMenuOpen}
        groupedSections={groupedCategorySections}
        categoryCounts={categoryCounts}
        onSelectCategory={handleSelectCategory}
        onClose={() => setIsCategoryMenuOpen(false)}
      />

      {isAuthModalOpen && (
        <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
      )}

      {isContactModalOpen && (
        <ContactModal
          isOpen={isContactModalOpen}
          onClose={() => setIsContactModalOpen(false)}
        />
      )}

      {isCreditModalOpen && (
        <CreditModal
          isOpen={isCreditModalOpen}
          onClose={() => setIsCreditModalOpen(false)}
        />
      )}

      {isThanksEggOpen && (
        <ThanksEasterEggModal
          isOpen={isThanksEggOpen}
          onClose={() => {
            setIsThanksEggOpen(false);
            headerLogoTapRef.current = {
              count: 0,
              lastAt: 0,
              locked: false,
              confirmTimerId: null,
            };
            setIsHeaderLogoLocked(false);
          }}
        />
      )}

      {activeItem && currentModalVideoId && (
        <VideoPlayerModal
          key={`${currentModalVideoId}_${isModalFromNotification ? 'push' : 'std'}`}
          activeItem={activeItem}
          videoId={currentModalVideoId}
          videoTitle={currentModalVideoTitle}
          isBookmarked={isCurrentModalBookmarked}
          autoPlayFromNotification={isModalFromNotification}
          autoStopAtSceneEnd={siteSettings.autoStopAtSceneEnd}
          timestamps={activeModalDetail?.timestamps ?? []}
          heatmapData={activeModalDetail?.heatmapData ?? []}
          chatBuckets10s={activeModalDetail?.chatBuckets10s}
          duration={activeModalDetail?.duration ?? 0}
          digestQueue={digestQueue}
          digestIndex={digestIndex}
          digestTitle={digestTitle}
          onSelectDigestIndex={handleSelectDigestIndex}
          onExitDigestMode={handleExitDigestMode}
          onSelectItem={(nextItem) => setActiveItem(nextItem)}
          onClose={() => {
            setActiveItem(null);
            setIsModalFromNotification(false);
            handleExitDigestMode();
          }}
          onToggleBookmark={() => {
            bookmarks.toggleBookmarkForTarget(currentModalVideoId, currentModalVideoTitle, {
              time: activeItem.time,
              seconds: activeItem.seconds,
              label: activeItem.label,
            });
          }}
        />
      )}

      <MobileBottomNavigation
        activeSection={activeSection}
        unreadAnnouncementCount={unreadAnnouncementCount}
        isBookmarksSelected={selectedCategory === 'bookmarks'}
        bookmarkCount={bookmarks.myBookmarks.length}
        onSelectArchives={handleSelectArchivesNav}
        onSelectRanking={handleSelectRankingNav}
        onSelectIchiniko={handleSelectIchinikoNav}
        onSelectBookmarks={handleSelectBookmarksNav}
      />

      <ScrollToTopButton />

      <ToastSnackbar
        snackbar={snackbar}
        onDismiss={() => setSnackbar(null)}
      />
    </main>
  );
}
