import { NextRequest, NextResponse } from 'next/server';
import {
  collection,
  getDocs,
  deleteDoc,
  doc,
  query,
  runTransaction,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { getAdminFirestore } from '@/lib/firebaseAdmin.server';
import {
  getIchinikoData,
  getJstDateKey,
  getJstDateKeyDaysAgo,
} from '@/lib/archives.server';
import { formatSecondsToTimestamp } from '@/lib/format';
import {
  checkIpRateLimit,
  timingSafeEqualString,
} from '@/lib/pushSecurity.server';

type SubscriptionDoc = {
  endpoint?: string;
  keys?: {
    p256dh?: string;
    auth?: string;
  };
  notifyHours?: number[];
  notifyTime?: string;
  notifyIchiniko?: boolean;
  notifyUpdates?: boolean;
  uid?: string | null;
  enabled?: boolean;
  lastSentDate?: string;
  lastSentSchedule?: string;
  lastSentAtMs?: number;
  scheduleUpdatedAtMs?: number;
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

const PUSH_CONCURRENCY = 15;
// 毎分実行（cron-job.org）前提：設定時刻〜+2分以内のみ送信（微小な通信遅延を吸収しつつ遅延誤爆を防止）
const DELIVERY_GRACE_WINDOW_MINUTES = 2;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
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

function parseSubscriptionSchedule(data: SubscriptionDoc): {
  hour: number;
  minute: number;
  timeKey: string;
  totalMinutes: number;
} | null {
  if (typeof data.notifyTime === 'string') {
    const match = /^(\d{1,2}):(\d{1,2})$/.exec(data.notifyTime.trim());
    if (match) {
      const hour = Math.min(23, Math.max(0, Number.parseInt(match[1], 10)));
      const minute = Math.min(59, Math.max(0, Number.parseInt(match[2], 10)));
      if (Number.isFinite(hour) && Number.isFinite(minute)) {
        return {
          hour,
          minute,
          timeKey: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
          totalMinutes: hour * 60 + minute,
        };
      }
    }
  }

  const hours = Array.isArray(data.notifyHours) ? data.notifyHours : [];
  if (hours.length > 0 && Number.isFinite(hours[0])) {
    const hour = Math.min(23, Math.max(0, Math.floor(hours[0])));
    return {
      hour,
      minute: 0,
      timeKey: `${String(hour).padStart(2, '0')}:00`,
      totalMinutes: hour * 60,
    };
  }

  return null;
}

function shouldSendNow(params: {
  data: SubscriptionDoc;
  todayJst: string;
  yesterdayJst: string;
  nowTotalMinutes: number;
  force: boolean;
}): { send: boolean; timeKey: string | null; deliveryDateKey: string } {
  const schedule = parseSubscriptionSchedule(params.data);
  if (!schedule) {
    return { send: false, timeKey: null, deliveryDateKey: params.todayJst };
  }

  if (params.force) {
    return { send: true, timeKey: schedule.timeKey, deliveryDateKey: params.todayJst };
  }

  // 設定時刻に到達しており、かつ許容ウィンドウ（0〜2分以内）のみ送信
  // 23:58/23:59 設定で 00:00/00:01 に遅延到達した場合は「前日分（yesterdayJst）」として扱うことで、
  // Day1 の 23:59 送信後に Day2 の 00:00 で二重送信・翌日スキップになる日跨ぎバグを防止する
  const rawDiff = params.nowTotalMinutes - schedule.totalMinutes;
  let elapsedMinutes = rawDiff;
  let deliveryDateKey = params.todayJst;

  if (rawDiff < 0 && rawDiff + 1440 <= DELIVERY_GRACE_WINDOW_MINUTES) {
    elapsedMinutes = rawDiff + 1440;
    deliveryDateKey = params.yesterdayJst;
  }

  if (elapsedMinutes < 0 || elapsedMinutes > DELIVERY_GRACE_WINDOW_MINUTES) {
    return { send: false, timeKey: schedule.timeKey, deliveryDateKey };
  }

  // 1日1回厳守：対象日（deliveryDateKey）ですでに送信済みなら絶対に再送しない
  if (params.data.lastSentDate === deliveryDateKey) {
    return { send: false, timeKey: schedule.timeKey, deliveryDateKey };
  }

  // 設定時刻の「分」を過ぎてから新規購読・時刻変更した場合は当日分を後追い送信せず翌日から送信
  const scheduledAtMs = Date.parse(`${deliveryDateKey}T${schedule.timeKey}:00+09:00`);
  if (
    Number.isFinite(scheduledAtMs) &&
    typeof params.data.scheduleUpdatedAtMs === 'number' &&
    params.data.scheduleUpdatedAtMs > scheduledAtMs + 59_999
  ) {
    return { send: false, timeKey: schedule.timeKey, deliveryDateKey };
  }

  return { send: true, timeKey: schedule.timeKey, deliveryDateKey };
}

export async function GET(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET?.trim() || '';
    const authHeader = (req.headers.get('authorization') || '').trim();
    const isProduction =
      process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
    const forceHourParam = req.nextUrl.searchParams.get('hour');
    const forceMinuteParam = req.nextUrl.searchParams.get('minute');
    const forceSend = req.nextUrl.searchParams.get('force') === '1';
    const hasDebugOverride =
      forceSend ||
      (forceHourParam !== null && forceHourParam.trim() !== '') ||
      (forceMinuteParam !== null && forceMinuteParam.trim() !== '');

    // 強制送信・時刻上書きは CRON_SECRET 設定＆Bearer一致を必須（Fail-Closed）
    if (!cronSecret) {
      if (hasDebugOverride) {
        return NextResponse.json(
          { error: 'Unauthorized' },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }
      // CRON_SECRET 未設定の既存 cron-job.org 稼働を止めないため通常実行は許容しつつ、
      // 外部からの連続連打・Firestore読込消費を抑止するレート制限を適用
      const rate = checkIpRateLimit(req, 'cron_ichiniko_unauth', 2, 60_000);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: 'Too many requests' },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              'Retry-After': String(rate.retryAfterSec),
            },
          }
        );
      }
      if (isProduction) {
        console.warn(
          '[ichiniko-push] CRON_SECRET is not set; please configure CRON_SECRET in Vercel & cron-job.org.'
        );
      }
    } else if (!timingSafeEqualString(authHeader, `Bearer ${cronSecret}`)) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';

    // 同一リポジトリの別Vercelプロジェクト（VAPID未設定）ではエラーにせず正常スキップ
    if (!publicKey || !privateKey) {
      return NextResponse.json(
        { ok: true, skippedReason: 'vapid_not_configured', sent: 0 },
        { headers: NO_STORE_HEADERS }
      );
    }

    const adminDb = getAdminFirestore();
    if (!adminDb && !db) {
      return NextResponse.json(
        { ok: true, skippedReason: 'firestore_not_initialized', sent: 0 },
        { headers: NO_STORE_HEADERS }
      );
    }

    const nowDate = new Date();
    const nowJst = getJstTimeParts(nowDate);
    const todayJst = getJstDateKey(nowDate);
    const yesterdayJst = getJstDateKeyDaysAgo(1, nowDate);

    const targetHour =
      forceHourParam !== null &&
      forceHourParam.trim() !== '' &&
      Number.isFinite(Number(forceHourParam))
        ? Math.min(23, Math.max(0, Math.floor(Number(forceHourParam))))
        : nowJst.hour;

    const targetMinute =
      forceMinuteParam !== null &&
      forceMinuteParam.trim() !== '' &&
      Number.isFinite(Number(forceMinuteParam))
        ? Math.min(59, Math.max(0, Math.floor(Number(forceMinuteParam))))
        : nowJst.minute;

    const nowTotalMinutes = targetHour * 60 + targetMinute;

    // 1. 対象時刻ウィンドウ（現在〜2分前の最大3パターン）に一致する購読だけをクエリ取得し、
    //    毎分実行時の Firestore 読み取りコストを大幅に削減（単一フィールド query のため複合インデックス不要）
    const windowTimeKeys: string[] = [];
    for (let offset = 0; offset <= DELIVERY_GRACE_WINDOW_MINUTES; offset += 1) {
      const mTotal = (nowTotalMinutes - offset + 1440) % 1440;
      const hh = String(Math.floor(mTotal / 60)).padStart(2, '0');
      const mm = String(mTotal % 60).padStart(2, '0');
      windowTimeKeys.push(`${hh}:${mm}`);
    }
    const includeLegacyHourQuery = targetMinute <= DELIVERY_GRACE_WINDOW_MINUTES;

    const rawDocsMap = new Map<string, SubscriptionDoc>();
    const appendDocs = (docs: Array<{ id: string; data: () => unknown }>) => {
      for (const d of docs) {
        if (!rawDocsMap.has(d.id)) {
          rawDocsMap.set(d.id, d.data() as SubscriptionDoc);
        }
      }
    };

    if (adminDb) {
      const colRef = adminDb.collection('push_subscriptions');
      if (forceSend) {
        const snap = await colRef.where('enabled', '==', true).get();
        appendDocs(snap.docs);
      } else {
        const queries = [colRef.where('notifyTime', 'in', windowTimeKeys).get()];
        if (includeLegacyHourQuery) {
          queries.push(colRef.where('notifyHours', 'array-contains', targetHour).get());
        }
        const snaps = await Promise.all(queries);
        for (const snap of snaps) appendDocs(snap.docs);
      }
    } else {
      const colRef = collection(db!, 'push_subscriptions');
      if (forceSend) {
        const snap = await getDocs(query(colRef, where('enabled', '==', true)));
        appendDocs(snap.docs);
      } else {
        const queries = [
          getDocs(query(colRef, where('notifyTime', 'in', windowTimeKeys))),
        ];
        if (includeLegacyHourQuery) {
          queries.push(
            getDocs(query(colRef, where('notifyHours', 'array-contains', targetHour)))
          );
        }
        const snaps = await Promise.all(queries);
        for (const snap of snaps) appendDocs(snap.docs);
      }
    }

    const rawDocs: Array<{ id: string; data: SubscriptionDoc }> = Array.from(
      rawDocsMap.entries()
    ).map(([id, data]) => ({ id, data }));

    let sent = 0;
    let skipped = 0;
    let removed = 0;
    let failed = 0;
    const sendErrors: PushSendErrorDetail[] = [];

    const targets: Array<{
      docId: string;
      endpoint: string;
      keys: { p256dh: string; auth: string };
      scheduleTimeKey: string;
    }> = [];

    for (const docItem of rawDocs) {
      const data = docItem.data;
      if (
        !data.enabled ||
        data.notifyIchiniko === false ||
        !data.endpoint ||
        !data.keys?.p256dh ||
        !data.keys?.auth
      ) {
        skipped += 1;
        continue;
      }

      const decision = shouldSendNow({
        data,
        todayJst,
        yesterdayJst,
        nowTotalMinutes,
        force: forceSend,
      });

      if (!decision.send || !decision.timeKey) {
        skipped += 1;
        continue;
      }

      targets.push({
        docId: docItem.id,
        endpoint: data.endpoint,
        keys: {
          p256dh: data.keys.p256dh,
          auth: data.keys.auth,
        },
        scheduleTimeKey: decision.timeKey,
      });
    }

    if (targets.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          hourJst: targetHour,
          minuteJst: targetMinute,
          date: todayJst,
          sent: 0,
          skipped,
          removed: 0,
          failed: 0,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    // 2. 送信対象があるときだけ今日のいちニコと web-push を読み込む
    const [ichinikoJson, imported] = await Promise.all([
      getIchinikoData(),
      import('web-push'),
    ]);
    const pickup = ichinikoJson.item;

    if (!pickup?.videoId) {
      return NextResponse.json(
        {
          ok: true,
          hourJst: targetHour,
          minuteJst: targetMinute,
          date: todayJst,
          sent: 0,
          skipped,
          message: 'No ichiniko item found today',
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const webpush = ((imported as unknown as { default?: WebPushModule }).default ??
      imported) as unknown as WebPushModule;
    webpush.setVapidDetails(subject, publicKey, privateKey);

    const seconds = Math.max(0, Math.floor(pickup.seconds ?? 0));
    const timeLabel = pickup.time || formatSecondsToTimestamp(seconds);
    const sceneLabel = pickup.label || '今日のピックアップシーン';
    const videoTitle = pickup.videoTitle || 'アーカイブ配信';

    const notificationPayload = JSON.stringify({
      title: `✨ 今日のいちニコ（${timeLabel}）`,
      body: `${sceneLabel} — ${videoTitle}`,
      url: `/?ichiniko=1&play=1&date=${encodeURIComponent(ichinikoJson.date || todayJst)}`,
      icon: '/icon.png?v=6',
      badge: '/badge-96.png?v=2',
    });

    for (let i = 0; i < targets.length; i += PUSH_CONCURRENCY) {
      const batch = targets.slice(i, i + PUSH_CONCURRENCY);
      await Promise.allSettled(
        batch.map(async (target) => {
          // 3. トランザクションで送信権を先取りロック（毎分実行とバックアップ実行が同時発火しても重複送信しない）
          let previousMark: {
            lastSentDate: string | null;
            lastSentSchedule: string | null;
            lastSentAtMs: number | null;
          } | null = null;

          try {
            const claimed = adminDb
              ? await adminDb.runTransaction(async (tx) => {
                  const ref = adminDb.collection('push_subscriptions').doc(target.docId);
                  const latestSnap = await tx.get(ref);
                  if (!latestSnap.exists) return false;
                  const latestData = latestSnap.data() as SubscriptionDoc;
                  if (!latestData.enabled || latestData.notifyIchiniko === false) return false;

                  const recheck = shouldSendNow({
                    data: latestData,
                    todayJst,
                    yesterdayJst,
                    nowTotalMinutes,
                    force: forceSend,
                  });
                  if (!recheck.send || !recheck.timeKey) return false;

                  previousMark = {
                    lastSentDate: latestData.lastSentDate ?? null,
                    lastSentSchedule: latestData.lastSentSchedule ?? null,
                    lastSentAtMs:
                      typeof latestData.lastSentAtMs === 'number'
                        ? latestData.lastSentAtMs
                        : null,
                  };

                  tx.set(
                    ref,
                    {
                      lastSentDate: recheck.deliveryDateKey,
                      lastSentSchedule: recheck.timeKey,
                      lastSentAtMs: Date.now(),
                    },
                    { merge: true }
                  );
                  return true;
                })
              : await runTransaction(db!, async (tx) => {
                  const subDocRef = doc(db!, 'push_subscriptions', target.docId);
                  const latestSnap = await tx.get(subDocRef);
                  if (!latestSnap.exists()) return false;
                  const latestData = latestSnap.data() as SubscriptionDoc;
                  if (!latestData.enabled || latestData.notifyIchiniko === false) return false;

                  const recheck = shouldSendNow({
                    data: latestData,
                    todayJst,
                    yesterdayJst,
                    nowTotalMinutes,
                    force: forceSend,
                  });
                  if (!recheck.send || !recheck.timeKey) return false;

                  previousMark = {
                    lastSentDate: latestData.lastSentDate ?? null,
                    lastSentSchedule: latestData.lastSentSchedule ?? null,
                    lastSentAtMs:
                      typeof latestData.lastSentAtMs === 'number'
                        ? latestData.lastSentAtMs
                        : null,
                  };

                  tx.set(
                    subDocRef,
                    {
                      lastSentDate: recheck.deliveryDateKey,
                      lastSentSchedule: recheck.timeKey,
                      lastSentAtMs: Date.now(),
                    },
                    { merge: true }
                  );
                  return true;
                });

            if (!claimed) {
              skipped += 1;
              return;
            }
          } catch (txErr) {
            console.error('Failed to claim push send lock:', target.docId, txErr);
            failed += 1;
            return;
          }

          try {
            await webpush.sendNotification(
              {
                endpoint: target.endpoint,
                keys: target.keys,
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
              if (adminDb) {
                await adminDb
                  .collection('push_subscriptions')
                  .doc(target.docId)
                  .delete()
                  .catch(console.error);
              } else {
                await deleteDoc(doc(db!, 'push_subscriptions', target.docId)).catch(
                  console.error
                );
              }
              removed += 1;
            } else {
              // 一時的な送信失敗時は先取りロックを巻き戻して次回の1分後チェックで再送できるようにする
              if (previousMark) {
                const rollbackPromise = adminDb
                  ? adminDb
                      .collection('push_subscriptions')
                      .doc(target.docId)
                      .set(previousMark, { merge: true })
                  : setDoc(doc(db!, 'push_subscriptions', target.docId), previousMark, {
                      merge: true,
                    });
                await rollbackPromise.catch((rollbackErr) => {
                  console.error('Failed to rollback push lock:', target.docId, rollbackErr);
                });
              }
              console.error('Push send error:', {
                docId: target.docId,
                statusCode,
                message,
                body,
              });
              failed += 1;
              sendErrors.push({
                docId: target.docId,
                statusCode,
                message,
                ...(body ? { body } : {}),
              });
            }
          }
        })
      );
    }

    if (sendErrors.length > 0) {
      console.error('Cron ichiniko push delivery errors:', sendErrors);
    }

    return NextResponse.json(
      {
        ok: true,
        hourJst: targetHour,
        minuteJst: targetMinute,
        date: todayJst,
        sent,
        skipped,
        removed,
        failed,
      },
      { headers: NO_STORE_HEADERS }
    );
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
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
