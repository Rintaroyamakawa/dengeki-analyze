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
        `https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=${encodeURIComponent(handle)}&key=${apiKey}`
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

    // 2. 50件ずつ詳細情報を取得し、公開ライブ配信アーカイブのみ厳密フィルタリング
    const filteredVideos: { videoId: string; title: string; publishedAt: string }[] = [];

    for (let i = 0; i < candidateIds.length; i += 50) {
      const batchIds = candidateIds.slice(i, i + 50).join(',');
      const detailsUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails,status,contentDetails&id=${batchIds}&key=${apiKey}`;
      const detailsRes = await fetch(detailsUrl);
      const detailsData = await detailsRes.json();

      if (detailsData.error) {
        return NextResponse.json(
          { error: `動画詳細の取得エラー: ${detailsData.error.message}` },
          { status: 400 }
        );
      }

      const items: YouTubeVideoResource[] = Array.isArray(detailsData.items)
        ? detailsData.items
        : [];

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
