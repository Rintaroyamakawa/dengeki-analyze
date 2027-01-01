'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

type StickerSide = 'left' | 'right';
type StickerSize = 'lg' | 'md' | 'sm';

type BandSlot = {
  src: string;
  side: StickerSide;
  size: StickerSize;
  offsetY: number;
  edgeClass: string;
  rotateClass: string;
  floatClass: 'nico-decor-float-a' | 'nico-decor-float-b';
  mobileVisible?: boolean;
  darkGlowStrong?: boolean;
};

type DecorBandPattern = {
  slots: BandSlot[];
};

const BAND_HEIGHT_PX = 410;
const FIRST_BAND_TOP_PX = 100;
const MAX_BANDS = 36;

const SIZE_CLASSES: Record<StickerSize, string> = {
  lg: 'w-20 sm:w-28 lg:w-36 xl:w-40',
  md: 'w-14 sm:w-20 lg:w-24 xl:w-28',
  sm: 'w-10 sm:w-12 lg:w-14 xl:w-16',
};

// 5種のイラストを大・中・小のメリハリ付きで左右にリズムよく散りばめる6段サイクル
const BAND_PATTERNS: DecorBandPattern[] = [
  {
    slots: [
      {
        src: '/decor/bolt-happy.png',
        side: 'right',
        size: 'lg',
        offsetY: 0,
        edgeClass: '-right-3 sm:right-2 lg:right-5',
        rotateClass: 'rotate-[12deg]',
        floatClass: 'nico-decor-float-a',
        mobileVisible: true,
      },
      {
        src: '/decor/wave-plate.png',
        side: 'left',
        size: 'sm',
        offsetY: 165,
        edgeClass: 'left-[22%] sm:left-[28%] lg:left-[30%]',
        rotateClass: '-rotate-[14deg]',
        floatClass: 'nico-decor-float-b',
      },
    ],
  },
  {
    slots: [
      {
        src: '/decor/bear-hat.png',
        side: 'left',
        size: 'lg',
        offsetY: 20,
        edgeClass: '-left-3 sm:left-3 lg:left-[14%]',
        rotateClass: '-rotate-[10deg]',
        floatClass: 'nico-decor-float-b',
        mobileVisible: true,
      },
      {
        src: '/decor/pixel-hat.png',
        side: 'right',
        size: 'sm',
        offsetY: 150,
        edgeClass: 'right-[12%] sm:right-[18%] lg:right-[22%]',
        rotateClass: 'rotate-[16deg]',
        floatClass: 'nico-decor-float-a',
        darkGlowStrong: true,
      },
    ],
  },
  {
    slots: [
      {
        src: '/decor/wave-plate.png',
        side: 'right',
        size: 'md',
        offsetY: 10,
        edgeClass: 'right-1 sm:right-4 lg:right-[10%]',
        rotateClass: '-rotate-[9deg]',
        floatClass: 'nico-decor-float-b',
        mobileVisible: true,
      },
      {
        src: '/decor/bolt-chill.png',
        side: 'left',
        size: 'sm',
        offsetY: 185,
        edgeClass: 'left-[8%] lg:left-[48%]',
        rotateClass: 'rotate-[11deg]',
        floatClass: 'nico-decor-float-a',
      },
    ],
  },
  {
    slots: [
      {
        src: '/decor/bolt-chill.png',
        side: 'right',
        size: 'lg',
        offsetY: 15,
        edgeClass: '-right-2 sm:right-[8%] lg:right-[16%]',
        rotateClass: '-rotate-[11deg]',
        floatClass: 'nico-decor-float-a',
        mobileVisible: true,
      },
      {
        src: '/decor/pixel-hat.png',
        side: 'left',
        size: 'md',
        offsetY: 150,
        edgeClass: 'left-1 sm:left-4 lg:left-[24%]',
        rotateClass: 'rotate-[13deg]',
        floatClass: 'nico-decor-float-b',
        darkGlowStrong: true,
      },
    ],
  },
  {
    slots: [
      {
        src: '/decor/wave-plate.png',
        side: 'left',
        size: 'md',
        offsetY: 25,
        edgeClass: 'left-1 sm:left-[10%] lg:left-[18%]',
        rotateClass: 'rotate-[10deg]',
        floatClass: 'nico-decor-float-b',
        mobileVisible: true,
      },
      {
        src: '/decor/bolt-happy.png',
        side: 'right',
        size: 'sm',
        offsetY: 180,
        edgeClass: 'right-[10%] lg:right-[34%]',
        rotateClass: '-rotate-[15deg]',
        floatClass: 'nico-decor-float-a',
      },
    ],
  },
  {
    slots: [
      {
        src: '/decor/pixel-hat.png',
        side: 'right',
        size: 'md',
        offsetY: 20,
        edgeClass: 'right-1 sm:right-4 lg:right-[8%]',
        rotateClass: '-rotate-[14deg]',
        floatClass: 'nico-decor-float-a',
        mobileVisible: true,
        darkGlowStrong: true,
      },
      {
        src: '/decor/bear-hat.png',
        side: 'left',
        size: 'sm',
        offsetY: 170,
        edgeClass: 'left-[14%] lg:left-[38%]',
        rotateClass: 'rotate-[12deg]',
        floatClass: 'nico-decor-float-b',
      },
    ],
  },
];

type RenderedSticker = BandSlot & {
  id: string;
  topPx: number;
  delaySec: string;
};

/**
 * ページ全体（縦方向）の左右余白に自作イラスト5種をたっぷり配置し、
 * スクロールして画面内に入るたびにポンッと登場させる背景ステッカー装飾レイヤー。
 * - absolute inset-0 / z-0 / pointer-events-none のため操作・可読性を邪魔しない
 * - ページの伸縮（「もっと見る」など）に合わせて ResizeObserver で自動増減
 * - コンテンポラリ（ミニマル）モード時は CSS で自動非表示
 */
export default function SiteBackgroundDecor() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stickerRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [bandCount, setBandCount] = useState<number>(6);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());

  // ページ高さに応じて配置する段数を自動調整
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return;

    const updateBands = () => {
      const h = el.offsetHeight || window.innerHeight || 900;
      const needed = Math.max(
        2,
        Math.min(MAX_BANDS, Math.ceil((h - FIRST_BAND_TOP_PX) / BAND_HEIGHT_PX))
      );
      setBandCount((prev) => (prev === needed ? prev : needed));
    };

    updateBands();

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateBands);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const stickers = useMemo<RenderedSticker[]>(() => {
    const list: RenderedSticker[] = [];
    for (let b = 0; b < bandCount; b += 1) {
      const pattern = BAND_PATTERNS[b % BAND_PATTERNS.length];
      const bandTop = FIRST_BAND_TOP_PX + b * BAND_HEIGHT_PX;
      pattern.slots.forEach((slot, sIdx) => {
        list.push({
          ...slot,
          id: `decor_${b}_${sIdx}`,
          topPx: bandTop + slot.offsetY,
          delaySec: `-${((b * 1.7 + sIdx * 2.3) % 7).toFixed(1)}s`,
        });
      });
    }
    return list;
  }, [bandCount]);

  // スクロールで画面内に入ったステッカーをポンッと表示
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reducedMotion =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || typeof IntersectionObserver === 'undefined') {
      const timerId = window.setTimeout(() => {
        setRevealedIds(new Set(stickers.map((s) => s.id)));
      }, 0);
      return () => window.clearTimeout(timerId);
    }

    const io = new IntersectionObserver(
      (entries) => {
        const newlyVisible: string[] = [];
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = (entry.target as HTMLElement).dataset.decorId;
            if (id) {
              newlyVisible.push(id);
              io.unobserve(entry.target);
            }
          }
        }
        if (newlyVisible.length > 0) {
          setRevealedIds((prev) => {
            let changed = false;
            const next = new Set(prev);
            for (const id of newlyVisible) {
              if (!next.has(id)) {
                next.add(id);
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        }
      },
      { rootMargin: '40px 0px -30px 0px', threshold: 0.05 }
    );

    for (const st of stickers) {
      const node = stickerRefs.current.get(st.id);
      if (node) {
        io.observe(node);
      }
    }

    return () => io.disconnect();
  }, [stickers]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="nico-bg-decor pointer-events-none select-none absolute inset-0 z-0 overflow-hidden"
    >
      {stickers.map((item) => {
        const isVisible = revealedIds.has(item.id);
        return (
          <div
            key={item.id}
            data-decor-id={item.id}
            ref={(node) => {
              if (node) {
                stickerRefs.current.set(item.id, node);
              } else {
                stickerRefs.current.delete(item.id);
              }
            }}
            style={{ top: `${item.topPx}px` }}
            className={`absolute ${item.edgeClass} ${
              item.mobileVisible ? '' : 'hidden sm:block'
            } transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
              isVisible
                ? 'opacity-[0.18] sm:opacity-[0.24] lg:opacity-[0.28] dark:opacity-[0.14] lg:dark:opacity-[0.22] scale-100 translate-y-0'
                : 'opacity-0 scale-75 translate-y-5'
            }`}
          >
            <div
              className={item.floatClass}
              style={{ animationDelay: item.delaySec }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.src}
                alt=""
                loading="lazy"
                decoding="async"
                className={`${SIZE_CLASSES[item.size]} h-auto object-contain ${
                  item.rotateClass
                } contrast-[0.70] saturate-[0.72] brightness-[1.04] dark:contrast-[0.68] dark:saturate-[0.66] dark:brightness-[0.94] drop-shadow-[0_2px_4px_rgba(53,44,78,0.08)] ${
                  item.darkGlowStrong
                    ? 'dark:drop-shadow-[0_0_6px_rgba(248,242,228,0.28)]'
                    : 'dark:drop-shadow-[0_0_6px_rgba(248,242,228,0.16)]'
                }`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
