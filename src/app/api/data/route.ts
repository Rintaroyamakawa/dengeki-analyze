import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import {
  ARCHIVE_DATA_DIR,
  ensureArchiveDataDir,
  loadArchiveDetailServer,
  loadArchiveListServer,
  rebuildArchiveIndexes,
} from '@/lib/archives.server';
import { guardLocalOnlyMutation, isValidVideoId } from '@/lib/localGuard';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const videoId = searchParams.get('videoId');

  if (videoId !== null) {
    if (!isValidVideoId(videoId)) {
      return NextResponse.json({ error: 'Invalid videoId' }, { status: 400 });
    }
    const detail = loadArchiveDetailServer(videoId);
    if (detail) {
      return NextResponse.json(detail);
    }
    return NextResponse.json({ error: 'Data not found' }, { status: 404 });
  }

  const list = loadArchiveListServer();
  return NextResponse.json(list);
}

export async function POST(request: Request) {
  const blocked = guardLocalOnlyMutation(request);
  if (blocked) return blocked;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const rawVideoId = typeof body?.videoId === 'string' ? body.videoId.trim() : '';

    if (!isValidVideoId(rawVideoId)) {
      return NextResponse.json({ error: 'Missing or invalid videoId' }, { status: 400 });
    }

    let title = body.title || `配信アーカイブ #${rawVideoId}`;
    const publishedAt = body.publishedAt !== undefined ? body.publishedAt : null;

    // タイトルが不明な場合のみoEmbedで補完
    try {
      if (!body.title || body.title === 'タイトル不明') {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${rawVideoId}&format=json`
        );
        if (oembedRes.ok) {
          const oembedData = await oembedRes.json();
          if (oembedData.title) {
            title = oembedData.title;
          }
        }
      }
    } catch (e) {
      console.error('Failed to fetch YouTube oEmbed title:', e);
    }

    const savedData = {
      ...body,
      videoId: rawVideoId,
      title,
      publishedAt,
      collectedAt: new Date().toISOString(),
    };

    ensureArchiveDataDir();
    const filePath = path.join(ARCHIVE_DATA_DIR, `${rawVideoId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(savedData, null, 2), 'utf-8');

    // 一覧・検索インデックスを自動更新
    rebuildArchiveIndexes();

    return NextResponse.json({ success: true, videoId: rawVideoId, title, publishedAt });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to save data' }, { status: 500 });
  }
}
