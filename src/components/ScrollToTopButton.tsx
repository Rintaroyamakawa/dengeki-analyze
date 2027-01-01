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
      className={`nico-scroll-top nico-icon-btn group fixed right-3.5 sm:right-5 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 z-30 w-28 sm:w-36 h-11 bg-transparent border-0 shadow-none hover:-translate-y-0.5 active:translate-y-0.5 text-nico-navy/65 hover:text-nico-navy/95 dark:text-[#F8F2E4]/70 dark:hover:text-[#F8F2E4] flex items-center justify-center transition-all duration-200 cursor-pointer ${
        visible
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-3 pointer-events-none'
      }`}
    >
      <svg
        className="w-12 sm:w-16 h-5 shrink-0 [filter:drop-shadow(0_0_4px_rgba(255,255,255,0.95))_drop-shadow(0_1px_2px_rgba(255,255,255,0.9))] dark:[filter:drop-shadow(0_0_5px_rgba(27,23,36,0.95))_drop-shadow(0_1px_2px_rgba(0,0,0,0.8))]"
        viewBox="0 0 64 22"
        fill="none"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline points="7 16 32 6 57 16" />
      </svg>
    </button>
  );
}
