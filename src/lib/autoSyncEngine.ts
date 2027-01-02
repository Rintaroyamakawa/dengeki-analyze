import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import {
  ARCHIVE_DATA_DIR,
  ensureArchiveDataDir,
  isVideoArchiveJsonFile,
  rebuildArchiveIndexes,
} from '@/lib/archives.server';
import { writeFileAtomicSync, writeJsonAtomicSync } from '@/lib/fsAtomic.server';
import {
  extractTimestampsFromText,
  fetchPaginatedCommentTimestampsApi,
  mergeTimestampLists,
  type ExtractedTimestamp,
} from '@/lib/timestampMerge';
import {
  fetchMembersOnlyVideoIdSet,
  fetchPlaylistVideoIds,
  getChannelPlaylistId,
  isEligiblePublicLiveStream,
  parseIsoDurationToSeconds,
  type YouTubeVideoResource,
} from '@/lib/youtubeFilter';

export { extractTimestampsFromText, type ExtractedTimestamp };

const execFileAsync = promisify(execFile);

export type SyncedVideoCandidate = {
  videoId: string;
  title: string;
  publishedAt: string | null;
  actualEndTime: string | null;
  durationSeconds?: number;
};

export type HeatmapBucket = {
  minute: number;
  timeLabel: string;
  count: number;
  targetSeconds?: number;
  targetLabel?: string;
};

export type ArchiveDetailPayload = {
  videoId: string;
  title: string;
  publishedAt: string | null;
  updatedAt: string;
  collectedAt: string;
  duration: number;
  timestamps: ExtractedTimestamp[];
  heatmapData: HeatmapBucket[];
  chatBuckets10s?: number[];
  maxCount: number;
  category?: string;
};

export type ArchiveSyncStage =
  | 'waiting_start'
  | 'fast_5m'
  | 'slow_30m'
  | 'completed';

export type TrackedArchiveSyncState = {
  videoId: string;
  title: string;
  actualEndTime: string | null;
  stage: ArchiveSyncStage;
  initialCollectedAt: string | null;
  fastChecksDone: number;
  slowChecksDone: number;
  unchangedStreak: number;
  lastCheckedAt: string | null;
  nextCheckAt: string | null;
  lastFingerprint: string;
  lastTimestampCount: number;
  lastChatCount: number;
};

type SyncStateFilePayload = {
  version: 2;
  items: Record<string, TrackedArchiveSyncState>;
  knownCommentCounts?: Record<string, number>;
};

export type AutoSyncResult = {
  channelInput: string;
  totalFound: number;
  newCollectedCount: number;
  updatedCount: number;
  checkedUnchangedCount: number;
  waitingStartCount: number;
  skippedCount: number;
  commentDiffUpdatedCount: number;
  collectedVideoIds: string[];
  updatedVideoIds: string[];
  nextFastCheckWaitMs: number | null;
  activeTrackedStates: Array<{
    videoId: string;
    stage: ArchiveSyncStage;
    fastChecksDone: number;
    slowChecksDone: number;
    unchangedStreak: number;
    nextCheckAt: string | null;
  }>;
  errors: Array<{ videoId: string; message: string }>;
};

export type AutoSyncCycleOptions = {
  channelInput?: string;
  maxResults?: number;
  trigger?: string;
  forceDailySweep?: boolean;
};

const DATA_DIR = ARCHIVE_DATA_DIR;
export const SYNC_STATE_PATH = path.join(DATA_DIR, '_sync-state.json');

// ============================================================
// スケジュール制御定数（最速＆高精度仕様）
// - 配信終了 1 分後に初回収集を開始→即サイト反映
// - その後 2分30秒間隔で 3 回点検（fast_5m）→タイムスタンプ師コメントを漏れなく即反映
// - その後 15 分間隔で「2 回連続変化なし」になるまで点検（slow_30m）
// ============================================================
const INITIAL_DELAY_MS = 60 * 1000;
const FAST_INTERVAL_MS = 150 * 1000;
const FAST_CHECK_TARGET = 3;
const SLOW_INTERVAL_MS = 15 * 60 * 1000;
const SLOW_UNCHANGED_TARGET = 2;
const MAX_MONITORING_MS = 72 * 60 * 60 * 1000;
const LIVE_CHAT_GRACE_MS = 24 * 60 * 60 * 1000;
const FAST_STAGE_MAX_AGE_MS = 48 * 60 * 60 * 1000;
const MISSING_CHAT_BACKFILL_MS = 14 * 24 * 60 * 60 * 1000;
const DAILY_SWEEP_RECHECK_MS = 7 * 24 * 60 * 60 * 1000;
const COMPLETED_PRUNE_MS = 30 * 24 * 60 * 60 * 1000;

export function loadExistingArchives(): ArchiveDetailPayload[] {
  ensureArchiveDataDir();
  try {
    const files = fs.readdirSync(DATA_DIR).filter(isVideoArchiveJsonFile);
    const items: ArchiveDetailPayload[] = [];
    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(DATA_DIR, file), 'utf-8');
        const parsed = JSON.parse(raw) as ArchiveDetailPayload;
        if (parsed?.videoId) {
          items.push(parsed);
        }
      } catch {
        // ignore broken json
      }
    }
    return items;
  } catch {
    return [];
  }
}

export function loadArchiveDetailById(videoId: string): ArchiveDetailPayload | null {
  const detailPath = path.join(DATA_DIR, `${videoId}.json`);
  if (!fs.existsSync(detailPath)) return null;
  try {
    const raw = fs.readFileSync(detailPath, 'utf-8');
    const parsed = JSON.parse(raw) as ArchiveDetailPayload;
    return parsed?.videoId ? parsed : null;
  } catch {
    return null;
  }
}

export function saveArchivesIndex(): void {
  rebuildArchiveIndexes();
}

export function saveArchiveDetail(detail: ArchiveDetailPayload): void {
  ensureArchiveDataDir();
  const detailPath = path.join(DATA_DIR, `${detail.videoId}.json`);
  let payloadToWrite = detail;

  // 既存JSONに保存済みのAI気分タグ（moods）があれば、同一ラベルのタイムスタンプへ引き継ぐ
  // （再収集時にAI分類結果が消えて再課金になるのを防ぐ）
  if (fs.existsSync(detailPath) && Array.isArray(detail.timestamps)) {
    try {
      const existingRaw = fs.readFileSync(detailPath, 'utf-8');
      const existing = JSON.parse(existingRaw) as Partial<ArchiveDetailPayload>;
      if (Array.isArray(existing.timestamps) && existing.timestamps.length > 0) {
        const moodByLabel = new Map<string, ExtractedTimestamp['moods']>();
        for (const prev of existing.timestamps) {
          if (
            prev &&
            typeof prev.label === 'string' &&
            Array.isArray(prev.moods)
          ) {
            moodByLabel.set(prev.label.trim(), prev.moods);
          }
        }
        if (moodByLabel.size > 0) {
          let carried = false;
          const nextTimestamps = detail.timestamps.map((ts) => {
            if (Array.isArray(ts.moods)) return ts;
            const existingMoods = moodByLabel.get(String(ts.label || '').trim());
            if (Array.isArray(existingMoods)) {
              carried = true;
              return { ...ts, moods: existingMoods };
            }
            return ts;
          });
          if (carried) {
            payloadToWrite = { ...detail, timestamps: nextTimestamps };
          }
        }
      }
    } catch {
      // 既存JSONの読込失敗時はそのまま保存
    }
  }

  writeJsonAtomicSync(detailPath, payloadToWrite, true);
}

function loadSyncStateFile(): SyncStateFilePayload {
  try {
    if (fs.existsSync(SYNC_STATE_PATH)) {
      const raw = fs.readFileSync(SYNC_STATE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<SyncStateFilePayload>;
      if (parsed && parsed.items && typeof parsed.items === 'object') {
        const knownCommentCounts =
          parsed.knownCommentCounts && typeof parsed.knownCommentCounts === 'object'
            ? { ...parsed.knownCommentCounts }
            : {};
        return { version: 2, items: { ...parsed.items }, knownCommentCounts };
      }
    }
  } catch {
    // fallback to empty state
  }
  return { version: 2, items: {}, knownCommentCounts: {} };
}

function saveSyncStateFileIfChanged(
  prevSerialized: string,
  state: SyncStateFilePayload
): boolean {
  ensureArchiveDataDir();
  const nextSerialized = JSON.stringify(state, null, 2);
  if (nextSerialized === prevSerialized) {
    return false;
  }
  writeFileAtomicSync(SYNC_STATE_PATH, nextSerialized, 'utf-8');
  return true;
}

function formatMinuteAxisLabel(minute: number): string {
  const safe = Math.max(0, Math.floor(minute));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return h > 0 ? `${h}h${m}m` : `${m}m`;
}

function sumHeatmapCounts(heatmapData?: HeatmapBucket[]): number {
  if (!Array.isArray(heatmapData)) return 0;
  return heatmapData.reduce((acc, item) => acc + Math.max(0, item?.count || 0), 0);
}

/**
 * ライブチャット量（青線）が実データとして取得できているか判定する。
 * タイムスタンプ件数で代用した旧ダミーデータ（hmSum <= tsSum + 5 かつ hmMax <= 3）を検知する。
 */
function hasRealLiveChatData(detail: ArchiveDetailPayload | null): boolean {
  if (!detail || !Array.isArray(detail.heatmapData) || detail.heatmapData.length === 0) {
    return false;
  }
  const hmSum = sumHeatmapCounts(detail.heatmapData);
  const hmMax = Math.max(0, ...detail.heatmapData.map((h) => h.count || 0));
  const tsSum = (detail.timestamps || []).reduce(
    (acc, t) => acc + Math.max(1, t.count || 1),
    0
  );
  if (hmSum === 0) return false;
  // ライブチャットがあれば通常 1 分あたり 4 件以上の山やタイムスタンプ総数を大きく上回る総数になる
  if (hmSum > tsSum + 20 || hmMax >= 5) {
    return true;
  }
  return false;
}

function computeArchiveFingerprint(detail: ArchiveDetailPayload): string {
  const normalizedTs = [...(detail.timestamps || [])]
    .sort((a, b) => a.seconds - b.seconds)
    .map((t) => ({
      s: Math.floor(t.seconds || 0),
      l: (t.label || '').trim(),
      c: t.count || 1,
      a: [...(t.authors || [])].sort(),
    }));
  const hmSummary = (detail.heatmapData || [])
    .filter((h) => (h.count || 0) > 0)
    .map((h) => `${h.minute}:${h.count}`);

  const payload = JSON.stringify({
    title: detail.title || '',
    duration: Math.floor(detail.duration || 0),
    timestamps: normalizedTs,
    heatmap: hmSummary,
  });

  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 24);
}

// ============================================================
// yt-dlp によるライブチャット（青線）収集
// ============================================================
function findOffsetMs(obj: unknown): number {
  if (!obj || typeof obj !== 'object') return 0;
  const rec = obj as Record<string, unknown>;
  const item = rec.item as Record<string, unknown> | undefined;
  const addChat = rec.addChatItemAction as Record<string, unknown> | undefined;
  const addChatItem = addChat?.item as Record<string, unknown> | undefined;

  const directCandidates = [
    rec.video_offset_time_msec,
    rec.videoOffsetTimeMsec,
    item?.video_offset_time_msec,
    item?.videoOffsetTimeMsec,
    (addChatItem?.liveChatTextMessageRenderer as Record<string, unknown> | undefined)
      ?.videoOffsetTimeMsec,
    (addChatItem?.liveChatPaidMessageRenderer as Record<string, unknown> | undefined)
      ?.videoOffsetTimeMsec,
    (addChatItem?.liveChatMembershipItemRenderer as Record<string, unknown> | undefined)
      ?.videoOffsetTimeMsec,
    (
      addChatItem?.liveChatViewerEngagementMessageRenderer as
        | Record<string, unknown>
        | undefined
    )?.videoOffsetTimeMsec,
  ];

  for (const val of directCandidates) {
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) {
      return num;
    }
  }

  const visited = new Set<unknown>();
  const stack: unknown[] = [obj];
  while (stack.length > 0) {
    const curr = stack.pop();
    if (!curr || typeof curr !== 'object' || visited.has(curr)) continue;
    visited.add(curr);
    for (const [k, v] of Object.entries(curr as Record<string, unknown>)) {
      if (
        (k === 'videoOffsetTimeMsec' || k === 'video_offset_time_msec') &&
        v !== undefined &&
        v !== null
      ) {
        const num = Number(v);
        if (Number.isFinite(num) && num > 0) {
          return num;
        }
      }
      if (v && typeof v === 'object') {
        stack.push(v);
      }
    }
  }

  return 0;
}

function parseLiveChatJsonFile(filePath: string): {
  minuteMap: Map<number, number>;
  bucket10sMap: Map<number, number>;
  chatFetchedCount: number;
} {
  const minuteMap = new Map<number, number>();
  const bucket10sMap = new Map<number, number>();
  let chatFetchedCount = 0;

  const raw = fs.readFileSync(filePath, 'utf-8');
  const lines = raw.split(/\r?\n/);

  const spamPattern = /#acvr|#ozeu|\bozeu\b|おぜうさいつお/i;
  for (const line of lines) {
    if (!line.trim()) continue;
    if (spamPattern.test(line)) continue;
    try {
      const parsed = JSON.parse(line);
      const offsetMs = findOffsetMs(parsed);
      if (offsetMs > 0) {
        const seconds = Math.floor(offsetMs / 1000);
        const minuteKey = Math.floor(seconds / 60);
        const bucket10sKey = Math.floor(seconds / 10);
        minuteMap.set(minuteKey, (minuteMap.get(minuteKey) ?? 0) + 1);
        bucket10sMap.set(bucket10sKey, (bucket10sMap.get(bucket10sKey) ?? 0) + 1);
        chatFetchedCount += 1;
      }
    } catch {
      // ignore malformed line
    }
  }

  return { minuteMap, bucket10sMap, chatFetchedCount };
}

function cleanupTempFiles(tmpDir: string, prefix: string): void {
  try {
    if (!fs.existsSync(tmpDir)) return;
    for (const f of fs.readdirSync(tmpDir)) {
      if (f.startsWith(prefix)) {
        try {
          fs.unlinkSync(path.join(tmpDir, f));
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }
}

async function collectLiveChatMinuteMap(videoId: string): Promise<{
  minuteMap: Map<number, number>;
  bucket10sMap: Map<number, number>;
  chatFetchedCount: number;
}> {
  const minuteMap = new Map<number, number>();
  const bucket10sMap = new Map<number, number>();
  let chatFetchedCount = 0;

  // GitHub Actions 等のデータセンターIP環境では YouTube ボット判定で必ず失敗するため即スキップ（青線はローカル自動補完が担当）
  if (process.env.SKIP_YTDLP_LIVECHAT === '1') {
    return { minuteMap, bucket10sMap, chatFetchedCount };
  }

  const tmpDir = path.join(os.tmpdir(), 'dengekiniko_autosync_livechat');
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }

  const uniquePrefix = `chat_${videoId}_${Date.now()}`;
  const outTemplate = path.join(tmpDir, uniquePrefix);
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;

  try {
    await execFileAsync(
      'yt-dlp',
      [
        '--skip-download',
        '--write-subs',
        '--sub-langs',
        'live_chat',
        '--no-warnings',
        '-o',
        outTemplate,
        videoUrl,
      ],
      {
        timeout: 8 * 60 * 1000,
        maxBuffer: 20 * 1024 * 1024,
      }
    );

    const chatFile = fs
      .readdirSync(tmpDir)
      .find((f) => f.startsWith(uniquePrefix) && f.endsWith('.json'));

    if (chatFile) {
      const parsed = parseLiveChatJsonFile(path.join(tmpDir, chatFile));
      parsed.minuteMap.forEach((v, k) => minuteMap.set(k, v));
      parsed.bucket10sMap.forEach((v, k) => bucket10sMap.set(k, v));
      chatFetchedCount = parsed.chatFetchedCount;
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[AutoSync LiveChat] videoId=${videoId} 取得スキップ/失敗: ${message}`);
  } finally {
    cleanupTempFiles(tmpDir, uniquePrefix);
  }

  return { minuteMap, bucket10sMap, chatFetchedCount };
}

async function resolveChannelId(channelInput: string, apiKey: string): Promise<string> {
  const trimmed = channelInput.trim();
  if (/^UC[\w-]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  const handle = trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
  const url = new URL('https://www.googleapis.com/youtube/v3/channels');
  url.searchParams.set('part', 'id');
  url.searchParams.set('forHandle', handle);
  url.searchParams.set('key', apiKey);

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    throw new Error(`チャンネル解決に失敗しました (${res.status})`);
  }
  const json = await res.json();
  const channelId = json?.items?.[0]?.id;
  if (!channelId) {
    throw new Error(`チャンネルが見つかりませんでした: ${channelInput}`);
  }
  return channelId;
}

export async function fetchChannelVideos(
  channelInput: string,
  maxResults = 25
): Promise<SyncedVideoCandidate[]> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error('環境変数 YOUTUBE_API_KEY が設定されていません');
  }

  const channelId = await resolveChannelId(channelInput, apiKey);

  // 公開ライブ配信専用プレイリスト（UULV）とメンバー限定プレイリスト（UUMO）を並列取得
  const uulvId = getChannelPlaylistId(channelId, 'UULV');
  if (!uulvId) {
    throw new Error(`チャンネルIDの形式が不正です: ${channelId}`);
  }

  const maxPages = Math.max(1, Math.ceil(maxResults / 50));
  const [livePlaylistIds, membersOnlyIds] = await Promise.all([
    fetchPlaylistVideoIds(uulvId, apiKey, maxPages),
    fetchMembersOnlyVideoIdSet(channelId, apiKey),
  ]);

  const targetIds = livePlaylistIds.slice(0, Math.max(1, maxResults));
  if (targetIds.length === 0) {
    return [];
  }

  const publicLiveIdSet = new Set(livePlaylistIds);
  const batchChunks: string[] = [];
  for (let i = 0; i < targetIds.length; i += 50) {
    batchChunks.push(targetIds.slice(i, i + 50).join(','));
  }

  const batchResults = await Promise.all(
    batchChunks.map(async (batchIds) => {
      const detailsUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
      detailsUrl.searchParams.set(
        'part',
        'snippet,liveStreamingDetails,status,contentDetails'
      );
      detailsUrl.searchParams.set('id', batchIds);
      detailsUrl.searchParams.set('key', apiKey);

      const detailsRes = await fetch(detailsUrl.toString(), {
        signal: AbortSignal.timeout(15_000),
      });
      if (!detailsRes.ok) {
        throw new Error(`動画詳細の取得に失敗しました (${detailsRes.status})`);
      }
      const detailsJson = await detailsRes.json();
      const videos: YouTubeVideoResource[] = Array.isArray(detailsJson?.items)
        ? detailsJson.items
        : [];
      return videos;
    })
  );

  const candidates: SyncedVideoCandidate[] = [];
  for (const videos of batchResults) {
    for (const video of videos) {
      if (
        !isEligiblePublicLiveStream(video, {
          membersOnlyIds,
          publicLiveIds: publicLiveIdSet,
        })
      ) {
        continue;
      }

      const vid = video.id || '';
      candidates.push({
        videoId: vid,
        title: video.snippet?.title || vid,
        publishedAt:
          video.liveStreamingDetails?.actualStartTime ||
          video.snippet?.publishedAt ||
          null,
        actualEndTime: video.liveStreamingDetails?.actualEndTime || null,
        durationSeconds: parseIsoDurationToSeconds(video.contentDetails?.duration),
      });
    }
  }

  return candidates;
}

async function fetchPaginatedCommentTimestamps(
  videoId: string,
  apiKey: string,
  maxPages = 10
): Promise<ExtractedTimestamp[]> {
  try {
    return await fetchPaginatedCommentTimestampsApi(videoId, apiKey, maxPages);
  } catch {
    return [];
  }
}

/**
 * 全既存アーカイブの YouTube コメント総数（statistics.commentCount）を 50件バッチ（計4クォータ程度）で一括確認し、
 * 過去アーカイブに新規コメントが追加された動画だけコメントを再取得してタイムスタンプを永続マージする。
 */
async function scanAllArchivesForNewComments(
  existingMap: Map<string, ArchiveDetailPayload>,
  syncState: SyncStateFilePayload,
  alreadyUpdatedIds: Set<string>,
  nowIso: string
): Promise<{
  updatedIds: string[];
  errors: Array<{ videoId: string; message: string }>;
}> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey || existingMap.size === 0) {
    return { updatedIds: [], errors: [] };
  }

  const knownCommentCounts = syncState.knownCommentCounts ?? {};
  syncState.knownCommentCounts = knownCommentCounts;

  const allIds = Array.from(existingMap.keys());
  const liveCommentCounts = new Map<string, number>();
  const statBatches: string[] = [];
  for (let i = 0; i < allIds.length; i += 50) {
    statBatches.push(allIds.slice(i, i + 50).join(','));
  }

  await Promise.all(
    statBatches.map(async (batch) => {
      const url = new URL('https://www.googleapis.com/youtube/v3/videos');
      url.searchParams.set('part', 'statistics');
      url.searchParams.set('id', batch);
      url.searchParams.set('key', apiKey);

      try {
        const res = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) });
        if (!res.ok) return;
        const json = await res.json();
        for (const item of Array.isArray(json?.items) ? json.items : []) {
          const vid = typeof item?.id === 'string' ? item.id : '';
          const rawCnt = Number(item?.statistics?.commentCount);
          if (vid && Number.isFinite(rawCnt) && rawCnt >= 0) {
            liveCommentCounts.set(vid, rawCnt);
          }
        }
      } catch {
        // 個別バッチ失敗は次回へ
      }
    })
  );

  const updatedIds: string[] = [];
  const errors: Array<{ videoId: string; message: string }> = [];
  const increasedTargets: Array<{ vid: string; liveCount: number; existing: ArchiveDetailPayload }> = [];

  for (const [vid, liveCount] of liveCommentCounts.entries()) {
    const prevCount = syncState.knownCommentCounts[vid];
    if (prevCount === undefined) {
      // 初回はベースライン記録のみ（187件一斉コメント取得を避ける）
      syncState.knownCommentCounts[vid] = liveCount;
      continue;
    }

    if (liveCount <= prevCount) {
      if (liveCount < prevCount) {
        syncState.knownCommentCounts[vid] = liveCount;
      }
      continue;
    }

    // コメント数が増えた！既存アーカイブのタイムスタンプを差分マージ
    if (alreadyUpdatedIds.has(vid)) {
      syncState.knownCommentCounts[vid] = liveCount;
      continue;
    }

    const existing = existingMap.get(vid);
    if (!existing) {
      syncState.knownCommentCounts[vid] = liveCount;
      continue;
    }

    increasedTargets.push({ vid, liveCount, existing });
  }

  // コメントが増えたアーカイブを3件並列で高速回収
  const COMMENT_FETCH_CONCURRENCY = 3;
  for (let i = 0; i < increasedTargets.length; i += COMMENT_FETCH_CONCURRENCY) {
    const slice = increasedTargets.slice(i, i + COMMENT_FETCH_CONCURRENCY);
    await Promise.all(
      slice.map(async ({ vid, liveCount, existing }) => {
        try {
          // エラーを握りつぶさず取得成功後のみ knownCommentCounts を更新（一時障害での永久取りこぼし防止）
          const freshComments = await fetchPaginatedCommentTimestampsApi(vid, apiKey, 10);
          const merged = mergeTimestampLists([existing.timestamps ?? [], freshComments]);
          const nextDetail: ArchiveDetailPayload = {
            ...existing,
            updatedAt: nowIso,
            timestamps: merged,
            maxCount: Math.max(1, ...merged.map((t) => t.count || 1)),
          };

          if (computeArchiveFingerprint(nextDetail) !== computeArchiveFingerprint(existing)) {
            saveArchiveDetail(nextDetail);
            existingMap.set(vid, nextDetail);
            updatedIds.push(vid);
          }
          knownCommentCounts[vid] = liveCount;
        } catch (err: unknown) {
          errors.push({
            videoId: vid,
            message: err instanceof Error ? err.message : String(err),
          });
        }
      })
    );
  }

  return { updatedIds, errors };
}

export async function analyzeVideoHighlights(
  video: SyncedVideoCandidate,
  existing?: ArchiveDetailPayload | null
): Promise<{ detail: ArchiveDetailPayload; chatFetchedCount: number }> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  const nowIso = new Date().toISOString();
  const newlyCollected: ExtractedTimestamp[] = [];
  let title = video.title || existing?.title || video.videoId;
  let publishedAt = video.publishedAt ?? existing?.publishedAt ?? null;
  let duration = Math.max(video.durationSeconds ?? 0, existing?.duration ?? 0);

  const [videoInfoOk, commentTimestamps, liveChat] = await Promise.all([
    (async () => {
      if (!apiKey) return null;
      const videoUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
      videoUrl.searchParams.set('part', 'snippet,contentDetails,liveStreamingDetails');
      videoUrl.searchParams.set('id', video.videoId);
      videoUrl.searchParams.set('key', apiKey);
      const res = await fetch(videoUrl.toString(), {
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json?.items?.[0] ?? null;
    })(),
    apiKey ? fetchPaginatedCommentTimestamps(video.videoId, apiKey, 10) : Promise.resolve([]),
    collectLiveChatMinuteMap(video.videoId),
  ]);

  if (videoInfoOk) {
    if (videoInfoOk.snippet?.title) title = videoInfoOk.snippet.title;
    if (videoInfoOk.liveStreamingDetails?.actualStartTime) {
      publishedAt = videoInfoOk.liveStreamingDetails.actualStartTime;
    } else if (!publishedAt && videoInfoOk.snippet?.publishedAt) {
      publishedAt = videoInfoOk.snippet.publishedAt;
    }
    if (videoInfoOk.contentDetails?.duration) {
      const parsedDur = parseIsoDurationToSeconds(videoInfoOk.contentDetails.duration);
      if (parsedDur > 0) duration = parsedDur;
    }
    if (
      duration <= 0 &&
      videoInfoOk.liveStreamingDetails?.actualStartTime &&
      videoInfoOk.liveStreamingDetails?.actualEndTime
    ) {
      const startMs = Date.parse(videoInfoOk.liveStreamingDetails.actualStartTime);
      const endMs = Date.parse(videoInfoOk.liveStreamingDetails.actualEndTime);
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
        duration = Math.floor((endMs - startMs) / 1000);
      }
    }
    if (videoInfoOk.snippet?.description) {
      newlyCollected.push(
        ...extractTimestampsFromText(videoInfoOk.snippet.description, '配信者', '概要欄')
      );
    }
  }

  newlyCollected.push(...commentTimestamps);

  // 既存のタイムスタンプと欠損なくマージ（再点検で既存データを消さない）
  const timestamps = mergeTimestampLists([existing?.timestamps ?? [], newlyCollected]);
  const maxCount = Math.max(1, ...timestamps.map((t) => t.count || 1));

  const maxChatMin =
    liveChat.minuteMap.size > 0 ? Math.max(...Array.from(liveChat.minuteMap.keys())) : 0;
  const maxTsSec =
    timestamps.length > 0 ? Math.max(...timestamps.map((t) => t.seconds || 0)) : 0;
  const effectiveDuration = Math.max(duration, maxTsSec, (maxChatMin + 1) * 60, 60);
  const totalMinutes = Math.max(1, Math.ceil(effectiveDuration / 60));

  let heatmapData: HeatmapBucket[] = [];
  let chatBuckets10s: number[] | undefined = existing?.chatBuckets10s;
  let effectiveChatCount = liveChat.chatFetchedCount;

  if (liveChat.chatFetchedCount > 0) {
    // ライブチャット実データが取れた場合：既存の実データより多ければ更新、同等以上なら最新採用
    const existingChatSum = hasRealLiveChatData(existing ?? null)
      ? sumHeatmapCounts(existing?.heatmapData)
      : 0;
    if (existing && existingChatSum > liveChat.chatFetchedCount) {
      heatmapData = existing.heatmapData;
      effectiveChatCount = existingChatSum;
    } else {
      for (let m = 0; m < totalMinutes; m++) {
        heatmapData.push({
          minute: m,
          timeLabel: formatMinuteAxisLabel(m),
          count: liveChat.minuteMap.get(m) ?? 0,
        });
      }
      const total10sBuckets = Math.max(1, Math.ceil(effectiveDuration / 10));
      const built10s = new Array<number>(total10sBuckets);
      for (let b = 0; b < total10sBuckets; b++) {
        built10s[b] = liveChat.bucket10sMap.get(b) ?? 0;
      }
      chatBuckets10s = built10s;
    }
  } else if (existing && hasRealLiveChatData(existing)) {
    // 一時的な yt-dlp 失敗時は既存の正常なライブチャット量を保持する
    heatmapData = existing.heatmapData;
    effectiveChatCount = sumHeatmapCounts(existing.heatmapData);
  } else {
    // ライブチャット未確定の間は空配列にしておき（ダミー値で青線を汚さない）、次回点検で再取得する
    heatmapData = [];
    chatBuckets10s = undefined;
    effectiveChatCount = 0;
  }

  const detail: ArchiveDetailPayload = {
    videoId: video.videoId,
    title,
    publishedAt,
    updatedAt: nowIso,
    collectedAt: existing?.collectedAt || nowIso,
    duration: Math.max(duration, effectiveDuration > 60 ? effectiveDuration : duration),
    timestamps,
    heatmapData,
    ...(Array.isArray(chatBuckets10s) && chatBuckets10s.length > 0
      ? { chatBuckets10s }
      : {}),
    maxCount,
    ...(existing?.category ? { category: existing.category } : {}),
  };

  return { detail, chatFetchedCount: effectiveChatCount };
}

function parseIsoMs(iso?: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export async function runAutoSyncEngine(
  options?: AutoSyncCycleOptions
): Promise<AutoSyncResult> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const channelInput =
    options?.channelInput ||
    process.env.YOUTUBE_CHANNEL_HANDLE ||
    process.env.YOUTUBE_CHANNEL_ID ||
    '@DengekiNico';
  const forceDailySweep = Boolean(options?.forceDailySweep);
  const maxResults = options?.maxResults ?? (forceDailySweep ? 50 : 20);

  const syncState = loadSyncStateFile();
  const prevStateSerialized = JSON.stringify(syncState, null, 2);

  const existingList = loadExistingArchives();
  const existingMap = new Map<string, ArchiveDetailPayload>(
    existingList.map((item) => [item.videoId, item])
  );

  const candidates = await fetchChannelVideos(channelInput, maxResults);

  const collectedVideoIds: string[] = [];
  const updatedVideoIds: string[] = [];
  const errors: Array<{ videoId: string; message: string }> = [];
  let checkedUnchangedCount = 0;
  let waitingStartCount = 0;
  let skippedCount = 0;
  let dataFilesChanged = false;

  for (const candidate of candidates) {
    const videoId = candidate.videoId?.trim();
    if (!videoId) continue;

    const existingDetail = existingMap.get(videoId) ?? null;
    const endMs =
      parseIsoMs(candidate.actualEndTime) ??
      parseIsoMs(candidate.publishedAt) ??
      parseIsoMs(existingDetail?.publishedAt);
    const endedAgeMs = endMs !== null ? Math.max(0, nowMs - endMs) : null;

    let tracked = syncState.items[videoId] ?? null;

    // ---------------------------------------------------------
    // ケースA: まだ未収集の新着アーカイブ
    // ---------------------------------------------------------
    if (!existingDetail) {
      // 配信終了から5分未満なら初回収集を待機（waiting_start）
      if (endMs !== null && nowMs < endMs + INITIAL_DELAY_MS) {
        const startAtIso = new Date(endMs + INITIAL_DELAY_MS).toISOString();
        syncState.items[videoId] = {
          videoId,
          title: candidate.title,
          actualEndTime: candidate.actualEndTime,
          stage: 'waiting_start',
          initialCollectedAt: null,
          fastChecksDone: 0,
          slowChecksDone: 0,
          unchangedStreak: 0,
          lastCheckedAt: nowIso,
          nextCheckAt: startAtIso,
          lastFingerprint: '',
          lastTimestampCount: 0,
          lastChatCount: 0,
        };
        waitingStartCount += 1;
        continue;
      }

      // 配信終了5分後以降 → 初回収集を実行
      try {
        const { detail, chatFetchedCount } = await analyzeVideoHighlights(
          candidate,
          null
        );
        saveArchiveDetail(detail);
        existingMap.set(videoId, detail);
        collectedVideoIds.push(videoId);
        dataFilesChanged = true;

        const fp = computeArchiveFingerprint(detail);
        const isFreshStream =
          endedAgeMs === null || endedAgeMs < FAST_STAGE_MAX_AGE_MS;

        syncState.items[videoId] = {
          videoId,
          title: detail.title,
          actualEndTime: candidate.actualEndTime,
          stage: isFreshStream ? 'fast_5m' : 'slow_30m',
          initialCollectedAt: nowIso,
          fastChecksDone: 0,
          slowChecksDone: 0,
          unchangedStreak: 0,
          lastCheckedAt: nowIso,
          nextCheckAt: new Date(
            nowMs + (isFreshStream ? FAST_INTERVAL_MS : SLOW_INTERVAL_MS)
          ).toISOString(),
          lastFingerprint: fp,
          lastTimestampCount: detail.timestamps.length,
          lastChatCount: chatFetchedCount,
        };
      } catch (err: unknown) {
        errors.push({
          videoId,
          message: err instanceof Error ? err.message : String(err),
        });
      }
      continue;
    }

    // ---------------------------------------------------------
    // ケースB: 既に保存済みのアーカイブ
    // ---------------------------------------------------------
    const missingChatBackfill =
      !hasRealLiveChatData(existingDetail) &&
      endedAgeMs !== null &&
      endedAgeMs <= MISSING_CHAT_BACKFILL_MS;

    // 未追跡の既存アーカイブでも、直近14日以内でライブチャット欠損なら自動補完キューへ登録
    if (!tracked && missingChatBackfill) {
      tracked = {
        videoId,
        title: existingDetail.title,
        actualEndTime: candidate.actualEndTime,
        stage: 'slow_30m',
        initialCollectedAt: existingDetail.collectedAt || nowIso,
        fastChecksDone: FAST_CHECK_TARGET,
        slowChecksDone: 0,
        unchangedStreak: 0,
        lastCheckedAt: null,
        nextCheckAt: nowIso,
        lastFingerprint: computeArchiveFingerprint(existingDetail),
        lastTimestampCount: existingDetail.timestamps.length,
        lastChatCount: 0,
      };
      syncState.items[videoId] = tracked;
    }

    // 追跡済みかつ未完了の点検処理（fast_5m / slow_30m）
    if (tracked && tracked.stage !== 'completed') {
      const nextMs = parseIsoMs(tracked.nextCheckAt);
      const isDue = forceDailySweep || nextMs === null || nowMs >= nextMs;

      if (!isDue) {
        skippedCount += 1;
        continue;
      }

      try {
        const prevFp =
          tracked.lastFingerprint || computeArchiveFingerprint(existingDetail);
        const { detail, chatFetchedCount } = await analyzeVideoHighlights(
          candidate,
          existingDetail
        );
        const nextFp = computeArchiveFingerprint(detail);
        const changed = nextFp !== prevFp;

        if (changed) {
          saveArchiveDetail(detail);
          existingMap.set(videoId, detail);
          updatedVideoIds.push(videoId);
          dataFilesChanged = true;
        } else {
          checkedUnchangedCount += 1;
        }

        const hasChat = hasRealLiveChatData(detail);
        const nextState: TrackedArchiveSyncState = {
          ...tracked,
          title: detail.title,
          actualEndTime: candidate.actualEndTime ?? tracked.actualEndTime,
          lastCheckedAt: nowIso,
          lastFingerprint: nextFp,
          lastTimestampCount: detail.timestamps.length,
          lastChatCount: chatFetchedCount,
        };

        if (tracked.stage === 'fast_5m' || tracked.stage === 'waiting_start') {
          const done = tracked.fastChecksDone + 1;
          nextState.fastChecksDone = done;
          if (done >= FAST_CHECK_TARGET) {
            nextState.stage = 'slow_30m';
            nextState.unchangedStreak = 0;
            nextState.nextCheckAt = new Date(nowMs + SLOW_INTERVAL_MS).toISOString();
          } else {
            nextState.stage = 'fast_5m';
            nextState.nextCheckAt = new Date(nowMs + FAST_INTERVAL_MS).toISOString();
          }
        } else {
          // slow_30m: 30分間隔で「2回連続変化なし」になるまで継続
          nextState.slowChecksDone = tracked.slowChecksDone + 1;
          if (changed) {
            nextState.unchangedStreak = 0;
            nextState.nextCheckAt = new Date(nowMs + SLOW_INTERVAL_MS).toISOString();
          } else {
            const streak = tracked.unchangedStreak + 1;
            nextState.unchangedStreak = streak;
            const pastChatGrace =
              endedAgeMs !== null && endedAgeMs >= LIVE_CHAT_GRACE_MS;
            if (streak >= SLOW_UNCHANGED_TARGET && (hasChat || pastChatGrace)) {
              nextState.stage = 'completed';
              nextState.nextCheckAt = null;
            } else {
              nextState.nextCheckAt = new Date(nowMs + SLOW_INTERVAL_MS).toISOString();
            }
          }
        }

        // 無限監視防止（配信終了から72時間以上経過したら完了）
        if (
          nextState.stage !== 'completed' &&
          endedAgeMs !== null &&
          endedAgeMs >= MAX_MONITORING_MS &&
          nextState.slowChecksDone >= SLOW_UNCHANGED_TARGET
        ) {
          nextState.stage = 'completed';
          nextState.nextCheckAt = null;
        }

        syncState.items[videoId] = nextState;
      } catch (err: unknown) {
        errors.push({
          videoId,
          message: err instanceof Error ? err.message : String(err),
        });
      }
      continue;
    }

    // 毎朝 5:00 JST 全体巡回時のみ、直近7日以内の完了済みアーカイブも不足分を最終点検
    if (
      forceDailySweep &&
      endedAgeMs !== null &&
      endedAgeMs <= DAILY_SWEEP_RECHECK_MS
    ) {
      try {
        const prevFp = computeArchiveFingerprint(existingDetail);
        const { detail } = await analyzeVideoHighlights(candidate, existingDetail);
        const nextFp = computeArchiveFingerprint(detail);
        if (nextFp !== prevFp) {
          saveArchiveDetail(detail);
          existingMap.set(videoId, detail);
          updatedVideoIds.push(videoId);
          dataFilesChanged = true;
        } else {
          checkedUnchangedCount += 1;
        }
      } catch (err: unknown) {
        errors.push({
          videoId,
          message: err instanceof Error ? err.message : String(err),
        });
      }
      continue;
    }

    skippedCount += 1;
  }

  // 全既存アーカイブの YouTube コメント総数を 50 件バッチで監視し、過去配信への新規コメントも自動回収する
  const alreadyTouchedSet = new Set([...collectedVideoIds, ...updatedVideoIds]);
  const commentDiffScan = await scanAllArchivesForNewComments(
    existingMap,
    syncState,
    alreadyTouchedSet,
    nowIso
  );
  if (commentDiffScan.updatedIds.length > 0) {
    updatedVideoIds.push(...commentDiffScan.updatedIds);
    dataFilesChanged = true;
  }
  if (commentDiffScan.errors.length > 0) {
    errors.push(...commentDiffScan.errors);
  }

  // 最新候補（上位25件）から外れてしまった古い未完了アイテムが永久リトライになるのを防止
  const candidateIdSet = new Set(candidates.map((c) => c.videoId?.trim()).filter(Boolean));
  for (const [vid, item] of Object.entries(syncState.items)) {
    if (item.stage === 'completed') continue;
    if (candidateIdSet.has(vid)) continue;
    const refMs =
      parseIsoMs(item.actualEndTime) ??
      parseIsoMs(item.initialCollectedAt) ??
      parseIsoMs(item.lastCheckedAt) ??
      0;
    if (refMs > 0 && nowMs - refMs >= MAX_MONITORING_MS) {
      syncState.items[vid] = {
        ...item,
        stage: 'completed',
        lastCheckedAt: nowIso,
        nextCheckAt: null,
      };
    }
  }

  // 30日以上前の completed 履歴を掃除して _sync-state.json を軽量維持
  for (const [vid, item] of Object.entries(syncState.items)) {
    if (item.stage !== 'completed') continue;
    const refMs =
      parseIsoMs(item.lastCheckedAt) ?? parseIsoMs(item.actualEndTime) ?? 0;
    if (refMs > 0 && nowMs - refMs > COMPLETED_PRUNE_MS) {
      delete syncState.items[vid];
    }
  }

  saveSyncStateFileIfChanged(prevStateSerialized, syncState);

  if (dataFilesChanged) {
    rebuildArchiveIndexes();
  }

  // waiting_start / fast_5m の最短待ち時間を計算（バースト実行用）
  const activeTrackedStates: AutoSyncResult['activeTrackedStates'] = [];
  let nextFastCheckWaitMs: number | null = null;

  for (const item of Object.values(syncState.items)) {
    if (item.stage === 'completed') continue;
    activeTrackedStates.push({
      videoId: item.videoId,
      stage: item.stage,
      fastChecksDone: item.fastChecksDone,
      slowChecksDone: item.slowChecksDone,
      unchangedStreak: item.unchangedStreak,
      nextCheckAt: item.nextCheckAt,
    });

    if (
      (item.stage === 'waiting_start' || item.stage === 'fast_5m') &&
      item.nextCheckAt
    ) {
      const nextMs = parseIsoMs(item.nextCheckAt);
      if (nextMs !== null) {
        const waitMs = Math.max(0, nextMs - Date.now());
        if (nextFastCheckWaitMs === null || waitMs < nextFastCheckWaitMs) {
          nextFastCheckWaitMs = waitMs;
        }
      }
    }
  }

  return {
    channelInput,
    totalFound: candidates.length,
    newCollectedCount: collectedVideoIds.length,
    updatedCount: updatedVideoIds.length,
    checkedUnchangedCount,
    waitingStartCount,
    skippedCount,
    commentDiffUpdatedCount: commentDiffScan.updatedIds.length,
    collectedVideoIds,
    updatedVideoIds,
    nextFastCheckWaitMs,
    activeTrackedStates,
    errors,
  };
}

export async function runAutoSyncCycle(
  options?: AutoSyncCycleOptions
): Promise<AutoSyncResult> {
  return runAutoSyncEngine(options);
}

export default runAutoSyncEngine;
