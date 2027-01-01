import { NextResponse } from 'next/server';
import { loadArchiveDetailServer } from '@/lib/archives.server';
import { isValidVideoId } from '@/lib/localGuard';
import {
  fetchLiveCommentTimestamps,
  mergeTimestampLists,
  type ExtractedTimestamp,
} from '@/lib/timestampMerge';

function serializeTimestampsForDiff(list: ExtractedTimestamp[]): string {
  return JSON.stringify(
    list.map((t) => [t.seconds, t.label, t.count, [...(t.authors || [])].sort()])
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const videoId = searchParams.get('videoId')?.trim() ?? '';
  const force = searchParams.get('force') === '1';

  if (!isValidVideoId(videoId)) {
    return NextResponse.json({ error: 'Invalid videoId' }, { status: 400 });
  }

  const saved = loadArchiveDetailServer(videoId);
  if (!saved) {
    return NextResponse.json({ error: 'Archive not found' }, { status: 404 });
  }

  const existingTimestamps: ExtractedTimestamp[] = Array.isArray(saved.timestamps)
    ? saved.timestamps
    : [];

  const normalizedExisting = mergeTimestampLists([existingTimestamps]);
  const live = await fetchLiveCommentTimestamps(videoId, { maxPages: 2 });
  const merged = mergeTimestampLists([existingTimestamps, live.timestamps]);
  const maxCount = Math.max(1, ...merged.map((t) => t.count || 1));

  const prevSerialized = serializeTimestampsForDiff(normalizedExisting);
  const nextSerialized = serializeTimestampsForDiff(merged);
  const changed = prevSerialized !== nextSerialized;
  const addedCount = Math.max(0, merged.length - normalizedExisting.length);
  const allowForceBypass = force && process.env.NODE_ENV !== 'production';

  return NextResponse.json(
    {
      videoId,
      timestamps: merged,
      maxCount,
      addedCount,
      changed,
      source: live.source,
      checkedAt: new Date().toISOString(),
    },
    {
      headers: {
        // 本番は 2 分間 CDN キャッシュ（即時反映とクォータ保護を両立）
        'Cache-Control': allowForceBypass
          ? 'no-store'
          : 'public, s-maxage=120, stale-while-revalidate=60',
      },
    }
  );
}
