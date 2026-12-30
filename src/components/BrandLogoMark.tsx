'use client';

type BrandLogoMarkProps = {
  /** compact: 遠目・小サイズ用（ヘアピン省略版）、detail: 中〜大サイズ用（ヘアピンあり版） */
  variant?: 'compact' | 'detail';
  className?: string;
  alt?: string;
};

/**
 * ニコすこ！ブランドロゴマーク。
 * ライトモードでは黒線画、ダークモードでは白線画へ CSS のみで即時切替する。
 */
export default function BrandLogoMark({
  variant = 'compact',
  className = 'w-7 h-7',
  alt = '',
}: BrandLogoMarkProps) {
  const lightSrc =
    variant === 'detail' ? '/logo/detail-light.png' : '/logo/mark-light.png';
  const darkSrc =
    variant === 'detail' ? '/logo/detail-dark.png' : '/logo/mark-dark.png';
  const size = variant === 'detail' ? 256 : 128;

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden={alt === '' ? true : undefined}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={lightSrc}
        alt={alt}
        width={size}
        height={size}
        className="w-full h-full object-contain block dark:hidden"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={darkSrc}
        alt={alt}
        width={size}
        height={size}
        className="w-full h-full object-contain hidden dark:block"
      />
    </span>
  );
}
