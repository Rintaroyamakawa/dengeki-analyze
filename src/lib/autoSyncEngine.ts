import fs from 'fs';
import path from 'path';

export type SyncedVideoCandidate = {
  videoId: string;
  title: string;
  publishedAt: string | null;
  durationSeconds?: number;
};

export type ExtractedTimestamp = {
  time: string;
  seconds: number;
  label: string;
  source: string;
  authors: string[];
  count: number;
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
  maxCount: number;
  category?: string;
};

export type AutoSyncResult = {
  channelInput: string;
  totalFound: number;
  newCollectedCount: number;
  skippedCount: number;
  collectedVideoIds: string[];
  errors: Array<{ videoId: string; message: string }>;
};

export type AutoSyncCycleOptions = {
  channelInput?: string;
  maxResults?: number;
  trigger?: string;
  forceDailySweep?: boolean;
};

const DATA_DIR = path.join(process.cwd(), 'src', 'data');
const INDEX_FILE = path.join(DATA_DIR, 'archives.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadExistingArchives(): ArchiveDetailPayload[] {
  ensureDataDir();
  if (!fs.existsSync(INDEX_FILE)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(INDEX_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveArchivesIndex(items: ArchiveDetailPayload[]): void {
  ensureDataDir();
  fs.writeFileSync(INDEX_FILE, JSON.stringify(items, null, 2), 'utf-8');
}

export function saveArchiveDetail(detail: ArchiveDetailPayload): void {
  ensureDataDir();
  const detailPath = path.join(DATA_DIR, `${detail.videoId}.json`);
  fs.writeFileSync(detailPath, JSON.stringify(detail, null, 2), 'utf-8');

  const existing = loadExistingArchives();
  const map = new Map<string, ArchiveDetailPayload>();
  for (const item of existing) {
    if (item?.videoId) {
      map.set(item.videoId, item);
    }
  }
  map.set(detail.videoId, detail);

  const sorted = Array.from(map.values()).sort((a, b) => {
    const tA = new Date(a.publishedAt || a.updatedAt || 0).getTime();
    const tB = new Date(b.publishedAt || b.updatedAt || 0).getTime();
    return tB - tA;
  });

  saveArchivesIndex(sorted);
}

function parseIsoDurationToSeconds(iso?: string): number {
  if (!iso) return 0;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return hours * 3600 + minutes * 60 + seconds;
}

function formatSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function parseTimestampTokenToSeconds(token: string): number | null {
  const parts = token.split(':').map((n) => Number(n));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) {
    const [m, s] = parts;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  if (parts.length === 3) {
    const [h, m, s] = parts;
    if (m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }
  return null;
}

export function extractTimestampsFromText(
  text: string,
  authorName = '視聴者',
  source = 'コメント'
): ExtractedTimestamp[] {
  if (!text) return [];
  const results: ExtractedTimestamp[] = [];
  const lines = text.split(/\r?\n/);

  for (const line of lines) {
    const match = line.match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
    if (!match) continue;
    const rawTime = match[1];
    const seconds = parseTimestampTokenToSeconds(rawTime);
    if (seconds === null) continue;

    const label = line
      .replace(rawTime, '')
      .replace(/^[\s\-–—・【】\[\]()（）:：]+|[\s\-–—・【】\[\]()（）:：]+$/g, '')
      .trim();

    results.push({
      time: formatSeconds(seconds),
      seconds,
      label: label || `${formatSeconds(seconds)} 見どころ`,
      source,
      authors: [authorName],
      count: 1,
    });
  }

  return results;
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

  const res = await fetch(url.toString());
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
  const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
  searchUrl.searchParams.set('part', 'snippet');
  searchUrl.searchParams.set('channelId', channelId);
  searchUrl.searchParams.set('type', 'video');
  searchUrl.searchParams.set('order', 'date');
  searchUrl.searchParams.set('maxResults', String(Math.min(50, Math.max(1, maxResults))));
  searchUrl.searchParams.set('key', apiKey);

  const searchRes = await fetch(searchUrl.toString());
  if (!searchRes.ok) {
    throw new Error(`動画一覧の取得に失敗しました (${searchRes.status})`);
  }
  const searchJson = await searchRes.json();
  const items = Array.isArray(searchJson?.items) ? searchJson.items : [];

  const videoIds: string[] = items
    .map((it: { id?: { videoId?: string } }) => it?.id?.videoId)
    .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);

  if (videoIds.length === 0) {
    return [];
  }

  const detailsUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
  detailsUrl.searchParams.set('part', 'snippet,contentDetails');
  detailsUrl.searchParams.set('id', videoIds.join(','));
  detailsUrl.searchParams.set('key', apiKey);

  const detailsRes = await fetch(detailsUrl.toString());
  const detailsJson = detailsRes.ok ? await detailsRes.json() : { items: [] };
  const durationMap = new Map<string, number>();

  for (const v of Array.isArray(detailsJson?.items) ? detailsJson.items : []) {
    if (v?.id) {
      durationMap.set(v.id, parseIsoDurationToSeconds(v?.contentDetails?.duration));
    }
  }

  return items.map(
    (it: {
      id?: { videoId?: string };
      snippet?: { title?: string; publishedAt?: string };
    }) => {
      const vid = it?.id?.videoId || '';
      return {
        videoId: vid,
        title: it?.snippet?.title || vid,
        publishedAt: it?.snippet?.publishedAt || null,
        durationSeconds: durationMap.get(vid) ?? 0,
      };
    }
  );
}

export async function analyzeVideoHighlights(
  video: SyncedVideoCandidate
): Promise<ArchiveDetailPayload> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  const nowIso = new Date().toISOString();
  const collectedTimestamps: ExtractedTimestamp[] = [];
  let title = video.title;
  let publishedAt = video.publishedAt;
  let duration = video.durationSeconds ?? 0;

  if (apiKey) {
    const videoUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
    videoUrl.searchParams.set('part', 'snippet,contentDetails');
    videoUrl.searchParams.set('id', video.videoId);
    videoUrl.searchParams.set('key', apiKey);

    const videoRes = await fetch(videoUrl.toString());
    if (videoRes.ok) {
      const videoJson = await videoRes.json();
      const info = videoJson?.items?.[0];
      if (info?.snippet?.title) title = info.snippet.title;
      if (info?.snippet?.publishedAt) publishedAt = info.snippet.publishedAt;
      if (info?.contentDetails?.duration) {
        duration = parseIsoDurationToSeconds(info.contentDetails.duration);
      }
      if (info?.snippet?.description) {
        collectedTimestamps.push(
          ...extractTimestampsFromText(info.snippet.description, '配信者', '概要欄')
        );
      }
    }

    const threadsUrl = new URL('https://www.googleapis.com/youtube/v3/commentThreads');
    threadsUrl.searchParams.set('part', 'snippet');
    threadsUrl.searchParams.set('videoId', video.videoId);
    threadsUrl.searchParams.set('maxResults', '100');
    threadsUrl.searchParams.set('order', 'relevance');
    threadsUrl.searchParams.set('key', apiKey);

    const threadsRes = await fetch(threadsUrl.toString());
    if (threadsRes.ok) {
      const threadsJson = await threadsRes.json();
      for (const thread of Array.isArray(threadsJson?.items) ? threadsJson.items : []) {
        const topSnippet = thread?.snippet?.topLevelComment?.snippet;
        const commentText = topSnippet?.textOriginal || '';
        const author = topSnippet?.authorDisplayName || '視聴者';
        collectedTimestamps.push(
          ...extractTimestampsFromText(commentText, author, 'コメント')
        );
      }
    }
  }

  const mergedMap = new Map<number, ExtractedTimestamp>();
  for (const ts of collectedTimestamps) {
    const bucketKey = Math.floor(ts.seconds / 5) * 5;
    const prev = mergedMap.get(bucketKey);
    if (!prev) {
      mergedMap.set(bucketKey, { ...ts });
    } else {
      prev.count += 1;
      for (const a of ts.authors) {
        if (!prev.authors.includes(a)) {
          prev.authors.push(a);
        }
      }
    }
  }

  const timestamps = Array.from(mergedMap.values()).sort((a, b) => a.seconds - b.seconds);
  const maxCount = Math.max(1, ...timestamps.map((t) => t.count || 1));
  const totalMinutes = Math.max(1, Math.ceil(Math.max(duration, 60) / 60));

  const minuteCounts = new Map<number, number>();
  for (const ts of timestamps) {
    const m = Math.floor(ts.seconds / 60);
    minuteCounts.set(m, (minuteCounts.get(m) ?? 0) + (ts.count || 1));
  }

  const heatmapData: HeatmapBucket[] = [];
  for (let m = 0; m < totalMinutes; m++) {
    const sec = m * 60;
    heatmapData.push({
      minute: m,
      timeLabel: formatSeconds(sec),
      count: minuteCounts.get(m) ?? 0,
      targetSeconds: sec,
      targetLabel: `${formatSeconds(sec)} 付近の配信シーン`,
    });
  }

  return {
    videoId: video.videoId,
    title,
    publishedAt,
    updatedAt: nowIso,
    collectedAt: nowIso,
    duration,
    timestamps,
    heatmapData,
    maxCount,
  };
}

export async function runAutoSyncEngine(
  options?: AutoSyncCycleOptions
): Promise<AutoSyncResult> {
  const channelInput =
    options?.channelInput ||
    process.env.YOUTUBE_CHANNEL_HANDLE ||
    process.env.YOUTUBE_CHANNEL_ID ||
    '@DengekiNico';
  const maxResults =
    options?.maxResults ?? (options?.forceDailySweep ? 50 : 20);

  const existing = loadExistingArchives();
  const existingIds = new Set(existing.map((item) => item.videoId));
  const candidates = await fetchChannelVideos(channelInput, maxResults);

  const collectedVideoIds: string[] = [];
  const errors: Array<{ videoId: string; message: string }> = [];
  let skippedCount = 0;

  for (const candidate of candidates) {
    if (!candidate.videoId) continue;
    if (existingIds.has(candidate.videoId)) {
      skippedCount += 1;
      continue;
    }

    try {
      const analyzed = await analyzeVideoHighlights(candidate);
      saveArchiveDetail(analyzed);
      existingIds.add(candidate.videoId);
      collectedVideoIds.push(candidate.videoId);
    } catch (err: unknown) {
      errors.push({
        videoId: candidate.videoId,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    channelInput,
    totalFound: candidates.length,
    newCollectedCount: collectedVideoIds.length,
    skippedCount,
    collectedVideoIds,
    errors,
  };
}

export async function runAutoSyncCycle(
  options?: AutoSyncCycleOptions
): Promise<AutoSyncResult> {
  return runAutoSyncEngine(options);
}

export default runAutoSyncEngine;