'use client';

import { useState, useEffect } from 'react';

type ScrollToTopButtonProps = {
  threshold?: number;
};

/**
 * 一定以上スクロールすると右下に出現する「ページの先頭へ戻る（↑）」ボタン。
 * スマホでは下部固定タブバーのすぐ上（bottom-20）に配置。
 */
export default function ScrollToTopButton({
  threshold = 420,
}: ScrollToTopButtonProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId: number | null = null;

    const update = () => {
      rafId = null;
      setVisible(window.scrollY > threshold);
    };

    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [threshold]);

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="ページの先頭へ戻る"
      title="ページの先頭へ戻る"
      className={`nico-scroll-top fixed right-3.5 sm:right-5 bottom-20 lg:bottom-6 z-30 h-10 sm:h-11 px-4 sm:px-5 rounded-lg bg-nico-sub hover:bg-nico-sub/90 active:translate-y-0.5 text-nico-navy border-0 shadow-md hover:shadow-lg flex items-center justify-center gap-1.5 text-xs sm:text-sm font-extrabold whitespace-nowrap transition-all duration-200 cursor-pointer ${
        visible
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-3 pointer-events-none'
      }`}
    >
      <svg
        className="w-4 h-4 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline points="18 15 12 9 6 15" />
      </svg>
      <span>トップへ</span>
    </button>
  );
}
