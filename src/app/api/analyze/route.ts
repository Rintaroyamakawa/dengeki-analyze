import { NextRequest, NextResponse } from 'next/server';
import { Innertube } from 'youtubei.js';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { guardLocalOnlyMutation, RESERVED_DATA_IDS } from '@/lib/localGuard';
import { rebuildArchiveIndexes } from '@/lib/archives.server';
import { writeJsonAtomicSync } from '@/lib/fsAtomic.server';
import {
  mergeTimestampLists,
  type ExtractedTimestamp,
} from '@/lib/timestampMerge';

const execFileAsync = promisify(execFile);

let youtubeClient: Innertube | null = null;

async function getYoutubeClient() {
  if (!youtubeClient) {
    youtubeClient = await Innertube.create({ retrieve_player: false });
  }
  return youtubeClient;
}

function extractVideoId(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  const regex =
    /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:$|[&#?/])/;
  const match = url.trim().match(regex);
  if (!match) return null;
  const candidate = match[1];
  if (RESERVED_DATA_IDS.has(candidate)) return null;
  return candidate;
}

function timeToSeconds(timeStr: string): number {
  const parts = timeStr.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function extractTimestampsFromText(text: string, author: string) {
  const lines = text.split('\n');
  const results: { time: string; seconds: number; label: string; source: string; author: string }[] = [];
  const timeRegex = /\b(\d{1,2}:\d{2}(?::\d{2})?)\b/;

  for (const line of lines) {
    const match = line.match(timeRegex);
    if (match) {
      const timeStr = match[1];
      const label = line.replace(timeStr, '').replace(/^[\s\-・:：]+/, '').trim() || '（見どころ）';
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

function findOffsetMs(obj: any): number {
  if (!obj || typeof obj !== 'object') return 0;

  const directCandidates = [
    obj.video_offset_time_msec,
    obj.videoOffsetTimeMsec,
    obj.item?.video_offset_time_msec,
    obj.item?.videoOffsetTimeMsec,
    obj.addChatItemAction?.item?.liveChatTextMessageRenderer?.videoOffsetTimeMsec,
    obj.addChatItemAction?.item?.liveChatPaidMessageRenderer?.videoOffsetTimeMsec,
    obj.addChatItemAction?.item?.liveChatMembershipItemRenderer?.videoOffsetTimeMsec,
    obj.addChatItemAction?.item?.liveChatViewerEngagementMessageRenderer?.videoOffsetTimeMsec,
  ];

  for (const val of directCandidates) {
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) {
      return num;
    }
  }

  const visited = new Set<any>();
  const stack: any[] = [obj];

  while (stack.length > 0) {
    const curr = stack.pop();
    if (!curr || typeof curr !== 'object' || visited.has(curr)) continue;
    visited.add(curr);

    for (const [k, v] of Object.entries(curr)) {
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
  minuteMap: Record<number, number>;
  chatFetchedCount: number;
} {
  const minuteMap: Record<number, number> = {};
  let chatFetchedCount = 0;

  const raw = fs.readFileSync(filePath, 'utf-8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);

  const spamPattern = /#acvr|#ozeu|\bozeu\b|おぜうさいつお/i;
  for (const line of lines) {
    if (spamPattern.test(line)) continue;
    try {
      const parsed = JSON.parse(line);
      const offsetMs = findOffsetMs(parsed);
      if (offsetMs > 0) {
        const seconds = Math.floor(offsetMs / 1000);
        const minuteKey = Math.floor(seconds / 60);
        minuteMap[minuteKey] = (minuteMap[minuteKey] || 0) + 1;
        chatFetchedCount++;
      }
    } catch {
      // 不正な行はスキップ
    }
  }

  return { minuteMap, chatFetchedCount };
}

function cleanupTempFiles(tmpDir: string, prefix: string) {
  try {
    if (!fs.existsSync(tmpDir)) return;
    const files = fs.readdirSync(tmpDir);
    for (const f of files) {
      if (f.startsWith(prefix)) {
        try {
          fs.unlinkSync(path.join(tmpDir, f));
        } catch {
          // 個別ファイル削除失敗は無視
        }
      }
    }
  } catch {
    // クリーンアップ失敗は無視
  }
}

async function collectLiveChatMinuteMap(videoId: string): Promise<{
  minuteMap: Record<number, number>;
  chatFetchedCount: number;
}> {
  const minuteMap: Record<number, number> = {};
  let chatFetchedCount = 0;

  const tmpDir = path.join(os.tmpdir(), 'dengekiniko_livechat');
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
        '--remote-components',
        'ejs:github',
        '--no-warnings',
        '-o',
        outTemplate,
        videoUrl,
      ],
      {
        timeout: 10 * 60 * 1000,
        maxBuffer: 20 * 1024 * 1024,
      }
    );

    const files = fs.readdirSync(tmpDir);
    const chatFile = files.find(
      (f) => f.startsWith(uniquePrefix) && f.endsWith('.json')
    );

    if (chatFile) {
      const chatFilePath = path.join(tmpDir, chatFile);
      const parsed = parseLiveChatJsonFile(chatFilePath);
      Object.assign(minuteMap, parsed.minuteMap);
      chatFetchedCount = parsed.chatFetchedCount;
    }
  } catch (e: any) {
    console.warn(`[LiveChat yt-dlp] videoId=${videoId} 取得スキップ/失敗:`, e?.message || e);
  } finally {
    cleanupTempFiles(tmpDir, uniquePrefix);
  }

  console.log(
    `[LiveChat] videoId=${videoId} fetched=${chatFetchedCount} minutes=${Object.keys(minuteMap).length}`
  );

  return { minuteMap, chatFetchedCount };
}

export async function GET() {
  try {
    const publicDataDir = path.join(process.cwd(), 'public', 'data');
    if (!fs.existsSync(publicDataDir)) {
      return NextResponse.json({ videos: [] });
    }
    const files = fs.readdirSync(publicDataDir);
    const videos = files
      .filter((file) => file.endsWith('.json'))
      .map((file) => file.replace('.json', ''))
      .filter((videoId) => !RESERVED_DATA_IDS.has(videoId))
      .map((videoId) => ({ videoId }));
    return NextResponse.json({ videos });
  } catch (error: unknown) {
    console.error('List API Error:', error);
    return NextResponse.json({ videos: [] }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const blocked = guardLocalOnlyMutation(req);
  if (blocked) return blocked;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'リクエスト形式が正しくありません' }, { status: 400 });
    }
    const url = (body as { url?: unknown }).url;
    const forceReanalyze = Boolean((body as { force?: unknown }).force);
    const videoId = extractVideoId(url);

    if (!videoId) {
      return NextResponse.json({ error: '有効なYouTube URLではありません' }, { status: 400 });
    }

    const dataFilePath = path.join(process.cwd(), 'public', 'data', `${videoId}.json`);
    let existingData: {
      title?: string;
      duration?: number;
      publishedAt?: string | null;
      collectedAt?: string;
      category?: string;
      timestamps?: ExtractedTimestamp[];
      heatmapData?: Array<{ minute: number; timeLabel: string; count: number }>;
      maxCount?: number;
    } | null = null;

    if (fs.existsSync(dataFilePath)) {
      try {
        const fileContent = fs.readFileSync(dataFilePath, 'utf-8');
        existingData = JSON.parse(fileContent);
        if (
          !forceReanalyze &&
          existingData &&
          ((existingData.timestamps && existingData.timestamps.length > 0) ||
            (existingData.maxCount && existingData.maxCount > 1))
        ) {
          return NextResponse.json(existingData);
        }
      } catch (e) {
        console.warn('保存済みJSONの読み込みに失敗しました:', e);
      }
    }

    const youtube = await getYoutubeClient();
    const info = await youtube.getBasicInfo(videoId);

    let title = info.basic_info?.title;
    if (!title || title === 'タイトル不明') {
      try {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
          { signal: AbortSignal.timeout(10_000) }
        );
        if (oembedRes.ok) {
          const oembedData = await oembedRes.json();
          if (oembedData.title) {
            title = oembedData.title;
          }
        }
      } catch (e) {
        console.warn('oEmbed取得失敗:', e);
      }
    }
    title = title || existingData?.title || 'タイトル不明';

    const rawDuration = info.basic_info.duration || existingData?.duration || 0;
    const rawDate = info.basic_info.start_timestamp || info.basic_info.upload_date;
    let publishedAt: string | null =
      typeof existingData?.publishedAt === 'string' ? existingData.publishedAt : null;
    if (rawDate) {
      const parsedDate = new Date(rawDate);
      if (!Number.isNaN(parsedDate.getTime())) {
        publishedAt = parsedDate.toISOString();
      }
    }

    let rawTimestamps: { time: string; seconds: number; label: string; source: string; author: string }[] = [];

    try {
      const commentsSection: any = await youtube.getComments(videoId);
      const contents = commentsSection?.contents || commentsSection;

      if (contents && Array.isArray(contents)) {
        for (const thread of contents) {
          const comment = thread.comment;
          if (comment?.content?.text) {
            const text = comment.content.text;
            const author = comment.author?.name || '視聴者';
            const extracted = extractTimestampsFromText(text, author);
            rawTimestamps = rawTimestamps.concat(extracted);
          }

          const replies = thread.replies?.contents || thread.replies;
          if (replies && Array.isArray(replies)) {
            for (const reply of replies) {
              const replyComment = reply.comment;
              if (replyComment?.content?.text) {
                const text = replyComment.content.text;
                const replyAuthor = replyComment.author?.name || '視聴者';
                const extracted = extractTimestampsFromText(text, replyAuthor);
                rawTimestamps = rawTimestamps.concat(extracted);
              }
            }
          }
        }
      }
    } catch (e) {
      console.warn('コメント取得スキップ:', e);
    }

    const mergedMap = new Map<
      number,
      { time: string; seconds: number; label: string; source: string; authors: string[]; count: number }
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
        if (!group.authors.includes(item.author)) {
          group.authors.push(item.author);
        }
        group.count = group.authors.length;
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

    const freshTimestamps: ExtractedTimestamp[] = Array.from(mergedMap.values());
    const existingTimestamps: ExtractedTimestamp[] = Array.isArray(existingData?.timestamps)
      ? existingData.timestamps
      : [];
    const allTimestamps = mergeTimestampLists([existingTimestamps, freshTimestamps]);

    const { minuteMap, chatFetchedCount } = await collectLiveChatMinuteMap(videoId);

    const chatMinuteKeys = Object.keys(minuteMap)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n >= 0);
    const maxChatMinute = chatMinuteKeys.length > 0 ? Math.max(...chatMinuteKeys) : -1;
    const duration = Math.max(
      rawDuration,
      maxChatMinute >= 0 ? (maxChatMinute + 1) * 60 : 0
    );
    const totalMinutes = Math.ceil(duration / 60);
    const maxCount = Math.max(1, ...allTimestamps.map((t) => t.count || 1));

    const existingHasChat =
      Array.isArray(existingData?.heatmapData) &&
      existingData.heatmapData.some((h) => (h?.count || 0) > 0);

    let heatmapData: Array<{ minute: number; timeLabel: string; count: number }>;
    if (chatFetchedCount === 0 && existingHasChat && existingData?.heatmapData) {
      heatmapData = existingData.heatmapData;
    } else {
      heatmapData = [];
      for (let m = 0; m < totalMinutes; m++) {
        const count = minuteMap[m] || 0;
        const hours = Math.floor(m / 60);
        const mins = m % 60;
        const timeLabel = hours > 0 ? `${hours}h${mins}m` : `${mins}m`;
        heatmapData.push({
          minute: m,
          timeLabel,
          count,
        });
      }
    }

    const responseData = {
      videoId,
      title,
      duration,
      publishedAt,
      collectedAt:
        typeof existingData?.collectedAt === 'string' && existingData.collectedAt
          ? existingData.collectedAt
          : new Date().toISOString(),
      ...(typeof existingData?.category === 'string' && existingData.category
        ? { category: existingData.category }
        : {}),
      timestamps: allTimestamps,
      heatmapData,
      maxCount,
    };

    try {
      const publicDataDir = path.join(process.cwd(), 'public', 'data');
      if (!fs.existsSync(publicDataDir)) {
        fs.mkdirSync(publicDataDir, { recursive: true });
      }
      const filePath = path.join(publicDataDir, `${videoId}.json`);
      writeJsonAtomicSync(filePath, responseData, true);
      rebuildArchiveIndexes();
    } catch (saveErr) {
      console.warn('JSONファイルの保存またはインデックス更新に失敗しました:', saveErr);
    }

    return NextResponse.json(responseData);
  } catch (error: any) {
    console.error('API Error:', error);
    return NextResponse.json(
      { error: `エラー: ${error.message || '動画情報の取得に失敗しました'}` },
      { status: 500 }
    );
  }
}