'use client';

import { useEffect } from 'react';

export default function RootGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Fatal root layout error:', error);
  }, [error]);

  return (
    <html lang="ja">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#FFFFFF',
          color: '#352C4E',
          fontFamily:
            '"Noto Sans JP", system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
          padding: '24px',
        }}
      >
        <div
          style={{
            maxWidth: '420px',
            width: '100%',
            backgroundColor: '#F8F2E4',
            border: '1px solid rgba(53, 44, 78, 0.18)',
            borderRadius: '16px',
            padding: '28px 24px',
            textAlign: 'center',
            boxShadow: '0 8px 24px rgba(53, 44, 78, 0.08)',
          }}
        >
          <h1 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 10px' }}>
            画面の読み込み中にエラーが発生しました
          </h1>
          <p
            style={{
              fontSize: '13px',
              lineHeight: 1.7,
              color: 'rgba(53, 44, 78, 0.78)',
              margin: '0 0 20px',
            }}
          >
            一時的な通信エラーまたはブラウザキャッシュの不整合が起きています。再読み込みをお試しください。
          </p>
          <div
            style={{
              display: 'flex',
              gap: '10px',
              justifyContent: 'center',
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              onClick={() => reset()}
              style={{
                backgroundColor: '#FF7C60',
                color: '#352C4E',
                fontWeight: 800,
                fontSize: '13px',
                padding: '10px 20px',
                borderRadius: '12px',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              もう一度試す
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.href = '/';
              }}
              style={{
                backgroundColor: '#FFFFFF',
                color: '#352C4E',
                fontWeight: 700,
                fontSize: '13px',
                padding: '10px 18px',
                borderRadius: '12px',
                border: '1px solid rgba(53, 44, 78, 0.2)',
                cursor: 'pointer',
              }}
            >
              トップへ戻る
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
