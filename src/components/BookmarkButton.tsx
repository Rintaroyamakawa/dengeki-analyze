'use client';

import { useState, useRef, useEffect } from 'react';

type BookmarkButtonProps = {
  /** 外部（親コンポーネント／クラウド同期）から制御される現在の状態 */
  bookmarked?: boolean;
  /** 後方互換用（bookmarked 未指定時はこちらを現在値として追従） */
  initialBookmarked?: boolean;
  onToggle?: (nextBookmarked: boolean) => void;
  /** 濃い紺などのダーク背景上で使う場合のホバー色切替 */
  darkSurface?: boolean;
};

export default function BookmarkButton({
  bookmarked,
  initialBookmarked = false,
  onToggle,
  darkSurface = false,
}: BookmarkButtonProps) {
  const isBookmarked = bookmarked !== undefined ? bookmarked : initialBookmarked;
  const [videoKey, setVideoKey] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextState = !isBookmarked;

    if (nextState) {
      setVideoKey((prev) => prev + 1);
    }

    onToggle?.(nextState);
  };

  useEffect(() => {
    if (isBookmarked && videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {
        // 自動再生制限時は静止フレーム表示のまま継続
      });
    }
  }, [isBookmarked, videoKey]);

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`relative flex items-center justify-center w-11 h-11 rounded-full transition-transform active:scale-90 focus:outline-none cursor-pointer ${
        darkSurface ? 'hover:bg-white/15' : 'hover:bg-nico-main/70'
      }`}
      aria-label="切り抜きポイント"
      aria-pressed={isBookmarked}
      title={isBookmarked ? '切り抜きポイント解除' : '切り抜きポイントに追加'}
    >
      {!isBookmarked ? (
        <img
          src="/lottie/ニコすこ！＿ブクマ＿オフ.png"
          alt="切り抜きポイントオフ"
          className="w-7 h-7 object-contain select-none pointer-events-none transition-transform hover:scale-110"
        />
      ) : (
        <div className="w-9 h-9 flex items-center justify-center pointer-events-none select-none">
          <video
            ref={videoRef}
            key={videoKey}
            src="/lottie/niko_bookmark.webm"
            autoPlay
            muted
            playsInline
            className="w-full h-full object-contain"
          />
        </div>
      )}
    </button>
  );
}
