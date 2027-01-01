import { NextResponse } from 'next/server';
import { guardLocalOnlyMutation } from '@/lib/localGuard';
import {
  fetchMembersOnlyVideoIdSet,
  fetchPlaylistVideoIds,
  getChannelPlaylistId,
  isEligiblePublicLiveStream,
  type YouTubeVideoResource,
} from '@/lib/youtubeFilter';

export async function POST(request: Request) {
  const blocked = guardLocalOnlyMutation(request);
  if (blocked) return blocked;

  try {
    const body = await request.json().catch(() => null);
    const channelInput =
      body && typeof body === 'object' ? (body as { channelInput?: unknown }).channelInput : '';
    const apiKey = process.env.YOUTUBE_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: 'YouTube APIキーが設定されていません (.env.localを確認してください)' },
        { status: 500 }
      );
    }

    const input = String(channelInput || '').trim();
    let channelId = '';

    if (input.startsWith('UC')) {
      channelId = input;
    } else if (input.includes('/channel/')) {
      channelId = input.split('/channel/')[1].split('/')[0].split('?')[0];
    } else {
      let handle = input;
      if (handle.includes('youtube.com/@')) {
        handle = '@' + handle.split('@')[1].split('/')[0].split('?')[0];
      } else if (!handle.startsWith('@')) {
        handle = '@' + handle;
      }

      const handleRes = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=${encodeURIComponent(handle)}&key=${apiKey}`,
        { signal: AbortSignal.timeout(15_000) }
      );
      const handleData = await handleRes.json();

      if (handleData.error) {
        return NextResponse.json(
          { error: `YouTube APIエラー: ${handleData.error.message}` },
          { status: 400 }
        );
      }

      if (handleData.items && handleData.items.length > 0) {
        channelId = handleData.items[0].id;
      }
    }

    if (!channelId) {
      return NextResponse.json(
        { error: 'チャンネルIDが見つかりませんでした。UCから始まるIDか@ハンドルを確認してください。' },
        { status: 400 }
      );
    }

    // 1. 公開ライブ配信専用プレイリスト（UULV）とメンバー限定（UUMO）を並列取得
    const uulvPlaylistId = getChannelPlaylistId(channelId, 'UULV');
    if (!uulvPlaylistId) {
      return NextResponse.json(
        { error: `チャンネルIDの形式が不正です: ${channelId}` },
        { status: 400 }
      );
    }

    const [candidateIds, membersOnlyIds] = await Promise.all([
      fetchPlaylistVideoIds(uulvPlaylistId, apiKey, 20),
      fetchMembersOnlyVideoIdSet(channelId, apiKey),
    ]);
    const publicLiveIdSet = new Set(candidateIds);

    // 2. 50件ずつの動画詳細を並列取得（4バッチ同時）し、公開ライブ配信アーカイブのみ厳密フィルタリング
    const batchChunks: string[] = [];
    for (let i = 0; i < candidateIds.length; i += 50) {
      batchChunks.push(candidateIds.slice(i, i + 50).join(','));
    }

    const detailPages: YouTubeVideoResource[][] = [];
    const CONCURRENCY = 4;
    for (let i = 0; i < batchChunks.length; i += CONCURRENCY) {
      const slice = batchChunks.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        slice.map(async (batchIds) => {
          const detailsUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails,status,contentDetails&id=${batchIds}&key=${apiKey}`;
          const detailsRes = await fetch(detailsUrl, {
            signal: AbortSignal.timeout(15_000),
          });
          const detailsData = await detailsRes.json();
          if (detailsData.error) {
            throw new Error(`動画詳細の取得エラー: ${detailsData.error.message}`);
          }
          return Array.isArray(detailsData.items)
            ? (detailsData.items as YouTubeVideoResource[])
            : [];
        })
      );
      detailPages.push(...results);
    }

    const filteredVideos: { videoId: string; title: string; publishedAt: string }[] = [];
    for (const items of detailPages) {
      for (const video of items) {
        if (
          !isEligiblePublicLiveStream(video, {
            membersOnlyIds,
            publicLiveIds: publicLiveIdSet,
          })
        ) {
          continue;
        }

        const videoId = video.id || '';
        filteredVideos.push({
          videoId,
          title: video.snippet?.title || videoId,
          publishedAt:
            video.liveStreamingDetails?.actualStartTime ||
            video.snippet?.publishedAt ||
            '',
        });
      }
    }

    return NextResponse.json({ success: true, videos: filteredVideos });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'YouTubeデータの同期に失敗しました' }, { status: 500 });
  }
}
