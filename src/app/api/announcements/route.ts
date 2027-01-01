import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  loadAnnouncementsServer,
  normalizeAnnouncementCategory,
  saveAnnouncementsServer,
} from '@/lib/announcements.server';
import { guardLocalOnlyMutation } from '@/lib/localGuard';
import type { AnnouncementItem } from '@/types/archive';

export async function GET() {
  const announcements = loadAnnouncementsServer();
  return NextResponse.json(
    { announcements },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      },
    }
  );
}

export async function POST(request: Request) {
  const blocked = guardLocalOnlyMutation(request);
  if (blocked) return blocked;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: 'リクエスト形式が正しくありません。' },
        { status: 400 }
      );
    }

    const raw = body as Record<string, unknown>;
    const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 120) : '';
    const textBody =
      typeof raw.body === 'string' ? raw.body.trim().slice(0, 4000) : '';
    const category = normalizeAnnouncementCategory(raw.category);
    const pinned = Boolean(raw.pinned);
    const requestedId =
      typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : '';

    if (!title) {
      return NextResponse.json(
        { ok: false, error: 'タイトルを入力してください。' },
        { status: 400 }
      );
    }
    if (!textBody) {
      return NextResponse.json(
        { ok: false, error: '本文を入力してください。' },
        { status: 400 }
      );
    }

    const current = loadAnnouncementsServer();
    const existingIndex = requestedId
      ? current.findIndex((item) => item.id === requestedId)
      : -1;

    let savedItem: AnnouncementItem;
    const nextList = [...current];

    if (existingIndex >= 0) {
      const prev = current[existingIndex];
      savedItem = {
        ...prev,
        title,
        body: textBody,
        category,
        pinned,
      };
      nextList[existingIndex] = savedItem;
    } else {
      const nowIso = new Date().toISOString();
      const dateSlug = nowIso.slice(0, 10).replace(/-/g, '');
      const rand = crypto.randomBytes(3).toString('hex');
      savedItem = {
        id: `ann_${dateSlug}_${rand}`,
        title,
        body: textBody,
        category,
        publishedAt: nowIso,
        pinned,
        pushedAt: null,
      };
      nextList.unshift(savedItem);
    }

    const announcements = saveAnnouncementsServer(nextList);
    return NextResponse.json({ ok: true, item: savedItem, announcements });
  } catch (err) {
    console.error('POST /api/announcements error:', err);
    return NextResponse.json(
      { ok: false, error: 'おしらせの保存に失敗しました。' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const blocked = guardLocalOnlyMutation(request);
  if (blocked) return blocked;

  try {
    const { searchParams } = new URL(request.url);
    let targetId = searchParams.get('id')?.trim() || '';
    if (!targetId) {
      const body = await request.json().catch(() => null);
      if (body && typeof body === 'object' && typeof (body as { id?: unknown }).id === 'string') {
        targetId = (body as { id: string }).id.trim();
      }
    }

    if (!targetId) {
      return NextResponse.json(
        { ok: false, error: '削除対象のIDが指定されていません。' },
        { status: 400 }
      );
    }

    const current = loadAnnouncementsServer();
    const nextList = current.filter((item) => item.id !== targetId);
    if (nextList.length === current.length) {
      return NextResponse.json(
        { ok: false, error: '指定されたおしらせが見つかりません。' },
        { status: 404 }
      );
    }

    const announcements = saveAnnouncementsServer(nextList);
    return NextResponse.json({ ok: true, announcements });
  } catch (err) {
    console.error('DELETE /api/announcements error:', err);
    return NextResponse.json(
      { ok: false, error: 'おしらせの削除に失敗しました。' },
      { status: 500 }
    );
  }
}
