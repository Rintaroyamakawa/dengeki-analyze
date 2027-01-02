import {
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import type { Firestore } from 'firebase-admin/firestore';

let cachedApp: App | null = null;
let initAttempted = false;

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
        projectId?: string;
        clientEmail?: string;
        privateKey?: string;
      };
      const projectId = parsed.project_id || parsed.projectId;
      const clientEmail = parsed.client_email || parsed.clientEmail;
      const privateKey = (parsed.private_key || parsed.privateKey || '').replace(
        /\\n/g,
        '\n'
      );
      if (projectId && clientEmail && privateKey) {
        return { projectId, clientEmail, privateKey };
      }
    } catch (err) {
      console.error('FIREBASE_SERVICE_ACCOUNT_JSON のパースに失敗しました:', err);
    }
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();

  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }

  return null;
}

function getOrInitAdminApp(): App | null {
  if (cachedApp) return cachedApp;
  if (initAttempted) return null;
  initAttempted = true;

  const existing = getApps();
  if (existing.length > 0) {
    cachedApp = existing[0];
    return cachedApp;
  }

  const serviceAccount = parseServiceAccountFromEnv();
  if (!serviceAccount) {
    return null;
  }

  try {
    cachedApp = initializeApp({
      credential: cert(serviceAccount),
    });
    return cachedApp;
  } catch (err) {
    console.error('Firebase Admin SDK の初期化に失敗しました:', err);
    return null;
  }
}

export function isFirebaseAdminConfigured(): boolean {
  return getOrInitAdminApp() !== null;
}

export function getAdminFirestore(): Firestore | null {
  const app = getOrInitAdminApp();
  if (!app) return null;
  try {
    // CLI スクリプト等（Firebase Admin 未設定環境）での不要なトップレベル読込を回避
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getFirestore } = require('firebase-admin/firestore') as {
      getFirestore: (adminApp: App) => Firestore;
    };
    return getFirestore(app);
  } catch (err) {
    console.error('firebase-admin/firestore の読み込みに失敗しました:', err);
    return null;
  }
}

/**
 * Firebase ID トークンを Google 公式 Identity Toolkit API（accounts:lookup）でサーバー検証し、uid を返す。
 * firebase-admin/auth が依存する jwks-rsa → jose (ESM) の Vercel Node 実行時不整合を回避しつつ、
 * 署名・有効期限・アカウント無効化まで確実に検証できる。
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<string | null> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  if (!apiKey || !idToken) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; disabled?: boolean }>;
    };
    const first = Array.isArray(data.users) ? data.users[0] : null;
    if (!first || first.disabled || typeof first.localId !== 'string') {
      return null;
    }
    return first.localId.trim() || null;
  } catch {
    return null;
  }
}
