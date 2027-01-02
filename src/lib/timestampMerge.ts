import { Innertube } from 'youtubei.js';
import type { MoodTagId } from '@/types/archive';

export type ExtractedTimestamp = {
  time: string;
  seconds: number;
  label: string;
  source: string;
  authors: string[];
  count: number;
  moods?: MoodTagId[];
};

let sharedInnertubePromise: Promise<Innertube> | null = null;

async function getSharedInnertube(): Promise<Innertube> {
  if (!sharedInnertubePromise) {
    sharedInnertubePromise = Innertube.create({ retrieve_player: false }).catch((err) => {
      sharedInnertubePromise = null;
      throw err;
    });
  }
  return sharedInnertubePromise;
}

export function formatSecondsClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function parseTimestampTokenToSeconds(token: string): number | null {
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
    const match = line.match(/(?:^|[^\d:])(\d{1,2}:\d{2}(?::\d{2})?)(?!\d)/);
    if (!match) continue;
    const rawTime = match[1];
    const seconds = parseTimestampTokenToSeconds(rawTime);
    if (seconds === null) continue;

    const label = line
      .replace(rawTime, '')
      .replace(/^[\s\-–—・【】\[\]()（）:：]+|[\s\-–—・【】\[\]()（）:：]+$/g, '')
      .trim();

    results.push({
      time: formatSecondsClock(seconds),
      seconds,
      label: label || '（見どころ）',
      source,
      authors: [authorName],
      count: 1,
    });
  }

  return results;
}

function isPlaceholderLabel(label: string): boolean {
  const t = label.trim();
  return !t || t === '（見どころ）' || /見どころ$/.test(t);
}

/**
 * 既存のタイムスタンプ配列と新規取得分を 5 秒バケット単位で欠損なくマージする。
 */
export function mergeTimestampLists(
  lists: ExtractedTimestamp[][]
): ExtractedTimestamp[] {
  const mergedMap = new Map<number, ExtractedTimestamp>();

  for (const list of lists) {
    for (const ts of list) {
      if (!ts || !Number.isFinite(ts.seconds)) continue;
      const safeSec = Math.max(0, Math.floor(ts.seconds));
      const bucketKey = Math.floor(safeSec / 5) * 5;
      const prev = mergedMap.get(bucketKey);

      const cleanAuthors = Array.isArray(ts.authors)
        ? ts.authors.map((a) => String(a || '').trim()).filter(Boolean)
        : [];
      const fallbackAuthors = cleanAuthors.length > 0 ? cleanAuthors : ['視聴者'];

      if (!prev) {
        const uniqueAuthors = Array.from(new Set(fallbackAuthors));
        mergedMap.set(bucketKey, {
          time: ts.time || formatSecondsClock(safeSec),
          seconds: safeSec,
          label: ts.label || '（見どころ）',
          source: ts.source || 'コメント',
          authors: uniqueAuthors,
          count: uniqueAuthors.length,
        });
      } else {
        for (const author of fallbackAuthors) {
          if (!prev.authors.includes(author)) {
            prev.authors.push(author);
          }
        }
        prev.count = prev.authors.length;

        if (
          (isPlaceholderLabel(prev.label) && !isPlaceholderLabel(ts.label)) ||
          (!isPlaceholderLabel(ts.label) && ts.label.length > prev.label.length)
        ) {
          prev.label = ts.label;
        }
      }
    }
  }

  return Array.from(mergedMap.values()).sort((a, b) => a.seconds - b.seconds);
}

export async function fetchPaginatedCommentTimestampsApi(
  videoId: string,
  apiKey: string,
  maxPages = 5
): Promise<ExtractedTimestamp[]> {
  const collected: ExtractedTimestamp[] = [];
  let pageToken = '';

  for (let page = 0; page < maxPages; page++) {
    const threadsUrl = new URL('https://www.googleapis.com/youtube/v3/commentThreads');
    threadsUrl.searchParams.set('part', 'snippet,replies');
    threadsUrl.searchParams.set('videoId', videoId);
    threadsUrl.searchParams.set('maxResults', '100');
    threadsUrl.searchParams.set('order', 'time');
    if (pageToken) {
      threadsUrl.searchParams.set('pageToken', pageToken);
    }
    threadsUrl.searchParams.set('key', apiKey);

    const threadsRes = await fetch(threadsUrl.toString(), {
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    if (!threadsRes.ok) {
      if (page === 0) {
        throw new Error(`YouTube commentThreads HTTP ${threadsRes.status}`);
      }
      break;
    }

    const threadsJson = await threadsRes.json();
    const items = Array.isArray(threadsJson?.items) ? threadsJson.items : [];

    for (const thread of items) {
      const topSnippet = thread?.snippet?.topLevelComment?.snippet;
      const commentText = topSnippet?.textOriginal || '';
      const author = topSnippet?.authorDisplayName || '視聴者';
      collected.push(...extractTimestampsFromText(commentText, author, 'コメント'));

      const replies = Array.isArray(thread?.replies?.comments)
        ? thread.replies.comments
        : [];
      for (const reply of replies) {
        const replySnippet = reply?.snippet;
        const replyText = replySnippet?.textOriginal || '';
        const replyAuthor = replySnippet?.authorDisplayName || '視聴者';
        collected.push(...extractTimestampsFromText(replyText, replyAuthor, 'コメント'));
      }
    }

    pageToken = threadsJson?.nextPageToken || '';
    if (!pageToken) break;
  }

  return collected;
}

type InnertubeCommentLike = {
  comment?: {
    content?: { text?: string };
    author?: { name?: string };
  };
  replies?: {
    contents?: Array<{
      comment?: {
        content?: { text?: string };
        author?: { name?: string };
      };
    }>;
  };
};

export async function fetchLiveCommentTimestamps(
  videoId: string,
  options?: { apiKey?: string; maxPages?: number }
): Promise<{
  timestamps: ExtractedTimestamp[];
  source: 'youtube-api' | 'youtubei' | 'none';
}> {
  const apiKey = options?.apiKey ?? process.env.YOUTUBE_API_KEY;
  const maxPages = options?.maxPages ?? 1;

  if (apiKey) {
    try {
      const timestamps = await fetchPaginatedCommentTimestampsApi(
        videoId,
        apiKey,
        maxPages
      );
      return { timestamps, source: 'youtube-api' };
    } catch (err) {
      console.warn(
        `[live-comments] YouTube API failed for ${videoId}, falling back to youtubei.js:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  try {
    const yt = await getSharedInnertube();
    const commentsSection = (await yt.getComments(videoId, 'NEWEST_FIRST')) as unknown as {
      contents?: InnertubeCommentLike[];
    };
    const contents = Array.isArray(commentsSection?.contents)
      ? commentsSection.contents
      : [];
    const collected: ExtractedTimestamp[] = [];

    for (const thread of contents) {
      const text = thread?.comment?.content?.text || '';
      const author = thread?.comment?.author?.name || '視聴者';
      if (text) {
        collected.push(...extractTimestampsFromText(text, author, 'コメント'));
      }

      const replyList = Array.isArray(thread?.replies?.contents)
        ? thread.replies.contents
        : [];
      for (const reply of replyList) {
        const rText = reply?.comment?.content?.text || '';
        const rAuthor = reply?.comment?.author?.name || '視聴者';
        if (rText) {
          collected.push(...extractTimestampsFromText(rText, rAuthor, 'コメント'));
        }
      }
    }

    return { timestamps: collected, source: 'youtubei' };
  } catch (err) {
    console.warn(
      `[live-comments] youtubei.js failed for ${videoId}:`,
      err instanceof Error ? err.message : err
    );
    return { timestamps: [], source: 'none' };
  }
}
