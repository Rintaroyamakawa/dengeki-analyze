'use client';

import type { FirebaseApp } from 'firebase/app';
import type { Auth, GoogleAuthProvider } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId
);

export const FIREBASE_AUTH_HINT_KEY = 'nicosuko_firebase_auth_hint_v1';
export const FIREBASE_ACTIVATE_EVENT = 'nicosuko-firebase-activate';

export type LoadedFirebaseClient = {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  googleProvider: GoogleAuthProvider;
  authMod: typeof import('firebase/auth');
  firestoreMod: typeof import('firebase/firestore');
};

let loadedClient: LoadedFirebaseClient | null = null;
let loadPromise: Promise<LoadedFirebaseClient | null> | null = null;

export function getLoadedFirebaseClient(): LoadedFirebaseClient | null {
  return loadedClient;
}

export function markFirebaseAuthHint(signedIn: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (signedIn) {
      window.localStorage.setItem(FIREBASE_AUTH_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(FIREBASE_AUTH_HINT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function notifyFirebaseActivated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(FIREBASE_ACTIVATE_EVENT));
}

/**
 * Firebase SDK（約200KB+）をダウンロードせずに、既存ログインセッションの有無を軽量判定する。
 * - localStorage のログイン済みヒント / firebase:authUser:* キー
 * - IndexedDB `firebaseLocalStorageDb` の既存レコード（未作成時はDBを新規作成しない）
 */
export async function hasExistingFirebaseSession(): Promise<boolean> {
  if (!isFirebaseConfigured || typeof window === 'undefined') return false;
  if (loadedClient) return true;

  try {
    if (window.localStorage.getItem(FIREBASE_AUTH_HINT_KEY) === '1') {
      return true;
    }
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('firebase:authUser:')) {
        return true;
      }
    }
  } catch {
    // ignore storage errors
  }

  try {
    if (
      typeof indexedDB !== 'undefined' &&
      typeof indexedDB.databases === 'function'
    ) {
      const dbs = await indexedDB.databases();
      const exists = dbs.some((d) => d.name === 'firebaseLocalStorageDb');
      if (!exists) return false;

      return await new Promise<boolean>((resolve) => {
        const req = indexedDB.open('firebaseLocalStorageDb');
        req.onerror = () => resolve(false);
        req.onsuccess = () => {
          const idb = req.result;
          try {
            if (!idb.objectStoreNames.contains('firebaseLocalStorage')) {
              idb.close();
              resolve(false);
              return;
            }
            const tx = idb.transaction('firebaseLocalStorage', 'readonly');
            const store = tx.objectStore('firebaseLocalStorage');
            const countReq = store.count();
            countReq.onsuccess = () => {
              const hasRecords = (countReq.result ?? 0) > 0;
              idb.close();
              resolve(hasRecords);
            };
            countReq.onerror = () => {
              idb.close();
              resolve(false);
            };
          } catch {
            idb.close();
            resolve(false);
          }
        };
      });
    }
  } catch {
    // ignore IndexedDB errors
  }

  return false;
}

/**
 * Firebase App / Auth / Firestore を動的インポートで1回だけ初期化する。
 * 未ログイン閲覧者には初期ロード時に読み込まれず、必要時のみ読み込まれる。
 */
export async function loadFirebaseClient(): Promise<LoadedFirebaseClient | null> {
  if (!isFirebaseConfigured || typeof window === 'undefined') return null;
  if (loadedClient) return loadedClient;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const [appMod, authMod, firestoreMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('firebase/firestore'),
      ]);

      const app =
        appMod.getApps().length > 0
          ? appMod.getApp()
          : appMod.initializeApp(firebaseConfig);
      const auth = authMod.getAuth(app);
      const db = firestoreMod.getFirestore(app);
      const googleProvider = new authMod.GoogleAuthProvider();

      loadedClient = {
        app,
        auth,
        db,
        googleProvider,
        authMod,
        firestoreMod,
      };
      return loadedClient;
    } catch (err) {
      console.error('Firebase クライアントの遅延読み込みに失敗しました:', err);
      loadPromise = null;
      return null;
    }
  })();

  return loadPromise;
}
