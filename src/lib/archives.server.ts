import fs from 'fs';
import fsp from 'node:fs/promises';
import path from 'path';
import type {
  ArchiveDetail,
  ArchiveIndexPayload,
  ArchiveItem,
  ArchiveTopHighlight,
  SearchIndexPayload,
  SearchIndexTuple,
  SearchIndexVideoEntry,
} from '@/types/archive';
import { createMultiCategoryClassifier } from '@/lib/categoryClassifier';
import { loadServerCategoryConfigSafe } from '@/lib/categoryClassifier.server';
import { writeJsonAtomicSync } from '@/lib/fsAtomic.server';
import { formatSecondsToTimestamp } from '@/lib/format';
import { isExcludedHighlightLabel } from '@/lib/highlightFilter';
import { isValidVideoId } from '@/lib/localGuard';

export const ARCHIVE_DATA_DIR = path.join(process.cwd(), 'public', 'data');
export const ARCHIVE_INDEX_PATH = path.join(ARCHIVE_DATA_DIR, 'index.json');
export const SEARCH_INDEX_PATH = path.join(ARCHIVE_DATA_DIR, 'search-index.json');

const RESERVED_JSON_FILES = new Set([
  'index.json',
  'search-index.json',
  'archives.json',
  '_sync-state.json',
]);

export function isVideoArchiveJsonFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith('.json') && !RESERVED_JSON_FILES.has(lower);
}

export function ensureArchiveDataDir(): void {
  if (!fs.existsSync(ARCHIVE_DATA_DIR)) {
    fs.mkdirSync(ARCHIVE_DATA_DIR, { recursive: true });
  }
}

function sortArchivesDesc(list: ArchiveItem[]): ArchiveItem[] {
  return list.sort((a, b) => {
    const timeA = new Date(a.publishedAt || a.collectedAt || a.updatedAt || 0).getTime();
    const timeB = new Date(b.publishedAt || b.collectedAt || b.updatedAt || 0).getTime();
    return (Number.isFinite(timeB) ? timeB : 0) - (Number.isFinite(timeA) ? timeA : 0);
  });
}

function summarizeHeatmapAndTopHighlight(
  rawHeatmap: unknown,
  tsTuples: SearchIndexTuple[]
): {
  maxChatPerMin: number;
  avgChatPerMin: number;
  topHighlight: ArchiveTopHighlight | null;
} {
  const heatmap: Array<{ minute: number; count: number }> = Array.isArray(rawHeatmap)
    ? rawHeatmap
        .filter(
          (h): h is { minute: number; count: number } =>
            Boolean(h) &&
            typeof h.minute === 'number' &&
            Number.isFinite(h.minute) &&
            typeof h.count === 'number' &&
            Number.isFinite(h.count)
        )
        .map((h) => ({
          minute: Math.max(0, Math.floor(h.minute)),
          count: Math.max(0, h.count),
        }))
    : [];

  let maxChatPerMin = 0;
  let peakChatMinute = 0;
  let chatSum = 0;
  for (const pt of heatmap) {
    if (pt.count > maxChatPerMin) {
      maxChatPerMin = pt.count;
      peakChatMinute = pt.minute;
    }
    chatSum += pt.count;
  }
  const avgChatPerMin =
    heatmap.length > 0 ? Math.round((chatSum / heatmap.length) * 10) / 10 : 0;

  if (tsTuples.length === 0) {
    if (maxChatPerMin > 0) {
      const sec = Math.max(0, peakChatMinute * 60);
      return {
        maxChatPerMin,
        avgChatPerMin,
        topHighlight: {
          seconds: sec,
          time: formatSecondsToTimestamp(sec),
          label: `チャット最大瞬間風速（${maxChatPerMin}コメ/分）`,
          count: 0,
          chatPeak: maxChatPerMin,
          chatSpike: Math.max(0, Math.round((maxChatPerMin - avgChatPerMin) * 10) / 10),
        },
      };
    }
    return { maxChatPerMin, avgChatPerMin, topHighlight: null };
  }

  const eligible = tsTuples.filter(([, , label]) => !isExcludedHighlightLabel(label));
  const basePool = eligible.length > 0 ? eligible : tsTuples;
  const standalone = basePool.filter(([, , label]) => !/^[∟└┣├┗]/.test(label.trim()));
  const pool = standalone.length > 0 ? standalone : basePool;

  const scored = pool.map(([seconds, time, label, count]) => {
    const measured = measureChatAroundSeconds(heatmap, seconds);
    return {
      seconds,
      time,
      label,
      count,
      chatPeak: measured.chatPeakCount,
      chatSpike: Math.round(measured.chatSpikeDelta * 10) / 10,
      chatSpikeRatio: measured.chatSpikeRatio,
    };
  });

  const maxPeak = Math.max(0, ...scored.map((c) => c.chatPeak));
  const maxSpike = Math.max(0, ...scored.map((c) => c.chatSpike));

  // タイムスタンプ師の投稿数ブレに左右されないよう、チャット熱量（急上昇スパイク＋瞬間風速）のみで順位付け
  const scoreOf = (c: (typeof scored)[number]): number => {
    if (maxPeak <= 0) return 0;
    const peakNorm = c.chatPeak / maxPeak;
    const spikeNorm = maxSpike > 0 ? c.chatSpike / maxSpike : 0;
    const ratioNorm = Math.min(c.chatSpikeRatio, 5) / 5;
    return spikeNorm * 0.45 + ratioNorm * 0.2 + peakNorm * 0.35;
  };

  scored.sort((a, b) => {
    const diff = scoreOf(b) - scoreOf(a);
    if (Math.abs(diff) > 1e-6) return diff;
    if (b.chatPeak !== a.chatPeak) return b.chatPeak - a.chatPeak;
    if (b.chatSpike !== a.chatSpike) return b.chatSpike - a.chatSpike;
    return a.seconds - b.seconds;
  });

  const best = scored[0];
  return {
    maxChatPerMin,
    avgChatPerMin,
    topHighlight: best
      ? {
          seconds: best.seconds,
          time: best.time,
          label: best.label,
          count: best.count,
          chatPeak: best.chatPeak,
          chatSpike: best.chatSpike,
        }
      : null,
  };
}

function scanArchivesFromIndividualFiles(): {
  archives: ArchiveItem[];
  searchItems: SearchIndexVideoEntry[];
} {
  if (!fs.existsSync(ARCHIVE_DATA_DIR)) {
    return { archives: [], searchItems: [] };
  }

  const serverConfig = loadServerCategoryConfigSafe();
  const classifyMulti = createMultiCategoryClassifier(serverConfig);
  const files = fs.readdirSync(ARCHIVE_DATA_DIR).filter(isVideoArchiveJsonFile);

  const archives: ArchiveItem[] = [];
  const searchItems: SearchIndexVideoEntry[] = [];

  for (const file of files) {
    const filePath = path.join(ARCHIVE_DATA_DIR, file);
    const videoId = file.replace(/\.json$/i, '');

    let title = videoId;
    let publishedAt: string | null = null;
    let collectedAt: string | null = null;
    let duration = 0;
    let timestampCount = 0;
    let maxChatPerMin = 0;
    let avgChatPerMin = 0;
    let topHighlight: ArchiveTopHighlight | null = null;
    const compactTimestamps: SearchIndexTuple[] = [];

    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const json = JSON.parse(content);
      if (typeof json.title === 'string' && json.title.trim()) {
        title = json.title;
      }
      if (typeof json.publishedAt === 'string' && json.publishedAt.trim()) {
        publishedAt = json.publishedAt;
      }
      if (typeof json.collectedAt === 'string' && json.collectedAt.trim()) {
        collectedAt = json.collectedAt;
      }
      if (typeof json.duration === 'number' && Number.isFinite(json.duration) && json.duration > 0) {
        duration = Math.floor(json.duration);
      }
      if (Array.isArray(json.timestamps)) {
        timestampCount = json.timestamps.length;
        for (const ts of json.timestamps) {
          if (!ts || typeof ts.label !== 'string' || !ts.label.trim()) continue;
          const seconds =
            typeof ts.seconds === 'number' && Number.isFinite(ts.seconds)
              ? Math.max(0, Math.floor(ts.seconds))
              : 0;
          const time =
            typeof ts.time === 'string' && ts.time.trim()
              ? ts.time.trim()
              : formatSecondsToTimestamp(seconds);
          const count = typeof ts.count === 'number' && ts.count > 0 ? ts.count : 1;
          compactTimestamps.push([seconds, time, ts.label, count]);
        }
      }
      const stats = summarizeHeatmapAndTopHighlight(json.heatmapData, compactTimestamps);
      maxChatPerMin = stats.maxChatPerMin;
      avgChatPerMin = stats.avgChatPerMin;
      topHighlight = stats.topHighlight;
    } catch {
      // 個別JSON破損時はフォールバック値を使用
    }

    const fallbackDate = publishedAt || collectedAt || '1970-01-01T00:00:00.000Z';
    const matchedCategories = classifyMulti(videoId, title);

    archives.push({
      videoId,
      title,
      publishedAt,
      updatedAt: fallbackDate,
      collectedAt: collectedAt || fallbackDate,
      timestampCount,
      category: matchedCategories[0] ?? '☕ 雑談',
      ...(matchedCategories.length > 1 ? { categories: matchedCategories } : {}),
      ...(duration > 0 ? { duration } : {}),
      ...(maxChatPerMin > 0 ? { maxChatPerMin, avgChatPerMin } : {}),
      ...(topHighlight ? { topHighlight } : {}),
    });

    if (compactTimestamps.length > 0) {
      searchItems.push({
        v: videoId,
        t: title,
        p: publishedAt,
        ts: compactTimestamps,
      });
    }
  }

  sortArchivesDesc(archives);

  const orderMap = new Map(archives.map((a, idx) => [a.videoId, idx]));
  searchItems.sort(
    (a, b) => (orderMap.get(a.v) ?? Number.MAX_SAFE_INTEGER) - (orderMap.get(b.v) ?? Number.MAX_SAFE_INTEGER)
  );

  return { archives, searchItems };
}

/**
 * public/data/index.json（一覧用）と public/data/search-index.json（クロス検索用）を再生成する。
 * ローカル更新・自動同期・prebuild から呼び出すことで常に最新状態を保つ。
 */
export function rebuildArchiveIndexes(): {
  archiveCount: number;
  searchVideoCount: number;
} {
  ensureArchiveDataDir();
  const { archives, searchItems } = scanArchivesFromIndividualFiles();
  const generatedAt = new Date().toISOString();

  const indexPayload: ArchiveIndexPayload = {
    generatedAt,
    count: archives.length,
    archives,
  };

  const searchPayload: SearchIndexPayload = {
    generatedAt,
    count: searchItems.length,
    items: searchItems,
  };

  writeJsonAtomicSync(ARCHIVE_INDEX_PATH, indexPayload, false);
  writeJsonAtomicSync(SEARCH_INDEX_PATH, searchPayload, false);

  // 日次キャッシュをすべてリセット
  ichinikoMemoryCache = null;
  ichinikoPoolCache = null;
  ichinikoTimelineCache = null;
  ichinikoHistoryCache = null;

  return {
    archiveCount: archives.length,
    searchVideoCount: searchItems.length,
  };
}

/**
 * サーバー側アーカイブ一覧読込（index.json を優先して1ファイル読み込みで高速化）。
 * カテゴリ分類は常に最新の category-config.json で解決する。
 */
export function loadArchiveListServer(): ArchiveItem[] {
  try {
    const serverConfig = loadServerCategoryConfigSafe();
    const classifyMulti = createMultiCategoryClassifier(serverConfig);

    if (fs.existsSync(ARCHIVE_INDEX_PATH)) {
      const raw = fs.readFileSync(ARCHIVE_INDEX_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<ArchiveIndexPayload>;
      if (Array.isArray(parsed.archives)) {
        const list: ArchiveItem[] = parsed.archives.map((item) => {
          const matchedCategories = classifyMulti(item.videoId, item.title);
          return {
            ...item,
            category: matchedCategories[0] ?? '☕ 雑談',
            ...(matchedCategories.length > 1 ? { categories: matchedCategories } : {}),
          };
        });
        return sortArchivesDesc(list);
      }
    }

    const { archives } = scanArchivesFromIndividualFiles();
    return archives;
  } catch {
    return [];
  }
}

export function loadArchiveDetailServer(videoId: string): ArchiveDetail | null {
  if (!isValidVideoId(videoId)) {
    return null;
  }
  const filePath = path.join(ARCHIVE_DATA_DIR, `${videoId.trim()}.json`);
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as ArchiveDetail;
  } catch {
    return null;
  }
}

// ============================================================
// 今日のいちニコ選出（JST 1日単位でメモリキャッシュ + 並列読み込み）
// ============================================================

type RawTimestamp = {
  time?: string;
  seconds?: number;
  label?: string;
  source?: string;
  authors?: string[];
  count?: number;
};

type RawHeatmapPoint = {
  minute?: number;
  count?: number;
};

type RawArchiveDetail = {
  videoId?: string;
  title?: string;
  publishedAt?: string | null;
  timestamps?: RawTimestamp[];
  heatmapData?: RawHeatmapPoint[];
};

type IchinikoCandidate = {
  videoId: string;
  videoTitle: string;
  time: string;
  seconds: number;
  label: string;
  source: string;
  authors: string[];
  count: number;
  chatPeakCount: number;
  chatNearSum: number;
  chatLocalBaseline: number;
  chatSpikeDelta: number;
  chatSpikeRatio: number;
};

type EligibleArchive = {
  videoId: string;
  videoTitle: string;
  publishedDateJst: string | null;
  totalChatCount: number;
  candidates: IchinikoCandidate[];
};

export type IchinikoItemPayload = {
  id: string;
  videoId: string;
  videoTitle: string;
  time: string;
  seconds: number;
  label: string;
  source: string;
  authors: string[];
  count: number;
};

export type IchinikoResultPayload = {
  date: string;
  item: IchinikoItemPayload | null;
};

export type IchinikoHistoryEntry = {
  date: string;
  item: IchinikoItemPayload;
};

export type IchinikoHistoryPayload = {
  date: string;
  item: IchinikoItemPayload | null;
  history: IchinikoHistoryEntry[];
};

const MIN_ARCHIVE_CANDIDATES = 3;
const MIN_ARCHIVE_CHAT_COUNT = 20;
const CHAT_WINDOW_SECONDS = 90;
const CHAT_BASELINE_HALF_MINUTES = 12;

export function getJstDateKey(now = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

export function getJstDateKeyDaysAgo(daysAgo: number, now = new Date()): string {
  const safeDays = Math.max(0, Math.floor(daysAgo));
  return getJstDateKey(new Date(now.getTime() - safeDays * 86_400_000));
}

function hashString32(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Rendezvous Hashing (HRW):
 * 配列の長さ（% length）や並び順に依存せず、(dateKey, videoId) のペアごとの
 * 決定論的ハッシュスコア最大値を選ぶため、アーカイブが増減しても当日の選出がブレない。
 */
function selectDailyArchiveStable(
  pool: EligibleArchive[],
  dateKey: string,
  excludedVideoIds?: Set<string>
): EligibleArchive | null {
  if (pool.length === 0) return null;

  // 当日（JST）に新規公開された配信は翌日以降の候補に回し、日中の自動同期による変動をゼロにする
  const beforeToday = pool.filter(
    (arch) => arch.publishedDateJst !== null && arch.publishedDateJst < dateKey
  );
  const basePool = beforeToday.length > 0 ? beforeToday : pool;
  const nonRepeated =
    excludedVideoIds && excludedVideoIds.size > 0
      ? basePool.filter((arch) => !excludedVideoIds.has(arch.videoId))
      : basePool;
  const stablePool = nonRepeated.length > 0 ? nonRepeated : basePool;

  let winner = stablePool[0];
  let bestScore = hashString32(`ichiniko:v2:${dateKey}:${winner.videoId}`);

  for (let i = 1; i < stablePool.length; i++) {
    const candidate = stablePool[i];
    const score = hashString32(`ichiniko:v2:${dateKey}:${candidate.videoId}`);
    if (
      score > bestScore ||
      (score === bestScore && candidate.videoId < winner.videoId)
    ) {
      bestScore = score;
      winner = candidate;
    }
  }

  return winner;
}

export function getSecondsUntilJstMidnight(now = new Date()): number {
  const jstMs = now.getTime() + 9 * 60 * 60 * 1000;
  const jstDate = new Date(jstMs);
  const elapsedSec =
    jstDate.getUTCHours() * 3600 +
    jstDate.getUTCMinutes() * 60 +
    jstDate.getUTCSeconds();
  return Math.max(1, 86400 - elapsedSec);
}

function measureChatAroundSeconds(
  heatmapPoints: Array<{ minute: number; count: number }>,
  targetSeconds: number
): {
  chatPeakCount: number;
  chatNearSum: number;
  chatLocalBaseline: number;
  chatSpikeDelta: number;
  chatSpikeRatio: number;
} {
  if (heatmapPoints.length === 0) {
    return {
      chatPeakCount: 0,
      chatNearSum: 0,
      chatLocalBaseline: 0,
      chatSpikeDelta: 0,
      chatSpikeRatio: 1,
    };
  }

  const centerMin = Math.floor(Math.max(0, targetSeconds) / 60);
  const startMin = Math.floor(Math.max(0, targetSeconds - CHAT_WINDOW_SECONDS) / 60);
  const endMin = Math.floor((targetSeconds + CHAT_WINDOW_SECONDS) / 60);
  const baseStartMin = Math.max(0, centerMin - CHAT_BASELINE_HALF_MINUTES);
  const baseEndMin = centerMin + CHAT_BASELINE_HALF_MINUTES;

  let chatPeakCount = 0;
  let chatNearSum = 0;
  let baseSum = 0;
  let baseCount = 0;

  for (const pt of heatmapPoints) {
    if (pt.minute >= startMin && pt.minute <= endMin) {
      chatNearSum += pt.count;
      if (pt.count > chatPeakCount) {
        chatPeakCount = pt.count;
      }
    } else if (pt.minute >= baseStartMin && pt.minute <= baseEndMin) {
      baseSum += pt.count;
      baseCount += 1;
    }
  }

  const chatLocalBaseline = baseCount > 0 ? baseSum / baseCount : 0;
  const chatSpikeDelta = Math.max(0, chatPeakCount - chatLocalBaseline);
  const chatSpikeRatio = chatPeakCount / Math.max(2, chatLocalBaseline);

  return {
    chatPeakCount,
    chatNearSum,
    chatLocalBaseline,
    chatSpikeDelta,
    chatSpikeRatio,
  };
}

function pickBestCandidateInArchive(archive: EligibleArchive): IchinikoCandidate | null {
  if (archive.candidates.length === 0) return null;

  // 文脈なしのサブ箇条書き（例: 「∟ 決着」）しかない場合以外は、単独で意味が通る見どころを優先
  const standaloneCandidates = archive.candidates.filter(
    (c) => !/^[∟└┣├┗]/.test(c.label.trim())
  );
  const sourceList =
    standaloneCandidates.length > 0 ? standaloneCandidates : archive.candidates;

  const maxPeak = Math.max(0, ...sourceList.map((c) => c.chatPeakCount));
  const maxSpikeDelta = Math.max(0, ...sourceList.map((c) => c.chatSpikeDelta));

  const scoreCandidate = (c: IchinikoCandidate): number => {
    const overlapBonus = Math.min(Math.max(0, c.count - 1), 3) * 0.18;
    if (maxPeak <= 0) {
      return overlapBonus;
    }
    const peakNorm = c.chatPeakCount / maxPeak;
    const spikeDeltaNorm = maxSpikeDelta > 0 ? c.chatSpikeDelta / maxSpikeDelta : 0;
    const spikeRatioNorm = Math.min(c.chatSpikeRatio, 5) / 5;
    // 前後平均からの急上昇（スパイク）＋絶対チャット熱量＋タイムスタンプ重複の総合スコア
    // 同接が多い序盤だけでなく、長時間配信の後半で急に跳ねた名シーンも拾いやすくする
    return (
      spikeDeltaNorm * 0.4 +
      spikeRatioNorm * 0.25 +
      peakNorm * 0.35 +
      overlapBonus
    );
  };

  const sorted = [...sourceList].sort((a, b) => {
    const scoreDiff = scoreCandidate(b) - scoreCandidate(a);
    if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
    if (b.chatSpikeDelta !== a.chatSpikeDelta) return b.chatSpikeDelta - a.chatSpikeDelta;
    if (b.chatPeakCount !== a.chatPeakCount) return b.chatPeakCount - a.chatPeakCount;
    if (b.chatNearSum !== a.chatNearSum) return b.chatNearSum - a.chatNearSum;
    if (b.count !== a.count) return b.count - a.count;
    return a.seconds - b.seconds;
  });

  return sorted[0];
}

async function readJsonSafeAsync<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fsp.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

let ichinikoPoolCache: { dateKey: string; pool: EligibleArchive[] } | null = null;
let ichinikoTimelineCache: {
  dateKey: string;
  itemsByDate: Map<string, IchinikoItemPayload>;
} | null = null;
let ichinikoMemoryCache: { dateKey: string; payload: IchinikoResultPayload } | null = null;
let ichinikoHistoryCache: { cacheKey: string; payload: IchinikoHistoryPayload } | null = null;

// 前方順次計算の固定基準日と直近重複禁止ウィンドウ（日数）
// 基準日から対象日へ向かって1日ずつ順方向に決定することで、
// 過去の履歴が後日書き換わる現象と、当日＝前日（直近30日）の重複を完全に防止する
const ICHINIKO_SEQUENCE_EPOCH_KEY = '2026-01-01';
const ICHINIKO_NO_REPEAT_WINDOW_DAYS = 30;

function dateKeyToUtcMs(dateKey: string): number {
  const parsed = Date.parse(`${dateKey}T00:00:00Z`);
  return Number.isFinite(parsed) ? parsed : Date.UTC(2026, 0, 1);
}

function utcMsToDateKey(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

function computeIchinikoTimelineUpTo(
  archivePool: EligibleArchive[],
  targetDateKey: string
): Map<string, IchinikoItemPayload> {
  if (ichinikoTimelineCache && ichinikoTimelineCache.dateKey === targetDateKey) {
    return ichinikoTimelineCache.itemsByDate;
  }

  const itemsByDate = new Map<string, IchinikoItemPayload>();
  if (archivePool.length === 0) {
    ichinikoTimelineCache = { dateKey: targetDateKey, itemsByDate };
    return itemsByDate;
  }

  const targetMs = dateKeyToUtcMs(targetDateKey);
  const epochMs = dateKeyToUtcMs(ICHINIKO_SEQUENCE_EPOCH_KEY);
  const fallbackStartMs = targetMs - (ICHINIKO_NO_REPEAT_WINDOW_DAYS + 5) * 86_400_000;
  const startMs = Math.min(epochMs, fallbackStartMs);

  const recentVideoQueue: string[] = [];

  for (let ms = startMs; ms <= targetMs; ms += 86_400_000) {
    const dayKey = utcMsToDateKey(ms);
    const excluded =
      recentVideoQueue.length > 0 ? new Set(recentVideoQueue) : undefined;
    const picked = pickIchinikoItemForDate(archivePool, dayKey, excluded);
    if (picked) {
      itemsByDate.set(dayKey, picked);
      recentVideoQueue.push(picked.videoId);
      if (recentVideoQueue.length > ICHINIKO_NO_REPEAT_WINDOW_DAYS) {
        recentVideoQueue.shift();
      }
    }
  }

  ichinikoTimelineCache = { dateKey: targetDateKey, itemsByDate };
  return itemsByDate;
}

async function loadEligibleIchinikoPool(dateKey: string): Promise<EligibleArchive[]> {
  if (ichinikoPoolCache && ichinikoPoolCache.dateKey === dateKey) {
    return ichinikoPoolCache.pool;
  }

  let fileNames: string[] = [];
  try {
    const entries = await fsp.readdir(ARCHIVE_DATA_DIR);
    fileNames = entries.filter(isVideoArchiveJsonFile).sort();
  } catch {
    return [];
  }

  const qualifiedArchives: EligibleArchive[] = [];
  const fallbackArchives: EligibleArchive[] = [];

  // 並列バッチ読み込みでディスクI/O待ち時間を大幅短縮
  const batchSize = 24;
  for (let i = 0; i < fileNames.length; i += batchSize) {
    const batch = fileNames.slice(i, i + batchSize);
    const details = await Promise.all(
      batch.map(async (file) => ({
        file,
        detail: await readJsonSafeAsync<RawArchiveDetail>(path.join(ARCHIVE_DATA_DIR, file)),
      }))
    );

    for (const { file, detail } of details) {
      if (!detail?.timestamps || !Array.isArray(detail.timestamps)) continue;
      const videoIdFromFile = file.replace(/\.json$/i, '');
      const videoId = (detail.videoId || videoIdFromFile).trim();
      if (!videoId) continue;
      const videoTitle = detail.title || `配信アーカイブ #${videoId}`;

      const normalizedHeatmap: Array<{ minute: number; count: number }> = Array.isArray(
        detail.heatmapData
      )
        ? detail.heatmapData
            .filter(
              (h): h is { minute: number; count: number } =>
                typeof h?.minute === 'number' &&
                Number.isFinite(h.minute) &&
                typeof h?.count === 'number' &&
                Number.isFinite(h.count)
            )
            .map((h) => ({
              minute: Math.max(0, Math.floor(h.minute)),
              count: Math.max(0, h.count),
            }))
        : [];

      const totalChatCount = normalizedHeatmap.reduce((acc, h) => acc + h.count, 0);

      const filteredCandidates: IchinikoCandidate[] = [];
      const allCandidates: IchinikoCandidate[] = [];

      for (const ts of detail.timestamps) {
        if (!ts?.label || typeof ts.label !== 'string') continue;
        const seconds =
          typeof ts.seconds === 'number' && Number.isFinite(ts.seconds)
            ? Math.max(0, Math.floor(ts.seconds))
            : 0;
        const {
          chatPeakCount,
          chatNearSum,
          chatLocalBaseline,
          chatSpikeDelta,
          chatSpikeRatio,
        } = measureChatAroundSeconds(normalizedHeatmap, seconds);

        const candidate: IchinikoCandidate = {
          videoId,
          videoTitle,
          time: ts.time || formatSecondsToTimestamp(seconds),
          seconds,
          label: ts.label,
          source: ts.source || 'タイムスタンプ',
          authors: Array.isArray(ts.authors) ? ts.authors : [],
          count: typeof ts.count === 'number' && ts.count > 0 ? ts.count : 1,
          chatPeakCount,
          chatNearSum,
          chatLocalBaseline,
          chatSpikeDelta,
          chatSpikeRatio,
        };

        allCandidates.push(candidate);
        if (!isExcludedHighlightLabel(ts.label)) {
          filteredCandidates.push(candidate);
        }
      }

      const activeCandidates =
        filteredCandidates.length > 0 ? filteredCandidates : allCandidates;
      if (activeCandidates.length === 0) continue;

      let publishedDateJst: string | null = null;
      if (typeof detail.publishedAt === 'string' && detail.publishedAt.trim()) {
        const parsedPub = new Date(detail.publishedAt);
        if (!Number.isNaN(parsedPub.getTime())) {
          publishedDateJst = getJstDateKey(parsedPub);
        }
      }

      const entry: EligibleArchive = {
        videoId,
        videoTitle,
        publishedDateJst,
        totalChatCount,
        candidates: activeCandidates,
      };

      fallbackArchives.push(entry);

      const hasEnoughChat =
        totalChatCount >= MIN_ARCHIVE_CHAT_COUNT ||
        activeCandidates.some((c) => c.chatPeakCount > 0);

      if (activeCandidates.length >= MIN_ARCHIVE_CANDIDATES && hasEnoughChat) {
        qualifiedArchives.push(entry);
      }
    }
  }

  const archivePool =
    qualifiedArchives.length > 0 ? qualifiedArchives : fallbackArchives;
  ichinikoPoolCache = { dateKey, pool: archivePool };
  return archivePool;
}

function pickIchinikoItemForDate(
  archivePool: EligibleArchive[],
  dateKey: string,
  excludedVideoIds?: Set<string>
): IchinikoItemPayload | null {
  if (archivePool.length === 0) return null;
  const selectedArchive = selectDailyArchiveStable(
    archivePool,
    dateKey,
    excludedVideoIds
  );
  if (!selectedArchive) return null;
  const picked = pickBestCandidateInArchive(selectedArchive);
  if (!picked) return null;

  return {
    id: `${dateKey}_${picked.videoId}_${picked.seconds}`,
    videoId: picked.videoId,
    videoTitle: picked.videoTitle,
    time: picked.time,
    seconds: picked.seconds,
    label: picked.label,
    source: picked.source,
    authors: picked.authors,
    count: picked.count,
  };
}

export async function getIchinikoData(): Promise<IchinikoResultPayload> {
  const dateKey = getJstDateKey();
  if (ichinikoMemoryCache && ichinikoMemoryCache.dateKey === dateKey) {
    return ichinikoMemoryCache.payload;
  }

  const archivePool = await loadEligibleIchinikoPool(dateKey);
  const timeline = computeIchinikoTimelineUpTo(archivePool, dateKey);
  const item = timeline.get(dateKey) ?? null;
  const payload: IchinikoResultPayload = { date: dateKey, item };

  ichinikoMemoryCache = { dateKey, payload };
  return payload;
}

export async function getIchinikoHistory(days = 30): Promise<IchinikoHistoryPayload> {
  const safeDays = Math.min(31, Math.max(1, Math.floor(days)));
  const now = new Date();
  const todayKey = getJstDateKey(now);
  const cacheKey = `${todayKey}:${safeDays}`;

  if (ichinikoHistoryCache && ichinikoHistoryCache.cacheKey === cacheKey) {
    return ichinikoHistoryCache.payload;
  }

  const archivePool = await loadEligibleIchinikoPool(todayKey);
  const timeline = computeIchinikoTimelineUpTo(archivePool, todayKey);
  const todayItem = timeline.get(todayKey) ?? null;

  const history: IchinikoHistoryEntry[] = [];
  for (let offset = 1; offset < safeDays; offset += 1) {
    const pastDateKey = getJstDateKeyDaysAgo(offset, now);
    const pastItem = timeline.get(pastDateKey);
    if (pastItem) {
      history.push({ date: pastDateKey, item: pastItem });
    }
  }

  const payload: IchinikoHistoryPayload = {
    date: todayKey,
    item: todayItem,
    history,
  };

  ichinikoHistoryCache = { cacheKey, payload };
  return payload;
}
