import { NextResponse } from 'next/server';

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{6,20}$/;
export const RESERVED_DATA_IDS = new Set(['index', 'search-index', '_sync-state']);

export function isValidVideoId(videoId: string | null | undefined): videoId is string {
  if (typeof videoId !== 'string') return false;
  const trimmed = videoId.trim();
  return VIDEO_ID_PATTERN.test(trimmed) && !RESERVED_DATA_IDS.has(trimmed);
}

function isLocalOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    return (
      u.hostname === 'localhost' ||
      u.hostname === '127.0.0.1' ||
      u.hostname === '[::1]'
    );
  } catch {
    return false;
  }
}

/**
 * ローカル専用API（ファイル書き込み・git push 等）を本番/Vercel環境および外部CSRFから保護するガード。
 * ローカル開発時（next dev / 非Vercel環境）の同一オリジン操作のみ許可する。
 */
export function guardLocalOnlyMutation(request?: Request): NextResponse | null {
  if (process.env.ALLOW_ADMIN_WRITE !== 'true') {
    if (process.env.VERCEL === '1' || process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        { error: 'この操作はローカル開発環境でのみ実行できます。' },
        { status: 403 }
      );
    }
  }

  if (request) {
    const secFetchSite = request.headers.get('sec-fetch-site');
    if (secFetchSite === 'cross-site') {
      return NextResponse.json(
        { error: 'クロスサイトリクエストは許可されていません。' },
        { status: 403 }
      );
    }
    const origin = request.headers.get('origin');
    if (origin && !isLocalOrigin(origin)) {
      return NextResponse.json(
        { error: '許可されていないオリジンからのリクエストです。' },
        { status: 403 }
      );
    }
  }

  return null;
}
