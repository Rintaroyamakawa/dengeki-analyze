import fs from 'fs';
import path from 'path';
import { Innertube } from 'youtubei.js';
import { resolveCategoryForVideo } from '@/lib/categoryClassifier';
import { loadServerCategoryConfigSafe } from '@/lib/categoryClassifier.server';

export type SyncPhase = 'waiting_5m' | 'fast_5m' | 'slow_30m' | 'done';

export type AutoSyncVideoState = {
  videoId: string;
  title: string;
  publishedAt: string | null;
  actualEndTime: string;
  detectedAt: string;
  firstRunAt: string;
  phase: SyncPhase;
  fastRunCount: number;
  slowRunCount: number;
  noChangeCount: number;
  lastTimestampCount: number;
  lastSignature: string;
  nextCheckAt: string;
  lastCheckedAt: string | null;
  updatedAt: string;
};

export type AutoSyncStateStore = {
  channelId: string;
  lastDailySweepDateJst: string | null;
  videos: Record<string, AutoSyncVideoState>;
};

export type AutoSyncLogEntry = {
  id: string;
  executedAt: string;
  executedAtJst: string;
  trigger: 'scheduled_5m' | 'daily_sweep_05jst' | 'manual_cli';
  videoId: string;
  title: string;
  phase: SyncPhase | 'daily_sweep';
  outcome: 'updated' | 'no_change' | 'completed' | 'error';
  message: string;
  timestampCountBefore?: number;
  timestampCountAfter?: number;
};

const CHANNEL_HANDLE = '@DengekiNico';
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const THIRTY_MINUTES_MS = 30 * 60 * 1000;

const FAST_RUN_LIMIT = 3; // 5分間隔で3回実行 → 30分間隔へ移行
const SLOW_NO_CHANGE_LIMIT = 2; // 30分間隔で2回連続変化なし → 完了
const SLOW_MAX_RUNS = 5; // 30分間隔フェーズは最長5回まで

const SYSTEM_JSON_FILES = new Set([
  '_auto_sync_state.json',
  '_auto_sync_logs.json',
]);

let innertubeInstance: Innertube | null = null;

function getDataDir(): string {
  return path.join(process.cwd(), 'public', 'data');
}

function isArchiveFile(fileName: string): boolean {
  return fileName.endsWith('.json') && !SYSTEM_JSON_FILES.has(fileName);
}

function getStateFilePath(): string {
  return path.join(getDataDir(), '_auto_sync_state.json');
}

function getLogsFilePath(): string {
  return path.join(getDataDir(), '_auto_sync_logs.json');
}

function ensureDataDir(): void {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function formatJstTimestamp(isoOrDate: string | Date = new Date()): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return d.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function getJstDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function isJstFiveAmWindow(date: Date = new Date()): boolean {
  const jstHour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tokyo',
      hour: '2-digit',
      hour12: false,
    }).format(date)
  );
  return jstHour === 5;
}

export function loadAutoSyncState(): AutoSyncStateStore {
  ensureDataDir();
  const filePath = getStateFilePath();
  if (!fs.existsSync(filePath)) {
    return {
      channelId: '',
      lastDailySweepDateJst: null,
      videos: {},
    };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as AutoSyncStateStore;
    return {
      channelId: parsed.channelId || '',
      lastDailySweepDateJst: parsed.lastDailySweepDateJst || null,
      videos: parsed.videos || {},
    };
  } catch {
    return {
      channelId: '',
      lastDailySweepDateJst: null,
      videos: {},
    };
  }
}

export function saveAutoSyncState(state: AutoSyncStateStore): void {
  ensureDataDir();
  fs.writeFileSync(getStateFilePath(), JSON.stringify(state, null, 2), 'utf-8');
}

export function loadAutoSyncLogs(limit = 200): AutoSyncLogEntry[] {
  const filePath = getLogsFilePath();
  if (!fs.existsSync(filePath)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, limit);
  } catch {
    return [];
  }
}

export function appendAutoSyncLog(
  entry: Omit<AutoSyncLogEntry, 'id' | 'executedAt' | 'executedAtJst'>,
  now: Date = new Date()
): AutoSyncLogEntry {
  ensureDataDir();
  const existing = loadAutoSyncLogs(500);
  const newEntry: AutoSyncLogEntry = {
    ...entry,
    id: `${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
    executedAt: now.toISOString(),
    executedAtJst: formatJstTimestamp(now),
  };
  const nextLogs = [newEntry, ...existing].slice(0, 500);
  fs.writeFileSync(getLogsFilePath(), JSON.stringify(nextLogs, null, 2), 'utf-8');
  return newEntry;
}

async function getInnertube(): Promise<Innertube> {
  if (!innertubeInstance) {
    innertubeInstance = await Innertube.create({ retrieve_player: false });
  }
  return innertubeInstance;
}

function timeToSeconds(timeStr: string): number {
  const parts = timeStr.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function extractTimestampsFromText(text: string, author: string) {
  const lines = text.split('\n');
  const results: {
    time: string;
    seconds: number;
    label: string;
    source: string;
    author: string;
  }[] = [];
  const timeRegex = /\b(\d{1,2}:\d{2}(?::\d{2})?)\b/;

  for (const line of lines) {
    const match = line.match(timeRegex);
    if (match) {
      const timeStr = match[1];
      const label =
        line.replace(timeStr, '').replace(/^[\s\-・:：]+/, '').trim() || '（見どころ）';
      results.push({
        time: timeStr,
        seconds: timeToSeconds(timeStr),
        label,
        source: 'コメント',
        author,
      });
    }
  }
  return results;
}

type FetchedArchiveCandidate = {
  videoId: string;
  title: string;
  publishedAt: string;
  actualEndTime: string;
};

async function fetchDengekiNicoFinishedLives(
  apiKey: string,
  cachedChannelId?: string
): Promise<{ channelId: string; videos: FetchedArchiveCandidate[] }> {
  let channelId = cachedChannelId || '';

  if (!channelId) {
    const handleRes = await fetch(
      `https://www.googleapis.com/youtube/v3/channels?part=contentDetails&forHandle=${encodeURIComponent(
        CHANNEL_HANDLE
      )}&key=${apiKey}`
    );
    const handleData = await handleRes.json();
    if (handleData.error) {
      throw new Error(`YouTube APIエラー (forHandle): ${handleData.error.message}`);
    }
    channelId = handleData.items?.[0]?.id || '';
  }

  if (!channelId) {
    throw new Error(`チャンネルIDを解決できませんでした (${CHANNEL_HANDLE})`);
  }

  const channelRes = await fetch(
    `https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${channelId}&key=${apiKey}`
  );
  const channelData = await channelRes.json();
  if (channelData.error) {
    throw new Error(`YouTube APIエラー (channels): ${channelData.error.message}`);
  }

  const uploadsPlaylistId =
    channelData.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) {
    throw new Error('uploads プレイリストIDが見つかりませんでした');
  }

  const candidateIds: string[] = [];
  let pageToken = '';

  do {
    const playlistUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${uploadsPlaylistId}&maxResults=50${
      pageToken ? `&pageToken=${pageToken}` : ''
    }&key=${apiKey}`;
    const playlistRes = await fetch(playlistUrl);
    const playlistData = await playlistRes.json();
    if (playlistData.error) {
      throw new Error(`動画一覧取得エラー: ${playlistData.error.message}`);
    }
    if (!playlistData.items) break;

    for (const item of playlistData.items) {
      const snippet = item.snippet;
      if (
        snippet?.title &&
        snippet.title !== 'Private video' &&
        snippet.title !== 'Deleted video' &&
        snippet.resourceId?.videoId
      ) {
        candidateIds.push(snippet.resourceId.videoId);
      }
    }

    pageToken = playlistData.nextPageToken || '';
  } while (pageToken);

  const videos: FetchedArchiveCandidate[] = [];

  for (let i = 0; i < candidateIds.length; i += 50) {
    const batchIds = candidateIds.slice(i, i + 50).join(',');
    const detailsUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails,status,contentDetails&id=${batchIds}&key=${apiKey}`;
    const detailsRes = await fetch(detailsUrl);
    const detailsData = await detailsRes.json();
    if (detailsData.error) {
      throw new Error(`動画詳細取得エラー: ${detailsData.error.message}`);
    }
    if (!detailsData.items) continue;

    for (const video of detailsData.items) {
      const title: string = video.snippet?.title || '';
      const description: string = video.snippet?.description || '';
      const privacyStatus: string = video.status?.privacyStatus || '';
      const liveDetails = video.liveStreamingDetails;

      if (title.includes('スケジュール') || title.includes('発売中')) continue;
      if (!liveDetails || !liveDetails.actualEndTime) continue;

      const lowerTitle = title.toLowerCase();
      if (
        lowerTitle.includes('歌ってみた') ||
        lowerTitle.includes('cover') ||
        lowerTitle.includes('mv') ||
        lowerTitle.includes('shorts') ||
        lowerTitle.includes('#shorts')
      ) {
        continue;
      }

      if (privacyStatus !== 'public') continue;
      if (
        title.includes('メンバー限定') ||
        title.includes('メン限') ||
        description.includes('メンバー限定')
      ) {
        continue;
      }

      videos.push({
        videoId: video.id,
        title,
        publishedAt: liveDetails.actualStartTime || video.snippet.publishedAt || '',
        actualEndTime: liveDetails.actualEndTime,
      });
    }
  }

  return { channelId, videos };
}

export async function analyzeVideoFresh(
  videoId: string,
  fallbackTitle?: string,
  fallbackPublishedAt?: string | null
) {
  const youtube = await getInnertube();
  const info = await youtube.getBasicInfo(videoId);

  let title = info.basic_info?.title || fallbackTitle || 'タイトル不明';
  if (!title || title === 'タイトル不明') {
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`
      );
      if (oembedRes.ok) {
        const oembedData = await oembedRes.json();
        if (oembedData.title) title = oembedData.title;
      }
    } catch {
      // 無視
    }
  }

  const duration = Number(info.basic_info?.duration || 0);
  const rawDate = info.basic_info?.start_timestamp || info.basic_info?.upload_date;
  const publishedAt =
    fallbackPublishedAt || (rawDate ? new Date(String(rawDate)).toISOString() : null);

  let rawTimestamps: {
    time: string;
    seconds: number;
    label: string;
    source: string;
    author: string;
  }[] = [];

  try {
    const commentsSection: any = await youtube.getComments(videoId);
    const contents = commentsSection?.contents || commentsSection;

    if (contents && Array.isArray(contents)) {
      for (const thread of contents) {
        const comment = thread.comment;
        if (comment?.content?.text) {
          const text = String(comment.content.text);
          const author = comment.author?.name ? String(comment.author.name) : '視聴者';
          rawTimestamps = rawTimestamps.concat(extractTimestampsFromText(text, author));
        }

        const replies = thread.replies?.contents || thread.replies;
        if (replies && Array.isArray(replies)) {
          for (const reply of replies) {
            const replyComment = reply.comment;
            if (replyComment?.content?.text) {
              const text = String(replyComment.content.text);
              const replyAuthor = replyComment.author?.name
                ? String(replyComment.author.name)
                : '視聴者';
              rawTimestamps = rawTimestamps.concat(extractTimestampsFromText(text, replyAuthor));
            }
          }
        }
      }
    }
  } catch {
    // コメント取得失敗時はスキップ
  }

  const mergedMap = new Map<
    number,
    {
      time: string;
      seconds: number;
      label: string;
      source: string;
      authors: string[];
      count: number;
    }
  >();

  for (const item of rawTimestamps) {
    let foundKey = -1;
    for (const key of mergedMap.keys()) {
      if (Math.abs(key - item.seconds) <= 15) {
        foundKey = key;
        break;
      }
    }

    if (foundKey !== -1) {
      const group = mergedMap.get(foundKey)!;
      group.count += 1;
      if (!group.authors.includes(item.author)) {
        group.authors.push(item.author);
      }
      if (group.label === '（見どころ）' && item.label !== '（見どころ）') {
        group.label = item.label;
        group.time = item.time;
        group.seconds = item.seconds;
      }
    } else {
      mergedMap.set(item.seconds, {
        time: item.time,
        seconds: item.seconds,
        label: item.label,
        source: 'コメント',
        authors: [item.author],
        count: 1,
      });
    }
  }

  const allTimestamps = Array.from(mergedMap.values()).sort((a, b) => a.seconds - b.seconds);

  const minuteMap: Record<number, number> = {};
  let chatFetchedCount = 0;

  try {
    const livechat: any = await info.getLiveChat();
    if (livechat && livechat.actions) {
      for (const action of livechat.actions) {
        const offsetMs =
          action.video_offset_time_msec || action.item?.video_offset_time_msec || 0;
        if (Number(offsetMs) > 0) {
          const seconds = Math.floor(Number(offsetMs) / 1000);
          const minuteKey = Math.floor(seconds / 60);
          minuteMap[minuteKey] = (minuteMap[minuteKey] || 0) + 1;
          chatFetchedCount++;
        }
      }
    }
  } catch {
    // チャットリプレイ取得失敗時はスキップ
  }

  if (chatFetchedCount < 5) {
    allTimestamps.forEach((item) => {
      const minuteKey = Math.floor(item.seconds / 60);
      minuteMap[minuteKey] = (minuteMap[minuteKey] || 0) + item.count * 10;
    });
  }

  const totalMinutes = Math.ceil(duration / 60);
  const heatmapData = [];
  let maxCount = 1;

  for (let m = 0; m < totalMinutes; m++) {
    const count = minuteMap[m] || 0;
    if (count > maxCount) maxCount = count;
    const hours = Math.floor(m / 60);
    const mins = m % 60;
    const timeLabel = hours > 0 ? `${hours}h${mins}m` : `${mins}m`;
    heatmapData.push({ minute: m, timeLabel, count });
  }

  return {
    videoId,
    title,
    duration,
    publishedAt,
    timestamps: allTimestamps,
    heatmapData,
    maxCount,
  };
}

function buildTimestampSignature(
  timestamps: Array<{ seconds: number; label: string; count: number }>
): string {
  return timestamps.map((t) => `${t.seconds}:${t.count}:${t.label}`).join('|');
}

function writeVideoArchiveJson(
  videoId: string,
  payload: Record<string, unknown>,
  nowIso: string
): string {
  ensureDataDir();
  const safeId = path.basename(videoId);
  const filePath = path.join(getDataDir(), `${safeId}.json`);
  let existingCategory: string | undefined;

  if (fs.existsSync(filePath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (typeof prev?.category === 'string') existingCategory = prev.category;
    } catch {
      // 無視
    }
  }

  const title = typeof payload.title === 'string' ? payload.title : safeId;
  const serverCfg = loadServerCategoryConfigSafe();
  const category = resolveCategoryForVideo({
    videoId: safeId,
    title,
    existingCategory:
      typeof payload.category === 'string' ? payload.category : existingCategory,
    manualAssignments: serverCfg.manualAssignments,
    categories: serverCfg.categories,
  });

  const nextPayload = {
    ...payload,
    videoId: safeId,
    category,
    collectedAt: nowIso,
  };
  fs.writeFileSync(filePath, JSON.stringify(nextPayload, null, 2), 'utf-8');
  return category;
}

export async function runAutoSyncCycle(options?: {
  trigger?: 'scheduled_5m' | 'daily_sweep_05jst' | 'manual_cli';
  forceDailySweep?: boolean;
  now?: Date;
}) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY が設定されていません');
  }

  const now = options?.now ?? new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const jstDateKey = getJstDateKey(now);
  const baseTrigger = options?.trigger ?? 'scheduled_5m';

  const state = loadAutoSyncState();
  let hasFileChanges = false;

  const { channelId, videos } = await fetchDengekiNicoFinishedLives(
    apiKey,
    state.channelId
  );
  if (state.channelId !== channelId) {
    state.channelId = channelId;
    hasFileChanges = true;
  }

  const existingArchiveIds = new Set(
    fs
      .readdirSync(getDataDir())
      .filter(isArchiveFile)
      .map((f) => f.replace(/\.json$/, ''))
  );

  // 検知時点（now）から 5分後 を初回スケジュールとして登録
  for (const vid of videos) {
    const filePath = path.join(getDataDir(), `${path.basename(vid.videoId)}.json`);
    const alreadyCollected =
      existingArchiveIds.has(vid.videoId) || fs.existsSync(filePath);

    if (!state.videos[vid.videoId]) {
      const firstRunIso = new Date(nowMs + FIVE_MINUTES_MS).toISOString();

      state.videos[vid.videoId] = {
        videoId: vid.videoId,
        title: vid.title,
        publishedAt: vid.publishedAt || null,
        actualEndTime: vid.actualEndTime,
        detectedAt: nowIso,
        firstRunAt: firstRunIso,
        phase: alreadyCollected ? 'done' : 'waiting_5m',
        fastRunCount: 0,
        slowRunCount: 0,
        noChangeCount: 0,
        lastTimestampCount: 0,
        lastSignature: '',
        nextCheckAt: alreadyCollected ? nowIso : firstRunIso,
        lastCheckedAt: null,
        updatedAt: nowIso,
      };
      hasFileChanges = true;
    } else {
      const current = state.videos[vid.videoId];
      if (!current.detectedAt) {
        current.detectedAt = current.firstRunAt || nowIso;
      }
      if (typeof current.fastRunCount !== 'number') current.fastRunCount = 0;
      if (typeof current.slowRunCount !== 'number') current.slowRunCount = 0;

      if (current.title !== vid.title) {
        current.title = vid.title;
        hasFileChanges = true;
      }
    }
  }

  // 1) 5分後スタート → 5分間隔×3回 → 30分間隔（2回連続変化なし・最長5回）で更新
  for (const entry of Object.values(state.videos)) {
    if (entry.phase === 'done') continue;
    const nextCheckMs = new Date(entry.nextCheckAt).getTime();
    if (Number.isFinite(nextCheckMs) && nowMs < nextCheckMs) {
      continue;
    }

    const isInitialFiveMinRun = entry.phase === 'waiting_5m';
    const currentPhaseBeforeRun: SyncPhase = isInitialFiveMinRun
      ? 'fast_5m'
      : entry.phase;

    try {
      const analyzed = await analyzeVideoFresh(
        entry.videoId,
        entry.title,
        entry.publishedAt
      );
      const tsCountAfter = analyzed.timestamps.length;
      const sigAfter = buildTimestampSignature(analyzed.timestamps);
      const countBefore = entry.lastTimestampCount;

      const changed = isInitialFiveMinRun
        ? !existingArchiveIds.has(entry.videoId) || sigAfter !== entry.lastSignature
        : sigAfter !== entry.lastSignature || tsCountAfter !== countBefore;

      if (changed) {
        writeVideoArchiveJson(entry.videoId, analyzed, nowIso);
        existingArchiveIds.add(entry.videoId);
        hasFileChanges = true;
      }

      if (currentPhaseBeforeRun === 'fast_5m') {
        const nextFastRunCount = entry.fastRunCount + 1;
        const nextNoChange = changed ? 0 : entry.noChangeCount + 1;

        entry.fastRunCount = nextFastRunCount;
        entry.lastTimestampCount = tsCountAfter;
        entry.lastSignature = sigAfter;
        entry.lastCheckedAt = nowIso;
        entry.updatedAt = nowIso;

        if (nextFastRunCount >= FAST_RUN_LIMIT) {
          // 5分間隔を3回実施したら30分間隔フェーズへ移行
          entry.phase = 'slow_30m';
          entry.slowRunCount = 0;
          entry.noChangeCount = 0;
          entry.nextCheckAt = new Date(nowMs + THIRTY_MINUTES_MS).toISOString();

          appendAutoSyncLog(
            {
              trigger: baseTrigger,
              videoId: entry.videoId,
              title: analyzed.title,
              phase: 'slow_30m',
              outcome: changed ? 'updated' : 'no_change',
              message: `5分間隔（${FAST_RUN_LIMIT}回）を完了し30分間隔へ移行（TS ${tsCountAfter}件）。次は30分後に確認します。`,
              timestampCountBefore: countBefore,
              timestampCountAfter: tsCountAfter,
            },
            now
          );
        } else {
          entry.phase = 'fast_5m';
          entry.noChangeCount = nextNoChange;
          entry.nextCheckAt = new Date(nowMs + FIVE_MINUTES_MS).toISOString();

          appendAutoSyncLog(
            {
              trigger: baseTrigger,
              videoId: entry.videoId,
              title: analyzed.title,
              phase: 'fast_5m',
              outcome: changed ? 'updated' : 'no_change',
              message: isInitialFiveMinRun
                ? `アーカイブ検知5分後の初回収集を実行（5分間隔 ${nextFastRunCount}/${FAST_RUN_LIMIT}回目・TS ${tsCountAfter}件）。`
                : changed
                ? `5分間隔再取得（${nextFastRunCount}/${FAST_RUN_LIMIT}回目）で変更を検知（TS ${countBefore} → ${tsCountAfter}件）。`
                : `5分間隔再取得（${nextFastRunCount}/${FAST_RUN_LIMIT}回目）：変化なし（TS ${tsCountAfter}件）。`,
              timestampCountBefore: countBefore,
              timestampCountAfter: tsCountAfter,
            },
            now
          );
        }

        hasFileChanges = true;
        continue;
      }

      if (currentPhaseBeforeRun === 'slow_30m') {
        const nextSlowRunCount = entry.slowRunCount + 1;
        const nextNoChange = changed ? 0 : entry.noChangeCount + 1;

        entry.slowRunCount = nextSlowRunCount;
        entry.lastTimestampCount = tsCountAfter;
        entry.lastSignature = sigAfter;
        entry.lastCheckedAt = nowIso;
        entry.updatedAt = nowIso;

        const reachedNoChangeStop = nextNoChange >= SLOW_NO_CHANGE_LIMIT;
        const reachedMaxSlowRuns = nextSlowRunCount >= SLOW_MAX_RUNS;

        if (reachedNoChangeStop || reachedMaxSlowRuns) {
          entry.phase = 'done';
          entry.noChangeCount = nextNoChange;

          const reason = reachedNoChangeStop
            ? `30分間隔で${SLOW_NO_CHANGE_LIMIT}回連続変化なし`
            : `30分間隔の最大回数（${SLOW_MAX_RUNS}回）に到達`;

          appendAutoSyncLog(
            {
              trigger: baseTrigger,
              videoId: entry.videoId,
              title: analyzed.title,
              phase: 'done',
              outcome: 'completed',
              message: `${reason}のため自動更新を完了（30分枠 ${nextSlowRunCount}/${SLOW_MAX_RUNS}回目・最終TS ${tsCountAfter}件）。`,
              timestampCountBefore: countBefore,
              timestampCountAfter: tsCountAfter,
            },
            now
          );
        } else {
          entry.noChangeCount = nextNoChange;
          entry.nextCheckAt = new Date(nowMs + THIRTY_MINUTES_MS).toISOString();

          appendAutoSyncLog(
            {
              trigger: baseTrigger,
              videoId: entry.videoId,
              title: analyzed.title,
              phase: 'slow_30m',
              outcome: changed ? 'updated' : 'no_change',
              message: changed
                ? `30分間隔更新（${nextSlowRunCount}/${SLOW_MAX_RUNS}回目）で変更を検知（TS ${countBefore} → ${tsCountAfter}件）。`
                : `30分間隔更新（${nextSlowRunCount}/${SLOW_MAX_RUNS}回目）：変化なし（連続${nextNoChange}/${SLOW_NO_CHANGE_LIMIT}回・TS ${tsCountAfter}件）。`,
              timestampCountBefore: countBefore,
              timestampCountAfter: tsCountAfter,
            },
            now
          );
        }

        hasFileChanges = true;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      entry.lastCheckedAt = nowIso;
      entry.nextCheckAt = new Date(nowMs + FIVE_MINUTES_MS).toISOString();
      entry.updatedAt = nowIso;

      appendAutoSyncLog(
        {
          trigger: baseTrigger,
          videoId: entry.videoId,
          title: entry.title,
          phase: currentPhaseBeforeRun,
          outcome: 'error',
          message: `更新エラーのため5分後に再試行予定: ${msg}`,
        },
        now
      );
      hasFileChanges = true;
    }
  }

  // 2) 毎日朝5:00（JST）の全体巡回
  const shouldRunDailySweep =
    options?.forceDailySweep === true ||
    (isJstFiveAmWindow(now) && state.lastDailySweepDateJst !== jstDateKey);

  if (shouldRunDailySweep) {
    let sweepUpdatedCount = 0;
    let sweepMissingCount = 0;

    for (const vid of videos) {
      const filePath = path.join(getDataDir(), `${path.basename(vid.videoId)}.json`);
      const missingFile = !fs.existsSync(filePath);

      try {
        const analyzed = await analyzeVideoFresh(
          vid.videoId,
          vid.title,
          vid.publishedAt
        );
        const nextSig = buildTimestampSignature(analyzed.timestamps);
        const nextCount = analyzed.timestamps.length;

        let prevCount = 0;
        let prevSig = '';
        if (!missingFile) {
          try {
            const prevJson = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            prevCount = Array.isArray(prevJson.timestamps)
              ? prevJson.timestamps.length
              : 0;
            prevSig = buildTimestampSignature(
              Array.isArray(prevJson.timestamps) ? prevJson.timestamps : []
            );
          } catch {
            // 無視
          }
        }

        if (missingFile || nextSig !== prevSig) {
          writeVideoArchiveJson(vid.videoId, analyzed, nowIso);
          sweepUpdatedCount++;
          if (missingFile) sweepMissingCount++;
          hasFileChanges = true;
        }

        if (state.videos[vid.videoId]) {
          state.videos[vid.videoId].lastTimestampCount = nextCount;
          state.videos[vid.videoId].lastSignature = nextSig;
          state.videos[vid.videoId].updatedAt = nowIso;
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        appendAutoSyncLog(
          {
            trigger: 'daily_sweep_05jst',
            videoId: vid.videoId,
            title: vid.title,
            phase: 'daily_sweep',
            outcome: 'error',
            message: `朝5時全体巡回エラー: ${msg}`,
          },
          now
        );
        hasFileChanges = true;
      }
    }

    state.lastDailySweepDateJst = jstDateKey;
    hasFileChanges = true;

    appendAutoSyncLog(
      {
        trigger: 'daily_sweep_05jst',
        videoId: 'ALL_ARCHIVES',
        title: `${CHANNEL_HANDLE} 全${videos.length}アーカイブ全体巡回`,
        phase: 'daily_sweep',
        outcome: sweepUpdatedCount > 0 ? 'updated' : 'no_change',
        message:
          sweepUpdatedCount > 0
            ? `朝5時巡回完了：${sweepUpdatedCount}件を更新（うち未収集補完 ${sweepMissingCount}件）。`
            : `朝5時巡回完了（全${videos.length}件確認・差分なし）。`,
        timestampCountAfter: videos.length,
      },
      now
    );
  }

  if (hasFileChanges) {
    saveAutoSyncState(state);
  }

  return {
    hasFileChanges,
    trackedCount: Object.keys(state.videos).length,
    dailySweepExecuted: shouldRunDailySweep,
  };
}