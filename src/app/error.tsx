'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled page error:', error);
  }, [error]);

  return (
    <main className="nico-page-bg min-h-screen bg-nico-base text-nico-navy flex items-center justify-center px-4 py-16">
      <div className="nico-panel bg-nico-base border border-nico-navy/15 rounded-2xl shadow-sm max-w-md w-full p-6 sm:p-8 text-center space-y-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo/empty-mascot.png"
          alt=""
          aria-hidden="true"
          className="nico-emoji w-24 h-24 sm:w-28 sm:h-28 mx-auto object-contain select-none pointer-events-none"
        />
        <h1 className="font-heading font-normal text-lg sm:text-xl text-nico-navy">
          画面の表示中にエラーが発生しました
        </h1>
        <p className="text-xs sm:text-sm text-nico-navy/70 leading-relaxed">
          一時的な通信エラーやデータ不整合の可能性があります。再読み込みをお試しください。
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="nico-btn-cta bg-nico-coral hover:bg-nico-coral/95 text-nico-navy font-extrabold text-xs sm:text-sm px-5 py-2.5 rounded-xl cursor-pointer"
          >
            もう一度試す
          </button>
          <Link
            href="/"
            className="nico-btn-soft bg-nico-main/70 hover:bg-nico-main text-nico-navy font-bold text-xs sm:text-sm px-4 py-2.5 rounded-xl"
          >
            トップへ戻る
          </Link>
        </div>
      </div>
    </main>
  );
}
