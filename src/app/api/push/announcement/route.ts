import { NextResponse } from 'next/server';
import {
  loadAnnouncementsServer,
  saveAnnouncementsServer,
} from '@/lib/announcements.server';
import { getAdminFirestore } from '@/lib/firebaseAdmin.server';
import { guardLocalOnlyMutation } from '@/lib/localGuard';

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

type SubscriptionDoc = {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
  enabled?: boolean;
  notifyUpdates?: boolean;
};

const PUSH_CONCURRENCY = 15;

export async function POST(request: Request) {
  const blocked = guardLocalOnlyMutation(request);
  if (blocked) return blocked;

  try {
    const body = await request.json().catch(() => null);
    const id =
      body && typeof body === 'object' && typeof (body as { id?: unknown }).id === 'string'
        ? (body as { id: string }).id.trim()
        : '';

    if (!id) {
      return NextResponse.json(
        { ok: false, error: '配信するおしらせIDを指定してください。' },
        { status: 400 }
      );
    }

    const announcements = loadAnnouncementsServer();
    const targetIdx = announcements.findIndex((a) => a.id === id);
    if (targetIdx < 0) {
      return NextResponse.json(
        { ok: false, error: '指定されたおしらせが見つかりません。' },
        { status: 404 }
      );
    }

    const target = announcements[targetIdx];

    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';
    if (!publicKey || !privateKey) {
      return NextResponse.json(
        { ok: false, error: 'VAPID環境変数が設定されていません。' },
        { status: 500 }
      );
    }

    const adminDb = getAdminFirestore();
    if (!adminDb) {
      return NextResponse.json(
        { ok: false, error: 'FIREBASE_SERVICE_ACCOUNT_JSON が未設定のため配信できません。' },
        { status: 500 }
      );
    }

    const snap = await adminDb
      .collection('push_subscriptions')
      .where('notifyUpdates', '==', true)
      .get();

    const targets: Array<{
      docId: string;
      endpoint: string;
      keys: { p256dh: string; auth: string };
    }> = [];

    for (const d of snap.docs) {
      const data = d.data() as SubscriptionDoc;
      if (!data.enabled || !data.notifyUpdates) continue;
      if (!data.endpoint || !data.keys?.p256dh || !data.keys?.auth) continue;
      targets.push({
        docId: d.id,
        endpoint: data.endpoint,
        keys: {
          p256dh: data.keys.p256dh,
          auth: data.keys.auth,
        },
      });
    }

    const imported = await import('web-push');
    const webpush = ((imported as unknown as { default?: WebPushModule }).default ??
      imported) as unknown as WebPushModule;
    webpush.setVapidDetails(subject, publicKey, privateKey);

    const categoryPrefix =
      target.category === 'maintenance'
        ? '🛠️ メンテナンス'
        : target.category === 'info'
        ? '📢 おしらせ'
        : '✨ アップデート';

    const summaryBody = target.body.replace(/\s+/g, ' ').trim().slice(0, 140);
    const payload = JSON.stringify({
      title: `${categoryPrefix}｜${target.title}`,
      body: summaryBody || 'ニコすこ！から新しいおしらせがあります。',
      url: '/?notifications=announcements',
      icon: '/icon.png?v=6',
      badge: '/badge-96.png?v=2',
      tag: `nicosuko-announcement-${target.id}`,
    });

    let sent = 0;
    let removed = 0;
    let failed = 0;

    for (let i = 0; i < targets.length; i += PUSH_CONCURRENCY) {
      const batch = targets.slice(i, i + PUSH_CONCURRENCY);
      await Promise.allSettled(
        batch.map(async (sub) => {
          try {
            await webpush.sendNotification(
              { endpoint: sub.endpoint, keys: sub.keys },
              payload
            );
            sent += 1;
          } catch (err: unknown) {
            const statusCode =
              typeof err === 'object' &&
              err !== null &&
              'statusCode' in err &&
              typeof (err as { statusCode?: unknown }).statusCode === 'number'
                ? (err as { statusCode: number }).statusCode
                : null;
            if (statusCode === 404 || statusCode === 410) {
              await adminDb
                .collection('push_subscriptions')
                .doc(sub.docId)
                .delete()
                .catch(console.error);
              removed += 1;
            } else {
              failed += 1;
              console.error(`Announcement push failed (${sub.docId}):`, err);
            }
          }
        })
      );
    }

    const updated = [...announcements];
    updated[targetIdx] = {
      ...target,
      pushedAt: new Date().toISOString(),
    };
    const nextList = saveAnnouncementsServer(updated);

    return NextResponse.json({
      ok: true,
      totalMatched: targets.length,
      sent,
      removed,
      failed,
      announcements: nextList,
    });
  } catch (err) {
    console.error('POST /api/push/announcement error:', err);
    return NextResponse.json(
      { ok: false, error: 'アップデート通知の配信中にエラーが発生しました。' },
      { status: 500 }
    );
  }
}
