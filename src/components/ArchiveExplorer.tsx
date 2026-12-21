'use client';

import { useState, useEffect, useMemo, useCallback, useDeferredValue, useRef } from 'react';
import Link from 'next/link';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  getDocs,
} from 'firebase/firestore';
import BookmarkButton from '@/components/BookmarkButton';
import AuthModal from '@/components/AuthModal';
import ContactModal from '@/components/ContactModal';
import IchinikoCard, { type IchinikoPlayPayload } from '@/components/IchinikoCard';
import { auth, db } from '@/lib/firebase';

export type ArchiveItem = {
  videoId: string;
  title: string;
  publishedAt: string | null;
  updatedAt: string;
  collectedAt?: string;
  timestampCount: number;
};

type TimestampItem = {
  time: string;
  seconds: number;
  label: string;
  source: string;
  authors: string[];
  count: number;
};

type HeatmapItem = {
  minute: number;
  timeLabel: string;
  count: number;
  targetSeconds?: number;
  targetLabel?: string;
};

type AllTsBar = {
  index: number;
  seconds: number;
  xCenterPercent: number;
  hitStartPercent: number;
  hitEndPercent: number;
  overlapCount: number;
  tsNormalized: number;
  maxChatNearPerSec: number;
  chatNormalizedNear: number;
  isHighlight: boolean;
  targetSeconds: number;
  targetLabel: string;
  displayTime: string;
};

type WavePoint = {
  index: number;
  midSec: number;
  timeLabel: string;
  displayTime: string;
  targetSeconds: number;
  targetLabel: string;
  tsCount: number;
  rawTsOverlapCount: number;
  rawChatIntensity: number;
  rawChatPerSec: number;
  smoothChat: number;
  xPercent: number;
  tsNormalized: number;
  chatNormalized: number;
  isHighlight: boolean;
};

type HoverPreview = {
  displayTime: string;
  targetLabel: string;
  targetSeconds: number;
  overlapCount: number;
  maxChatNearPerSec: number;
  isHighlight: boolean;
  barIndex: number;
};

type ArchiveDetailCache = {
  videoId: string;
  title: string;
  publishedAt?: string | null;
  duration: number;
  timestamps: TimestampItem[];
  heatmapData: HeatmapItem[];
  maxCount: number;
};

type CrossTimestampHit = {
  videoId: string;
  videoTitle: string;
  publishedAt?: string | null;
  item: TimestampItem;
};

type MyBookmark = {
  id: string;
  videoId: string;
  videoTitle: string;
  time: string;
  seconds: number;
  label: string;
  createdAt: string;
  createdAtMs?: number;
  folder?: string;
  memo?: string;
};

type SiteSettings = {
  defaultSortOrder: 'newest' | 'oldest' | 'timestamps';
  defaultShowTsLine: boolean;
  defaultShowChatLine: boolean;
  showIchinikoCard: boolean;
};

const DEFAULT_SITE_SETTINGS: SiteSettings = {
  defaultSortOrder: 'newest',
  defaultShowTsLine: true,
  defaultShowChatLine: true,
  showIchinikoCard: true,
};

const SITE_SETTINGS_STORAGE_KEY = 'nicosuko_site_settings_v1';

const MANUAL_CATEGORY: { [videoId: string]: string } = {
  'Y6zCtzveayA': '☕ 雑談',
  '3P5GTXoTH_Q': '☕ 雑談',
};

const SEARCH_VARIANTS: Array<[string, string]> = [
  ['囁き', 'ささやき'],
  ['囁く', 'ささやく'],
  ['記念', 'きねん'],
  ['歌枠', 'うたわく'],
  ['歌う', 'うたう'],
  ['泣き', 'なき'],
  ['泣く', 'なく'],
  ['笑い', 'わらい'],
  ['笑う', 'わらう'],
  ['怒り', 'いかり'],
  ['怒る', 'おこる'],
  ['悲鳴', 'ひめい'],
  ['絶叫', 'ぜっきょう'],
  ['神回', 'かみかい'],
  ['初見', 'しょけん'],
  ['雑談', 'ざつだん'],
  ['耐久', 'たいきゅう'],
  ['コラボ', 'こらぼ'],
  ['配信', 'はいしん'],
  ['奇跡', 'きせき'],
  ['発狂', 'はっきょう'],
];

const toHiraganaNormalized = (text: string): string => {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0x60)
    );
};

const normalizeSearchText = (text: string): string => {
  let normalized = toHiraganaNormalized(text);
  for (const [kanji, kana] of SEARCH_VARIANTS) {
    const hiraKanji = toHiraganaNormalized(kanji);
    const hiraKana = toHiraganaNormalized(kana);
    if (normalized.includes(hiraKanji)) {
      normalized = normalized.split(hiraKanji).join(hiraKana);
    }
  }
  return normalized;
};

const escapeRegExp = (str: string): string => {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

const matchesTimestampLabel = (hiraLabel: string, normLabel: string, rawQuery: string): boolean => {
  const q = rawQuery.trim();
  if (!q) return false;

  const isShortHiraganaOnly = /^[ぁ-んー]{1,2}$/.test(q);
  if (isShortHiraganaOnly) {
    const hiraQuery = toHiraganaNormalized(q);
    const boundaryPattern = new RegExp(
      `(?:^|[\\s\\u3000・、。！？!?,./()（）\\[\\]【】「」『』〜~\\-_:：])${escapeRegExp(hiraQuery)}`
    );
    return boundaryPattern.test(hiraLabel);
  }

  const normQuery = normalizeSearchText(q);
  return normLabel.includes(normQuery);
};

const renderHighlightedLabel = (label: string, rawQuery: string) => {
  const q = rawQuery.trim();
  if (!q) return label;

  const terms = new Set<string>([q, q.normalize('NFKC')]);
  const normQ = normalizeSearchText(q);

  for (const [kanji, kana] of SEARCH_VARIANTS) {
    const hiraKanji = toHiraganaNormalized(kanji);
    const hiraKana = toHiraganaNormalized(kana);
    if (normQ.includes(hiraKana)) {
      terms.add(kanji);
      terms.add(kana);
    }
    if (normQ.includes(hiraKanji)) {
      terms.add(kanji);
      terms.add(kana);
    }
  }

  const katakanaVersion = q.replace(/[\u3041-\u3096]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) + 0x60)
  );
  const hiraganaVersion = q.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
  terms.add(katakanaVersion);
  terms.add(hiraganaVersion);

  const sortedTerms = Array.from(terms)
    .filter((t) => t.length > 0)
    .sort((a, b) => b.length - a.length);

  if (sortedTerms.length === 0) return label;

  const regex = new RegExp(`(${sortedTerms.map(escapeRegExp).join('|')})`, 'gi');
  const parts = label.split(regex);

  return parts.map((part, i) => {
    const isMatch = sortedTerms.some(
      (t) => part.toLowerCase() === t.toLowerCase()
    );
    if (isMatch) {
      return (
        <mark
          key={i}
          className="bg-yellow-200 text-gray-900 font-extrabold px-1 rounded"
        >
          {part}
        </mark>
      );
    }
    return <span key={i}>{part}</span>;
  });
};

const matchCategoryFromKeywords = (
  text: string,
  categoryKeywords: Record<string, string[]>,
  allowedCategories?: Set<string>
): string | null => {
  const normalizedText = text.normalize('NFKC');
  if (!normalizedText) return null;

  const candidates: Array<{ category: string; keyword: string }> = [];
  for (const [category, keywords] of Object.entries(categoryKeywords)) {
    if (allowedCategories && !allowedCategories.has(category)) continue;
    if (!Array.isArray(keywords)) continue;
    for (const rawKw of keywords) {
      const kw = rawKw.normalize('NFKC').trim();
      if (kw.length > 0) {
        candidates.push({ category, keyword: kw });
      }
    }
  }

  candidates.sort((a, b) => b.keyword.length - a.keyword.length);

  for (const { category, keyword } of candidates) {
    if (normalizedText.includes(keyword)) {
      return category;
    }
  }

  return null;
};

const matchCategoryFromText = (text: string): string | null => {
  const normalizedText = text.normalize('NFKC');

  if (
    normalizedText.includes('ポケモン赤緑') ||
    normalizedText.includes('赤緑') ||
    normalizedText.includes('ポケットモンスター 赤') ||
    normalizedText.includes('ポケットモンスター 緑') ||
    normalizedText.includes('ポケットモンスターファイアレッド') ||
    normalizedText.includes('ファイアレッド') ||
    normalizedText.includes('リーフグリーン') ||
    normalizedText.includes('ポケモン赤') ||
    normalizedText.includes('ポケモン緑')
  ) {
    return '🔴 ポケモン赤緑';
  }
  if (
    normalizedText.includes('ポケモンBW') ||
    normalizedText.includes('BW') ||
    normalizedText.includes('ポケモンホワイト') ||
    normalizedText.includes('ポケモンブラック') ||
    normalizedText.includes('ポケモン') ||
    normalizedText.includes('ポケットモンスター')
  ) {
    return '⚡ ポケモンBW';
  }
  if (normalizedText.includes('フューリーワールド')) {
    return '🐈 スーパーマリオ フューリーワールド';
  }
  if (normalizedText.includes('3Dワールド')) {
    return '💫 スーパーマリオ 3Dワールド';
  }
  if (normalizedText.includes('マリオ64') || normalizedText.includes('スーパーマリオ64')) {
    return '🍄 スーパーマリオ64';
  }
  if (normalizedText.includes('サンシャイン')) {
    return '☀️ スーパーマリオサンシャイン';
  }
  if (normalizedText.includes('ギャラクシー2') || normalizedText.includes('ギャラクシー２')) {
    return '✨ スーパーマリオギャラクシー２';
  }
  if (normalizedText.includes('ギャラクシー')) {
    return '🌟 マリオギャラクシー';
  }
  if (normalizedText.includes('ペーパーマリオ')) {
    return '📜 ペーパーマリオRPG';
  }
  if (normalizedText.includes('マリオRPG')) {
    return '⭐ スーパーマリオRPG';
  }
  if (normalizedText.includes('リズム天国') || normalizedText.includes('ミラクルスターズ')) {
    return '🥁 リズム天国 ミラクルスターズ';
  }
  if (
    normalizedText.includes('ティアキン') ||
    normalizedText.includes('TotK') ||
    normalizedText.includes('ティアーズ オブ ザ キングダム') ||
    normalizedText.includes('ティアーズオブザキングダム')
  ) {
    return '🏹 ティアーズ オブ ザ キングダム';
  }
  if (
    normalizedText.includes('ブレワイ') ||
    normalizedText.includes('BotW') ||
    normalizedText.includes('ブレス オブ ザ ワイルド') ||
    normalizedText.includes('ブレスオブザワイルド')
  ) {
    return '🗡️ ブレスオブザワイルド';
  }
  if (normalizedText.includes('時のオカリナ') || normalizedText.includes('時オカ')) {
    return '🛡️ 時のオカリナ';
  }
  if (normalizedText.includes('漢字でGO')) {
    return '✏️ 漢字でGO！';
  }
  if (normalizedText.includes('同時視聴') || normalizedText.includes('ウォッチパーティ')) {
    return '🎬 同時視聴';
  }
  if (normalizedText.includes('歌枠') || normalizedText.includes('歌ってみた') || normalizedText.includes('カラオケ')) {
    return '🎤 歌枠';
  }
  if (normalizedText.includes('耐久')) {
    return '⏳ 耐久配信';
  }
  if (normalizedText.includes('記念') || normalizedText.includes('万人') || normalizedText.includes('周年') || normalizedText.includes('初配信')) {
    return '🎉 記念配信';
  }
  if (normalizedText.includes('ASMR')) {
    return '🎧 ASMR';
  }
  if (normalizedText.includes('コラボ') || normalizedText.includes('ゲスト') || normalizedText.includes('対談') || normalizedText.includes('Phasmophobia')) {
    return '🤝 コラボ';
  }
  if (normalizedText.includes('雑談') || normalizedText.includes('振り返り')) {
    return '☕ 雑談';
  }

  return null;
};

const CATEGORIES = [
  '🎤 歌枠',
  '⏳ 耐久配信',
  '🎉 記念配信',
  '🎧 ASMR',
  '🤝 コラボ',
  '☕ 雑談',
  '🎬 同時視聴',
  '🍄 スーパーマリオ64',
  '☀️ スーパーマリオサンシャイン',
  '✨ スーパーマリオギャラクシー２',
  '🌟 マリオギャラクシー',
  '⭐ スーパーマリオRPG',
  '📜 ペーパーマリオRPG',
  '💫 スーパーマリオ 3Dワールド',
  '🐈 スーパーマリオ フューリーワールド',
  '🥁 リズム天国 ミラクルスターズ',
  '🗡️ ブレスオブザワイルド',
  '🏹 ティアーズ オブ ザ キングダム',
  '🛡️ 時のオカリナ',
  '⚡ ポケモンBW',
  '🔴 ポケモン赤緑',
  '✏️ 漢字でGO！',
];

const SERIES_GROUPS: { title: string; categories: string[] }[] = [
  {
    title: 'マリオシリーズ',
    categories: [
      '🍄 スーパーマリオ64',
      '☀️ スーパーマリオサンシャイン',
      '✨ スーパーマリオギャラクシー２',
      '🌟 マリオギャラクシー',
      '⭐ スーパーマリオRPG',
      '📜 ペーパーマリオRPG',
      '💫 スーパーマリオ 3Dワールド',
      '🐈 スーパーマリオ フューリーワールド',
    ],
  },
  {
    title: 'ゼルダの伝説シリーズ',
    categories: [
      '🗡️ ブレスオブザワイルド',
      '🏹 ティアーズ オブ ザ キングダム',
      '🛡️ 時のオカリナ',
    ],
  },
  {
    title: 'ポケモンシリーズ',
    categories: [
      '⚡ ポケモンBW',
      '🔴 ポケモン赤緑',
    ],
  },
  {
    title: 'その他',
    categories: [
      '🎤 歌枠',
      '⏳ 耐久配信',
      '🎉 記念配信',
      '🎧 ASMR',
      '🤝 コラボ',
      '☕ 雑談',
      '🎬 同時視聴',
      '🥁 リズム天国 ミラクルスターズ',
      '✏️ 漢字でGO！',
    ],
  },
];

const normalizeLegacyCategoryName = (cat: string): string => {
  const trimmed = cat.trim().replace(/\u3000+/g, ' ');
  if (trimmed === '🐈 スーパーマリオ 3Dワールド') {
    return '💫 スーパーマリオ 3Dワールド';
  }
  return trimmed;
};

const parseArchiveTimestamp = (item: ArchiveItem): number | null => {
  const raw = item.publishedAt || item.updatedAt;
  if (!raw) return null;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) && ms > 0 ? ms : null;
};

const formatPublishedDate = (raw?: string | null): string | null => {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime()) || d.getTime() <= 0) return null;
  return d.toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
};

const formatDurationAxisLabel = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  if (h > 0) {
    return `${h}h${m.toString().padStart(2, '0')}m`;
  }
  return `${m}m`;
};

const formatSecondsToTimestamp = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export default function ArchiveExplorer({
  initialArchives = [],
}: {
  initialArchives?: ArchiveItem[];
}) {
  const safeInitialArchives = Array.isArray(initialArchives) ? initialArchives : [];
  const [archives, setArchives] = useState<ArchiveItem[]>(safeInitialArchives);
  const [categories, setCategories] = useState<string[]>(CATEGORIES);
  const [seriesMap, setSeriesMap] = useState<Record<string, string>>({});
  const [manualAssignments, setManualAssignments] = useState<Record<string, string>>({});
  const [categoryKeywords, setCategoryKeywords] = useState<Record<string, string[]>>({});
  const [loadingArchives, setLoadingArchives] = useState(safeInitialArchives.length === 0);
  const [timestampQuery, setTimestampQuery] = useState('');
  const deferredQuery = useDeferredValue(timestampQuery);
  const [detailCache, setDetailCache] = useState<Record<string, ArchiveDetailCache>>({});
  const [indexedCount, setIndexedCount] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState<boolean>(true);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'timestamps'>('newest');
  const [isLocal, setIsLocal] = useState(false);
  const [lastUpdatedTime, setLastUpdatedTime] = useState<string>(
    safeInitialArchives.length > 0 ? '初期データ反映済' : '読込中...'
  );

  // ⚙️ サイト設定（クリックで /settings ページへ直接遷移）
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);

  // ✉️ お問い合わせモーダル
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);

  // 🔐 ログイン＆クラウド同期ステート
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [syncingBookmarks, setSyncingBookmarks] = useState(false);

  const [myBookmarks, setMyBookmarks] = useState<MyBookmark[]>([]);
  const [bookmarkFolders, setBookmarkFolders] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem('nicosuko_bookmark_folders_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [selectedBookmarkFolder, setSelectedBookmarkFolder] = useState<string>('all');
  const [newFolderName, setNewFolderName] = useState<string>('');
  const [newFolderDesc, setNewFolderDesc] = useState<string>('');
  const [folderDescriptions, setFolderDescriptions] = useState<Record<string, string>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem('nicosuko_bookmark_folder_descs_v1');
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const [isCreatingFolder, setIsCreatingFolder] = useState<boolean>(false);
  const [isClosingFolder, setIsClosingFolder] = useState<boolean>(false);
  const [openMemoId, setOpenMemoId] = useState<string | null>(null);
  const [memoDraft, setMemoDraft] = useState<string>('');
  const [selectedBookmarkIds, setSelectedBookmarkIds] = useState<string[]>([]);
  const [dismissingBookmarkIds, setDismissingBookmarkIds] = useState<string[]>([]);

  const [analyzing, setAnalyzing] = useState(false);
  const [activeArchiveTitle, setActiveArchiveTitle] = useState<string>('');
  const [data, setData] = useState<{
    videoId: string;
    title: string;
    publishedAt?: string | null;
    duration: number;
    timestamps: TimestampItem[];
    heatmapData: HeatmapItem[];
    maxCount: number;
  } | null>(null);
  const [error, setError] = useState('');

  // 🎬 動画モーダル用ステート（解析グラフを開かずに単独再生できるよう videoId / videoTitle を分離）
  const [activeItem, setActiveItem] = useState<TimestampItem | null>(null);
  const [modalVideoId, setModalVideoId] = useState<string>('');
  const [modalVideoTitle, setModalVideoTitle] = useState<string>('');
  const [isVideoLoaded, setIsVideoLoaded] = useState(false);

  const [hoverPreview, setHoverPreview] = useState<HoverPreview | null>(null);
  const [showTsLine, setShowTsLine] = useState(true);
  const [showChatLine, setShowChatLine] = useState(true);

  // 🎬 YouTubeプレイヤー制御用 ref & 現在再生秒数
  const youtubeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const currentPlayerSecondsRef = useRef<number>(0);
  const [displayPlayerSeconds, setDisplayPlayerSeconds] = useState<number>(0);

  useEffect(() => {
    if (activeItem) {
      currentPlayerSecondsRef.current = activeItem.seconds;
      setDisplayPlayerSeconds(activeItem.seconds);
    }
  }, [activeItem]);

  useEffect(() => {
    if (!activeItem) return;

    const handleYouTubeMessage = (event: MessageEvent) => {
      if (!event.origin.includes('youtube.com')) return;
      try {
        const parsed =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (
          parsed?.event === 'infoDelivery' &&
          typeof parsed?.info?.currentTime === 'number'
        ) {
          currentPlayerSecondsRef.current = parsed.info.currentTime;
          setDisplayPlayerSeconds(Math.floor(parsed.info.currentTime));
        }
      } catch {
        // JSON以外のメッセージは無視
      }
    };

    window.addEventListener('message', handleYouTubeMessage);
    return () => window.removeEventListener('message', handleYouTubeMessage);
  }, [activeItem]);

  const handleYouTubeIframeLoad = () => {
    setIsVideoLoaded(true);
    const win = youtubeIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
      '*'
    );
  };

  const seekYouTubeTo = (targetSeconds: number) => {
    const safeSec = Math.max(0, Math.floor(targetSeconds));
    currentPlayerSecondsRef.current = safeSec;
    setDisplayPlayerSeconds(safeSec);

    const win = youtubeIframeRef.current?.contentWindow;
    if (!win) return;

    win.postMessage(
      JSON.stringify({
        event: 'command',
        func: 'seekTo',
        args: [safeSec, true],
      }),
      '*'
    );
    win.postMessage(
      JSON.stringify({
        event: 'command',
        func: 'playVideo',
        args: [],
      }),
      '*'
    );
  };

  const handleSeekRelative = (deltaSeconds: number) => {
    const nextSec = Math.max(0, currentPlayerSecondsRef.current + deltaSeconds);
    seekYouTubeTo(nextSec);
  };

  const handleRewindToTimestampStart = () => {
    if (!activeItem) return;
    seekYouTubeTo(activeItem.seconds);
  };

  const normalizedCategorySet = useMemo(() => {
    return new Set<string>(categories.map(normalizeLegacyCategoryName));
  }, [categories]);

  const getCategory = useCallback(
    (item: ArchiveItem) => {
      const cleanId = item.videoId.trim();
      if (manualAssignments[cleanId]) {
        return normalizeLegacyCategoryName(manualAssignments[cleanId]);
      }
      if (MANUAL_CATEGORY[cleanId]) {
        return normalizeLegacyCategoryName(MANUAL_CATEGORY[cleanId]);
      }

      const title = item.title.trim();

      const normalizedKeywordsMap: Record<string, string[]> = {};
      for (const [rawCat, kws] of Object.entries(categoryKeywords)) {
        const normCat = normalizeLegacyCategoryName(rawCat);
        normalizedKeywordsMap[normCat] = [
          ...(normalizedKeywordsMap[normCat] || []),
          ...(Array.isArray(kws) ? kws : []),
        ];
      }

      const catFromCustomKeywords = matchCategoryFromKeywords(
        title,
        normalizedKeywordsMap,
        normalizedCategorySet
      );
      if (catFromCustomKeywords) {
        return normalizeLegacyCategoryName(catFromCustomKeywords);
      }

      const bracketMatches = title.match(/【([^】]+)】/g);
      if (bracketMatches) {
        const bracketText = bracketMatches
          .map((m) => m.slice(1, -1))
          .filter((inner) => !inner.includes('電撃ニコ'))
          .join(' ');

        if (bracketText) {
          const catFromBracket = matchCategoryFromText(bracketText);
          if (catFromBracket) return normalizeLegacyCategoryName(catFromBracket);
        }
      }

      if (title.startsWith('雑談') || title.includes('歌枠のお礼') || title.includes('振り返り')) {
        return '☕ 雑談';
      }

      const catFromTitle = matchCategoryFromText(title);
      if (catFromTitle) return normalizeLegacyCategoryName(catFromTitle);

      return '☕ 雑談';
    },
    [manualAssignments, categoryKeywords, normalizedCategorySet]
  );

  const groupedCategorySections = useMemo(() => {
    const orderedGroups = [
      'マリオシリーズ',
      'ゼルダの伝説シリーズ',
      'ポケモンシリーズ',
      'その他',
    ];

    const allKnownCats = Array.from<string>(
      new Set<string>([...CATEGORIES, ...categories].map(normalizeLegacyCategoryName))
    );

    const oldestTimeByCategory = new Map<string, number>();
    if (Array.isArray(archives)) {
      archives.forEach((item) => {
        const cat = getCategory(item);
        const ms = parseArchiveTimestamp(item);
        if (ms === null) return;
        const prev = oldestTimeByCategory.get(cat);
        if (prev === undefined || ms < prev) {
          oldestTimeByCategory.set(cat, ms);
        }
      });
    }

    return orderedGroups.map((groupTitle) => {
      const matchedCats = allKnownCats.filter((cat) => {
        const assignedSeries = seriesMap[cat];
        if (assignedSeries) {
          return assignedSeries === groupTitle;
        }
        const fallbackGroup = SERIES_GROUPS.find((g) => g.title === groupTitle);
        if (groupTitle === 'その他') {
          const inOtherSeries = SERIES_GROUPS.some(
            (g) => g.title !== 'その他' && g.categories.includes(cat)
          );
          return !inOtherSeries;
        }
        return fallbackGroup ? fallbackGroup.categories.includes(cat) : false;
      });

      const uniqueCats = Array.from<string>(new Set<string>(matchedCats));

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
  }, [archives, categories, seriesMap, getCategory]);

  // 🔐 Firebase 認証状態監視＆ローカル保存分の自動マージ・リアルタイム同期
  useEffect(() => {
    if (!auth || !db) {
      setIsAuthReady(true);
      return;
    }

    let unsubscribeSnapshot: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setIsAuthReady(true);

      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }

      if (!user || !db) {
        const savedBookmarks = localStorage.getItem('my_clip_bookmarks');
        if (savedBookmarks) {
          try {
            setMyBookmarks(JSON.parse(savedBookmarks));
          } catch {
            setMyBookmarks([]);
          }
        } else {
          setMyBookmarks([]);
        }
        return;
      }

      setSyncingBookmarks(true);
      const userBookmarksCol = collection(db, 'users', user.uid, 'bookmarks');

      try {
        const rawLocal = localStorage.getItem('my_clip_bookmarks');
        if (rawLocal) {
          const localList: MyBookmark[] = JSON.parse(rawLocal);
          if (Array.isArray(localList) && localList.length > 0) {
            const existingSnap = await getDocs(userBookmarksCol);
            const existingIds = new Set(existingSnap.docs.map((d) => d.id));
            const batch = writeBatch(db);
            let hasNewToUpload = false;

            localList.forEach((item) => {
              if (item?.id && !existingIds.has(item.id)) {
                const ref = doc(db!, 'users', user.uid, 'bookmarks', item.id);
                batch.set(ref, {
                  ...item,
                  createdAtMs: item.createdAtMs ?? Date.now(),
                });
                hasNewToUpload = true;
              }
            });

            if (hasNewToUpload) {
              await batch.commit();
            }
          }
        }
      } catch (err) {
        console.error('ローカル切り抜きポイントの統合に失敗しました:', err);
      }

      unsubscribeSnapshot = onSnapshot(
        userBookmarksCol,
        (snapshot) => {
          const cloudList: MyBookmark[] = snapshot.docs.map((d) => {
            const val = d.data() as MyBookmark;
            return {
              ...val,
              id: d.id,
            };
          });
          cloudList.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
          setMyBookmarks(cloudList);
          localStorage.setItem('my_clip_bookmarks', JSON.stringify(cloudList));
          setSyncingBookmarks(false);
        },
        (err) => {
          console.error('クラウド同期の監視に失敗しました:', err);
          setSyncingBookmarks(false);
        }
      );
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeSnapshot) unsubscribeSnapshot();
    };
  }, []);

  useEffect(() => {
    let baseCategories: string[] = Array.from<string>(
      new Set<string>(CATEGORIES.map(normalizeLegacyCategoryName))
    );
    let baseSeriesMap: Record<string, string> = {};
    let baseAssignments: Record<string, string> = {};
    let baseKeywords: Record<string, string[]> = {};

    if (typeof window !== 'undefined') {
      if (window.innerWidth < 640) {
        setIsCategoryMenuOpen(false);
      }

      const hostname = window.location.hostname;
      if (hostname === 'localhost' || hostname === '127.0.0.1') {
        setIsLocal(true);
      }

      const savedSettings = localStorage.getItem(SITE_SETTINGS_STORAGE_KEY);
      if (savedSettings) {
        try {
          const parsedSettings = JSON.parse(savedSettings) as Partial<SiteSettings>;
          const mergedSettings: SiteSettings = {
            ...DEFAULT_SITE_SETTINGS,
            ...parsedSettings,
          };
          setSiteSettings(mergedSettings);
          setSortOrder(mergedSettings.defaultSortOrder);
          setShowTsLine(mergedSettings.defaultShowTsLine);
          setShowChatLine(mergedSettings.defaultShowChatLine);
        } catch (e) {
          console.error('サイト設定の読み込みに失敗しました:', e);
        }
      }

      const savedBookmarks = localStorage.getItem('my_clip_bookmarks');
      if (savedBookmarks) {
        try {
          setMyBookmarks(JSON.parse(savedBookmarks));
        } catch (e) {
          console.error('切り抜きポイントの読み込みに失敗しました:', e);
        }
      }

      const savedCategories = localStorage.getItem('custom_categories');
      if (savedCategories) {
        try {
          const parsed = JSON.parse(savedCategories);
          if (Array.isArray(parsed) && parsed.length > 0) {
            baseCategories = Array.from<string>(
              new Set<string>(
                [...CATEGORIES, ...parsed]
                  .filter((c): c is string => typeof c === 'string')
                  .map((c) => normalizeLegacyCategoryName(c))
              )
            );
          }
        } catch (e) {
          console.error('カテゴリの読み込みに失敗しました:', e);
        }
      }

      const savedSeriesMap = localStorage.getItem('category_series_map');
      if (savedSeriesMap) {
        try {
          baseSeriesMap = { ...baseSeriesMap, ...JSON.parse(savedSeriesMap) };
        } catch (e) {
          console.error('シリーズ分類の読み込みに失敗しました:', e);
        }
      }

      const savedAssignments = localStorage.getItem('manual_assignments');
      if (savedAssignments) {
        try {
          const parsedAssignments: Record<string, string> = JSON.parse(savedAssignments);
          Object.entries(parsedAssignments).forEach(([k, v]) => {
            baseAssignments[k] = normalizeLegacyCategoryName(v);
          });
        } catch (e) {
          console.error('手動割り当ての読み込みに失敗しました:', e);
        }
      }

      const savedKeywords = localStorage.getItem('category_keywords');
      if (savedKeywords) {
        try {
          const parsedKw = JSON.parse(savedKeywords);
          if (parsedKw && typeof parsedKw === 'object') {
            baseKeywords = { ...baseKeywords, ...parsedKw };
          }
        } catch (e) {
          console.error('キーワード設定の読み込みに失敗しました:', e);
        }
      }
    }

    setCategories(baseCategories);
    setSeriesMap(baseSeriesMap);
    setManualAssignments(baseAssignments);
    setCategoryKeywords(baseKeywords);

    const fetchInitialData = async () => {
      try {
        const [dataRes, cfgRes] = await Promise.all([
          fetch('/api/data'),
          fetch('/api/category-config'),
        ]);

        if (cfgRes.ok) {
          const serverCfg = await cfgRes.json();
          if (Array.isArray(serverCfg.categories) && serverCfg.categories.length > 0) {
            const normalizedServerCats: string[] = Array.from<string>(
              new Set<string>(
                [...CATEGORIES, ...serverCfg.categories]
                  .filter((c: unknown): c is string => typeof c === 'string')
                  .map((c: string) => normalizeLegacyCategoryName(c))
              )
            );
            setCategories(normalizedServerCats);
          }
          if (serverCfg.seriesMap && typeof serverCfg.seriesMap === 'object') {
            setSeriesMap((prev) => ({ ...prev, ...serverCfg.seriesMap }));
          }
          if (serverCfg.manualAssignments && typeof serverCfg.manualAssignments === 'object') {
            const normalizedServerAssign: Record<string, string> = {};
            Object.entries(serverCfg.manualAssignments).forEach(([k, v]) => {
              if (typeof v === 'string') {
                normalizedServerAssign[k] = normalizeLegacyCategoryName(v);
              }
            });
            setManualAssignments((prev) => ({ ...prev, ...normalizedServerAssign }));
          }
          if (serverCfg.categoryKeywords && typeof serverCfg.categoryKeywords === 'object') {
            setCategoryKeywords((prev) => ({ ...prev, ...serverCfg.categoryKeywords }));
          }
        }

        if (dataRes.ok) {
          const list = await dataRes.json();
          if (Array.isArray(list)) {
            setArchives(list);
          } else if (Array.isArray(list?.archives)) {
            setArchives(list.archives);
          } else {
            setArchives([]);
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
        setLoadingArchives(false);
      }
    };
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (!Array.isArray(archives) || archives.length === 0) return;
    let cancelled = false;

    const prefetchDetails = async () => {
      const targetItems = archives.filter((a) => (a.timestampCount ?? 0) > 0);
      let done = 0;
      const concurrency = 8;

      for (let i = 0; i < targetItems.length; i += concurrency) {
        if (cancelled) return;
        const batch = targetItems.slice(i, i + concurrency);
        await Promise.all(
          batch.map(async (arch) => {
            try {
              const res = await fetch(`/api/data?videoId=${arch.videoId}`);
              if (!res.ok) return;
              const json: ArchiveDetailCache = await res.json();
              if (cancelled) return;
              setDetailCache((prev) => {
                if (prev[arch.videoId]) return prev;
                return {
                  ...prev,
                  [arch.videoId]: {
                    ...json,
                    videoId: arch.videoId,
                    title: json.title || arch.title,
                    publishedAt: json.publishedAt ?? arch.publishedAt,
                  },
                };
              });
            } catch {
              // 取得失敗時はスキップ
            } finally {
              done += 1;
            }
          })
        );
        if (!cancelled) {
          setIndexedCount(done);
        }
      }
    };

    prefetchDetails();
    return () => {
      cancelled = true;
    };
  }, [archives]);

  const { hits: crossTimestampHits, totalHits: crossTimestampTotal } = useMemo(() => {
    const rawQuery = deferredQuery.trim();
    if (!rawQuery || !Array.isArray(archives)) {
      return { hits: [] as CrossTimestampHit[], totalHits: 0 };
    }

    const archiveMetaMap = new Map<string, { dateMs: number }>();
    archives.forEach((arch) => {
      const rawDate = arch.publishedAt || arch.updatedAt || '';
      const dateMs = rawDate ? new Date(rawDate).getTime() : 0;
      archiveMetaMap.set(arch.videoId, {
        dateMs: Number.isFinite(dateMs) ? dateMs : 0,
      });
    });

    const matched: Array<CrossTimestampHit & { dateMs: number; overlapCount: number }> = [];
    archives.forEach((arch) => {
      const detail = detailCache[arch.videoId];
      if (!detail?.timestamps) return;
      const dateMs = detail.publishedAt
        ? new Date(detail.publishedAt).getTime() || archiveMetaMap.get(arch.videoId)?.dateMs || 0
        : archiveMetaMap.get(arch.videoId)?.dateMs || 0;

      detail.timestamps.forEach((ts) => {
        if (!ts.label) return;
        const hiraLabel = toHiraganaNormalized(ts.label);
        const normLabel = normalizeSearchText(ts.label);
        if (matchesTimestampLabel(hiraLabel, normLabel, rawQuery)) {
          matched.push({
            videoId: arch.videoId,
            videoTitle: detail.title || arch.title,
            publishedAt: detail.publishedAt ?? arch.publishedAt,
            item: ts,
            dateMs,
            overlapCount: ts.count ?? 1,
          });
        }
      });
    });

    matched.sort((a, b) => {
      if (sortOrder === 'timestamps') {
        if (b.overlapCount !== a.overlapCount) return b.overlapCount - a.overlapCount;
        if (b.dateMs !== a.dateMs) return b.dateMs - a.dateMs;
        return a.item.seconds - b.item.seconds;
      }
      if (b.dateMs !== a.dateMs) {
        return sortOrder === 'newest' ? b.dateMs - a.dateMs : a.dateMs - b.dateMs;
      }
      return a.item.seconds - b.item.seconds;
    });

    const maxVisible = 100;
    return {
      hits: matched.slice(0, maxVisible).map(({ dateMs: _d, overlapCount: _o, ...rest }) => rest),
      totalHits: matched.length,
    };
  }, [deferredQuery, archives, detailCache, sortOrder]);

  const handleOpenCrossHit = (hit: CrossTimestampHit) => {
    const cached = detailCache[hit.videoId];
    const baseData = cached ?? {
      videoId: hit.videoId,
      title: hit.videoTitle,
      publishedAt: hit.publishedAt,
      duration: 0,
      timestamps: [hit.item],
      heatmapData: [],
      maxCount: 1,
    };

    setData(baseData);
    setActiveArchiveTitle(hit.videoTitle);
    setModalVideoId(hit.videoId);
    setModalVideoTitle(hit.videoTitle);
    setError('');
    setIsVideoLoaded(false);
    setActiveItem(hit.item);
  };

  // ✨ 「今日のいちニコ」からグラフを開かずに動画モーダルだけを開く
  const handlePlayIchinikoClip = (payload: IchinikoPlayPayload) => {
    setError('');
    setIsVideoLoaded(false);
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
  };

  // ⭐ 任意の動画・秒数で切り抜きポイントを保存／解除する共通関数
  const toggleBookmarkForTarget = async (
    targetVideoId: string,
    targetVideoTitle: string,
    item: { time: string; seconds: number; label: string }
  ) => {
    if (!targetVideoId) return;
    const clipId = `${targetVideoId}_${item.seconds}`;
    const exists = myBookmarks.some((b) => b.id === clipId);

    if (exists) {
      const updated = myBookmarks.filter((b) => b.id !== clipId);
      setMyBookmarks(updated);
      setSelectedBookmarkIds((prev) => prev.filter((id) => id !== clipId));
      localStorage.setItem('my_clip_bookmarks', JSON.stringify(updated));

      if (currentUser && db) {
        await deleteDoc(doc(db, 'users', currentUser.uid, 'bookmarks', clipId)).catch(console.error);
      }
    } else {
      const nowMs = Date.now();
      const newBookmark: MyBookmark = {
        id: clipId,
        videoId: targetVideoId,
        videoTitle: targetVideoTitle || '無題の配信',
        time: item.time,
        seconds: item.seconds,
        label: item.label,
        createdAt: new Date(nowMs).toLocaleString('ja-JP'),
        createdAtMs: nowMs,
      };
      const updated = [newBookmark, ...myBookmarks];
      setMyBookmarks(updated);
      localStorage.setItem('my_clip_bookmarks', JSON.stringify(updated));

      if (currentUser && db) {
        await setDoc(doc(db, 'users', currentUser.uid, 'bookmarks', clipId), newBookmark).catch(
          console.error
        );
      }
    }
  };

  const removeBookmark = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (dismissingBookmarkIds.includes(id)) return;

    setDismissingBookmarkIds((prev) => [...prev, id]);

    window.setTimeout(async () => {
      setMyBookmarks((prev) => {
        const updated = prev.filter((b) => b.id !== id);
        localStorage.setItem('my_clip_bookmarks', JSON.stringify(updated));
        return updated;
      });
      setSelectedBookmarkIds((prev) => prev.filter((i) => i !== id));
      setDismissingBookmarkIds((prev) => prev.filter((i) => i !== id));

      if (currentUser && db) {
        await deleteDoc(doc(db, 'users', currentUser.uid, 'bookmarks', id)).catch(console.error);
      }
    }, 300);
  };

  const toggleSelectBookmark = (id: string) => {
    if (selectedBookmarkIds.includes(id)) {
      setSelectedBookmarkIds(selectedBookmarkIds.filter((i) => i !== id));
    } else {
      setSelectedBookmarkIds([...selectedBookmarkIds, id]);
    }
  };

  const toggleSelectAllBookmarks = () => {
    if (selectedBookmarkIds.length === myBookmarks.length) {
      setSelectedBookmarkIds([]);
    } else {
      setSelectedBookmarkIds(myBookmarks.map((b) => b.id));
    }
  };

  const handleBulkRemoveBookmarks = () => {
    if (selectedBookmarkIds.length === 0) return;
    if (!confirm(`選択した ${selectedBookmarkIds.length}件の切り抜きポイントを削除しますか？`)) return;

    const targetIds = [...selectedBookmarkIds];
    setDismissingBookmarkIds((prev) => Array.from(new Set([...prev, ...targetIds])));

    window.setTimeout(async () => {
      setMyBookmarks((prev) => {
        const updated = prev.filter((b) => !targetIds.includes(b.id));
        localStorage.setItem('my_clip_bookmarks', JSON.stringify(updated));
        return updated;
      });
      setSelectedBookmarkIds([]);
      setDismissingBookmarkIds((prev) => prev.filter((i) => !targetIds.includes(i)));

      if (currentUser && db) {
        try {
          const batch = writeBatch(db);
          targetIds.forEach((id) => {
            batch.delete(doc(db!, 'users', currentUser.uid, 'bookmarks', id));
          });
          await batch.commit();
        } catch (err) {
          console.error('クラウド一括削除に失敗しました:', err);
        }
      }
    }, 300);
  };

  const updateBookmarkMeta = async (
    id: string,
    patch: Partial<Pick<MyBookmark, 'folder' | 'memo'>>
  ) => {
    let nextItem: MyBookmark | undefined;
    const updated = myBookmarks.map((b) => {
      if (b.id !== id) return b;
      nextItem = { ...b, ...patch };
      return nextItem;
    });
    setMyBookmarks(updated);
    localStorage.setItem('my_clip_bookmarks', JSON.stringify(updated));

    if (currentUser && db && nextItem) {
      await setDoc(doc(db, 'users', currentUser.uid, 'bookmarks', id), nextItem, {
        merge: true,
      }).catch(console.error);
    }
  };

  const handleDeleteBookmarkFolder = (targetName: string) => {
    setBookmarkFolders((prev) => prev.filter((f) => f !== targetName));
    setMyBookmarks((prev) => {
      const updated = prev.map((b) =>
        (b.folder || '').trim() === targetName ? { ...b, folder: '' } : b
      );
      try {
        localStorage.setItem('my_clip_bookmarks', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    if (selectedBookmarkFolder === targetName) {
      setSelectedBookmarkFolder('all');
    }
  };

  const finishCloseFolderModal = () => {
    setIsCreatingFolder(false);
    setIsClosingFolder(false);
    setNewFolderName('');
    setNewFolderDesc('');
  };

  const triggerCloseFolderModal = () => {
    if (isClosingFolder) return;
    setIsClosingFolder(true);
    window.setTimeout(() => {
      finishCloseFolderModal();
    }, 280);
  };

  const handleAddBookmarkFolder = () => {
    if (isClosingFolder) return;
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const descTrimmed = newFolderDesc.trim();
    if (!bookmarkFolders.includes(trimmed)) {
      setBookmarkFolders((prev) => [...prev, trimmed]);
    }
    setFolderDescriptions((prev) => ({
      ...prev,
      [trimmed]: descTrimmed,
    }));
    setSelectedBookmarkFolder(trimmed);
    setIsClosingFolder(true);
    window.setTimeout(() => {
      finishCloseFolderModal();
    }, 280);
  };

  const visibleBookmarks = useMemo(() => {
    return myBookmarks.filter((b) => {
      const f = (b.folder || '').trim();
      if (selectedBookmarkFolder === 'all') return true;
      if (selectedBookmarkFolder === 'unfiled') return f === '';
      return f === selectedBookmarkFolder;
    });
  }, [myBookmarks, selectedBookmarkFolder]);

  const handleLogout = async () => {
    if (!auth) return;
    if (!window.confirm('ログアウトしますか？（クラウド同期が停止します）')) return;
    await signOut(auth);
  };

  const filteredArchives = useMemo(() => {
    let result = Array.isArray(archives) ? [...archives] : [];

    if (selectedCategory !== 'all' && selectedCategory !== 'bookmarks') {
      const normalizedSelected = normalizeLegacyCategoryName(selectedCategory);
      result = result.filter(
        (item) => normalizeLegacyCategoryName(getCategory(item)) === normalizedSelected
      );
    }

    result.sort((a, b) => {
      if (sortOrder === 'timestamps') {
        const countA = a.timestampCount ?? 0;
        const countB = b.timestampCount ?? 0;
        if (countB !== countA) return countB - countA;
        const dateA = new Date(a.publishedAt || a.updatedAt || 0).getTime();
        const dateB = new Date(b.publishedAt || b.updatedAt || 0).getTime();
        return dateB - dateA;
      }
      const dateA = new Date(a.publishedAt || a.updatedAt || 0).getTime();
      const dateB = new Date(b.publishedAt || b.updatedAt || 0).getTime();
      return sortOrder === 'newest' ? dateB - dateA : dateA - dateB;
    });

    return result;
  }, [archives, selectedCategory, sortOrder, getCategory]);

  const {
    wavePoints,
    allTsBars,
    fallbackHitZones,
    effectiveDurationSeconds,
    hasChatData,
    maxOverlapCount,
    multiOverlapCount,
    maxChatPerSec,
  } = useMemo(() => {
    const timestamps = data?.timestamps ?? [];
    const rawHeatmap = data?.heatmapData ?? [];

    const maxTsSec =
      timestamps.length > 0
        ? Math.max(...timestamps.map((t) => Math.max(0, t.seconds || 0)))
        : 0;
    const lastHeatmapSec =
      rawHeatmap.length > 0
        ? Math.max(...rawHeatmap.map((h) => Math.max(0, h.minute) * 60))
        : 0;
    const totalSec = Math.max(
      60,
      data?.duration && data.duration > 0 ? data.duration : 0,
      maxTsSec,
      lastHeatmapSec
    );

    const anyChat = rawHeatmap.some((h) => (h.count || 0) > 0);

    const chatByMinute = new Map<number, number>();
    rawHeatmap.forEach((hm) => {
      const m = Math.max(0, Math.floor(hm.minute || 0));
      chatByMinute.set(m, (chatByMinute.get(m) ?? 0) + Math.max(0, hm.count || 0));
    });

    const totalMinutes = Math.max(1, Math.ceil(totalSec / 60));
    const minuteStep = anyChat
      ? Math.max(1, Math.ceil(totalMinutes / 300))
      : Math.max(1, Math.round(totalSec / 600 / 60));
    const stepSec = minuteStep * 60;
    const pointCount = Math.max(2, Math.ceil(totalSec / stepSec) + 1);

    const rawScores = Array.from({ length: pointCount }, (_, idx) => {
      const startSec = idx * stepSec;
      const endSec = Math.min(totalSec, (idx + 1) * stepSec);
      const midSec = Math.min(totalSec, startSec + Math.floor(stepSec / 2));
      const timeLabel = formatSecondsToTimestamp(startSec);

      const startMin = Math.floor(startSec / 60);
      const endMinExclusive = Math.max(startMin + 1, Math.ceil(endSec / 60));
      let rawChatCount = 0;
      for (let m = startMin; m < endMinExclusive; m++) {
        rawChatCount += chatByMinute.get(m) ?? 0;
      }
      const coveredSeconds = Math.max(60, (endMinExclusive - startMin) * 60);
      const rawChatPerSec = rawChatCount / coveredSeconds;

      return {
        index: idx,
        midSec,
        timeLabel,
        rawChatIntensity: rawChatCount,
        rawChatPerSec,
      };
    });

    const smoothedChat = rawScores.map((pt, i) => {
      const prev = rawScores[Math.max(0, i - 1)];
      const next = rawScores[Math.min(rawScores.length - 1, i + 1)];
      const smoothChatPerSec =
        prev.rawChatPerSec * 0.15 + pt.rawChatPerSec * 0.7 + next.rawChatPerSec * 0.15;
      return { ...pt, smoothChat: smoothChatPerSec };
    });

    const maxChatSpeed = Math.max(0.1, ...smoothedChat.map((p) => p.smoothChat));
    const avgChat =
      smoothedChat.reduce((acc, p) => acc + p.smoothChat, 0) /
      Math.max(1, smoothedChat.length);
    const chatHighlightThreshold = Math.max(avgChat * 1.8, maxChatSpeed * 0.75);

    const points: WavePoint[] = smoothedChat.map((pt) => {
      const xPercent = Math.min(100, Math.max(0, ((pt.index * stepSec) / totalSec) * 100));
      const chatNormalized =
        pt.smoothChat <= 0 ? 0.02 : Math.max(0.03, Math.min(1, pt.smoothChat / maxChatSpeed));
      const isChatPeak =
        anyChat && pt.smoothChat > 0 && pt.smoothChat >= chatHighlightThreshold;

      return {
        ...pt,
        displayTime: pt.timeLabel,
        targetSeconds: pt.midSec,
        targetLabel: `${pt.timeLabel} 付近の配信シーン`,
        tsCount: 0,
        rawTsOverlapCount: 0,
        xPercent,
        tsNormalized: 0,
        chatNormalized,
        isHighlight: isChatPeak,
      };
    });

    const sortedItems = [...timestamps].sort((a, b) => a.seconds - b.seconds);
    const maxCount = Math.max(1, ...sortedItems.map((t) => Math.max(1, t.count || 1)));
    const multiItems = sortedItems.filter((t) => (t.count || 1) >= 2);
    const avgMulti =
      multiItems.length > 0
        ? multiItems.reduce((acc, t) => acc + (t.count || 2), 0) / multiItems.length
        : 2;
    const overlapHighlightThreshold = Math.max(2, avgMulti * 1.25, maxCount * 0.72);

    const builtAllBars: AllTsBar[] = sortedItems.map((ts, idx) => {
      const safeSec = Math.max(0, ts.seconds || 0);
      const count = Math.max(1, ts.count || 1);
      const xCenterPercent = Math.min(99.6, Math.max(0.4, (safeSec / totalSec) * 100));

      const prevCenter =
        idx > 0
          ? Math.min(99.6, Math.max(0.4, (sortedItems[idx - 1].seconds / totalSec) * 100))
          : 0;
      const nextCenter =
        idx < sortedItems.length - 1
          ? Math.min(99.6, Math.max(0.4, (sortedItems[idx + 1].seconds / totalSec) * 100))
          : 100;

      const hitStartPercent = idx === 0 ? 0 : (prevCenter + xCenterPercent) / 2;
      const hitEndPercent =
        idx === sortedItems.length - 1 ? 100 : (xCenterPercent + nextCenter) / 2;

      const tsNormalized =
        maxCount === 1
          ? 0.36
          : count === 1
          ? 0.24
          : Math.max(0.42, Math.min(1, count / maxCount));

      const nearChatPts = points.filter((p) => Math.abs(p.midSec - safeSec) <= 120);
      const maxChatNearPerSec =
        nearChatPts.length > 0 ? Math.max(...nearChatPts.map((p) => p.smoothChat)) : 0;
      const chatNormalizedNear =
        maxChatNearPerSec <= 0
          ? 0.02
          : Math.max(0.03, Math.min(1, maxChatNearPerSec / maxChatSpeed));

      const isTsPeak = count >= 2 && count >= overlapHighlightThreshold;
      const isChatPeakNear = anyChat && maxChatNearPerSec >= chatHighlightThreshold;

      return {
        index: idx,
        seconds: safeSec,
        xCenterPercent,
        hitStartPercent,
        hitEndPercent,
        overlapCount: count,
        tsNormalized,
        maxChatNearPerSec,
        chatNormalizedNear,
        isHighlight: isTsPeak || isChatPeakNear,
        targetSeconds: safeSec,
        targetLabel: ts.label || `${ts.time} のタイムスタンプ`,
        displayTime: ts.time || formatSecondsToTimestamp(safeSec),
      };
    });

    const fallbackZones: AllTsBar[] =
      builtAllBars.length > 0
        ? []
        : Array.from({ length: Math.max(1, Math.ceil(totalSec / 600)) }, (_, idx) => {
            const startSec = idx * 600;
            const endSec = Math.min(totalSec, (idx + 1) * 600);
            return {
              index: idx,
              seconds: startSec,
              xCenterPercent: ((startSec + endSec) / 2 / totalSec) * 100,
              hitStartPercent: (startSec / totalSec) * 100,
              hitEndPercent: (endSec / totalSec) * 100,
              overlapCount: 0,
              tsNormalized: 0,
              maxChatNearPerSec: 0,
              chatNormalizedNear: 0,
              isHighlight: false,
              targetSeconds: startSec,
              targetLabel: `${formatSecondsToTimestamp(startSec)} 付近の配信シーン`,
              displayTime: formatSecondsToTimestamp(startSec),
            };
          });

    return {
      wavePoints: points,
      allTsBars: builtAllBars,
      fallbackHitZones: fallbackZones,
      effectiveDurationSeconds: totalSec,
      hasChatData: anyChat,
      maxOverlapCount: maxCount,
      multiOverlapCount: multiItems.length,
      maxChatPerSec: maxChatSpeed,
    };
  }, [data?.timestamps, data?.duration, data?.heatmapData]);

  const interactiveBars = allTsBars.length > 0 ? allTsBars : fallbackHitZones;

  const barWidth =
    allTsBars.length > 180 ? 2.6 : allTsBars.length > 80 ? 3.4 : 4.6;

  const handleSelectArchive = async (videoId: string, title?: string) => {
    setAnalyzing(true);
    setError('');
    setData(null);
    setActiveItem(null);
    setHoverPreview(null);
    setModalVideoId(videoId);
    if (title) {
      setActiveArchiveTitle(title);
      setModalVideoTitle(title);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      const res = await fetch(`/api/data?videoId=${videoId}`);
      if (res.ok) {
        const json = await res.json();
        setData(json);
        if (json.title) setModalVideoTitle(json.title);
        setAnalyzing(false);
        return;
      }

      const analyzeRes = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${videoId}` }),
      });
      const analyzeJson = await analyzeRes.json();
      if (!analyzeRes.ok) throw new Error(analyzeJson.error || 'エラーが発生しました');
      setData(analyzeJson);
      if (analyzeJson.title) setModalVideoTitle(analyzeJson.title);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'エラーが発生しました');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleOpenModal = (item: TimestampItem) => {
    setIsVideoLoaded(false);
    if (data?.videoId) {
      setModalVideoId(data.videoId);
      setModalVideoTitle(data.title || activeArchiveTitle);
    }
    setActiveItem(item);
  };

  const renderArchiveCard = (item: ArchiveItem) => {
    const isSelected = data?.videoId === item.videoId;
    const formattedDate = formatPublishedDate(item.publishedAt || item.updatedAt);
    const tsCount = item.timestampCount ?? 0;

    return (
      <div
        key={item.videoId}
        onClick={() => handleSelectArchive(item.videoId, item.title)}
        className={`group bg-white border rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col ${
          isSelected ? 'ring-2 ring-blue-500 border-blue-500' : 'hover:border-blue-300'
        }`}
      >
        <div className="aspect-video bg-gray-900 relative overflow-hidden">
          <img
            src={`https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`}
            alt={item.title}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
          />
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
            <span className="opacity-0 group-hover:opacity-100 bg-blue-600 text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full shadow transition-opacity">
              📊 見どころを解析
            </span>
          </div>
        </div>

        <div className="p-2 sm:p-3 flex-1 flex flex-col justify-between gap-1.5 sm:gap-2.5">
          <h3 className="text-[11px] sm:text-xs font-bold text-gray-800 line-clamp-2 group-hover:text-blue-600 transition-colors leading-snug sm:leading-relaxed">
            {item.title}
          </h3>

          <div className="pt-1.5 sm:pt-2 border-t border-gray-100 flex items-center justify-between text-[10px] sm:text-[11px]">
            <span className="text-gray-400 font-mono truncate">
              {formattedDate ?? '日付不明'}
            </span>
            <span
              className={`font-bold px-1.5 sm:px-2 py-0.5 rounded-full shrink-0 ${
                tsCount >= 20
                  ? 'bg-orange-100 text-orange-700'
                  : tsCount > 0
                  ? 'bg-blue-50 text-blue-700'
                  : 'bg-gray-100 text-gray-400'
              }`}
            >
              ⚡ {tsCount}件
            </span>
          </div>
        </div>
      </div>
    );
  };

  const currentModalVideoId = modalVideoId || data?.videoId || '';
  const currentModalVideoTitle =
    modalVideoTitle || data?.title || activeArchiveTitle || '無題の配信';
  const isCurrentModalBookmarked =
    Boolean(activeItem && currentModalVideoId) &&
    myBookmarks.some((b) => b.id === `${currentModalVideoId}_${activeItem!.seconds}`);

  return (
    <main className="min-h-screen bg-gray-50 text-gray-900 font-sans pb-16">
      <header className="bg-white border-b sticky top-0 z-30 shadow-sm">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center justify-between sm:justify-start gap-2 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="text-xl sm:text-2xl shrink-0">⚡</span>
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-gray-900 truncate">
                ニコすこ！｜電撃ニコ 見どころアーカイブ解析所
              </h1>
            </div>
            <span className="bg-yellow-100 text-yellow-800 text-[11px] sm:text-xs font-bold px-2 py-0.5 rounded-full shrink-0">
              {archives.length}件収録
            </span>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2">
            <span className="text-[10px] sm:text-[11px] font-mono text-gray-400 hidden md:inline">
              最終反映: {lastUpdatedTime}
            </span>

            <Link
              href="/settings"
              className="text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 rounded-full border transition-colors flex items-center gap-1 shrink-0 bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200"
            >
              <span>⚙️</span>
              <span>サイト設定</span>
            </Link>

            <button
              type="button"
              onClick={() => setIsContactModalOpen(true)}
              className="text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 rounded-full border transition-colors flex items-center gap-1 shrink-0 bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200 cursor-pointer"
            >
              <span>✉️</span>
              <span>お問い合わせ</span>
            </button>

            {!isAuthReady ? (
              <div className="h-6 w-28 bg-gray-100 rounded-full animate-pulse shrink-0" />
            ) : currentUser ? (
              <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full text-[11px]">
                <span className="text-emerald-700 font-bold truncate max-w-[140px] sm:max-w-[180px]">
                  {syncingBookmarks
                    ? '🔄 同期中...'
                    : `☁️ ${currentUser.displayName || currentUser.email}`}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-gray-500 hover:text-red-600 font-bold underline cursor-pointer shrink-0"
                >
                  ログアウト
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="text-[11px] sm:text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-2.5 sm:px-3 py-1 rounded-full transition-colors cursor-pointer shrink-0"
              >
                ☁️ ログインして同期
              </button>
            )}

            {isLocal && (
              <Link
                href="/admin"
                className="text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-1.5 rounded transition-colors"
              >
                ⚙️ データ管理 (/admin)
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-3 sm:px-4 pt-4 sm:pt-6 space-y-6 sm:space-y-8">
        {siteSettings.showIchinikoCard && (
          <IchinikoCard
            onPlayTimestamp={handlePlayIchinikoClip}
            onOpenArchive={(videoId: string, title?: string) =>
              handleSelectArchive(videoId, title)
            }
            bookmarkedClipIds={myBookmarks.map((b) => b.id)}
            onToggleBookmark={(payload) =>
              toggleBookmarkForTarget(payload.videoId, payload.videoTitle, {
                time: payload.time,
                seconds: payload.seconds,
                label: payload.label,
              })
            }
          />
        )}

        {(data || analyzing || error) && (
          <section className="bg-white border rounded-xl p-4 sm:p-5 shadow-sm">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-600 p-3 rounded-lg text-sm font-bold">
                ⚠️ {error}
              </div>
            )}

            {analyzing && (
              <div className="py-8 flex flex-col items-center justify-center text-gray-500 gap-2">
                <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-sm font-bold">コメントとチャット欄から見どころを集計中...</p>
              </div>
            )}

            {(data || analyzing) && (
              <div className="space-y-4 sm:space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-base sm:text-lg text-gray-900 leading-snug">
                      {data?.title ||
                        activeArchiveTitle ||
                        (analyzing ? '配信情報を読み込み中...' : 'タイトル不明')}
                    </h3>
                    <p className="text-[11px] sm:text-xs text-gray-500 mt-1">
                      {data ? (
                        (() => {
                          const rawPublishedAt =
                            data.publishedAt ??
                            archives.find((a) => a.videoId === data.videoId)?.publishedAt;
                          const formattedDate = formatPublishedDate(rawPublishedAt);
                          const effectiveDuration =
                            data.duration > 0
                              ? data.duration
                              : data.heatmapData && data.heatmapData.length > 0
                              ? data.heatmapData[data.heatmapData.length - 1].minute * 60
                              : 0;
                          const hours = Math.floor(effectiveDuration / 3600);
                          const mins = Math.floor((effectiveDuration % 3600) / 60);
                          return (
                            <>
                              {formattedDate && <>配信日: {formattedDate} ／ </>}
                              総時間: {hours}時間{mins}分 ／ 抽出タイムスタンプ:{' '}
                              <span className="font-bold text-blue-600">
                                {data.timestamps.length}件
                              </span>
                            </>
                          );
                        })()
                      ) : (
                        'データを解析中...'
                      )}
                    </p>
                  </div>
                  <button
                    onClick={() => setData(null)}
                    className="text-xs text-gray-400 hover:text-gray-600 self-end sm:self-center cursor-pointer shrink-0"
                  >
                    ✕ 解析結果を閉じる
                  </button>
                </div>

                {data && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 sm:p-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 mb-2">
                      <h4 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                        <span>📈 配信の盛り上がり推移</span>
                        <span className="text-[10px] font-normal text-slate-500">
                          （全{allTsBars.length}件
                          {multiOverlapCount > 0 ? `／うち重複${multiOverlapCount}箇所` : ''}）
                        </span>
                      </h4>
                      <span className="text-[10px] sm:text-[11px] text-slate-400 font-normal">
                        クリックするとその付近の動画が開きます
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-2.5 py-1.5 rounded bg-white border border-slate-200 text-[10px] sm:text-[11px]">
                      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                        <button
                          type="button"
                          onClick={() => setShowTsLine((prev) => !prev)}
                          className={`flex items-center gap-1.5 px-2 py-0.5 rounded border transition-opacity cursor-pointer ${
                            showTsLine
                              ? 'border-red-200 bg-red-50/70 text-slate-800 opacity-100'
                              : 'border-slate-200 bg-slate-50 text-slate-400 opacity-50'
                          }`}
                          title="クリックでタイムスタンプ棒グラフの表示/非表示を切り替え"
                        >
                          <span className="w-2.5 h-3 rounded-[2px] bg-[#DC2626] inline-block" />
                          <span className="font-bold">赤棒：全タイムスタンプ</span>
                          <span className="text-slate-500 hidden md:inline">
                            （1件はやや薄め・重複は濃く高く）
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowChatLine((prev) => !prev)}
                          className={`flex items-center gap-1.5 px-2 py-0.5 rounded border transition-opacity cursor-pointer ${
                            showChatLine
                              ? 'border-sky-200 bg-sky-50/60 text-slate-700 opacity-100'
                              : 'border-slate-200 bg-slate-50 text-slate-400 opacity-50'
                          }`}
                          title="クリックでライブチャット量線の表示/非表示を切り替え"
                        >
                          <span className="w-3 h-[2.5px] rounded-full bg-[#38BDF8] inline-block" />
                          <span className="font-bold">青線：ライブチャット量（毎分）</span>
                          <span className="text-slate-500 hidden md:inline">
                            {hasChatData ? '（チャット速度・個/sec.）' : '（データなし）'}
                          </span>
                        </button>
                      </div>

                      <span className="text-[10px] text-slate-400 hidden sm:inline">
                        凡例クリックで表示ON/OFF
                      </span>
                    </div>

                    <div className="min-h-[26px] mb-1.5 px-2.5 py-1 rounded bg-white border border-slate-200 text-[11px] flex items-center justify-between gap-2">
                      {hoverPreview ? (
                        <>
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-bold text-[#DC2626] shrink-0">
                              {hoverPreview.displayTime}
                            </span>
                            <span className="font-bold text-slate-800 truncate">
                              {hoverPreview.targetLabel}
                            </span>
                            {hoverPreview.overlapCount >= 2 && (
                              <span className="bg-orange-100 text-orange-700 text-[10px] px-1.5 py-0.2 rounded-full font-bold shrink-0">
                                🔥 {hoverPreview.overlapCount}人設定
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {hasChatData && hoverPreview.maxChatNearPerSec > 0 && (
                              <span className="text-[10px] text-slate-500 hidden sm:inline font-mono">
                                チャット {hoverPreview.maxChatNearPerSec.toFixed(1)}個/sec.
                              </span>
                            )}
                            <span className="text-[10px] text-[#DC2626] font-bold">
                              クリックで再生 ↗
                            </span>
                          </div>
                        </>
                      ) : (
                        <span className="text-slate-400">
                          グラフの上をなぞるかタップするとシーン名が出て、クリックで動画再生できます
                        </span>
                      )}
                    </div>

                    <div className="flex items-stretch gap-1.5">
                      {showTsLine && allTsBars.length > 0 && (
                        <div className="flex flex-col justify-between text-[9px] sm:text-[10px] font-mono text-[#DC2626]/80 py-0.5 select-none shrink-0 text-right w-8 sm:w-9">
                          <span>{maxOverlapCount}人</span>
                          <span>
                            {maxOverlapCount > 1 ? Math.max(1, Math.round(maxOverlapCount / 2)) : 1}人
                          </span>
                          <span>0</span>
                        </div>
                      )}

                      <div className="relative flex-1 h-24 sm:h-28 bg-white border border-slate-200 rounded overflow-visible select-none">
                        <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-slate-100 pointer-events-none" />

                        <svg
                          viewBox="0 0 1000 100"
                          preserveAspectRatio="none"
                          className="w-full h-full block pointer-events-none"
                        >
                          {showChatLine && wavePoints.length > 0 && (
                            <>
                              <path
                                d={(() => {
                                  const coords = wavePoints.map((pt) => {
                                    const x = (pt.xPercent / 100) * 1000;
                                    const y = 96 - pt.chatNormalized * 78;
                                    return { x, y };
                                  });
                                  const line = coords
                                    .map(
                                      (c, idx) =>
                                        `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`
                                    )
                                    .join(' ');
                                  return `${line} L 1000 100 L 0 100 Z`;
                                })()}
                                fill="rgba(56, 189, 248, 0.10)"
                              />
                              <path
                                d={wavePoints
                                  .map((pt, idx) => {
                                    const x = (pt.xPercent / 100) * 1000;
                                    const y = 96 - pt.chatNormalized * 78;
                                    return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                                  })
                                  .join(' ')}
                                fill="none"
                                stroke="rgb(56, 189, 248)"
                                strokeWidth="1.5"
                              />
                            </>
                          )}

                          {showTsLine &&
                            allTsBars.map((bar) => {
                              const barHeight = Math.max(4, bar.tsNormalized * 78);
                              const centerX = (bar.xCenterPercent / 100) * 1000;
                              const xPos = Math.max(
                                0,
                                Math.min(1000 - barWidth, centerX - barWidth / 2)
                              );
                              const yPos = 96 - barHeight;
                              const isHovered = hoverPreview?.barIndex === bar.index;
                              const isMulti = bar.overlapCount >= 2;

                              return (
                                <g key={`bar_group_${bar.index}`}>
                                  {isHovered && (
                                    <rect
                                      x={xPos}
                                      y={0}
                                      width={barWidth}
                                      height={100}
                                      fill="rgba(255, 0, 0, 0.16)"
                                    />
                                  )}
                                  <rect
                                    x={xPos}
                                    y={yPos}
                                    width={barWidth}
                                    height={barHeight}
                                    rx="1"
                                    fill={
                                      isHovered
                                        ? '#FF0000'
                                        : isMulti
                                        ? 'rgba(220, 38, 38, 0.90)'
                                        : 'rgba(220, 38, 38, 0.72)'
                                    }
                                  />
                                </g>
                              );
                            })}
                        </svg>

                        <div className="absolute inset-0 pointer-events-none z-20">
                          {(() => {
                            const candidates = allTsBars
                              .filter((b) => b.isHighlight)
                              .sort(
                                (a, b) =>
                                  b.maxChatNearPerSec - a.maxChatNearPerSec ||
                                  b.overlapCount - a.overlapCount
                              );
                            const picked: AllTsBar[] = [];
                            for (const c of candidates) {
                              if (picked.every((x) => Math.abs(x.seconds - c.seconds) >= 1800)) {
                                picked.push(c);
                              }
                              if (picked.length >= 2) break;
                            }
                            const pickedIdx = new Set(picked.map((x) => x.index));
                            return allTsBars.map((bar) => {
                              if (!pickedIdx.has(bar.index)) return null;
                              const topNorm = Math.max(
                                showTsLine ? bar.tsNormalized : 0.06,
                                showChatLine ? bar.chatNormalizedNear : 0.06
                              );
                              const topPercent = Math.max(0, 96 - topNorm * 78 - 14);
                              return (
                                <button
                                  key={`hl_${bar.index}`}
                                  type="button"
                                  onClick={() => {
                                    setModalVideoId(data.videoId);
                                    setModalVideoTitle(data.title || activeArchiveTitle);
                                    setActiveItem({
                                      time: bar.displayTime,
                                      seconds: bar.targetSeconds,
                                      label: bar.targetLabel,
                                      source: '盛り上がり推移',
                                      authors: ['集計'],
                                      count: Math.max(1, bar.overlapCount),
                                    });
                                    setIsVideoLoaded(false);
                                  }}
                                  onMouseEnter={() =>
                                    setHoverPreview({
                                      displayTime: bar.displayTime,
                                      targetLabel: bar.targetLabel,
                                      targetSeconds: bar.targetSeconds,
                                      overlapCount: bar.overlapCount,
                                      maxChatNearPerSec: bar.maxChatNearPerSec,
                                      isHighlight: bar.isHighlight,
                                      barIndex: bar.index,
                                    })
                                  }
                                  aria-label={`${bar.displayTime} ${bar.targetLabel} を再生`}
                                  style={{
                                    left: `${bar.xCenterPercent}%`,
                                    top: `${topPercent}%`,
                                    transform: 'translate(-50%, -50%)',
                                  }}
                                  className="absolute pointer-events-auto z-20 p-1 sm:p-1.5 rounded-full hover:scale-125 active:scale-95 transition-transform cursor-pointer focus:outline-none"
                                >
                                  <img
                                    src="/lottie/highlight-icon.png"
                                    alt="ここ注目"
                                    className="w-5 h-5 sm:w-6 sm:h-6 object-contain drop-shadow-sm select-none pointer-events-none"
                                  />
                                </button>
                              );
                            });
                          })()}
                        </div>

                        <div className="absolute inset-0">
                          {interactiveBars.map((bar) => {
                            const widthPct = Math.max(
                              0.25,
                              bar.hitEndPercent - bar.hitStartPercent
                            );
                            return (
                              <button
                                key={bar.index}
                                type="button"
                                style={{
                                  left: `${bar.hitStartPercent}%`,
                                  width: `${widthPct}%`,
                                }}
                                onMouseEnter={() =>
                                  setHoverPreview({
                                    displayTime: bar.displayTime,
                                    targetLabel: bar.targetLabel,
                                    targetSeconds: bar.targetSeconds,
                                    overlapCount: bar.overlapCount,
                                    maxChatNearPerSec: bar.maxChatNearPerSec,
                                    isHighlight: bar.isHighlight,
                                    barIndex: bar.index,
                                  })
                                }
                                onMouseLeave={() =>
                                  setHoverPreview((prev) =>
                                    prev?.barIndex === bar.index ? null : prev
                                  )
                                }
                                onFocus={() =>
                                  setHoverPreview({
                                    displayTime: bar.displayTime,
                                    targetLabel: bar.targetLabel,
                                    targetSeconds: bar.targetSeconds,
                                    overlapCount: bar.overlapCount,
                                    maxChatNearPerSec: bar.maxChatNearPerSec,
                                    isHighlight: bar.isHighlight,
                                    barIndex: bar.index,
                                  })
                                }
                                onBlur={() =>
                                  setHoverPreview((prev) =>
                                    prev?.barIndex === bar.index ? null : prev
                                  )
                                }
                                onClick={() => {
                                  setModalVideoId(data.videoId);
                                  setModalVideoTitle(data.title || activeArchiveTitle);
                                  setActiveItem({
                                    time: bar.displayTime,
                                    seconds: bar.targetSeconds,
                                    label: bar.targetLabel,
                                    source: '盛り上がり推移',
                                    authors: ['集計'],
                                    count: Math.max(1, bar.overlapCount),
                                  });
                                  setIsVideoLoaded(false);
                                }}
                                aria-label={`${bar.displayTime} ${bar.targetLabel} を再生`}
                                className="absolute top-0 h-full cursor-pointer focus:outline-none bg-transparent"
                              />
                            );
                          })}
                        </div>
                      </div>

                      {showChatLine && hasChatData && (
                        <div className="flex flex-col justify-between text-[9px] sm:text-[10px] font-mono text-[#0EA5E9]/75 py-0.5 select-none shrink-0 text-left w-12 sm:w-14">
                          <span>{maxChatPerSec.toFixed(1)}/s</span>
                          <span>{(maxChatPerSec / 2).toFixed(1)}/s</span>
                          <span>0個/s</span>
                        </div>
                      )}
                    </div>

                    <div className="flex justify-between text-[10px] sm:text-[11px] text-slate-400 mt-1 px-1 font-mono">
                      <span>0:00</span>
                      <span>{formatDurationAxisLabel(effectiveDurationSeconds / 2)}</span>
                      <span>{formatDurationAxisLabel(effectiveDurationSeconds)}</span>
                    </div>
                  </div>
                )}

                {data && (
                  <div className="border rounded-lg divide-y bg-white max-h-[340px] sm:max-h-[380px] overflow-y-auto">
                    {data.timestamps.length === 0 ? (
                      <p className="p-4 text-sm text-gray-500">
                        タイムスタンプが見つかりませんでした
                      </p>
                    ) : (
                      data.timestamps.map((item, idx) => {
                        const authorName = item.authors?.[0] || '視聴者';
                        const count = item.count || 1;
                        const otherCount = count - 1;

                        return (
                          <div
                            key={idx}
                            className="p-2.5 sm:p-3 flex items-center gap-2.5 sm:gap-3 text-xs sm:text-sm hover:bg-blue-50 transition-colors"
                          >
                            <span
                              onClick={() => handleOpenModal(item)}
                              className="font-mono font-bold text-blue-600 w-14 sm:w-16 shrink-0 cursor-pointer hover:underline"
                            >
                              {item.time}
                            </span>
                            <span
                              onClick={() => handleOpenModal(item)}
                              className="flex-1 flex flex-wrap items-center gap-1.5 sm:gap-2 cursor-pointer"
                            >
                              <span>{item.label}</span>
                              {count > 1 && (
                                <span className="bg-orange-100 text-orange-700 text-[11px] sm:text-xs px-2 sm:px-2.5 py-0.5 rounded-full font-bold shrink-0">
                                  🔥 {count}人設定
                                </span>
                              )}
                            </span>
                            <span className="text-xs text-gray-400 shrink-0 hidden sm:inline">
                              [{item.source}: {authorName} {otherCount > 0 ? `他${otherCount}人` : ''}]
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <h2 className="text-base font-extrabold text-gray-800 flex items-center gap-2">
              <span>🎬</span>
              <span>
                {selectedCategory === 'bookmarks'
                  ? '⭐ マイ切り抜きポイント一覧'
                  : 'アーカイブ一覧'}
              </span>
              <span className="text-xs font-normal text-gray-500">
                {selectedCategory === 'bookmarks'
                  ? `${myBookmarks.length}件保存中`
                  : `${filteredArchives.length}件表示中`}
              </span>
            </h2>

            {selectedCategory !== 'bookmarks' && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                <div className="relative w-full sm:w-80">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs pointer-events-none">
                    🔍
                  </span>
                  <input
                    type="text"
                    value={timestampQuery}
                    onChange={(e) => setTimestampQuery(e.target.value)}
                    placeholder="気になるワードを検索... (神プレー/悲鳴/🌴🌴)"
                    className="border border-gray-300 bg-white pl-8 pr-8 py-2 sm:py-1.5 rounded-lg text-sm w-full focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {timestampQuery && (
                    <button
                      type="button"
                      onClick={() => setTimestampQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs cursor-pointer"
                      aria-label="検索クリア"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <select
                  value={sortOrder}
                  onChange={(e) =>
                    setSortOrder(e.target.value as 'newest' | 'oldest' | 'timestamps')
                  }
                  className="border border-gray-300 bg-white px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-bold text-gray-700 shrink-0"
                >
                  <option value="newest">新しい順</option>
                  <option value="oldest">古い順</option>
                  <option value="timestamps">タイムスタンプが多い順</option>
                </select>
              </div>
            )}
          </div>

          {timestampQuery.trim() !== '' && selectedCategory !== 'bookmarks' && (
            <div className="bg-white border-2 border-blue-200 rounded-xl p-3.5 sm:p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-bold text-gray-800 flex flex-wrap items-center gap-1.5">
                  <span>🔎</span>
                  <span>「{timestampQuery.trim()}」の検索結果</span>
                  <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-extrabold">
                    {crossTimestampTotal}件ヒット
                  </span>
                </div>
                <span className="text-[11px] text-gray-400 font-mono">
                  読込済: {indexedCount}配信
                </span>
              </div>

              {crossTimestampHits.length === 0 ? (
                <p className="text-xs text-gray-500 py-3">
                  該当するタイムスタンプは見つかりませんでした（まだ読込中の配信がある場合は数秒後に再表示されます）。
                </p>
              ) : (
                <>
                  {crossTimestampTotal > crossTimestampHits.length && (
                    <p className="text-[11px] text-gray-400">
                      件数が多いため上位{crossTimestampHits.length}件を表示しています。
                    </p>
                  )}
                  <div className="divide-y border rounded-lg max-h-[340px] overflow-y-auto">
                    {crossTimestampHits.map((hit, idx) => (
                      <div
                        key={`${hit.videoId}_${hit.item.seconds}_${idx}`}
                        onClick={() => handleOpenCrossHit(hit)}
                        className="p-2.5 sm:p-3 hover:bg-blue-50 transition-colors cursor-pointer flex items-start sm:items-center justify-between gap-2.5 sm:gap-3 text-xs sm:text-sm"
                      >
                        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                          <span className="font-mono font-bold text-blue-600 shrink-0">
                            ▶ {hit.item.time}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-gray-900 break-words flex flex-wrap items-center gap-1.5">
                              <span>{renderHighlightedLabel(hit.item.label, deferredQuery)}</span>
                              {(hit.item.count || 1) > 1 && (
                                <span className="bg-orange-100 text-orange-700 text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full font-bold">
                                  🔥 {hit.item.count}人設定
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-gray-500 truncate mt-0.5">
                              {hit.videoTitle}
                              {formatPublishedDate(hit.publishedAt) && (
                                <span className="ml-2 font-mono text-gray-400">
                                  ({formatPublishedDate(hit.publishedAt)})
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-blue-600 shrink-0">
                          再生 ↗
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="bg-white border rounded-xl p-3.5 sm:p-4 shadow-sm space-y-3">
            <div className="text-xs font-bold text-gray-500 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsCategoryMenuOpen((prev) => !prev)}
                className="flex items-center gap-1.5 text-left hover:text-gray-800 transition-colors cursor-pointer"
              >
                <span>📂 カテゴリ・シリーズで絞り込み</span>
                <span className="hidden sm:inline text-[11px] font-normal text-gray-400">
                  （{isCategoryMenuOpen ? 'クリックで閉じる' : 'クリックで開く'}）
                </span>
              </button>

              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                {selectedCategory !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className="text-blue-600 hover:underline text-xs cursor-pointer"
                  >
                    ✕ 解除
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsCategoryMenuOpen((prev) => !prev)}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-[11px] px-2.5 py-1 rounded-md transition-colors cursor-pointer"
                >
                  {isCategoryMenuOpen ? '▲ 閉じる' : '▼ 一覧を開く'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`text-xs font-bold px-3 py-1.5 rounded-full transition-all cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-blue-600 text-white shadow'
                    : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                }`}
              >
                すべて ({archives.length})
              </button>

              <button
                type="button"
                onClick={() => setSelectedCategory('bookmarks')}
                className={`text-xs font-bold px-3 py-1.5 rounded-full transition-all flex items-center gap-1.5 cursor-pointer ${
                  selectedCategory === 'bookmarks'
                    ? 'bg-amber-500 text-white shadow'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                }`}
              >
                <img
                  src="/lottie/nicosuko_bookmark_on_picture.png"
                  alt="マイ切り抜きポイント"
                  className="w-4 h-4 object-contain select-none pointer-events-none"
                />
                マイ切り抜きポイント ({myBookmarks.length})
              </button>

              {!isCategoryMenuOpen &&
                selectedCategory !== 'all' &&
                selectedCategory !== 'bookmarks' && (
                  <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-blue-600 text-white shadow flex items-center gap-1.5">
                    <span>選択中: {selectedCategory}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('all')}
                      className="hover:text-blue-200 cursor-pointer"
                      aria-label="絞り込み解除"
                    >
                      ✕
                    </button>
                  </span>
                )}
            </div>

            {isCategoryMenuOpen && (
              <div className="space-y-3.5 pt-2 border-t border-gray-100">
                {groupedCategorySections.map((group) => {
                  if (group.categories.length === 0) return null;

                  return (
                    <div key={group.title} className="space-y-1.5">
                      <div className="flex items-center gap-2 text-[11px] font-extrabold text-gray-600">
                        <span className="shrink-0">{group.title}</span>
                        <span className="h-[1px] flex-1 bg-gray-200" />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {group.categories.map((cat) => {
                          const count = archives.filter(
                            (item) => normalizeLegacyCategoryName(getCategory(item)) === cat
                          ).length;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setSelectedCategory(cat)}
                              className={`text-xs font-bold px-3 py-1.5 rounded-full transition-all cursor-pointer ${
                                selectedCategory === cat
                                  ? 'bg-blue-600 text-white shadow'
                                  : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                              }`}
                            >
                              {cat} ({count})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {selectedCategory === 'bookmarks' && isAuthReady && !currentUser && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <p className="text-blue-900">
                💡 現在は<strong>このブラウザ内のみ</strong>に保存されています。Googleまたはメールアドレスでログインすると、スマホとPCでデータを統一できます。
              </p>
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                ☁️ ログインして同期する
              </button>
            </div>
          )}

          {selectedCategory === 'bookmarks' && myBookmarks.length > 0 && (
            <>
              <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-3 shadow-sm space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-amber-900">
                    📁 ファイル一覧（自分で作成・整理）
                  </span>
                  {!isCreatingFolder && (
                    <button
                      type="button"
                      onClick={() => setIsCreatingFolder(true)}
                      className="bg-amber-500 hover:bg-amber-600 text-white font-bold px-3 py-1 rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      ＋ ファイル新規作成
                    </button>
                  )}
                </div>

                {isCreatingFolder && (
                  <div
                    className={
                      isClosingFolder
                        ? 'fixed inset-0 z-50 flex items-center justify-center p-4 transition-opacity duration-300 ease-in bg-black/0 opacity-0 pointer-events-none'
                        : 'fixed inset-0 z-50 flex items-center justify-center p-4 transition-opacity duration-200 ease-out bg-black/40 backdrop-blur-[1px] opacity-100'
                    }
                    onClick={triggerCloseFolderModal}
                  >
                    <div
                      className={
                        isClosingFolder
                          ? 'bg-white border border-amber-200 rounded-2xl shadow-xl w-full max-w-md p-4 space-y-3 text-xs transition-all duration-300 ease-in opacity-0 translate-y-8'
                          : 'bg-white border border-amber-200 rounded-2xl shadow-xl w-full max-w-md p-4 space-y-3 text-xs transition-all duration-200 ease-out opacity-100 translate-y-0'
                      }
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                        <span className="font-bold text-sm text-amber-900">
                          📁 新しいファイルを作成
                        </span>
                        <button
                          type="button"
                          onClick={triggerCloseFolderModal}
                          aria-label="閉じる"
                          className="text-gray-400 hover:text-gray-700 font-bold px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>

                      <div className="space-y-1">
                        <label className="block font-bold text-gray-700">ファイルタイトル</label>
                        <input
                          type="text"
                          value={newFolderName}
                          onChange={(e) => setNewFolderName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleAddBookmarkFolder();
                            }
                          }}
                          placeholder="例：神リアクション集、切り抜き候補A"
                          className="w-full border border-amber-300 bg-white rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                          autoFocus
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block font-bold text-gray-700">説明文（任意）</label>
                        <textarea
                          rows={2}
                          value={newFolderDesc}
                          onChange={(e) => setNewFolderDesc(e.target.value)}
                          placeholder="このファイルの用途やメモを書いてね"
                          className="w-full border border-amber-300 bg-white rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                      </div>

                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={triggerCloseFolderModal}
                          className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                        >
                          キャンセル
                        </button>
                        <button
                          type="button"
                          onClick={handleAddBookmarkFolder}
                          disabled={!newFolderName.trim() || isClosingFolder}
                          className="bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white font-bold px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                        >
                          作成する
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedBookmarkFolder('all')}
                    className={
                      selectedBookmarkFolder === 'all'
                        ? 'px-2.5 py-1 rounded-full font-bold transition-colors cursor-pointer bg-amber-500 text-white'
                        : 'px-2.5 py-1 rounded-full font-bold transition-colors cursor-pointer bg-white hover:bg-amber-100 text-gray-700 border border-gray-200'
                    }
                  >
                    すべて ({myBookmarks.length})
                  </button>
                  {Array.from(
                    new Set([
                      ...bookmarkFolders,
                      ...myBookmarks.map((b) => (b.folder || '').trim()).filter(Boolean),
                    ])
                  ).map((folderName) => (
                    <span
                      key={folderName}
                      className={
                        selectedBookmarkFolder === folderName
                          ? 'inline-flex items-center gap-1 rounded-full font-bold transition-colors bg-amber-500 text-white'
                          : 'inline-flex items-center gap-1 rounded-full font-bold transition-colors bg-white hover:bg-amber-100 text-amber-900 border border-amber-200'
                      }
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedBookmarkFolder(folderName)}
                        className="pl-2.5 pr-1 py-1 cursor-pointer"
                      >
                        📁 {folderName} (
                        {myBookmarks.filter((b) => (b.folder || '').trim() === folderName).length})
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteBookmarkFolder(folderName);
                        }}
                        title={`${folderName} を削除`}
                        aria-label={`${folderName} を削除`}
                        className="pr-2 py-1 text-[10px] opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>

                {selectedBookmarkFolder !== 'all' && folderDescriptions[selectedBookmarkFolder] && (
                  <p className="text-[11px] text-amber-900/90 bg-white/80 border border-amber-200/70 rounded-lg px-2.5 py-1.5">
                    {folderDescriptions[selectedBookmarkFolder]}
                  </p>
                )}
              </div>

              <div className="bg-white border rounded-xl p-3 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-gray-700 select-none">
                  <input
                    type="checkbox"
                    checked={
                      selectedBookmarkIds.length === myBookmarks.length && myBookmarks.length > 0
                    }
                    onChange={toggleSelectAllBookmarks}
                    className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer"
                  />
                  すべて選択 ({selectedBookmarkIds.length} / {myBookmarks.length}件 選択中)
                </label>

                <button
                  type="button"
                  disabled={selectedBookmarkIds.length === 0}
                  onClick={handleBulkRemoveBookmarks}
                  className="bg-red-50 hover:bg-red-100 text-red-600 font-bold px-3 py-1.5 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1"
                >
                  🗑️ 選択した項目を一括削除 ({selectedBookmarkIds.length}件)
                </button>
              </div>
            </>
          )}

          {selectedCategory === 'bookmarks' ? (
            myBookmarks.length === 0 ? (
              <div className="bg-white border rounded-xl p-10 sm:p-12 text-center text-gray-500 text-sm space-y-2">
                <p className="font-bold text-base">⭐ マイ切り抜きポイントはまだありません</p>
                <p className="text-xs text-gray-400">
                  配信を解析したときに、タイムスタンプの横にある切り抜きポイントボタンを押すとここに保存されます！
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleBookmarks.map((clip) => {
                  const isChecked = selectedBookmarkIds.includes(clip.id);
                  const isDismissing = dismissingBookmarkIds.includes(clip.id);
                  return (
                    <div
                      key={clip.id}
                      className={`bg-white border rounded-xl shadow-sm p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 transition-all duration-300 ease-out ${
                        isDismissing
                          ? 'opacity-0 -translate-y-4 pointer-events-none'
                          : isChecked
                          ? 'opacity-100 translate-y-0 bg-blue-50/40'
                          : 'opacity-100 translate-y-0 hover:bg-amber-50/50'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectBookmark(clip.id)}
                          className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer mt-1 sm:mt-0 shrink-0"
                        />

                        <img
                          src={`https://i.ytimg.com/vi/${clip.videoId}/mqdefault.jpg`}
                          alt={clip.videoTitle}
                          className="w-24 sm:w-28 aspect-video object-cover rounded shrink-0 bg-gray-900 cursor-pointer"
                          onClick={() => handleSelectArchive(clip.videoId, clip.videoTitle)}
                        />
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                            <span
                              onClick={() => {
                                handlePlayIchinikoClip({
                                  videoId: clip.videoId,
                                  videoTitle: clip.videoTitle,
                                  time: clip.time,
                                  seconds: clip.seconds,
                                  label: clip.label,
                                });
                              }}
                              className="font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded cursor-pointer hover:underline text-xs"
                            >
                              ▶ {clip.time} から再生
                            </span>
                            <span className="text-[10px] text-gray-400">{clip.createdAt}</span>
                          </div>
                          <h4 className="text-xs font-extrabold text-gray-800 line-clamp-1">
                            {clip.label}
                          </h4>
                          <p className="text-[11px] text-gray-500 line-clamp-1">
                            動画: {clip.videoTitle}
                          </p>
                          <div className="pt-1 flex flex-wrap items-center gap-2">
                            <select
                              value={clip.folder || ''}
                              onChange={(e) =>
                                updateBookmarkMeta(clip.id, { folder: e.target.value })
                              }
                              className="border border-gray-200 bg-gray-50 rounded-md px-2 py-0.5 text-[11px] font-bold text-gray-700 cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-400"
                              aria-label="所属ファイル"
                            >
                              <option value="">📁 未分類</option>
                              {Array.from(
                                new Set([
                                  ...bookmarkFolders,
                                  ...myBookmarks.map((b) => (b.folder || '').trim()).filter(Boolean),
                                ])
                              ).map((fName) => (
                                <option key={fName} value={fName}>
                                  📁 {fName}
                                </option>
                              ))}
                            </select>
                            {openMemoId !== clip.id && clip.memo && (
                              <span className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200/80 rounded px-2 py-0.5 truncate max-w-full">
                                📝 {clip.memo}
                              </span>
                            )}
                          </div>
                          {openMemoId === clip.id && (
                            <div className="pt-1.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                              <input
                                type="text"
                                value={memoDraft}
                                onChange={(e) => setMemoDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    updateBookmarkMeta(clip.id, { memo: memoDraft.trim() });
                                    setOpenMemoId(null);
                                  }
                                }}
                                placeholder="説明メモを入力（例：神リアクション、切り抜き冒頭で使う）"
                                className="flex-1 border border-gray-300 rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                                autoFocus
                              />
                              <div className="flex items-center gap-1 justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateBookmarkMeta(clip.id, { memo: memoDraft.trim() });
                                    setOpenMemoId(null);
                                  }}
                                  className="bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                >
                                  保存
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setOpenMemoId(null)}
                                  className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs px-2 py-1 rounded-lg transition-colors cursor-pointer"
                                >
                                  キャンセル
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={(e) => removeBookmark(clip.id, e)}
                          title="マイ切り抜きポイントから解除"
                          aria-label="マイ切り抜きポイントから解除"
                          className="p-1.5 rounded-lg hover:bg-amber-50 transition-transform active:scale-90 cursor-pointer"
                        >
                          <img
                            src="/lottie/nicosuko_bookmark_on_picture.png"
                            alt="マイ切り抜きポイント解除"
                            className="w-6 h-6 object-contain select-none"
                          />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : loadingArchives ? (
            <div className="text-center py-12 text-gray-400 text-sm">
              アーカイブを読み込み中...
            </div>
          ) : filteredArchives.length === 0 ? (
            <div className="bg-white border rounded-xl p-8 text-center text-gray-500 text-sm">
              該当するアーカイブが見つかりませんでした。
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
              {filteredArchives.map((item) => renderArchiveCard(item))}
            </div>
          )}
        </section>
      </div>

      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />

      <ContactModal
        isOpen={isContactModalOpen}
        onClose={() => setIsContactModalOpen(false)}
      />

      {activeItem && currentModalVideoId && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-xl overflow-hidden animate-fadeIn">
            <div className="flex justify-between items-center bg-gray-900 text-white px-3.5 sm:px-4 py-2.5 sm:py-3 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-blue-400 font-bold text-xs sm:text-sm shrink-0">
                  {activeItem.time}
                </span>
                <span className="text-xs sm:text-sm truncate">{activeItem.label}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <BookmarkButton
                  key={`top_${currentModalVideoId}_${activeItem.seconds}`}
                  initialBookmarked={isCurrentModalBookmarked}
                  onToggle={() =>
                    toggleBookmarkForTarget(currentModalVideoId, currentModalVideoTitle, {
                      time: activeItem.time,
                      seconds: activeItem.seconds,
                      label: activeItem.label,
                    })
                  }
                />
                <button
                  onClick={() => setActiveItem(null)}
                  className="text-gray-400 hover:text-white text-lg sm:text-xl font-bold px-2 py-0.5 rounded hover:bg-gray-800 transition-colors cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="aspect-video bg-black relative">
              {!isVideoLoaded && (
                <div className="absolute inset-0 bg-gray-900 flex flex-col items-center justify-center text-white z-10 gap-3">
                  <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-xs sm:text-sm font-bold tracking-wide">
                    もうすぐ再生されるよ！待っててね！
                  </p>
                </div>
              )}
              <iframe
                ref={youtubeIframeRef}
                src={`https://www.youtube.com/embed/${currentModalVideoId}?start=${activeItem.seconds}&autoplay=1&enablejsapi=1`}
                title={activeItem.label}
                className="w-full h-full"
                onLoad={handleYouTubeIframeLoad}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>

            <div className="bg-gray-900 text-white px-3 sm:px-4 py-2.5 border-t border-gray-800 flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={handleRewindToTimestampStart}
                className="bg-gray-800 hover:bg-gray-700 active:scale-95 text-gray-100 font-bold px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 shrink-0"
                title={`開始位置（${activeItem.time}）へ巻き戻し`}
              >
                <span>⏮</span>
                <span>初めへ ({activeItem.time})</span>
              </button>

              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => handleSeekRelative(-5)}
                  className="bg-blue-600 hover:bg-blue-500 active:scale-95 text-white font-bold px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                >
                  ⏪ -5秒
                </button>

                <span className="font-mono text-[11px] sm:text-xs text-gray-300 px-1.5 min-w-[54px] text-center">
                  {formatSecondsToTimestamp(displayPlayerSeconds)}
                </span>

                <button
                  type="button"
                  onClick={() => handleSeekRelative(5)}
                  className="bg-blue-600 hover:bg-blue-500 active:scale-95 text-white font-bold px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                >
                  +5秒 ⏩
                </button>
                <BookmarkButton
                  key={`bottom_${currentModalVideoId}_${activeItem.seconds}`}
                  initialBookmarked={isCurrentModalBookmarked}
                  onToggle={() =>
                    toggleBookmarkForTarget(currentModalVideoId, currentModalVideoTitle, {
                      time: activeItem.time,
                      seconds: activeItem.seconds,
                      label: activeItem.label,
                    })
                  }
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}