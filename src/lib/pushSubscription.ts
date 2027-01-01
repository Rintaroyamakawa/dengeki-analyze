'use client';

import {
  getLoadedFirebaseClient,
  hasExistingFirebaseSession,
  loadFirebaseClient,
} from '@/lib/firebaseLazy';
import { subscriptionEndpointToDocId } from '@/lib/pushEndpoint';

const VAPID_PUBLIC_KEY = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '').trim();

async function resolveCurrentAuthUser() {
  let fb = getLoadedFirebaseClient();
  if (!fb && (await hasExistingFirebaseSession())) {
    fb = await loadFirebaseClient();
  }
  return fb?.auth.currentUser ?? null;
}

async function postPushSubscriptionApi(
  payload: Record<string, unknown>
): Promise<'handled' | 'fallback' | 'error'> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const currentUser = await resolveCurrentAuthUser();
    if (currentUser) {
      const idToken = await currentUser.getIdToken().catch(() => null);
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    }

    const res = await fetch('/api/push/subscription', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    if (res.ok) return 'handled';
    const json = (await res.json().catch(() => null)) as {
      fallbackToClient?: boolean;
    } | null;
    if (res.status === 503 && json?.fallbackToClient) {
      return 'fallback';
    }
    return 'error';
  } catch {
    return 'fallback';
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function uint8ArraysEqual(a: Uint8Array | null, b: Uint8Array): boolean {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function subscriptionToDocId(endpoint: string): string {
  return subscriptionEndpointToDocId(endpoint);
}

function getClientJstDateKey(now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return '';
  }
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  return navigator.serviceWorker.register('/sw.js');
}

/**
 * 同一アカウント（uid）に紐づく全端末の push_subscriptions の時刻・ON/OFF を一括同期する。
 * PCで時刻を変更したときに、スマホ側の購読レコードも即座に同じ時刻へ揃えるための処理。
 */
export async function syncAllUserPushSubscriptions(params: {
  uid: string;
  enabled: boolean;
  notifyHours: number[];
  notifyTime: string;
  notifyIchiniko?: boolean;
  notifyUpdates?: boolean;
  excludeDocId?: string;
}): Promise<number> {
  if (!params.uid) return 0;
  const fb = await loadFirebaseClient();
  if (!fb) return 0;
  const { db, firestoreMod } = fb;
  const { collection, doc, getDocs, query, where, writeBatch, serverTimestamp } =
    firestoreMod;

  try {
    const q = query(
      collection(db, 'push_subscriptions'),
      where('uid', '==', params.uid)
    );
    const snap = await getDocs(q);
    if (snap.empty) return 0;

    const batch = writeBatch(db);
    const nowMs = Date.now();
    let updatedCount = 0;

    snap.docs.forEach((docSnap) => {
      if (params.excludeDocId && docSnap.id === params.excludeDocId) {
        return;
      }
      batch.set(
        doc(db, 'push_subscriptions', docSnap.id),
        {
          enabled: params.enabled,
          notifyHours: params.notifyHours,
          notifyTime: params.notifyTime,
          notifyIchiniko: params.notifyIchiniko ?? true,
          notifyUpdates: params.notifyUpdates ?? false,
          tz: 'Asia/Tokyo',
          scheduleUpdatedAtMs: nowMs,
          updatedAtMs: nowMs,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      updatedCount += 1;
    });

    if (updatedCount > 0) {
      await batch.commit();
    }
    return updatedCount;
  } catch (err) {
    console.error('他端末のPush購読一括同期に失敗しました:', err);
    return 0;
  }
}

export async function syncPushSubscription(params: {
  enabled: boolean;
  notifyHours: number[];
  notifyTime?: string;
  notifyIchiniko?: boolean;
  notifyUpdates?: boolean;
  uid?: string | null;
  forceResubscribe?: boolean;
  /** true のとき同一 uid の他端末購読も一括更新する（ログアウト時は false） */
  propagateToAllUserDevices?: boolean;
  /** true（デフォルト）のとき scheduleUpdatedAtMs を更新。ページリロード時の受動同期は false */
  markScheduleUpdated?: boolean;
}): Promise<{ ok: boolean; reason?: string }> {
  if (typeof window === 'undefined') {
    return { ok: false, reason: 'window unavailable' };
  }

  const resolvedUid =
    params.uid !== undefined
      ? params.uid
      : getLoadedFirebaseClient()?.auth.currentUser?.uid ?? null;
  const primaryHour =
    Array.isArray(params.notifyHours) && params.notifyHours.length > 0
      ? params.notifyHours[0]
      : 21;
  const resolvedNotifyTime =
    params.notifyTime ?? `${String(primaryHour).padStart(2, '0')}:00`;
  const resolvedNotifyIchiniko = params.notifyIchiniko ?? true;
  const resolvedNotifyUpdates = params.notifyUpdates ?? false;
  const shouldPropagate = params.propagateToAllUserDevices ?? true;

  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    // 非対応ブラウザからでも、アカウントに紐づく他端末の時刻変更は反映させる
    if (resolvedUid && shouldPropagate) {
      const apiStatus = await postPushSubscriptionApi({
        action: 'sync_all_devices',
        enabled: params.enabled,
        notifyHours: params.notifyHours,
        notifyTime: resolvedNotifyTime,
        notifyIchiniko: resolvedNotifyIchiniko,
        notifyUpdates: resolvedNotifyUpdates,
      });
      if (apiStatus === 'fallback') {
        await syncAllUserPushSubscriptions({
          uid: resolvedUid,
          enabled: params.enabled,
          notifyHours: params.notifyHours,
          notifyTime: resolvedNotifyTime,
          notifyIchiniko: resolvedNotifyIchiniko,
          notifyUpdates: resolvedNotifyUpdates,
        });
      }
    }
    return { ok: false, reason: 'push unsupported' };
  }

  const registration = await registerServiceWorker();
  if (!registration) {
    return { ok: false, reason: 'sw registration failed' };
  }

  await navigator.serviceWorker.ready;
  const existingSub = await registration.pushManager.getSubscription();

  if (!params.enabled) {
    let currentDocId: string | undefined;
    if (existingSub) {
      const existingJson = existingSub.toJSON();
      const apiStatus = await postPushSubscriptionApi({
        action: 'disable',
        endpoint: existingSub.endpoint,
        keys: existingJson.keys ?? {},
        notifyHours: params.notifyHours,
        notifyTime: resolvedNotifyTime,
        notifyIchiniko: resolvedNotifyIchiniko,
        notifyUpdates: resolvedNotifyUpdates,
        propagateToAllUserDevices: shouldPropagate,
      });
      if (apiStatus === 'handled') {
        return { ok: true };
      }

      currentDocId = subscriptionToDocId(existingSub.endpoint);
      if (apiStatus === 'fallback') {
        const fb = await loadFirebaseClient();
        if (fb) {
          // ドキュメントを削除せず enabled: false のみ記録することで、
          // OFF→ON 切り替え時に当日の lastSentDate（送信済み履歴）が消えて再送されるのを防ぐ
          const nowMs = Date.now();
          await fb.firestoreMod
            .setDoc(
              fb.firestoreMod.doc(fb.db, 'push_subscriptions', currentDocId),
              {
                enabled: false,
                updatedAtMs: nowMs,
                updatedAt: fb.firestoreMod.serverTimestamp(),
              },
              { merge: true }
            )
            .catch(console.error);
        }
      }
    }
    if (resolvedUid && shouldPropagate) {
      await syncAllUserPushSubscriptions({
        uid: resolvedUid,
        enabled: false,
        notifyHours: params.notifyHours,
        notifyTime: resolvedNotifyTime,
        notifyIchiniko: resolvedNotifyIchiniko,
        notifyUpdates: resolvedNotifyUpdates,
        excludeDocId: currentDocId,
      });
    }
    return { ok: true };
  }

  if (!VAPID_PUBLIC_KEY) {
    return { ok: false, reason: 'missing_vapid_public_key' };
  }

  const targetAppServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
  let subscription = existingSub;

  const existingKeyBytes = subscription?.options?.applicationServerKey
    ? new Uint8Array(subscription.options.applicationServerKey)
    : null;

  const keyMismatch =
    subscription !== null &&
    existingKeyBytes !== null &&
    !uint8ArraysEqual(existingKeyBytes, targetAppServerKey);

  let preservedSentMeta: {
    lastSentDate?: string;
    lastSentSchedule?: string;
    lastSentAtMs?: number;
  } = {};

  let oldEndpointForMigration: string | undefined;
  let oldKeysForMigration: Record<string, string> | undefined;
  if (subscription && (params.forceResubscribe || keyMismatch)) {
    oldEndpointForMigration = subscription.endpoint;
    oldKeysForMigration = subscription.toJSON().keys ?? undefined;
    await subscription.unsubscribe().catch(console.error);
    subscription = null;
  }

  const isNewlyCreatedSubscription = !subscription;
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: targetAppServerKey.buffer as ArrayBuffer,
    });
  }

  const jsonSub = subscription.toJSON();
  const apiStatus = await postPushSubscriptionApi({
    action: 'upsert',
    endpoint: subscription.endpoint,
    oldEndpoint: oldEndpointForMigration,
    oldKeys: oldKeysForMigration,
    keys: jsonSub.keys ?? {},
    notifyHours: params.notifyHours,
    notifyTime: resolvedNotifyTime,
    notifyIchiniko: resolvedNotifyIchiniko,
    notifyUpdates: resolvedNotifyUpdates,
    userAgent: navigator.userAgent,
    propagateToAllUserDevices: shouldPropagate,
    markScheduleUpdated:
      params.markScheduleUpdated !== false || isNewlyCreatedSubscription,
  });

  if (apiStatus === 'handled') {
    return { ok: true };
  }

  const docId = subscriptionToDocId(subscription.endpoint);

  if (apiStatus === 'fallback') {
    const fb = await loadFirebaseClient();
    if (fb) {
      const { db, firestoreMod } = fb;
      const {
        collection,
        doc,
        getDoc,
        getDocs,
        query,
        setDoc,
        deleteDoc,
        where,
        serverTimestamp,
      } = firestoreMod;

      if (oldEndpointForMigration) {
        const oldDocId = subscriptionToDocId(oldEndpointForMigration);
        try {
          const oldSnap = await getDoc(doc(db, 'push_subscriptions', oldDocId));
          if (oldSnap.exists()) {
            const oldData = oldSnap.data();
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
          }
        } catch (err) {
          console.error('既存Push購読の送信履歴引き継ぎに失敗しました:', err);
        }
        await deleteDoc(doc(db, 'push_subscriptions', oldDocId)).catch(console.error);
      }

      const nowMs = Date.now();
      const shouldMarkScheduleUpdated =
        params.markScheduleUpdated !== false || isNewlyCreatedSubscription;

      // 新規購読（ブラウザ側のエンドポイント再発行等）でも、同一アカウントの他端末が
      // 当日すでに受信済みなら lastSentDate を引き継いで同日2回目の誤送を防ぐ
      if (isNewlyCreatedSubscription && !preservedSentMeta.lastSentDate && resolvedUid) {
        try {
          const todayJst = getClientJstDateKey();
          const siblingSnap = await getDocs(
            query(collection(db, 'push_subscriptions'), where('uid', '==', resolvedUid))
          );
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
        } catch (err) {
          console.error('同アカウント送信履歴の確認に失敗しました:', err);
        }
      }

      await setDoc(
        doc(db, 'push_subscriptions', docId),
        {
          endpoint: subscription.endpoint,
          keys: jsonSub.keys ?? {},
          notifyHours: params.notifyHours,
          notifyTime: resolvedNotifyTime,
          notifyIchiniko: resolvedNotifyIchiniko,
          notifyUpdates: resolvedNotifyUpdates,
          enabled: true,
          uid: resolvedUid,
          userAgent: navigator.userAgent,
          tz: 'Asia/Tokyo',
          ...(shouldMarkScheduleUpdated ? { scheduleUpdatedAtMs: nowMs } : {}),
          ...preservedSentMeta,
          updatedAtMs: nowMs,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      if (resolvedUid && shouldPropagate) {
        await syncAllUserPushSubscriptions({
          uid: resolvedUid,
          enabled: true,
          notifyHours: params.notifyHours,
          notifyTime: resolvedNotifyTime,
          notifyIchiniko: resolvedNotifyIchiniko,
          notifyUpdates: resolvedNotifyUpdates,
          excludeDocId: docId,
        });
      }
    }
  }

  return { ok: true };
}

export async function getCurrentPushSubscriptionPayload(): Promise<{
  endpoint: string;
  keys: { p256dh: string; auth: string };
} | null> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return null;
  }
  const registration = await registerServiceWorker();
  if (!registration) return null;
  await navigator.serviceWorker.ready;
  const sub = await registration.pushManager.getSubscription();
  if (!sub) return null;
  const json = sub.toJSON();
  if (!sub.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    return null;
  }
  return {
    endpoint: sub.endpoint,
    keys: {
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    },
  };
}

/**
 * ログアウト時にこの端末の push_subscriptions ドキュメントから uid を切り離す。
 * これにより、前のアカウントが別端末で通知設定を変更してもログアウト済み端末に影響しなくなる。
 */
export async function detachPushSubscriptionFromUser(): Promise<void> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration('/sw.js');
    if (!registration) return;
    const existingSub = await registration.pushManager.getSubscription();
    if (!existingSub) return;

    const existingJson = existingSub.toJSON();
    const apiStatus = await postPushSubscriptionApi({
      action: 'detach',
      endpoint: existingSub.endpoint,
      keys: existingJson.keys ?? {},
    });
    if (apiStatus === 'handled') return;

    const fb = await loadFirebaseClient();
    if (!fb) return;

    const docId = subscriptionToDocId(existingSub.endpoint);
    const nowMs = Date.now();
    await fb.firestoreMod.setDoc(
      fb.firestoreMod.doc(fb.db, 'push_subscriptions', docId),
      {
        uid: null,
        enabled: false,
        updatedAtMs: nowMs,
        updatedAt: fb.firestoreMod.serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.error('ログアウト時のPush購読切り離しに失敗しました:', err);
  }
}
