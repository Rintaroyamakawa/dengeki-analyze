import { NextResponse } from 'next/server';
import { getIchinikoData } from '@/lib/archives.server';
import { formatSecondsToTimestamp } from '@/lib/format';
import { isAllowedPushEndpoint } from '@/lib/pushEndpoint';
import {
  checkIpRateLimit,
  isSameOriginRequest,
  isValidPushKeyFormat,
} from '@/lib/pushSecurity.server';

type WebPushModule = {
  setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void;
  sendNotification: (
    subscription: {
      endpoint: string;
      keys: { p256dh: string; auth: string };
    },
    payload?: string | Buffer | null
  ) => Promise<unknown>;
};

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { ok: false, error: '不正な送信元からのリクエストです。' },
        { status: 403 }
      );
    }

    const rate = checkIpRateLimit(request, 'push_test', 5, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: '短時間にテスト送信が集中しています。少し時間を置いてお試しください。' },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSec) },
        }
      );
    }

    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';

    if (!publicKey || !privateKey) {
      return NextResponse.json(
        { ok: false, error: 'サーバー側の通知設定が未構成です。' },
        { status: 500 }
      );
    }

    const body = await request.json().catch(() => null);
    const sub = body?.subscription;
    if (
      !sub ||
      typeof sub.endpoint !== 'string' ||
      !isAllowedPushEndpoint(sub.endpoint) ||
      !isValidPushKeyFormat(sub.keys?.p256dh) ||
      !isValidPushKeyFormat(sub.keys?.auth)
    ) {
      return NextResponse.json(
        { ok: false, error: '有効な Push 購読情報が見つかりません。通知を一度オンにしてお試しください。' },
        { status: 400 }
      );
    }

    const imported = await import('web-push');
    const webpush = ((imported as unknown as { default?: WebPushModule }).default ??
      imported) as unknown as WebPushModule;
    webpush.setVapidDetails(subject, publicKey, privateKey);

    const ichiniko = await getIchinikoData();
    const pickup = ichiniko.item;
    const timeLabel = pickup
      ? pickup.time || formatSecondsToTimestamp(pickup.seconds ?? 0)
      : '';

    const payload = JSON.stringify({
      title: pickup
        ? `✨ テスト配信｜今日のいちニコ（${timeLabel}）`
        : '✨ 今日のいちニコ（サーバーテスト通知）',
      body: pickup
        ? `${pickup.label} — ${pickup.videoTitle}`
        : 'サーバーからの Web Push 配信が正常に届いています！',
      url: `/?ichiniko=1&play=1&date=${encodeURIComponent(ichiniko.date)}`,
      icon: '/icon.png?v=6',
      badge: '/badge-96.png?v=2',
    });

    await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
        },
      },
      payload
    );

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error('Test push send error:', err);
    return NextResponse.json(
      { ok: false, error: 'テスト通知の送信に失敗しました。時間をおいて再度お試しください。' },
      { status: 500 }
    );
  }
}
