'use client';

type BrandLogoMarkProps = {
  /** compact: 遠目・小サイズ用（ヘアピン省略版）、detail: 中〜大サイズ用（ヘアピンあり版） */
  variant?: 'compact' | 'detail';
  className?: string;
  alt?: string;
};

/**
 * ニコすこ！ブランドロゴマーク。
 * - 通常系スタイル：差し色カラー版（ライト＝黒線画＋黄・コーラル／ダーク＝白線画＋黄・コーラル）
 * - コンテンポラリ（ミニマル）スタイル：モノクロ線画版へ CSS のみで自動切替
 */
export default function BrandLogoMark({
  variant = 'compact',
  className = 'w-7 h-7',
  alt = '',
}: BrandLogoMarkProps) {
  const colorLightSrc =
    variant === 'detail' ? '/logo/detail-light.png?v=4' : '/logo/mark-light.png?v=4';
  const colorDarkSrc =
    variant === 'detail' ? '/logo/detail-dark.png?v=4' : '/logo/mark-dark.png?v=4';
  const monoLightSrc =
    variant === 'detail' ? '/logo/mono-detail-light.png' : '/logo/mono-mark-light.png';
  const monoDarkSrc =
    variant === 'detail' ? '/logo/mono-detail-dark.png' : '/logo/mono-mark-dark.png';
  const size = variant === 'detail' ? 256 : 128;

  return (
    <span
      className={`nico-brand-logo inline-flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden={alt === '' ? true : undefined}
    >
      {/* カラー差し色版（通常スタイル用） */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={colorLightSrc}
        alt={alt}
        width={size}
        height={size}
        className="nico-logo-color w-full h-full object-contain block dark:hidden"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={colorDarkSrc}
        alt={alt}
        width={size}
        height={size}
        className="nico-logo-color w-full h-full object-contain hidden dark:block"
      />
      {/* モノクロ線画版（コンテンポラリ／ミニマル専用） */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={monoLightSrc}
        alt={alt}
        width={size}
        height={size}
        className="nico-logo-mono-light w-full h-full object-contain hidden"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={monoDarkSrc}
        alt={alt}
        width={size}
        height={size}
        className="nico-logo-mono-dark w-full h-full object-contain hidden"
      />
    </span>
  );
}

type BrandTitleLogoProps = {
  className?: string;
};

/**
 * ニコすこ！横長タイトルロゴ（640×120）。
 * ライトモード・ダークモードそれぞれ専用デザインへ CSS のみで即時切替する。
 */
export function BrandTitleLogo({
  className = 'h-9 sm:h-11 lg:h-12 w-auto',
}: BrandTitleLogoProps) {
  return (
    <span className="inline-flex items-center shrink-0 select-none">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo/title-light.png"
        alt="ニコすこ！"
        width={640}
        height={120}
        className={`${className} object-contain block dark:hidden`}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo/title-dark.png?v=2"
        alt="ニコすこ！"
        width={640}
        height={120}
        className={`${className} object-contain hidden dark:block`}
      />
    </span>
  );
}
