import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="nico-page-bg min-h-screen bg-nico-base text-nico-navy flex items-center justify-center px-4 py-16">
      <div className="nico-panel bg-nico-base border border-nico-navy/15 rounded-2xl shadow-sm max-w-md w-full p-6 sm:p-8 text-center space-y-4">
        <div className="flex items-center justify-center gap-3">
          <div className="font-mono text-5xl sm:text-6xl font-black text-nico-sub tracking-tight leading-none">
            404
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo/mascot-normal.png"
            alt=""
            aria-hidden="true"
            width={96}
            height={96}
            loading="lazy"
            decoding="async"
            className="nico-emoji w-20 h-20 sm:w-24 sm:h-24 object-contain shrink-0 select-none pointer-events-none"
          />
        </div>
        <h1 className="font-heading font-normal text-lg sm:text-xl text-nico-navy">
          ページが見つかりませんでした
        </h1>
        <p className="text-xs sm:text-sm text-nico-navy/70 leading-relaxed">
          お探しのページは移動または削除されたか、URLが間違っている可能性があります。
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className="nico-btn-cta inline-flex items-center justify-center gap-1.5 bg-nico-coral hover:bg-nico-coral/95 text-nico-navy font-extrabold text-xs sm:text-sm px-5 py-2.5 rounded-xl"
          >
            <span>トップページへ戻る</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
