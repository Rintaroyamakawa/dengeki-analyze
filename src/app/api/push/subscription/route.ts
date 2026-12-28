import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminFirestore } from '@/lib/firebaseAdmin.server';
import {
  isAllowedPushEndpoint,
  subscriptionEndpointToDocId,
} from '@/lib/pushEndpoint';
import { getJstDateKey } from '@/lib/archives.server';

type SubscriptionActionBody = {
  action?: 'upsert' | 'disable' | 'detach' | 'sync_all_devices';
  endpoint?: unknown;
  oldEndpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
  notifyHours?: unknown;
  notifyTime?: unknown;
  enabled?: unknown;
  userAgent?: unknown;
  propagateToAllUserDevices?: unknown;
  markScheduleUpdated?: unknown;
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

  const adminAuth = getAdminAuth();
  if (!adminAuth) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    return decoded.uid || null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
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
    const shouldPropagate = body.propagateToAllUserDevices !== false;

    const propagateToSiblings = async (
      uid: string,
      enabled: boolean,
      excludeDocId?: string
    ) => {
      const snap = await adminDb
        .collection('push_subscriptions')
        .where('uid', '==', uid)
        .get();
      if (snap.empty) return;
      const batch = adminDb.batch();
      let count = 0;
      snap.docs.forEach((docSnap) => {
        if (excludeDocId && docSnap.id === excludeDocId) return;
        batch.set(
          docSnap.ref,
          {
            enabled,
            notifyHours,
            notifyTime,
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
    const docId = subscriptionEndpointToDocId(endpoint);
    const docRef = adminDb.collection('push_subscriptions').doc(docId);

    if (action === 'detach') {
      await docRef.set(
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
      await docRef.set(
        {
          enabled: false,
          updatedAtMs: nowMs,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      if (verifiedUid && shouldPropagate) {
        await propagateToSiblings(verifiedUid, false, docId);
      }
      return NextResponse.json({ ok: true });
    }

    if (action === 'upsert') {
      const p256dh = typeof body.keys?.p256dh === 'string' ? body.keys.p256dh : '';
      const authKey = typeof body.keys?.auth === 'string' ? body.keys.auth : '';
      if (!p256dh || !authKey) {
        return NextResponse.json({ ok: false, error: 'Missing push keys' }, { status: 400 });
      }

      let preservedSentMeta: {
        lastSentDate?: string;
        lastSentSchedule?: string;
        lastSentAtMs?: number;
      } = {};

      if (typeof body.oldEndpoint === 'string' && isAllowedPushEndpoint(body.oldEndpoint)) {
        const oldDocId = subscriptionEndpointToDocId(body.oldEndpoint);
        if (oldDocId !== docId) {
          const oldRef = adminDb.collection('push_subscriptions').doc(oldDocId);
          const oldSnap = await oldRef.get();
          if (oldSnap.exists) {
            const oldData = oldSnap.data() || {};
            if (typeof oldData.lastSentDate === 'string') {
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
      }

      const existingSnap = await docRef.get();
      const isNewDoc = !existingSnap.exists;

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

      await docRef.set(
        {
          endpoint,
          keys: { p256dh, auth: authKey },
          notifyHours,
          notifyTime,
          enabled: true,
          uid: verifiedUid,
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

      if (verifiedUid && shouldPropagate) {
        await propagateToSiblings(verifiedUid, true, docId);
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    console.error('/api/push/subscription error:', err);
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 });
  }
}
