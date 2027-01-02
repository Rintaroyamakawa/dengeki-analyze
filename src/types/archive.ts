export const SERIES_OPTIONS = [
  'マリオシリーズ',
  'ゼルダの伝説シリーズ',
  'ポケモンシリーズ',
  'その他',
] as const;

export type SeriesOption = (typeof SERIES_OPTIONS)[number];

export type ArchiveTopHighlight = {
  seconds: number;
  time: string;
  label: string;
  count: number;
  chatPeak: number;
  chatSpike: number;
};

export type ArchiveItem = {
  videoId: string;
  title: string;
  publishedAt: string | null;
  updatedAt: string;
  collectedAt?: string;
  timestampCount: number;
  category?: string;
  categories?: string[];
  duration?: number;
  maxChatPerMin?: number;
  avgChatPerMin?: number;
  topHighlight?: ArchiveTopHighlight | null;
};

export type MoodTagId = 'godplay' | 'scream' | 'voice' | 'sing' | 'pon' | 'cute';

export type TimestampItem = {
  time: string;
  seconds: number;
  label: string;
  source: string;
  authors: string[];
  count: number;
  /** AI文脈分類で付与された気分タグ（[] = 該当なし判定済み / undefined = 未分類） */
  moods?: MoodTagId[];
};

export type HeatmapItem = {
  minute: number;
  timeLabel: string;
  count: number;
  targetSeconds?: number;
  targetLabel?: string;
};

export type ArchiveDetail = {
  videoId: string;
  title: string;
  publishedAt?: string | null;
  duration: number;
  timestamps: TimestampItem[];
  heatmapData: HeatmapItem[];
  /** 裏処理用：10秒刻みのライブチャット数配列（ダイジェスト自動尺推定に使用・グラフ表示は1分刻みを維持） */
  chatBuckets10s?: number[];
  maxCount: number;
  category?: string;
};

export type CrossTimestampHit = {
  videoId: string;
  videoTitle: string;
  publishedAt?: string | null;
  item: TimestampItem;
};

export type SearchIndexTuple =
  | [seconds: number, time: string, label: string, count: number]
  | [seconds: number, time: string, label: string, count: number, moodMask: number];

export type SearchIndexVideoEntry = {
  v: string;
  t: string;
  p: string | null;
  ts: SearchIndexTuple[];
};

export type SearchIndexPayload = {
  generatedAt: string;
  count: number;
  items: SearchIndexVideoEntry[];
};

export type ArchiveIndexPayload = {
  generatedAt: string;
  count: number;
  archives: ArchiveItem[];
};

export type MyBookmark = {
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

export type CategoryConfigData = {
  categories: string[];
  seriesMap: Record<string, string>;
  manualAssignments: Record<string, string>;
  categoryKeywords: Record<string, string[]>;
};

export type ThemeMode = 'system' | 'light' | 'dark';
export type ColorVisionMode = 'standard' | 'mild' | 'strong';

export type ExplorerSiteSettings = {
  defaultSortOrder: 'newest' | 'oldest' | 'timestamps';
  defaultShowTsLine: boolean;
  defaultShowChatLine: boolean;
  showIchinikoCard: boolean;
  autoStopAtSceneEnd: boolean;
};

export type IchinikoItem = {
  id?: string;
  videoId: string;
  title?: string;
  videoTitle?: string;
  time?: string;
  seconds: number;
  label: string;
  source?: string;
  authors?: string[];
  count?: number;
};

export type IchinikoPlayPayload = {
  videoId: string;
  videoTitle: string;
  seconds: number;
  time: string;
  label: string;
  fromNotification?: boolean;
};

export type AnnouncementCategory = 'update' | 'info' | 'maintenance';

export type AnnouncementItem = {
  id: string;
  title: string;
  body: string;
  category: AnnouncementCategory;
  publishedAt: string;
  pinned?: boolean;
  pushedAt?: string | null;
};
