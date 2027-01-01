import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminFirestore, verifyFirebaseIdToken } from '@/lib/firebaseAdmin.server';
import {
  isAllowedPushEndpoint,
  subscriptionEndpointToDocId,
} from '@/lib/pushEndpoint';
import {
  checkIpRateLimit,
  isSameOriginRequest,
  isValidPushKeyFormat,
  subscriptionEndpointToSecureDocId,
  timingSafeEqualString,
} from '@/lib/pushSecurity.server';
import { getJstDateKey } from '@/lib/archives.server';

type SubscriptionActionBody = {
  action?: 'upsert' | 'disable' | 'detach' | 'sync_all_devices';
  endpoint?: unknown;
  oldEndpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
  oldKeys?: { p256dh?: unknown; auth?: unknown };
  notifyHours?: unknown;
  notifyTime?: unknown;
  notifyIchiniko?: unknown;
  notifyUpdates?: unknown;
  enabled?: unknown;
  userAgent?: unknown;
  propagateToAllUserDevices?: unknown;
  markScheduleUpdated?: unknown;
};

type ExistingSubDocData = {
  uid?: string | null;
  keys?: { p256dh?: string; auth?: string };
  lastSentDate?: string;
  lastSentSchedule?: string;
  lastSentAtMs?: number;
};

function sanitizeNotifySchedule(
  rawHours: unknown,
  rawTime: unknown
): { notifyHours: number[]; notifyTime: string } {
  let hour = 21;
  let minute = 0;

  if (typeof rawTime === 'string') {
    const m = /^(\d{1,2}):(\d{1,2})$/.exec(rawTime.trim());
    if (m) {
      hour = Math.min(23, Math.max(0, Number.parseInt(m[1], 10)));
      minute = Math.min(59, Math.max(0, Number.parseInt(m[2], 10)));
    }
  } else if (Array.isArray(rawHours) && Number.isFinite(Number(rawHours[0]))) {
    hour = Math.min(23, Math.max(0, Math.floor(Number(rawHours[0]))));
  }

  return {
    notifyHours: [hour],
    notifyTime: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

async function resolveVerifiedUid(request: Request): Promise<string | null> {
  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) return null;

  return verifyFirebaseIdToken(idToken);
}

function keysMatchExisting(
  existing: ExistingSubDocData | undefined,
  provided?: { p256dh?: unknown; auth?: unknown }
): boolean {
  const exP256dh = existing?.keys?.p256dh;
  const exAuth = existing?.keys?.auth;
  if (
    typeof exP256dh !== 'string' ||
    typeof exAuth !== 'string' ||
    !isValidPushKeyFormat(provided?.p256dh) ||
    !isValidPushKeyFormat(provided?.auth)
  ) {
    return false;
  }
  return (
    timingSafeEqualString(exP256dh, provided.p256dh.trim()) &&
    timingSafeEqualString(exAuth, provided.auth.trim())
  );
}

function canMutateExistingSubscription(
  existing: ExistingSubDocData | undefined,
  verifiedUid: string | null,
  providedKeys?: { p256dh?: unknown; auth?: unknown }
): boolean {
  if (!existing) return true;
  const existingUid =
    typeof existing.uid === 'string' && existing.uid.trim() ? existing.uid.trim() : null;
  if (existingUid) {
    if (verifiedUid && verifiedUid === existingUid) return true;
    return keysMatchExisting(existing, providedKeys);
  }
  // 未ログイン購読でも、すでに鍵が保存されている場合は鍵一致または認証を要求
  if (existing.keys?.p256dh && existing.keys?.auth) {
    return keysMatchExisting(existing, providedKeys);
  }
  return true;
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Forbidden origin' }, { status: 403 });
  }

  const rate = checkIpRateLimit(request, 'push_subscription', 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const adminDb = getAdminFirestore();
  if (!adminDb) {
    return NextResponse.json(
      { ok: false, fallbackToClient: true, error: 'admin_not_configured' },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json().catch(() => null)) as SubscriptionActionBody | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, error: 'Invalid request body' }, { status: 400 });
    }

    const action = body.action;
    const verifiedUid = await resolveVerifiedUid(request);
    const nowMs = Date.now();
    const { notifyHours, notifyTime } = sanitizeNotifySchedule(
      body.notifyHours,
      body.notifyTime
    );
    const notifyIchiniko =
      typeof body.notifyIchiniko === 'boolean' ? body.notifyIchiniko : true;
    const notifyUpdates =
      typeof body.notifyUpdates === 'boolean' ? body.notifyUpdates : false;
    const shouldPropagate = body.propagateToAllUserDevices !== false;

    const propagateToSiblings = async (
      uid: string,
      enabled: boolean,
      excludeDocIds: string[] = []
    ) => {
      const excludeSet = new Set(excludeDocIds);
      const snap = await adminDb
        .collection('push_subscriptions')
        .where('uid', '==', uid)
        .get();
      if (snap.empty) return;
      const batch = adminDb.batch();
      let count = 0;
      snap.docs.forEach((docSnap) => {
        if (excludeSet.has(docSnap.id)) return;
        batch.set(
          docSnap.ref,
          {
            enabled,
            notifyHours,
            notifyTime,
            notifyIchiniko,
            notifyUpdates,
            tz: 'Asia/Tokyo',
            scheduleUpdatedAtMs: nowMs,
            updatedAtMs: nowMs,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        count += 1;
      });
      if (count > 0) {
        await batch.commit();
      }
    };

    if (action === 'sync_all_devices') {
      if (!verifiedUid) {
        return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
      }
      await propagateToSiblings(verifiedUid, Boolean(body.enabled));
      return NextResponse.json({ ok: true });
    }

    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    if (!endpoint || !isAllowedPushEndpoint(endpoint)) {
      return NextResponse.json({ ok: false, error: 'Invalid push endpoint' }, { status: 400 });
    }

    const secureDocId = subscriptionEndpointToSecureDocId(endpoint);
    const legacyDocId = subscriptionEndpointToDocId(endpoint);
    const secureDocRef = adminDb.collection('push_subscriptions').doc(secureDocId);
    const legacyDocRef =
      legacyDocId !== secureDocId
        ? adminDb.collection('push_subscriptions').doc(legacyDocId)
        : null;

    const [secureSnap, legacySnap] = await Promise.all([
      secureDocRef.get(),
      legacyDocRef ? legacyDocRef.get() : Promise.resolve(null),
    ]);

    const activeExistingSnap = secureSnap.exists
      ? secureSnap
      : legacySnap && legacySnap.exists
      ? legacySnap
      : null;
    const activeExistingData = activeExistingSnap
      ? (activeExistingSnap.data() as ExistingSubDocData)
      : undefined;

    if (action === 'detach') {
      if (!activeExistingSnap) {
        return NextResponse.json({ ok: true });
      }
      if (!canMutateExistingSubscription(activeExistingData, verifiedUid, body.keys)) {
        return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
      }
      await activeExistingSnap.ref.set(
        {
          uid: null,
          enabled: false,
          updatedAtMs: nowMs,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return NextResponse.json({ ok: true });
    }

    if (action === 'disable') {
      if (activeExistingSnap) {
        if (!canMutateExistingSubscription(activeExistingData, verifiedUid, body.keys)) {
          return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
        }
        await activeExistingSnap.ref.set(
          {
            enabled: false,
            updatedAtMs: nowMs,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
      if (verifiedUid && shouldPropagate) {
        await propagateToSiblings(verifiedUid, false, [secureDocId, legacyDocId]);
      }
      return NextResponse.json({ ok: true });
    }

    if (action === 'upsert') {
      if (!isValidPushKeyFormat(body.keys?.p256dh) || !isValidPushKeyFormat(body.keys?.auth)) {
        return NextResponse.json({ ok: false, error: 'Missing or invalid push keys' }, { status: 400 });
      }
      const p256dh = body.keys.p256dh.trim();
      const authKey = body.keys.auth.trim();

      // 既存ドキュメントが別ユーザーの管理下にある場合の乗っ取り／uid初期化を防止
      if (
        activeExistingData &&
        !canMutateExistingSubscription(activeExistingData, verifiedUid, {
          p256dh,
          auth: authKey,
        })
      ) {
        return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
      }

      let preservedSentMeta: {
        lastSentDate?: string;
        lastSentSchedule?: string;
        lastSentAtMs?: number;
      } = {};

      // 旧32bit docId から新SHA-256 docId へ移行する場合は送信履歴をシームレスに引き継ぐ
      if (!secureSnap.exists && legacySnap && legacySnap.exists) {
        const legData = legacySnap.data() as ExistingSubDocData | undefined;
        if (typeof legData?.lastSentDate === 'string') {
          preservedSentMeta = {
            lastSentDate: legData.lastSentDate,
            ...(typeof legData.lastSentSchedule === 'string'
              ? { lastSentSchedule: legData.lastSentSchedule }
              : {}),
            ...(typeof legData.lastSentAtMs === 'number'
              ? { lastSentAtMs: legData.lastSentAtMs }
              : {}),
          };
        }
      }

      if (typeof body.oldEndpoint === 'string' && isAllowedPushEndpoint(body.oldEndpoint)) {
        const oldCandidates = Array.from(
          new Set([
            subscriptionEndpointToSecureDocId(body.oldEndpoint),
            subscriptionEndpointToDocId(body.oldEndpoint),
          ])
        ).filter((id) => id !== secureDocId && id !== legacyDocId);

        for (const oldDocId of oldCandidates) {
          const oldRef = adminDb.collection('push_subscriptions').doc(oldDocId);
          const oldSnap = await oldRef.get();
          if (!oldSnap.exists) continue;
          const oldData = (oldSnap.data() || {}) as ExistingSubDocData;

          // 他ユーザー所有の oldEndpoint 削除・履歴参照を厳格に拒否
          if (!canMutateExistingSubscription(oldData, verifiedUid, body.oldKeys)) {
            continue;
          }

          if (!preservedSentMeta.lastSentDate && typeof oldData.lastSentDate === 'string') {
            preservedSentMeta = {
              lastSentDate: oldData.lastSentDate,
              ...(typeof oldData.lastSentSchedule === 'string'
                ? { lastSentSchedule: oldData.lastSentSchedule }
                : {}),
              ...(typeof oldData.lastSentAtMs === 'number'
                ? { lastSentAtMs: oldData.lastSentAtMs }
                : {}),
            };
          }
          await oldRef.delete().catch(console.error);
        }
      }

      const isNewDoc = !activeExistingSnap;

      if (isNewDoc && !preservedSentMeta.lastSentDate && verifiedUid) {
        const todayJst = getJstDateKey();
        const siblingSnap = await adminDb
          .collection('push_subscriptions')
          .where('uid', '==', verifiedUid)
          .get();
        for (const sibling of siblingSnap.docs) {
          const sData = sibling.data();
          if (todayJst && sData.lastSentDate === todayJst) {
            preservedSentMeta = {
              lastSentDate: todayJst,
              ...(typeof sData.lastSentSchedule === 'string'
                ? { lastSentSchedule: sData.lastSentSchedule }
                : {}),
              ...(typeof sData.lastSentAtMs === 'number'
                ? { lastSentAtMs: sData.lastSentAtMs }
                : {}),
            };
            break;
          }
        }
      }

      const shouldMarkScheduleUpdated =
        body.markScheduleUpdated !== false || isNewDoc;

      // 未認証リクエストが既存の認証済み uid を null で上書きしないように保護
      const preservedExistingUid =
        typeof activeExistingData?.uid === 'string' && activeExistingData.uid.trim()
          ? activeExistingData.uid.trim()
          : null;
      const effectiveUid = verifiedUid ?? preservedExistingUid;

      await secureDocRef.set(
        {
          endpoint,
          keys: { p256dh, auth: authKey },
          notifyHours,
          notifyTime,
          notifyIchiniko,
          notifyUpdates,
          enabled: true,
          uid: effectiveUid,
          userAgent:
            typeof body.userAgent === 'string' ? body.userAgent.slice(0, 300) : '',
          tz: 'Asia/Tokyo',
          ...(shouldMarkScheduleUpdated ? { scheduleUpdatedAtMs: nowMs } : {}),
          ...preservedSentMeta,
          updatedAtMs: nowMs,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      // 旧32bit docId から新SHA-256 docId への移行完了後、重複配信防止のため旧ドキュメントを削除
      if (legacyDocRef && legacySnap && legacySnap.exists) {
        await legacyDocRef.delete().catch(console.error);
      }

      if (verifiedUid && shouldPropagate) {
        await propagateToSiblings(verifiedUid, true, [secureDocId, legacyDocId]);
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    console.error('/api/push/subscription error:', err);
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 });
  }
}
