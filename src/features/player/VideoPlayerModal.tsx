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
      if (
        event.origin !== 'https://www.youtube.com' &&
        event.origin !== 'https://www.youtube-nocookie.com'
      ) {
        return;
      }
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
      className="nico-player-overlay fixed inset-0 bg-nico-navy/80 backdrop-blur-[2px] flex items-center justify-center z-50 p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${activeItem.time} ${activeItem.label}`}
    >
      <div
        className="nico-player-shell bg-nico-navy rounded-2xl shadow-2xl w-[min(95vw,calc((100dvh-160px)*16/9))] sm:w-[min(76vw,calc((100dvh-190px)*16/9))] lg:w-[min(66vw,920px,calc((100dvh-210px)*16/9))] overflow-hidden animate-fadeIn border border-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center bg-nico-navy text-white px-3.5 sm:px-5 py-2.5 sm:py-3 gap-2 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono tabular-nums text-nico-main/90 font-bold text-xs sm:text-sm shrink-0">
              {activeItem.time}
            </span>
            <span
              className="text-xs sm:text-sm font-bold text-white/95 truncate"
              title={videoTitle}
            >
              {activeItem.label}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyShareUrl}
              className={`text-[11px] sm:text-xs font-bold px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer flex items-center gap-1.5 ${
                copiedShareUrl
                  ? 'bg-white/25 text-white border-white/30'
                  : 'bg-white/10 hover:bg-white/20 text-white/90 border-white/15'
              }`}
              title="この見どころの共有URLをコピー"
            >
              {copiedShareUrl ? (
                <svg
                  className="w-3.5 h-3.5 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg
                  className="w-3.5 h-3.5 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>
              )}
              <span>{copiedShareUrl ? 'コピー済' : '共有'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-white/65 hover:text-white w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
              aria-label="閉じる"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        <div className="aspect-video bg-nico-navy relative">
          {!isVideoLoaded && (
            <div className="absolute inset-0 bg-nico-navy flex flex-col items-center justify-center text-white/85 z-10 gap-3">
              <div className="w-8 h-8 border-4 border-white/30 border-t-white rounded-full animate-spin" />
              <p className="text-xs sm:text-sm font-bold tracking-wide">
                もうすぐ再生されるよ！待っててね！
              </p>
            </div>
          )}
          <iframe
            ref={youtubeIframeRef}
            src={`https://www.youtube.com/embed/${videoId}?start=${activeItem.seconds}&autoplay=1&enablejsapi=1${
              typeof window !== 'undefined'
                ? `&origin=${encodeURIComponent(window.location.origin)}`
                : ''
            }`}
            title={activeItem.label}
            className="w-full h-full"
            onLoad={handleYouTubeIframeLoad}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>

        <div className="bg-nico-navy text-white px-2.5 sm:px-5 py-2.5 border-t border-white/10 space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleRewindToTimestampStart}
              className="bg-white/10 hover:bg-white/20 active:scale-95 text-white/90 border border-white/15 font-bold px-2 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 sm:gap-1.5 shrink-0 whitespace-nowrap"
              title={`開始位置（${activeItem.time}）へ巻き戻し (R)`}
            >
              <svg
                className="w-3.5 h-3.5 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="6" y1="5" x2="6" y2="19" />
                <polygon points="18 6 9 12 18 18 18 6" fill="currentColor" />
              </svg>
              <span className="font-mono tabular-nums text-[11px] sm:text-xs">
                初めへ<span className="hidden xs:inline sm:inline"> ({activeItem.time})</span>
              </span>
            </button>

            <div className="flex items-center gap-1 sm:gap-2 ml-auto">
              <button
                type="button"
                onClick={() => handleSeekRelative(-5)}
                className="bg-white/12 hover:bg-white/22 active:scale-95 text-white border border-white/15 font-bold px-2 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-0.5 sm:gap-1 whitespace-nowrap shrink-0"
                title="5秒戻る (←)"
              >
                <svg
                  className="w-3.5 h-3.5 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="11 17 6 12 11 7" />
                  <polyline points="18 17 13 12 18 7" />
                </svg>
                <span className="font-mono tabular-nums text-[11px] sm:text-xs">-5秒</span>
              </button>

              <span className="font-mono tabular-nums text-[11px] sm:text-xs text-white/75 px-1 sm:px-1.5 min-w-[46px] sm:min-w-[56px] text-center shrink-0">
                {formatSecondsToTimestamp(displayPlayerSeconds)}
              </span>

              <button
                type="button"
                onClick={() => handleSeekRelative(5)}
                className="bg-white/12 hover:bg-white/22 active:scale-95 text-white border border-white/15 font-bold px-2 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-0.5 sm:gap-1 whitespace-nowrap shrink-0"
                title="5秒進む (→)"
              >
                <span className="font-mono tabular-nums text-[11px] sm:text-xs">+5秒</span>
                <svg
                  className="w-3.5 h-3.5 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="13 17 18 12 13 7" />
                  <polyline points="6 17 11 12 6 7" />
                </svg>
              </button>

              <BookmarkButton
                key={`bottom_${videoId}_${activeItem.seconds}`}
                bookmarked={isBookmarked}
                onToggle={onToggleBookmark}
                darkSurface
              />
            </div>
          </div>

          <div className="hidden sm:flex items-center justify-end gap-3 text-[10px] text-white/45 font-mono">
            <span>← / → : ±5秒</span>
            <span>R : 初めへ</span>
            <span>B : スタンプ</span>
            <span>Esc : 閉じる</span>
          </div>
        </div>
      </div>
    </div>
  );
}
