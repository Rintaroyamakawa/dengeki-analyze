import { NextRequest, NextResponse } from 'next/server';
import { collection, getDocs, deleteDoc, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

type SubscriptionDoc = {
  endpoint?: string;
  keys?: {
    p256dh?: string;
    auth?: string;
  };
  notifyHours?: number[];
  notifyTime?: string;
  uid?: string | null;
  enabled?: boolean;
};

type IchinikoItem = {
  videoId?: string;
  title?: string;
  videoTitle?: string;
  time?: string;
  seconds?: number;
  label?: string;
};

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

type PushSendErrorDetail = {
  docId: string;
  statusCode: number | null;
  message: string;
  body?: string;
};

const getJstTimeParts = (date = new Date()): { hour: number; minute: number } => {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const [hStr, mStr] = formatter.format(date).split(':');
  const hour = Number.parseInt(hStr ?? '0', 10);
  const minute = Number.parseInt(mStr ?? '0', 10);
  return {
    hour: Number.isFinite(hour) ? hour % 24 : 0,
    minute: Number.isFinite(minute) ? minute % 60 : 0,
  };
};

const formatSeconds = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const matchesTargetSchedule = (
  data: SubscriptionDoc,
  targetHour: number,
  targetMinute: number | null
): boolean => {
  if (typeof data.notifyTime === 'string' && /^\d{1,2}:\d{2}$/.test(data.notifyTime.trim())) {
    const [hPart, mPart] = data.notifyTime.trim().split(':');
    const subHour = Number.parseInt(hPart, 10);
    const subMinute = Number.parseInt(mPart, 10);
    if (Number.isFinite(subHour) && Number.isFinite(subMinute)) {
      if (targetMinute !== null) {
        return subHour === targetHour && subMinute === targetMinute;
      }
      return subHour === targetHour;
    }
  }

  const hours = Array.isArray(data.notifyHours) ? data.notifyHours : [];
  return hours.includes(targetHour);
};

export async function GET(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = req.headers.get('authorization');
      const querySecret = req.nextUrl.searchParams.get('secret');
      if (authHeader !== `Bearer ${cronSecret}` && querySecret !== cronSecret) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';

    if (!publicKey || !privateKey) {
      return NextResponse.json(
        { error: 'VAPID keys are not configured' },
        { status: 500 }
      );
    }

    if (!db) {
      return NextResponse.json(
        { error: 'Firestore is not initialized' },
        { status: 500 }
      );
    }

    const imported = await import('web-push');
    const webpush = ((imported as unknown as { default?: WebPushModule }).default ??
      imported) as unknown as WebPushModule;
    webpush.setVapidDetails(subject, publicKey, privateKey);

    const nowJst = getJstTimeParts();
    const forceHourParam = req.nextUrl.searchParams.get('hour');
    const forceMinuteParam = req.nextUrl.searchParams.get('minute');
    const exactParam = req.nextUrl.searchParams.get('exact');

    const targetHour =
      forceHourParam !== null && Number.isFinite(Number(forceHourParam))
        ? Number(forceHourParam)
        : nowJst.hour;

    const targetMinute =
      forceMinuteParam !== null && Number.isFinite(Number(forceMinuteParam))
        ? Number(forceMinuteParam)
        : exactParam === '1'
        ? nowJst.minute
        : null;

    const origin = req.nextUrl.origin;
    const ichinikoRes = await fetch(`${origin}/api/ichiniko`, { cache: 'no-store' });
    if (!ichinikoRes.ok) {
      throw new Error(`Failed to fetch /api/ichiniko: HTTP ${ichinikoRes.status}`);
    }

    const ichinikoJson = await ichinikoRes.json();
    const pickup: IchinikoItem | null =
      ichinikoJson?.item ??
      (Array.isArray(ichinikoJson?.items) && ichinikoJson.items.length > 0
        ? ichinikoJson.items[0]
        : null);

    if (!pickup?.videoId) {
      return NextResponse.json({
        ok: true,
        hourJst: targetHour,
        minuteJst: targetMinute,
        sent: 0,
        message: 'No ichiniko item found today',
      });
    }

    const seconds = Math.max(0, Math.floor(pickup.seconds ?? 0));
    const timeLabel = pickup.time || formatSeconds(seconds);
    const sceneLabel = pickup.label || '今日のピックアップシーン';
    const videoTitle = pickup.videoTitle || pickup.title || 'アーカイブ配信';

    const notificationPayload = JSON.stringify({
      title: `✨ 今日のいちニコ（${timeLabel}）`,
      body: `${sceneLabel} — ${videoTitle}`,
      url: `/?ichiniko=1&play=1`,
      icon: '/icon.png',
      badge: '/icon.png',
    });

    const snap = await getDocs(collection(db, 'push_subscriptions'));
    let sent = 0;
    let skipped = 0;
    let removed = 0;
    let failed = 0;
    const sendErrors: PushSendErrorDetail[] = [];

    for (const docSnap of snap.docs) {
      const data = docSnap.data() as SubscriptionDoc;

      if (!data.enabled || !matchesTargetSchedule(data, targetHour, targetMinute)) {
        skipped += 1;
        continue;
      }

      if (!data.endpoint || !data.keys?.p256dh || !data.keys?.auth) {
        skipped += 1;
        continue;
      }

      try {
        await webpush.sendNotification(
          {
            endpoint: data.endpoint,
            keys: {
              p256dh: data.keys.p256dh,
              auth: data.keys.auth,
            },
          },
          notificationPayload
        );
        sent += 1;
      } catch (err: unknown) {
        const errObj =
          typeof err === 'object' && err !== null
            ? (err as { statusCode?: number; message?: string; body?: unknown })
            : {};
        const statusCode =
          typeof errObj.statusCode === 'number' ? errObj.statusCode : null;
        const message =
          typeof errObj.message === 'string' && errObj.message
            ? errObj.message
            : err instanceof Error
            ? err.message
            : String(err);
        const body =
          typeof errObj.body === 'string' && errObj.body ? errObj.body : undefined;

        if (statusCode === 410 || statusCode === 404) {
          await deleteDoc(doc(db, 'push_subscriptions', docSnap.id)).catch(console.error);
          removed += 1;
        } else {
          console.error('Push send error:', { docId: docSnap.id, statusCode, message, body });
          failed += 1;
          sendErrors.push({
            docId: docSnap.id,
            statusCode,
            message,
            ...(body ? { body } : {}),
          });
        }
      }
    }

    return NextResponse.json({
      ok: true,
      hourJst: targetHour,
      minuteJst: targetMinute,
      date: ichinikoJson?.date ?? null,
      sent,
      skipped,
      removed,
      failed,
      ...(sendErrors.length > 0 ? { errors: sendErrors } : {}),
    });
  } catch (err: unknown) {
    const digest =
      typeof err === 'object' && err !== null && 'digest' in err
        ? (err as { digest?: unknown }).digest
        : undefined;
    if (digest === 'NEXT_PRERENDER_INTERRUPTED') {
      throw err;
    }
    console.error('Cron ichiniko push error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}