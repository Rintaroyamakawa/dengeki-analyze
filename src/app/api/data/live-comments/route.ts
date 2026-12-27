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
  const existingTimestamps: ExtractedTimestamp[] = Array.isArray(saved?.timestamps)
    ? saved.timestamps
    : [];

  const live = await fetchLiveCommentTimestamps(videoId, { maxPages: 1 });
  const merged = mergeTimestampLists([existingTimestamps, live.timestamps]);
  const maxCount = Math.max(1, ...merged.map((t) => t.count || 1));

  const prevSerialized = serializeTimestampsForDiff(
    mergeTimestampLists([existingTimestamps])
  );
  const nextSerialized = serializeTimestampsForDiff(merged);
  const changed = prevSerialized !== nextSerialized;
  const addedCount = Math.max(0, merged.length - existingTimestamps.length);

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
        // 通常閲覧は 5 分間 CDN キャッシュ、手動更新（force=1）時はキャッシュ無効で即取得
        'Cache-Control': force
          ? 'no-store'
          : 'public, s-maxage=300, stale-while-revalidate=60',
      },
    }
  );
}
