'use client';

type DecorItem = {
  src: string;
  positionClass: string;
  sizeClass: string;
  rotateClass: string;
  floatClass: 'nico-decor-float-a' | 'nico-decor-float-b';
  delayStyle?: string;
  extraClass?: string;
};

const DECOR_ITEMS: DecorItem[] = [
  // 右上（ヘッダー直下の余白に雷くん >w<）
  {
    src: '/decor/bolt-happy.png',
    positionClass: 'top-20 right-2 sm:right-4 lg:right-6',
    sizeClass: 'w-12 sm:w-16 lg:w-[76px]',
    rotateClass: 'rotate-[11deg]',
    floatClass: 'nico-decor-float-a',
  },
  // 左中段（サイドメニュー下の余白にくま耳ニット帽）
  {
    src: '/decor/bear-hat.png',
    positionClass: 'hidden lg:block top-[58%] left-3 xl:left-6',
    sizeClass: 'w-14 xl:w-[72px]',
    rotateClass: '-rotate-[12deg]',
    floatClass: 'nico-decor-float-b',
    delayStyle: '-2.1s',
  },
  // 右中段（画面右端にコーラル波形プレート）
  {
    src: '/decor/wave-plate.png',
    positionClass: 'top-[46%] right-1 sm:right-3 lg:right-5',
    sizeClass: 'w-12 sm:w-14 lg:w-[74px]',
    rotateClass: '-rotate-[9deg]',
    floatClass: 'nico-decor-float-b',
    delayStyle: '-4.2s',
  },
  // 左下（余白にドット帽子・チェッカー）
  {
    src: '/decor/pixel-hat.png',
    positionClass: 'bottom-24 lg:bottom-10 left-2 sm:left-4 lg:left-8',
    sizeClass: 'w-11 sm:w-14 lg:w-[68px]',
    rotateClass: 'rotate-[13deg]',
    floatClass: 'nico-decor-float-a',
    delayStyle: '-3.4s',
    extraClass: 'dark:drop-shadow-[0_0_8px_rgba(248,242,228,0.38)]',
  },
  // 右下（トップへ戻るボタンより少し上に雷くん ・ω・）
  {
    src: '/decor/bolt-chill.png',
    positionClass: 'hidden sm:block bottom-24 lg:bottom-20 right-3 lg:right-7',
    sizeClass: 'w-14 lg:w-[72px]',
    rotateClass: '-rotate-[10deg]',
    floatClass: 'nico-decor-float-a',
    delayStyle: '-1.5s',
  },
  // 左上寄り（ワイド画面専用：さりげない波形プレート）
  {
    src: '/decor/wave-plate.png',
    positionClass: 'hidden xl:block top-[28%] left-3',
    sizeClass: 'w-12',
    rotateClass: 'rotate-[14deg]',
    floatClass: 'nico-decor-float-b',
    delayStyle: '-5.6s',
    extraClass: 'opacity-70',
  },
];

/**
 * サイト全体の余白に自作イラスト5種をステッカー風にさりげなく散りばめる背景装飾レイヤー。
 * - pointer-events-none / z-0 のため、操作やテキスト可読性を一切邪魔しない
 * - コンテンポラリ（ミニマル）モード時は CSS で自動非表示
 */
export default function SiteBackgroundDecor() {
  return (
    <div
      aria-hidden="true"
      className="nico-bg-decor pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
    >
      {DECOR_ITEMS.map((item, idx) => (
        <div
          key={`${item.src}_${idx}`}
          className={`absolute ${item.positionClass} opacity-[0.22] sm:opacity-[0.30] lg:opacity-[0.42] dark:opacity-[0.20] lg:dark:opacity-[0.30] ${item.extraClass ?? ''}`}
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
