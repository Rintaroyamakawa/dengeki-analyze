export type YouTubeVideoResource = {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
    publishedAt?: string;
    liveBroadcastContent?: string;
  };
  status?: {
    privacyStatus?: string;
  };
  liveStreamingDetails?: {
    actualStartTime?: string;
    actualEndTime?: string;
    scheduledStartTime?: string;
  };
  contentDetails?: {
    duration?: string;
  };
};

// 通常のライブ配信アーカイブとみなす最低尺（3分未満はショート・プレミア告知等の誤混入を防ぐ）
const MIN_LIVESTREAM_DURATION_SECONDS = 180;

const EXCLUDED_TITLE_PATTERNS: RegExp[] = [
  /スケジュール/,
  /発売中/,
  /メンバー限定/,
  /メン限/,
  /members[\s-]*only/i,
  /歌ってみた/,
  /\bcover\b/i,
  /\bmv\b/i,
  /#?shorts\b/i,
];

const EXCLUDED_DESCRIPTION_PATTERNS: RegExp[] = [
  /メンバー限定/,
  /メン限/,
  /members[\s-]*only/i,
];

export function parseIsoDurationToSeconds(iso?: string): number {
  if (!iso) return 0;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * YouTubeチャンネルID（UC...）から用途別プレイリストIDを生成する。
 * - UULV: 公開ライブ配信のみ
 * - UUMO: メンバー限定動画・配信
 * - UUSH: ショート動画
 * - UULF: 通常アップロード動画
 */
export function getChannelPlaylistId(
  channelId: string,
  prefix: 'UU' | 'UULV' | 'UUMO' | 'UUSH' | 'UULF'
): string | null {
  const trimmed = channelId.trim();
  if (!trimmed.startsWith('UC') || trimmed.length < 10) return null;
  return `${prefix}${trimmed.slice(2)}`;
}

export async function fetchPlaylistVideoIds(
  playlistId: string,
  apiKey: string,
  maxPages = 20
): Promise<string[]> {
  const ids: string[] = [];
  let pageToken = '';
  let pages = 0;

  while (pages < maxPages) {
    const url = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
    url.searchParams.set('part', 'snippet');
    url.searchParams.set('playlistId', playlistId);
    url.searchParams.set('maxResults', '50');
    if (pageToken) {
      url.searchParams.set('pageToken', pageToken);
    }
    url.searchParams.set('key', apiKey);

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) {
      // UUMO 等、対象動画が0件のチャンネルでは 404 になるため空配列として扱う
      if (res.status === 404) return ids;
      const errJson = await res.json().catch(() => null);
      const msg = errJson?.error?.message || `HTTP ${res.status}`;
      throw new Error(`プレイリスト取得エラー (${playlistId}): ${msg}`);
    }

    const json = await res.json();
    const items = Array.isArray(json?.items) ? json.items : [];
    for (const item of items) {
      const title = item?.snippet?.title || '';
      const vid = item?.snippet?.resourceId?.videoId;
      if (vid && title !== 'Private video' && title !== 'Deleted video') {
        ids.push(vid);
      }
    }

    pageToken = json?.nextPageToken || '';
    pages += 1;
    if (!pageToken) break;
  }

  return Array.from(new Set(ids));
}

export async function fetchMembersOnlyVideoIdSet(
  channelId: string,
  apiKey: string
): Promise<Set<string>> {
  const uumoId = getChannelPlaylistId(channelId, 'UUMO');
  if (!uumoId) return new Set();
  try {
    const ids = await fetchPlaylistVideoIds(uumoId, apiKey, 20);
    return new Set(ids);
  } catch {
    return new Set();
  }
}

export function isEligiblePublicLiveStream(
  video: YouTubeVideoResource,
  options?: {
    membersOnlyIds?: Set<string>;
    publicLiveIds?: Set<string>;
  }
): boolean {
  const videoId = video.id?.trim();
  if (!videoId) return false;

  // 1. メンバー限定プレイリスト（UUMO）に含まれるものは無条件除外
  if (options?.membersOnlyIds?.has(videoId)) {
    return false;
  }

  // 2. 公開ライブ配信プレイリスト（UULV）が取得できている場合はそこに含まれるもののみ許可
  if (
    options?.publicLiveIds &&
    options.publicLiveIds.size > 0 &&
    !options.publicLiveIds.has(videoId)
  ) {
    return false;
  }

  // 3. 公開状態チェック（非公開・限定公開を除外）
  if (video.status?.privacyStatus !== 'public') {
    return false;
  }

  // 4. 完了済みのライブ配信アーカイブのみ許可（通常動画・ショート・配信前待機所・配信中を除外）
  const live = video.liveStreamingDetails;
  if (!live || !live.actualStartTime || !live.actualEndTime) {
    return false;
  }

  // 5. 極端に短いもの（ショートや告知プレミア等）を除外
  const durationSeconds = parseIsoDurationToSeconds(video.contentDetails?.duration);
  if (durationSeconds > 0 && durationSeconds < MIN_LIVESTREAM_DURATION_SECONDS) {
    return false;
  }

  // 6. タイトル・概要欄の除外キーワードチェック
  const title = video.snippet?.title || '';
  const description = video.snippet?.description || '';

  if (EXCLUDED_TITLE_PATTERNS.some((pattern) => pattern.test(title))) {
    return false;
  }
  if (EXCLUDED_DESCRIPTION_PATTERNS.some((pattern) => pattern.test(description))) {
    return false;
  }

  return true;
}
