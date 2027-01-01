'use client';

import { useRef } from 'react';
import { useModalA11y } from '@/lib/useModalA11y';

type ThanksEasterEggModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

export default function ThanksEasterEggModal({
  isOpen,
  onClose,
}: ThanksEasterEggModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  useModalA11y(isOpen, modalRef, onClose);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-nico-navy/65 backdrop-blur-xs p-4 overflow-hidden animate-thanks-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Thanks for using!!"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="w-full max-w-4xl rounded-2xl bg-nico-base border-2 border-nico-sub shadow-2xl overflow-hidden text-nico-navy focus:outline-none animate-thanks-drop"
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
        <div className="relative px-4 py-3.5 sm:px-24 sm:py-4 flex flex-col items-center justify-center gap-2.5 bg-nico-base border-t border-nico-navy/15 text-center">
          <div className="min-w-0">
            <p className="font-heading font-normal text-sm sm:text-base text-nico-navy flex items-center justify-center gap-1.5">
              <span className="nico-emoji" aria-hidden="true">⚡</span>
              <span>見つけてくれてありがとう！</span>
            </p>
            <p className="font-heading font-normal text-xs sm:text-[13px] text-nico-navy/70 mt-1">
              ニコすこ！をご利用いただきありがとうございます！
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="nico-btn-sub sm:absolute sm:right-5 sm:top-1/2 sm:-translate-y-1/2 bg-nico-sub hover:bg-nico-sub/90 text-nico-navy font-heading font-normal text-xs sm:text-sm px-4 py-1.5 rounded-lg shrink-0 cursor-pointer"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
