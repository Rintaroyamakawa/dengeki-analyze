'use client';

type MascotLoaderProps = {
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
};

export default function MascotLoader({
  label,
  size = 'md',
  className = '',
}: MascotLoaderProps) {
  const imgSize = size === 'sm' ? 'w-11 h-11' : 'w-16 h-16 sm:w-20 sm:h-20';
  const shadowSize = size === 'sm' ? 'w-7 h-1.5' : 'w-10 h-2';
  const spinnerSize = size === 'sm' ? 'w-6 h-6 border-[3px]' : 'w-8 h-8 border-4';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-2 text-nico-navy/70 ${className}`}
    >
      <div className="nico-mascot-loader-art flex flex-col items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo/mascot-loading.png"
          alt=""
          aria-hidden="true"
          className={`nico-mascot-hop ${imgSize} object-contain select-none pointer-events-none`}
        />
        <span
          aria-hidden="true"
          className={`nico-mascot-shadow ${shadowSize} rounded-full bg-nico-navy/20 dark:bg-nico-sub/25`}
        />
      </div>
      <div
        aria-hidden="true"
        className={`nico-mascot-loader-minimal hidden ${spinnerSize} border-nico-sub border-t-transparent rounded-full animate-spin`}
      />
      {label && (
        <p className={size === 'sm' ? 'text-xs font-bold' : 'text-sm font-bold'}>
          {label}
        </p>
      )}
    </div>
  );
}
