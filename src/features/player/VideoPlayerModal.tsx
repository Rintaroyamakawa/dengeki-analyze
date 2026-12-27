'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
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
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);
  const youtubeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const currentPlayerSecondsRef = useRef<number>(activeItem?.seconds ?? 0);
  const copyTimerRef = useRef<number | null>(null);

  const seekYouTubeTo = useCallback((targetSeconds: number) => {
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
  }, []);

  const handleSeekRelative = useCallback(
    (deltaSeconds: number) => {
      seekYouTubeTo(Math.max(0, currentPlayerSecondsRef.current + deltaSeconds));
    },
    [seekYouTubeTo]
  );

  const handleRewindToTimestampStart = useCallback(() => {
    if (!activeItem) return;
    seekYouTubeTo(activeItem.seconds);
  }, [activeItem, seekYouTubeTo]);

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

  // キーボードショートカット（Esc: 閉じる / ←→: ±5秒 / R: 初めへ / B: スタンプ）
  useEffect(() => {
    if (!activeItem || !videoId) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handleSeekRelative(-5);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleSeekRelative(5);
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        handleRewindToTimestampStart();
      } else if (event.key === 'b' || event.key === 'B') {
        event.preventDefault();
        onToggleBookmark();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeItem,
    videoId,
    onClose,
    handleSeekRelative,
    handleRewindToTimestampStart,
    onToggleBookmark,
  ]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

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

  const handleCopyShareUrl = async () => {
    if (typeof window === 'undefined') return;
    const shareSec = Math.max(0, Math.floor(currentPlayerSecondsRef.current));
    const url = new URL(window.location.origin);
    url.searchParams.set('v', videoId);
    url.searchParams.set('t', String(shareSec));
    const shareText = url.toString();

    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = shareText;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedShareUrl(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedShareUrl(false);
      }, 2200);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-nico-navy/65 backdrop-blur-[1px] flex items-center justify-center z-50 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-nico-base rounded-xl shadow-2xl w-full max-w-xl overflow-hidden animate-fadeIn border border-nico-navy/25"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center bg-nico-navy text-white px-3.5 sm:px-4 py-2.5 sm:py-3 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-nico-sub font-bold text-xs sm:text-sm shrink-0">
              {activeItem.time}
            </span>
            <span className="text-xs sm:text-sm truncate" title={videoTitle}>
              {activeItem.label}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyShareUrl}
              className={`text-[11px] sm:text-xs font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${
                copiedShareUrl
                  ? 'bg-nico-sub text-nico-navy'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
              title="この見どころの共有URLをコピー"
            >
              <span>{copiedShareUrl ? '✅' : '🔗'}</span>
              <span>{copiedShareUrl ? 'コピー済' : '共有'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-white/75 hover:text-white text-lg sm:text-xl font-bold px-2 py-0.5 rounded hover:bg-white/15 transition-colors cursor-pointer"
              aria-label="閉じる"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="aspect-video bg-nico-navy relative">
          {!isVideoLoaded && (
            <div className="absolute inset-0 bg-nico-navy flex flex-col items-center justify-center text-white z-10 gap-3">
              <div className="w-8 h-8 border-4 border-nico-sub border-t-transparent rounded-full animate-spin" />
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

        <div className="bg-nico-navy text-white px-3 sm:px-4 py-2.5 border-t border-white/15 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleRewindToTimestampStart}
              className="bg-white/15 hover:bg-white/25 active:scale-95 text-white font-bold px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 shrink-0"
              title={`開始位置（${activeItem.time}）へ巻き戻し (R)`}
            >
              <span>⏮</span>
              <span>初めへ ({activeItem.time})</span>
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => handleSeekRelative(-5)}
                className="bg-nico-coral hover:bg-nico-coral/90 active:scale-95 text-nico-navy font-extrabold px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                title="5秒戻る (←)"
              >
                ⏪ -5秒
              </button>

              <span className="font-mono text-[11px] sm:text-xs text-nico-main px-1.5 min-w-[54px] text-center">
                {formatSecondsToTimestamp(displayPlayerSeconds)}
              </span>

              <button
                type="button"
                onClick={() => handleSeekRelative(5)}
                className="bg-nico-coral hover:bg-nico-coral/90 active:scale-95 text-nico-navy font-extrabold px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                title="5秒進む (→)"
              >
                +5秒 ⏩
              </button>

              <BookmarkButton
                key={`bottom_${videoId}_${activeItem.seconds}`}
                bookmarked={isBookmarked}
                onToggle={onToggleBookmark}
              />
            </div>
          </div>

          <div className="hidden sm:flex items-center justify-end gap-3 text-[10px] text-white/70 font-mono">
            <span>⌨️ ← / → : ±5秒</span>
            <span>R : 初めへ</span>
            <span>B : スタンプ</span>
            <span>Esc : 閉じる</span>
          </div>
        </div>
      </div>
    </div>
  );
}
