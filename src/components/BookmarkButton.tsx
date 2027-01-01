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
  const [videoFailed, setVideoFailed] = useState(false);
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
    if (isBookmarked && !videoFailed && videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {
        // 自動再生制限時は静止フレーム表示のまま継続
      });
    }
  }, [isBookmarked, videoKey, videoFailed]);

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`nico-icon-btn relative flex items-center justify-center w-11 h-11 rounded-full transition-transform active:scale-90 focus-visible:outline-2 focus-visible:outline-nico-sub focus:outline-none cursor-pointer ${
        darkSurface ? 'hover:bg-white/15' : 'hover:bg-nico-main/70'
      }`}
      aria-label="ニコすこ！スタンプ"
      aria-pressed={isBookmarked}
      title={isBookmarked ? 'ニコすこ！スタンプを解除' : 'ニコすこ！スタンプに追加'}
    >
      {!isBookmarked ? (
        <img
          src="/lottie/nicosuko_bookmark_off_picture.png"
          alt=""
          aria-hidden="true"
          className="w-7 h-7 object-contain select-none pointer-events-none transition-transform hover:scale-110"
        />
      ) : videoFailed ? (
        <img
          src="/lottie/nicosuko_bookmark_on_picture.png"
          alt=""
          aria-hidden="true"
          className="w-8 h-8 object-contain select-none pointer-events-none"
        />
      ) : (
        <div className="w-9 h-9 flex items-center justify-center pointer-events-none select-none">
          <video
            ref={videoRef}
            key={videoKey}
            src="/lottie/niko_bookmark.webm"
            poster="/lottie/nicosuko_bookmark_on_picture.png"
            autoPlay
            muted
            playsInline
            onError={() => setVideoFailed(true)}
            className="w-full h-full object-contain"
          />
        </div>
      )}
    </button>
  );
}
