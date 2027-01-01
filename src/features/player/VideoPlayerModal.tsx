'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import BookmarkButton from '@/components/BookmarkButton';
import ShareDialog from '@/features/player/ShareDialog';
import { formatSecondsToTimestamp } from '@/lib/format';
import { useModalA11y } from '@/lib/useModalA11y';
import type { TimestampItem } from '@/types/archive';

type VideoPlayerModalProps = {
  activeItem: TimestampItem | null;
  videoId: string;
  videoTitle: string;
  isBookmarked: boolean;
  timestamps?: TimestampItem[];
  autoPlayFromNotification?: boolean;
  onSelectItem?: (item: TimestampItem) => void;
  onClose: () => void;
  onToggleBookmark: () => void;
};

function shouldStartMutedForNotificationAutoplay(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const navWithPolicy = navigator as Navigator & {
      getAutoplayPolicy?: (type: 'mediaelement' | 'audiocontext') => string;
    };
    if (typeof navWithPolicy.getAutoplayPolicy === 'function') {
      const policy = navWithPolicy.getAutoplayPolicy('mediaelement');
      if (policy === 'allowed') return false;
      return true;
    }
    const isCoarsePointer =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    return isCoarsePointer || isMobileUa;
  } catch {
    return true;
  }
}

export default function VideoPlayerModal({
  activeItem,
  videoId,
  videoTitle,
  isBookmarked,
  timestamps = [],
  autoPlayFromNotification = false,
  onSelectItem,
  onClose,
  onToggleBookmark,
}: VideoPlayerModalProps) {
  const [isVideoLoaded, setIsVideoLoaded] = useState(false);
  const [startMutedForAutoplay] = useState<boolean>(
    () => autoPlayFromNotification && shouldStartMutedForNotificationAutoplay()
  );
  const [isAutoPlayMuted, setIsAutoPlayMuted] = useState<boolean>(
    () => autoPlayFromNotification && shouldStartMutedForNotificationAutoplay()
  );
  const playerHasStartedRef = useRef<boolean>(false);
  const autoplayFallbackTimerRef = useRef<number | null>(null);
  const [displayPlayerSeconds, setDisplayPlayerSeconds] = useState(
    () => activeItem?.seconds ?? 0
  );
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isChaptersOpen, setIsChaptersOpen] = useState(false);
  const [shareSnapshotSeconds, setShareSnapshotSeconds] = useState(
    () => activeItem?.seconds ?? 0
  );
  const youtubeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const modalContainerRef = useRef<HTMLDivElement | null>(null);
  const currentPlayerSecondsRef = useRef<number>(activeItem?.seconds ?? 0);
  const [initialStartSeconds] = useState<number>(() => activeItem?.seconds ?? 0);

  useModalA11y(Boolean(activeItem), modalContainerRef, onClose, {
    handleEscape: false,
  });

  const sortedChapters = useMemo(() => {
    if (!Array.isArray(timestamps) || timestamps.length === 0) return [];
    return [...timestamps].sort((a, b) => a.seconds - b.seconds);
  }, [timestamps]);

  const currentChapterIndex = useMemo(() => {
    if (!activeItem || sortedChapters.length === 0) return -1;
    const exact = sortedChapters.findIndex(
      (c) => c.seconds === activeItem.seconds && c.label === activeItem.label
    );
    if (exact >= 0) return exact;
    const bySec = sortedChapters.findIndex(
      (c) => Math.abs(c.seconds - activeItem.seconds) <= 2
    );
    if (bySec >= 0) return bySec;
    // 現在秒数より前の直近チャプター
    let nearest = -1;
    for (let i = 0; i < sortedChapters.length; i += 1) {
      if (sortedChapters[i].seconds <= activeItem.seconds) {
        nearest = i;
      } else {
        break;
      }
    }
    return nearest;
  }, [activeItem, sortedChapters]);

  const prevChapter =
    currentChapterIndex > 0 ? sortedChapters[currentChapterIndex - 1] : null;
  const nextChapter =
    sortedChapters.length > 0 && currentChapterIndex < sortedChapters.length - 1
      ? sortedChapters[currentChapterIndex + 1]
      : null;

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

  const handleJumpToChapter = useCallback(
    (item: TimestampItem) => {
      seekYouTubeTo(item.seconds);
      onSelectItem?.(item);
    },
    [onSelectItem, seekYouTubeTo]
  );

  const handleUnmuteFromAutoplay = useCallback(() => {
    setIsAutoPlayMuted(false);
    const win = youtubeIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'command', func: 'unMute', args: [] }),
      '*'
    );
    win.postMessage(
      JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }),
      '*'
    );
    win.postMessage(
      JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
      '*'
    );
  }, []);

  useEffect(() => {
    return () => {
      if (autoplayFallbackTimerRef.current !== null) {
        window.clearTimeout(autoplayFallbackTimerRef.current);
      }
    };
  }, []);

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
        if (parsed?.event === 'infoDelivery' && parsed?.info) {
          if (typeof parsed.info.currentTime === 'number') {
            currentPlayerSecondsRef.current = parsed.info.currentTime;
            setDisplayPlayerSeconds(Math.floor(parsed.info.currentTime));
          }
          if (
            parsed.info.playerState === 1 ||
            parsed.info.playerState === 3
          ) {
            playerHasStartedRef.current = true;
            if (autoplayFallbackTimerRef.current !== null) {
              window.clearTimeout(autoplayFallbackTimerRef.current);
              autoplayFallbackTimerRef.current = null;
            }
          }
          if (parsed.info.muted === false) {
            setIsAutoPlayMuted(false);
          }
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
    if (!activeItem || !videoId || isShareOpen) return;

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
      } else if (event.key === 'ArrowLeft' && event.shiftKey && prevChapter) {
        event.preventDefault();
        handleJumpToChapter(prevChapter);
      } else if (event.key === 'ArrowRight' && event.shiftKey && nextChapter) {
        event.preventDefault();
        handleJumpToChapter(nextChapter);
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
    isShareOpen,
    onClose,
    handleSeekRelative,
    handleRewindToTimestampStart,
    handleJumpToChapter,
    prevChapter,
    nextChapter,
    onToggleBookmark,
  ]);

  if (!activeItem || !videoId) return null;

  const handleYouTubeIframeLoad = () => {
    setIsVideoLoaded(true);
    const win = youtubeIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
      '*'
    );
    if (autoPlayFromNotification) {
      if (startMutedForAutoplay) {
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'mute', args: [] }),
          '*'
        );
      }
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
        '*'
      );
      // 音声あり自動再生がブラウザポリシーで止まった場合は、即ミュート再生へ自動フォールバック
      if (!startMutedForAutoplay) {
        if (autoplayFallbackTimerRef.current !== null) {
          window.clearTimeout(autoplayFallbackTimerRef.current);
        }
        autoplayFallbackTimerRef.current = window.setTimeout(() => {
          if (playerHasStartedRef.current) return;
          const iframeWin = youtubeIframeRef.current?.contentWindow;
          if (!iframeWin) return;
          setIsAutoPlayMuted(true);
          iframeWin.postMessage(
            JSON.stringify({ event: 'command', func: 'mute', args: [] }),
            '*'
          );
          iframeWin.postMessage(
            JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
            '*'
          );
        }, 950);
      }
    }
  };

  const handleOpenShareDialog = () => {
    setShareSnapshotSeconds(Math.max(0, Math.floor(currentPlayerSecondsRef.current)));
    setIsShareOpen(true);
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
        ref={modalContainerRef}
        tabIndex={-1}
        className={`nico-player-shell nico-dark-scroll bg-nico-navy rounded-2xl shadow-2xl max-h-[95dvh] overflow-y-auto animate-fadeIn border border-white/15 transition-[width] duration-200 focus:outline-none ${
          isChaptersOpen
            ? 'w-[min(95vw,max(320px,calc((100dvh-310px)*16/9)))] sm:w-[min(92vw,max(480px,min(76vw,calc((100dvh-360px)*16/9))))] lg:w-[min(92vw,920px,max(520px,min(66vw,calc((100dvh-390px)*16/9))))]'
            : 'w-[min(95vw,max(320px,calc((100dvh-160px)*16/9)))] sm:w-[min(92vw,max(480px,min(76vw,calc((100dvh-190px)*16/9))))] lg:w-[min(92vw,920px,max(520px,min(66vw,calc((100dvh-210px)*16/9))))]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-20 flex justify-between items-center bg-nico-navy text-white px-3.5 sm:px-5 py-2 sm:py-3 [@media(max-height:480px)]:py-1.5 gap-2 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono tabular-nums text-[#F8F2E4]/95 font-bold text-xs sm:text-sm shrink-0">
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
              onClick={handleOpenShareDialog}
              className="text-[11px] sm:text-xs font-bold px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white/90 border-white/15"
              title="この見どころを共有（X / LINE / URLコピー）"
            >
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
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
              </svg>
              <span>共有</span>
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
            src={`https://www.youtube.com/embed/${videoId}?start=${initialStartSeconds}&autoplay=1&playsinline=1&enablejsapi=1${
              startMutedForAutoplay ? '&mute=1' : ''
            }${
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
          {isAutoPlayMuted && isVideoLoaded && (
            <button
              type="button"
              onClick={handleUnmuteFromAutoplay}
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-nico-sub hover:bg-nico-sub/95 active:scale-95 text-nico-navy font-extrabold text-xs sm:text-sm shadow-lg border border-nico-navy/25 cursor-pointer whitespace-nowrap transition-transform"
            >
              <span className="nico-emoji" aria-hidden="true">🔊</span>
              <span>ミュート再生中・タップで音声ON</span>
            </button>
          )}
        </div>

        <div className="bg-nico-navy text-white px-2.5 sm:px-5 py-2.5 [@media(max-height:480px)]:py-1.5 border-t border-white/10 space-y-1.5 [@media(max-height:480px)]:space-y-1 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleRewindToTimestampStart}
              className="bg-white/10 hover:bg-white/20 active:scale-95 text-white/90 border border-white/15 font-bold px-2 sm:px-3 py-1.5 [@media(max-height:480px)]:py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 sm:gap-1.5 shrink-0 whitespace-nowrap"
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
                初めへ<span className="hidden min-[420px]:inline"> ({activeItem.time})</span>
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

          {sortedChapters.length > 1 && onSelectItem && (
            <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-white/10">
              <button
                type="button"
                disabled={!prevChapter}
                onClick={() => prevChapter && handleJumpToChapter(prevChapter)}
                title={
                  prevChapter
                    ? `前の見どころ: ${prevChapter.time} ${prevChapter.label} (Shift+←)`
                    : 'これより前の見どころはありません'
                }
                className="bg-white/10 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed text-white/90 border border-white/15 font-bold px-2 sm:px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 min-w-0 max-w-[36%]"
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
                  <polygon points="19 20 9 12 19 4 19 20" fill="currentColor" />
                  <line x1="5" y1="19" x2="5" y2="5" />
                </svg>
                <span className="truncate text-[11px]">
                  {prevChapter ? `前: ${prevChapter.label}` : '前の見どころ'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsChaptersOpen((v) => !v)}
                aria-expanded={isChaptersOpen}
                className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] transition-colors cursor-pointer shrink-0 whitespace-nowrap flex items-center gap-1 ${
                  isChaptersOpen
                    ? 'bg-nico-sub text-nico-navy border-nico-sub'
                    : 'bg-white/10 hover:bg-white/20 text-white/90 border-white/15'
                }`}
              >
                <span>チャプター ({sortedChapters.length})</span>
                <span aria-hidden="true">{isChaptersOpen ? '▲' : '▼'}</span>
              </button>

              <button
                type="button"
                disabled={!nextChapter}
                onClick={() => nextChapter && handleJumpToChapter(nextChapter)}
                title={
                  nextChapter
                    ? `次の見どころ: ${nextChapter.time} ${nextChapter.label} (Shift+→)`
                    : 'これより次の見どころはありません'
                }
                className="bg-white/10 hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed text-white/90 border border-white/15 font-bold px-2 sm:px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 min-w-0 max-w-[36%]"
              >
                <span className="truncate text-[11px]">
                  {nextChapter ? `次: ${nextChapter.label}` : '次の見どころ'}
                </span>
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
                  <polygon points="5 4 15 12 5 20 5 4" fill="currentColor" />
                  <line x1="19" y1="5" x2="19" y2="19" />
                </svg>
              </button>
            </div>
          )}

          {isChaptersOpen && sortedChapters.length > 0 && onSelectItem && (
            <div className="nico-dark-scroll mt-1.5 max-h-36 sm:max-h-40 overflow-y-auto rounded-xl border border-white/15 bg-white/5 divide-y divide-white/10">
              {sortedChapters.map((ch, idx) => {
                const isActive = idx === currentChapterIndex;
                return (
                  <button
                    key={`${ch.seconds}_${idx}`}
                    type="button"
                    onClick={() => handleJumpToChapter(ch)}
                    className={`w-full text-left px-3 py-2 flex items-center gap-2.5 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-nico-sub/25 text-white font-extrabold'
                        : 'hover:bg-white/10 text-white/85 font-medium'
                    }`}
                  >
                    <span
                      className={`font-mono tabular-nums text-[11px] shrink-0 ${
                        isActive ? 'text-nico-sub font-bold' : 'text-white/65'
                      }`}
                    >
                      {ch.time}
                    </span>
                    <span className="text-[11px] sm:text-xs truncate flex-1">
                      {ch.label}
                    </span>
                    {isActive && (
                      <span className="text-[10px] font-bold text-nico-sub shrink-0">
                        再生中
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="hidden sm:flex items-center justify-end gap-3 text-[10px] text-white/45 font-mono">
            <span>← / → : ±5秒</span>
            {sortedChapters.length > 1 && <span>Shift+← / → : 前後の見どころ</span>}
            <span>R : 初めへ</span>
            <span>B : スタンプ</span>
            <span>Esc : 閉じる</span>
          </div>
        </div>
      </div>

      {isShareOpen && (
        <ShareDialog
          key={`share_${videoId}_${shareSnapshotSeconds}`}
          isOpen={isShareOpen}
          videoId={videoId}
          videoTitle={videoTitle}
          sceneLabel={activeItem.label}
          initialSeconds={shareSnapshotSeconds}
          onClose={() => setIsShareOpen(false)}
        />
      )}
    </div>
  );
}
