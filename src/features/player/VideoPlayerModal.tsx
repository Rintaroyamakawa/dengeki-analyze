'use client';

import { useState, useEffect, useRef } from 'react';
import BookmarkButton from '@/components/BookmarkButton';
import { formatSecondsToTimestamp } from '@/lib/format';
import type { TimestampItem } from '@/types/archive';

type VideoPlayerModalProps = {
  activeItem: TimestampItem | null;
  videoId: string;
  videoTitle: string;
  isBookmarked: boolean;
  onClose: () => void;
  onToggleBookmark: () => void;
};

export default function VideoPlayerModal({
  activeItem,
  videoId,
  videoTitle,
  isBookmarked,
  onClose,
  onToggleBookmark,
}: VideoPlayerModalProps) {
  const [isVideoLoaded, setIsVideoLoaded] = useState(false);
  const [displayPlayerSeconds, setDisplayPlayerSeconds] = useState(
    () => activeItem?.seconds ?? 0
  );
  const youtubeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const currentPlayerSecondsRef = useRef<number>(activeItem?.seconds ?? 0);

  useEffect(() => {
    if (!activeItem) return;

    const handleYouTubeMessage = (event: MessageEvent) => {
      if (!event.origin.includes('youtube.com')) return;
      try {
        const parsed =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (
          parsed?.event === 'infoDelivery' &&
          typeof parsed?.info?.currentTime === 'number'
        ) {
          currentPlayerSecondsRef.current = parsed.info.currentTime;
          setDisplayPlayerSeconds(Math.floor(parsed.info.currentTime));
        }
      } catch {
        // JSON以外のメッセージは無視
      }
    };

    window.addEventListener('message', handleYouTubeMessage);
    return () => window.removeEventListener('message', handleYouTubeMessage);
  }, [activeItem]);

  if (!activeItem || !videoId) return null;

  const handleYouTubeIframeLoad = () => {
    setIsVideoLoaded(true);
    const win = youtubeIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
      '*'
    );
  };

  const seekYouTubeTo = (targetSeconds: number) => {
    const safeSec = Math.max(0, Math.floor(targetSeconds));
    currentPlayerSecondsRef.current = safeSec;
    setDisplayPlayerSeconds(safeSec);

    const win = youtubeIframeRef.current?.contentWindow;
    if (!win) return;

    win.postMessage(
      JSON.stringify({
        event: 'command',
        func: 'seekTo',
        args: [safeSec, true],
      }),
      '*'
    );
    win.postMessage(
      JSON.stringify({
        event: 'command',
        func: 'playVideo',
        args: [],
      }),
      '*'
    );
  };

  const handleSeekRelative = (deltaSeconds: number) => {
    seekYouTubeTo(Math.max(0, currentPlayerSecondsRef.current + deltaSeconds));
  };

  const handleRewindToTimestampStart = () => {
    seekYouTubeTo(activeItem.seconds);
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-lg shadow-2xl w-full max-w-xl overflow-hidden animate-fadeIn"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center bg-gray-900 text-white px-3.5 sm:px-4 py-2.5 sm:py-3 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-blue-400 font-bold text-xs sm:text-sm shrink-0">
              {activeItem.time}
            </span>
            <span className="text-xs sm:text-sm truncate" title={videoTitle}>
              {activeItem.label}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <BookmarkButton
              key={`top_${videoId}_${activeItem.seconds}_${isBookmarked}`}
              initialBookmarked={isBookmarked}
              onToggle={onToggleBookmark}
            />
            <button
              type="button"
              onClick={onClose}
              className="text-gray-400 hover:text-white text-lg sm:text-xl font-bold px-2 py-0.5 rounded hover:bg-gray-800 transition-colors cursor-pointer"
              aria-label="閉じる"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="aspect-video bg-black relative">
          {!isVideoLoaded && (
            <div className="absolute inset-0 bg-gray-900 flex flex-col items-center justify-center text-white z-10 gap-3">
              <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs sm:text-sm font-bold tracking-wide">
                もうすぐ再生されるよ！待っててね！
              </p>
            </div>
          )}
          <iframe
            ref={youtubeIframeRef}
            src={`https://www.youtube.com/embed/${videoId}?start=${activeItem.seconds}&autoplay=1&enablejsapi=1`}
            title={activeItem.label}
            className="w-full h-full"
            onLoad={handleYouTubeIframeLoad}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>

        <div className="bg-gray-900 text-white px-3 sm:px-4 py-2.5 border-t border-gray-800 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={handleRewindToTimestampStart}
            className="bg-gray-800 hover:bg-gray-700 active:scale-95 text-gray-100 font-bold px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 shrink-0"
            title={`開始位置（${activeItem.time}）へ巻き戻し`}
          >
            <span>⏮</span>
            <span>初めへ ({activeItem.time})</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => handleSeekRelative(-5)}
              className="bg-blue-600 hover:bg-blue-500 active:scale-95 text-white font-bold px-3 py-1.5 rounded-lg transition-all cursor-pointer"
            >
              ⏪ -5秒
            </button>

            <span className="font-mono text-[11px] sm:text-xs text-gray-300 px-1.5 min-w-[54px] text-center">
              {formatSecondsToTimestamp(displayPlayerSeconds)}
            </span>

            <button
              type="button"
              onClick={() => handleSeekRelative(5)}
              className="bg-blue-600 hover:bg-blue-500 active:scale-95 text-white font-bold px-3 py-1.5 rounded-lg transition-all cursor-pointer"
            >
              +5秒 ⏩
            </button>

            <BookmarkButton
              key={`bottom_${videoId}_${activeItem.seconds}_${isBookmarked}`}
              initialBookmarked={isBookmarked}
              onToggle={onToggleBookmark}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
