import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { ARCHIVE_DATA_DIR, loadArchiveListServer } from '@/lib/archives.server';
import {
  fetchMembersOnlyVideoIdSet,
  fetchPlaylistVideoIds,
  getChannelPlaylistId,
  isEligiblePublicLiveStream,
  type YouTubeVideoResource,
} from '@/lib/youtubeFilter';
import {
  checkIpRateLimit,
  timingSafeEqualString,
} from '@/lib/pushSecurity.server';

const GITHUB_OWNER = 'Rintaroyamakawa';
const GITHUB_REPO = 'dengeki-analyze';
const WORKFLOW_FILE = 'auto-sync-dengekiniko.yml';
const DEFAULT_CHANNEL_ID = 'UCOalOOX6-5TCEVRApZjj5-Q'; // 電撃ニコ / Dengeki Nico

// 配信終了1分後から初回収集を開始（最速反映・autoSyncEngine.ts と統一）
const INITIAL_DELAY_MS = 60 * 1000;
// 重複起動防止のクールダウン（直近90秒以内にすでにワークフロー開始済みなら再起動しない）
const DISPATCH_COOLDOWN_MS = 90 * 1000;
// 直近のワークフローが失敗していた場合のバックオフ（毎分メール連打ループを防止）
const FAILURE_BACKOFF_COOLDOWN_MS = [
  15 * 60 * 1000, // 1回連続失敗: 15分待機
  30 * 60 * 1000, // 2回連続失敗: 30分待機
  60 * 60 * 1000, // 3回以上連続失敗: 60分待機
] as const;
// YOUTUBE_API_KEY 未設定時の RSS フォールバック専用クールダウン（Shorts 等による毎巡回無限発火を防止）
const DISPATCH_COOLDOWN_NO_API_KEY_MS = 30 * 60 * 1000;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
};

type SyncStateItem = {
  videoId?: string;
  stage?: string;
  nextCheckAt?: string | null;
};

type SyncStateFile = {
  items?: Record<string, SyncStateItem>;
};

function getDueTrackedVideoIds(nowMs: number): string[] {
  try {
    const statePath = path.join(ARCHIVE_DATA_DIR, '_sync-state.json');
    if (!fs.existsSync(statePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf-8')) as SyncStateFile;
    const items = parsed?.items;
    if (!items || typeof items !== 'object') return [];

    const dueIds: string[] = [];
    for (const [key, item] of Object.entries(items)) {
      if (!item || item.stage === 'completed') continue;
      const vid = item.videoId || key;
      if (!vid) continue;
      if (!item.nextCheckAt) {
        dueIds.push(vid);
        continue;
      }
      const nextMs = Date.parse(item.nextCheckAt);
      if (Number.isFinite(nextMs) && nowMs >= nextMs) {
        dueIds.push(vid);
      }
    }
    return dueIds;
  } catch {
    return [];
  }
}

async function fetchRssVideoIds(channelId: string): Promise<string[]> {
  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  const res = await fetch(rssUrl, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
    headers: { 'User-Agent': 'nicosuko-archive-watcher/1.0' },
  });
  if (!res.ok) {
    throw new Error(`YouTube RSS HTTP ${res.status}`);
  }
  const xml = await res.text();
  const ids = new Set<string>();
  const re = /<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    ids.add(match[1]);
  }
  return Array.from(ids);
}

async function inspectNewUnknownVideos(
  unknownIds: string[],
  channelId: string,
  apiKey: string,
  nowMs: number
): Promise<{
  readyIds: string[];
  waitingIds: Array<{ videoId: string; readyInSec: number }>;
}> {
  if (unknownIds.length === 0) {
    return { readyIds: [], waitingIds: [] };
  }

  const batchIds = unknownIds.slice(0, 20);
  const videosUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
  videosUrl.searchParams.set('part', 'snippet,status,contentDetails,liveStreamingDetails');
  videosUrl.searchParams.set('id', batchIds.join(','));
  videosUrl.searchParams.set('key', apiKey);

  // まず軽量な videos.list (1unit) だけを取得し、完了済み公開ライブ配信候補がある場合のみ
  // メンバー限定一覧（最大20回API呼出）を取得することで通常動画/Shortsによるクォータ浪費を防止
  const videosRes = await fetch(videosUrl.toString(), {
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });

  if (!videosRes.ok) {
    throw new Error(`YouTube videos.list HTTP ${videosRes.status}`);
  }

  const videosJson = (await videosRes.json()) as { items?: YouTubeVideoResource[] };
  const items = Array.isArray(videosJson.items) ? videosJson.items : [];

  const preliminaryCandidates = items.filter((video) => {
    const vid = video.id?.trim();
    if (!vid) return false;
    return isEligiblePublicLiveStream(video);
  });

  if (preliminaryCandidates.length === 0) {
    return { readyIds: [], waitingIds: [] };
  }

  const membersOnlyIds = await fetchMembersOnlyVideoIdSet(channelId, apiKey);

  const readyIds: string[] = [];
  const waitingIds: Array<{ videoId: string; readyInSec: number }> = [];

  for (const video of preliminaryCandidates) {
    const vid = video.id?.trim();
    if (!vid) continue;
    if (!isEligiblePublicLiveStream(video, { membersOnlyIds })) {
      continue;
    }

    const endMs = video.liveStreamingDetails?.actualEndTime
      ? Date.parse(video.liveStreamingDetails.actualEndTime)
      : NaN;

    if (Number.isFinite(endMs) && nowMs < endMs + INITIAL_DELAY_MS) {
      const readyInSec = Math.max(1, Math.ceil((endMs + INITIAL_DELAY_MS - nowMs) / 1000));
      waitingIds.push({ videoId: vid, readyInSec });
      continue;
    }

    readyIds.push(vid);
  }

  return { readyIds, waitingIds };
}

async function checkRecentOrActiveWorkflowRun(
  ghToken: string,
  nowMs: number,
  cooldownMs = DISPATCH_COOLDOWN_MS
): Promise<{ busy: boolean; latestStatus?: string; latestAgeSec?: number }> {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${WORKFLOW_FILE}/runs?per_page=5`;
  const res = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${ghToken}`,
      'User-Agent': 'nicosuko-archive-watcher/1.0',
    },
  });

  if (!res.ok) {
    return { busy: false };
  }

  const json = (await res.json()) as {
    workflow_runs?: Array<{
      status?: string;
      conclusion?: string | null;
      created_at?: string;
    }>;
  };
  const runs = Array.isArray(json.workflow_runs) ? json.workflow_runs : [];

  for (const run of runs) {
    if (run.status === 'queued' || run.status === 'in_progress' || run.status === 'waiting') {
      return { busy: true, latestStatus: run.status };
    }
  }

  const latest = runs[0];
  if (latest?.created_at) {
    const createdMs = Date.parse(latest.created_at);
    if (Number.isFinite(createdMs)) {
      const ageMs = nowMs - createdMs;
      let effectiveCooldownMs = cooldownMs;

      // 直近が失敗終了している場合は連続失敗回数に応じてバックオフ待機する
      const isFailure = (c?: string | null) =>
        c === 'failure' || c === 'timed_out' || c === 'startup_failure';
      if (isFailure(latest.conclusion)) {
        let consecutiveFailures = 0;
        for (const r of runs) {
          if (isFailure(r.conclusion)) {
            consecutiveFailures += 1;
          } else {
            break;
          }
        }
        const backoffIdx = Math.min(
          FAILURE_BACKOFF_COOLDOWN_MS.length - 1,
          Math.max(0, consecutiveFailures - 1)
        );
        effectiveCooldownMs = Math.max(
          effectiveCooldownMs,
          FAILURE_BACKOFF_COOLDOWN_MS[backoffIdx]
        );
      }

      if (ageMs >= 0 && ageMs < effectiveCooldownMs) {
        return {
          busy: true,
          latestStatus: isFailure(latest.conclusion)
            ? `failure_backoff(${latest.conclusion})`
            : latest.status || 'recent',
          latestAgeSec: Math.round(ageMs / 1000),
        };
      }
    }
  }

  return { busy: false };
}

async function dispatchAutoSyncWorkflow(ghToken: string): Promise<void> {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${WORKFLOW_FILE}/dispatches`;
  const res = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${ghToken}`,
      'Content-Type': 'application/json',
      'User-Agent': 'nicosuko-archive-watcher/1.0',
    },
    body: JSON.stringify({
      ref: 'main',
      inputs: {
        daily_sweep: 'false',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub workflow_dispatch HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
}

export async function GET(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET?.trim() || '';
    const authHeader = (req.headers.get('authorization') || '').trim();
    const isProduction =
      process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
    const forceDispatch = req.nextUrl.searchParams.get('force') === '1';

    if (!cronSecret) {
      if (forceDispatch) {
        return NextResponse.json(
          { error: 'Unauthorized' },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }
      // CRON_SECRET 未設定の既存 cron-job.org 稼働を止めないため通常実行は許容しつつ、
      // 外部からの連続連打を抑止するレート制限を適用
      const rate = checkIpRateLimit(req, 'cron_archive_unauth', 2, 60_000);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: 'Too many requests' },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              'Retry-After': String(rate.retryAfterSec),
            },
          }
        );
      }
      if (isProduction) {
        console.warn(
          '[check-new-archive] CRON_SECRET is not set; please configure CRON_SECRET in Vercel & cron-job.org.'
        );
      }
    } else if (!timingSafeEqualString(authHeader, `Bearer ${cronSecret}`)) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const ghToken =
      process.env.GITHUB_TOKEN?.trim() ||
      process.env.GH_ACTIONS_DISPATCH_TOKEN?.trim() ||
      '';
    if (!ghToken) {
      return NextResponse.json(
        {
          ok: true,
          triggered: false,
          skippedReason: 'github_token_not_configured',
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const nowMs = Date.now();
    const channelId =
      process.env.YOUTUBE_CHANNEL_ID?.trim() || DEFAULT_CHANNEL_ID;
    const ytApiKey = process.env.YOUTUBE_API_KEY?.trim() || '';

    const knownArchives = loadArchiveListServer();
    const knownIdSet = new Set(knownArchives.map((a) => a.videoId));

    const reasons: string[] = [];
    let checkedRssCount = 0;
    let waitingIds: Array<{ videoId: string; readyInSec: number }> = [];

    if (forceDispatch) {
      reasons.push('manual_force');
    } else {
      // 1. すでに収集開始済みで次回点検（fast_5m / slow_30m）が到来しているアーカイブがあるか確認
      const dueTracked = getDueTrackedVideoIds(nowMs);
      for (const vid of dueTracked) {
        reasons.push(`tracked_due:${vid}`);
      }

      // 2. YouTube 公開 RSS（クォータ0）＋ UULV プレイリスト（1unit・RSSの5〜15分遅延を突破してリアルタイム検知）を並列取得
      const uulvId = ytApiKey ? getChannelPlaylistId(channelId, 'UULV') : null;
      const [rssResult, uulvResult] = await Promise.allSettled([
        fetchRssVideoIds(channelId),
        uulvId && ytApiKey
          ? fetchPlaylistVideoIds(uulvId, ytApiKey, 1)
          : Promise.resolve<string[]>([]),
      ]);

      const rssIds = rssResult.status === 'fulfilled' ? rssResult.value : [];
      const uulvIds =
        uulvResult.status === 'fulfilled' ? uulvResult.value.slice(0, 12) : [];
      checkedRssCount = rssIds.length;

      const candidateIdSet = new Set<string>([...uulvIds, ...rssIds]);
      const unknownIds = Array.from(candidateIdSet).filter(
        (id) => !knownIdSet.has(id)
      );

      if (unknownIds.length > 0) {
        if (ytApiKey) {
          const inspected = await inspectNewUnknownVideos(
            unknownIds,
            channelId,
            ytApiKey,
            nowMs
          );
          waitingIds = inspected.waitingIds;
          for (const vid of inspected.readyIds) {
            reasons.push(`new_finished_stream:${vid}`);
          }
        } else {
          // YouTube API キー未設定時のみ RSS ベースでフォールバック起動
          reasons.push(`rss_unknown:${unknownIds[0]}`);
        }
      }
    }

    if (reasons.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          triggered: false,
          knownCount: knownIdSet.size,
          checkedRssCount,
          ...(waitingIds.length > 0 ? { waitingFiveMin: waitingIds } : {}),
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    // 3. すでに実行中またはクールダウン期間内に起動済みなら二重発火を防止
    const isFallbackOnly =
      reasons.length > 0 && reasons.every((r) => r.startsWith('rss_unknown:'));
    const effectiveCooldownMs = isFallbackOnly
      ? DISPATCH_COOLDOWN_NO_API_KEY_MS
      : DISPATCH_COOLDOWN_MS;
    const runState = await checkRecentOrActiveWorkflowRun(
      ghToken,
      nowMs,
      effectiveCooldownMs
    );
    if (runState.busy && !forceDispatch) {
      return NextResponse.json(
        {
          ok: true,
          triggered: false,
          skippedReason: 'workflow_already_running_or_recent',
          latestStatus: runState.latestStatus,
          ...(runState.latestAgeSec !== undefined
            ? { latestAgeSec: runState.latestAgeSec }
            : {}),
          reasons,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    // 4. GitHub Actions の workflow_dispatch を即時発火（schedule と違い遅延・ドロップゼロ）
    await dispatchAutoSyncWorkflow(ghToken);

    return NextResponse.json(
      {
        ok: true,
        triggered: true,
        reasons,
        knownCount: knownIdSet.size,
        checkedRssCount,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const digest =
      typeof err === 'object' && err !== null && 'digest' in err
        ? (err as { digest?: unknown }).digest
        : undefined;
    if (digest === 'NEXT_PRERENDER_INTERRUPTED') {
      throw err;
    }
    console.error('/api/cron/check-new-archive error:', err);
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Internal Server Error',
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
