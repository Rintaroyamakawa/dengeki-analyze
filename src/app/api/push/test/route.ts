import { NextResponse } from 'next/server';
import { getIchinikoData } from '@/lib/archives.server';
import { formatSecondsToTimestamp } from '@/lib/format';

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

const ALLOWED_PUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'notify.windows.com',
  'push.apple.com',
];

function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_PUSH_HOST_SUFFIXES.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`)
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  try {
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
      typeof sub.keys?.p256dh !== 'string' ||
      typeof sub.keys?.auth !== 'string'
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
      url: '/?ichiniko=1&play=1',
      icon: '/icon.png',
      badge: '/icon.png',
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
