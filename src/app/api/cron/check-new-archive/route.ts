import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { ARCHIVE_DATA_DIR, loadArchiveListServer } from '@/lib/archives.server';
import {
  fetchMembersOnlyVideoIdSet,
  isEligiblePublicLiveStream,
  type YouTubeVideoResource,
} from '@/lib/youtubeFilter';

const GITHUB_OWNER = 'Rintaroyamakawa';
const GITHUB_REPO = 'dengeki-analyze';
const WORKFLOW_FILE = 'auto-sync-dengekiniko.yml';
const DEFAULT_CHANNEL_ID = 'UCOalOOX6-5TCEVRApZjj5-Q'; // 電撃ニコ / Dengeki Nico

// 配信終了5分後から初回収集を開始（autoSyncEngine.ts と統一）
const INITIAL_DELAY_MS = 5 * 60 * 1000;
// 重複起動防止のクールダウン（直近4分以内にすでにワークフロー開始済みなら再起動しない）
const DISPATCH_COOLDOWN_MS = 4 * 60 * 1000;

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

  const [videosRes, membersOnlyIds] = await Promise.all([
    fetch(videosUrl.toString(), { cache: 'no-store' }),
    fetchMembersOnlyVideoIdSet(channelId, apiKey),
  ]);

  if (!videosRes.ok) {
    throw new Error(`YouTube videos.list HTTP ${videosRes.status}`);
  }

  const videosJson = (await videosRes.json()) as { items?: YouTubeVideoResource[] };
  const items = Array.isArray(videosJson.items) ? videosJson.items : [];

  const readyIds: string[] = [];
  const waitingIds: Array<{ videoId: string; readyInSec: number }> = [];

  for (const video of items) {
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
  nowMs: number
): Promise<{ busy: boolean; latestStatus?: string; latestAgeSec?: number }> {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${WORKFLOW_FILE}/runs?per_page=3`;
  const res = await fetch(url, {
    cache: 'no-store',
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
    workflow_runs?: Array<{ status?: string; created_at?: string }>;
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
      if (ageMs >= 0 && ageMs < DISPATCH_COOLDOWN_MS) {
        return {
          busy: true,
          latestStatus: latest.status || 'recent',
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
    const authHeader = req.headers.get('authorization');
    const forceDispatch = req.nextUrl.searchParams.get('force') === '1';

    if (forceDispatch) {
      if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json(
          { error: 'Unauthorized' },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }
    } else if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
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

      // 2. YouTube 公開 RSS（クォータ消費0）で未収録の新着配信を検知
      const rssIds = await fetchRssVideoIds(channelId);
      checkedRssCount = rssIds.length;
      const unknownIds = rssIds.filter((id) => !knownIdSet.has(id));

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

    // 3. すでに実行中または直近4分以内に起動済みなら二重発火を防止
    const runState = await checkRecentOrActiveWorkflowRun(ghToken, nowMs);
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
