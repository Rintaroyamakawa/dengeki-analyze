import { NextResponse } from 'next/server';

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{6,20}$/;

export function isValidVideoId(videoId: string | null | undefined): videoId is string {
  return typeof videoId === 'string' && VIDEO_ID_PATTERN.test(videoId.trim());
}

/**
 * ローカル専用API（ファイル書き込み・git push 等）を本番/Vercel環境から保護するガード。
 * ローカル開発時（next dev / 非Vercel環境）はそのまま許可する。
 */
export function guardLocalOnlyMutation(): NextResponse | null {
  if (process.env.ALLOW_ADMIN_WRITE === 'true') {
    return null;
  }
  if (process.env.VERCEL === '1' || process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { error: 'この操作はローカル開発環境でのみ実行できます。' },
      { status: 403 }
    );
  }
  return null;
}
