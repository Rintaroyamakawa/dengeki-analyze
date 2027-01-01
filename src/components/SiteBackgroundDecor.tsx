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
  // 【大・主役1】右上：雷くん >w<（大きく存在感たっぷりに）
  {
    src: '/decor/bolt-happy.png',
    positionClass: 'top-16 sm:top-20 -right-3 sm:right-2 lg:right-4',
    sizeClass: 'w-20 sm:w-28 lg:w-36 xl:w-40',
    rotateClass: 'rotate-[12deg]',
    floatClass: 'nico-decor-float-a',
  },
  // 【大・主役2】左下：くま耳ニット帽（左下をしっかり締める大サイズ）
  {
    src: '/decor/bear-hat.png',
    positionClass: 'bottom-20 lg:bottom-6 -left-3 sm:left-2 lg:left-4',
    sizeClass: 'w-18 sm:w-24 lg:w-32 xl:w-36',
    rotateClass: '-rotate-[11deg]',
    floatClass: 'nico-decor-float-b',
    delayStyle: '-2.4s',
  },
  // 【中1】右下：雷くん ・ω・（大と小のつなぎ役）
  {
    src: '/decor/bolt-chill.png',
    positionClass: 'hidden sm:block bottom-24 lg:bottom-16 right-3 lg:right-7',
    sizeClass: 'w-16 lg:w-24 xl:w-28',
    rotateClass: '-rotate-[9deg]',
    floatClass: 'nico-decor-float-a',
    delayStyle: '-1.5s',
  },
  // 【中2】右中段：コーラル波形プレート
  {
    src: '/decor/wave-plate.png',
    positionClass: 'top-[47%] right-1 sm:right-3 lg:right-5',
    sizeClass: 'w-12 sm:w-16 lg:w-24',
    rotateClass: '-rotate-[10deg]',
    floatClass: 'nico-decor-float-b',
    delayStyle: '-4.2s',
  },
  // 【小1】左中段：ドット帽子（小粒なアクセントで対比を作る）
  {
    src: '/decor/pixel-hat.png',
    positionClass: 'hidden lg:block top-[56%] left-4 xl:left-8',
    sizeClass: 'w-12 xl:w-14',
    rotateClass: 'rotate-[15deg]',
    floatClass: 'nico-decor-float-a',
    delayStyle: '-3.4s',
    extraClass: 'dark:drop-shadow-[0_0_8px_rgba(248,242,228,0.38)]',
  },
  // 【小2】左上寄り：小さめ波形プレート（リズム用プチサイズ）
  {
    src: '/decor/wave-plate.png',
    positionClass: 'hidden xl:block top-[27%] left-4',
    sizeClass: 'w-11',
    rotateClass: 'rotate-[14deg]',
    floatClass: 'nico-decor-float-b',
    delayStyle: '-5.6s',
    extraClass: 'opacity-75',
  },
  // 【小3】右上寄り：小さめドット帽子（大雷くんの近くに小粒を添えて対比を強調）
  {
    src: '/decor/pixel-hat.png',
    positionClass: 'hidden lg:block top-[33%] right-8 xl:right-14',
    sizeClass: 'w-10 xl:w-12',
    rotateClass: '-rotate-[16deg]',
    floatClass: 'nico-decor-float-a',
    delayStyle: '-6.2s',
    extraClass: 'dark:drop-shadow-[0_0_8px_rgba(248,242,228,0.38)]',
  },
];

/**
 * サイト全体の余白に自作イラスト5種を大・中・小のメリハリ付きステッカー風で散りばめる背景装飾レイヤー。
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
