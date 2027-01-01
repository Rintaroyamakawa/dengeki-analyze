'use client';

import { useEffect, useRef } from 'react';

type DecorItem = {
  src: string;
  positionClass: string;
  sizeClass: string;
  rotateClass: string;
  floatClass: 'nico-decor-float-a' | 'nico-decor-float-b';
  delayStyle?: string;
  extraClass?: string;
  /** 初期配置の縦位置目安（0.0〜1.0、循環折り返しの基準） */
  anchorYRatio: number;
  /** スクロール連動速度（大きいイラストほど速く動き奥行き感を出す） */
  scrollSpeed: number;
  /** スクロール時の横ゆれ幅（px） */
  swayPx: number;
  /** スクロール時の傾き揺れ（deg） */
  tiltDeg: number;
  /** 揺れ位相オフセット */
  phase: number;
};

const DECOR_ITEMS: DecorItem[] = [
  // 【大・主役1】右上：雷くん >w<（速めに動いて手前感を演出）
  {
    src: '/decor/bolt-happy.png',
    positionClass: 'top-16 sm:top-20 -right-3 sm:right-2 lg:right-4',
    sizeClass: 'w-20 sm:w-28 lg:w-36 xl:w-40',
    rotateClass: 'rotate-[12deg]',
    floatClass: 'nico-decor-float-a',
    anchorYRatio: 0.14,
    scrollSpeed: 0.28,
    swayPx: 14,
    tiltDeg: 10,
    phase: 0.4,
  },
  // 【大・主役2】左下：くま耳ニット帽
  {
    src: '/decor/bear-hat.png',
    positionClass: 'bottom-20 lg:bottom-6 -left-3 sm:left-2 lg:left-4',
    sizeClass: 'w-18 sm:w-24 lg:w-32 xl:w-36',
    rotateClass: '-rotate-[11deg]',
    floatClass: 'nico-decor-float-b',
    delayStyle: '-2.4s',
    anchorYRatio: 0.84,
    scrollSpeed: 0.24,
    swayPx: 16,
    tiltDeg: -9,
    phase: 1.9,
  },
  // 【中1】右下：雷くん ・ω・
  {
    src: '/decor/bolt-chill.png',
    positionClass: 'hidden sm:block bottom-24 lg:bottom-16 right-3 lg:right-7',
    sizeClass: 'w-16 lg:w-24 xl:w-28',
    rotateClass: '-rotate-[9deg]',
    floatClass: 'nico-decor-float-a',
    delayStyle: '-1.5s',
    anchorYRatio: 0.78,
    scrollSpeed: 0.18,
    swayPx: 12,
    tiltDeg: 8,
    phase: 3.1,
  },
  // 【中2】右中段：コーラル波形プレート
  {
    src: '/decor/wave-plate.png',
    positionClass: 'top-[47%] right-1 sm:right-3 lg:right-5',
    sizeClass: 'w-12 sm:w-16 lg:w-24',
    rotateClass: '-rotate-[10deg]',
    floatClass: 'nico-decor-float-b',
    delayStyle: '-4.2s',
    anchorYRatio: 0.47,
    scrollSpeed: 0.15,
    swayPx: 10,
    tiltDeg: -7,
    phase: 4.5,
  },
  // 【小1】左中段：ドット帽子（ゆっくり動いて遠景アクセント）
  {
    src: '/decor/pixel-hat.png',
    positionClass: 'hidden lg:block top-[56%] left-4 xl:left-8',
    sizeClass: 'w-12 xl:w-14',
    rotateClass: 'rotate-[15deg]',
    floatClass: 'nico-decor-float-a',
    delayStyle: '-3.4s',
    extraClass: 'dark:drop-shadow-[0_0_8px_rgba(248,242,228,0.38)]',
    anchorYRatio: 0.56,
    scrollSpeed: 0.1,
    swayPx: 8,
    tiltDeg: 12,
    phase: 2.6,
  },
  // 【小2】左上寄り：小さめ波形プレート
  {
    src: '/decor/wave-plate.png',
    positionClass: 'hidden xl:block top-[27%] left-4',
    sizeClass: 'w-11',
    rotateClass: 'rotate-[14deg]',
    floatClass: 'nico-decor-float-b',
    delayStyle: '-5.6s',
    extraClass: 'opacity-75',
    anchorYRatio: 0.27,
    scrollSpeed: 0.08,
    swayPx: 7,
    tiltDeg: -8,
    phase: 5.2,
  },
  // 【小3】右上寄り：小さめドット帽子
  {
    src: '/decor/pixel-hat.png',
    positionClass: 'hidden lg:block top-[33%] right-8 xl:right-14',
    sizeClass: 'w-10 xl:w-12',
    rotateClass: '-rotate-[16deg]',
    floatClass: 'nico-decor-float-a',
    delayStyle: '-6.2s',
    extraClass: 'dark:drop-shadow-[0_0_8px_rgba(248,242,228,0.38)]',
    anchorYRatio: 0.33,
    scrollSpeed: 0.11,
    swayPx: 9,
    tiltDeg: -11,
    phase: 0.9,
  },
];

/**
 * サイト全体の余白に自作イラスト5種を大・中・小のメリハリ付きステッカー風で散りばめる背景装飾レイヤー。
 * - スクロール量に応じて大・中・小が異なる速度でなめらかにパララックス移動＆微回転（慣性付き）
 * - pointer-events-none / z-0 のため、操作やテキスト可読性を一切邪魔しない
 * - コンテンポラリ（ミニマル）モード時は CSS で自動非表示
 */
export default function SiteBackgroundDecor() {
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    let currentScrollY = window.scrollY;
    let targetScrollY = window.scrollY;
    let rafId: number | null = null;

    const applyTransforms = (sy: number) => {
      const vh = window.innerHeight || 900;
      const minY = -180;
      const span = vh + 360;

      for (let i = 0; i < DECOR_ITEMS.length; i += 1) {
        const el = itemRefs.current[i];
        if (!el) continue;
        const cfg = DECOR_ITEMS[i];
        const baseY = cfg.anchorYRatio * vh;
        const rawY = baseY - sy * cfg.scrollSpeed;
        const wrappedY = ((((rawY - minY) % span) + span) % span) + minY;
        const deltaY = wrappedY - baseY;

        const baseSinX = Math.sin(cfg.phase);
        const deltaX =
          (Math.sin(sy * 0.0026 + cfg.phase) - baseSinX) * cfg.swayPx;

        const baseSinRot = Math.sin(cfg.phase * 1.3);
        const deltaRot =
          (Math.sin(sy * 0.0034 + cfg.phase * 1.3) - baseSinRot) * cfg.tiltDeg;

        el.style.transform = `translate3d(${deltaX.toFixed(1)}px, ${deltaY.toFixed(
          1
        )}px, 0) rotate(${deltaRot.toFixed(1)}deg)`;
      }
    };

    const tick = () => {
      const diff = targetScrollY - currentScrollY;
      if (Math.abs(diff) < 0.35) {
        currentScrollY = targetScrollY;
        applyTransforms(currentScrollY);
        rafId = null;
        return;
      }
      currentScrollY += diff * 0.14;
      applyTransforms(currentScrollY);
      rafId = window.requestAnimationFrame(tick);
    };

    const onScrollOrResize = () => {
      targetScrollY = window.scrollY;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    applyTransforms(currentScrollY);
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="nico-bg-decor pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
    >
      {DECOR_ITEMS.map((item, idx) => (
        <div
          key={`${item.src}_${idx}`}
          ref={(el) => {
            itemRefs.current[idx] = el;
          }}
          className={`absolute ${item.positionClass} opacity-[0.22] sm:opacity-[0.30] lg:opacity-[0.42] dark:opacity-[0.20] lg:dark:opacity-[0.30] will-change-transform ${item.extraClass ?? ''}`}
        >
          <div
            className={item.floatClass}
            style={item.delayStyle ? { animationDelay: item.delayStyle } : undefined}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.src}
              alt=""
              loading="lazy"
              decoding="async"
              className={`${item.sizeClass} h-auto object-contain ${item.rotateClass} drop-shadow-[0_3px_6px_rgba(53,44,78,0.12)] dark:drop-shadow-[0_0_8px_rgba(248,242,228,0.22)]`}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
