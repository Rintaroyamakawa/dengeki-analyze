'use client';

import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';

const VAPID_PUBLIC_KEY = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '').trim();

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
  // FirestoreのドキュメントIDに使える安全な文字列へ変換
  let hash = 0;
  for (let i = 0; i < endpoint.length; i += 1) {
    hash = (hash << 5) - hash + endpoint.charCodeAt(i);
    hash |= 0;
  }
  return `sub_${Math.abs(hash)}`;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  return navigator.serviceWorker.register('/sw.js');
}

export async function syncPushSubscription(params: {
  enabled: boolean;
  notifyHours: number[];
  notifyTime?: string;
  uid?: string | null;
  forceResubscribe?: boolean;
}): Promise<{ ok: boolean; reason?: string }> {
  if (typeof window === 'undefined') {
    return { ok: false, reason: 'window unavailable' };
  }

  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, reason: 'push unsupported' };
  }

  const registration = await registerServiceWorker();
  if (!registration) {
    return { ok: false, reason: 'sw registration failed' };
  }

  await navigator.serviceWorker.ready;
  const existingSub = await registration.pushManager.getSubscription();

  if (!params.enabled) {
    if (existingSub) {
      if (db) {
        const docId = subscriptionToDocId(existingSub.endpoint);
        await deleteDoc(doc(db, 'push_subscriptions', docId)).catch(console.error);
      }
      await existingSub.unsubscribe().catch(console.error);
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

  if (subscription && (params.forceResubscribe || keyMismatch)) {
    if (db) {
      const oldDocId = subscriptionToDocId(subscription.endpoint);
      await deleteDoc(doc(db, 'push_subscriptions', oldDocId)).catch(console.error);
    }
    await subscription.unsubscribe().catch(console.error);
    subscription = null;
  }

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: targetAppServerKey.buffer as ArrayBuffer,
    });
  }

  if (db) {
    const docId = subscriptionToDocId(subscription.endpoint);
    const jsonSub = subscription.toJSON();
    const primaryHour =
      Array.isArray(params.notifyHours) && params.notifyHours.length > 0
        ? params.notifyHours[0]
        : 21;
    const resolvedNotifyTime =
      params.notifyTime ?? `${String(primaryHour).padStart(2, '0')}:00`;

    await setDoc(
      doc(db, 'push_subscriptions', docId),
      {
        endpoint: subscription.endpoint,
        keys: jsonSub.keys ?? {},
        notifyHours: params.notifyHours,
        notifyTime: resolvedNotifyTime,
        enabled: true,
        uid: params.uid !== undefined ? params.uid : auth?.currentUser?.uid ?? null,
        userAgent: navigator.userAgent,
        tz: 'Asia/Tokyo',
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  return { ok: true };
}