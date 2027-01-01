'use client';

import { useEffect } from 'react';

type ThanksEasterEggModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

export default function ThanksEasterEggModal({
  isOpen,
  onClose,
}: ThanksEasterEggModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-nico-navy/65 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Thanks for using!!"
    >
      <div
        className="w-full max-w-4xl rounded-2xl bg-nico-base border-2 border-nico-sub shadow-2xl overflow-hidden text-nico-navy"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo/thanks-secret.jpg?v=2"
            alt="THANKS for using!!"
            width={1200}
            height={600}
            className="w-full max-h-[75vh] object-contain block mx-auto select-none"
          />
        </div>
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 flex items-center justify-between gap-3 bg-nico-base border-t border-nico-navy/12">
          <div className="min-w-0">
            <p className="font-heading font-normal text-xs sm:text-sm text-nico-navy flex items-center gap-1.5">
              <span className="nico-emoji" aria-hidden="true">⚡</span>
              <span>見つけてくれてありがとう！</span>
            </p>
            <p className="text-[10px] sm:text-[11px] text-nico-navy/65 mt-0.5">
              ニコすこ！をご利用いただきありがとうございます！
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy text-xs font-extrabold px-3.5 py-1.5 rounded-lg shrink-0 cursor-pointer"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
