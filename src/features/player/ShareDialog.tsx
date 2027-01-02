'use client';

import { useState, useEffect, useRef } from 'react';
import { formatSecondsToTimestamp } from '@/lib/format';
import { useModalA11y } from '@/lib/useModalA11y';

type ShareDialogProps = {
  isOpen: boolean;
  videoId: string;
  videoTitle: string;
  sceneLabel: string;
  initialSeconds: number;
  dialogTitle?: string;
  customPostText?: string;
  onClose: () => void;
};

export default function ShareDialog({
  isOpen,
  videoId,
  videoTitle,
  sceneLabel,
  initialSeconds,
  dialogTitle = '共有',
  customPostText,
  onClose,
}: ShareDialogProps) {
  const [includeStartTime, setIncludeStartTime] = useState(true);
  const [copied, setCopied] = useState(false);
  const [helperNotice, setHelperNotice] = useState('');
  const [canNativeShare] = useState(
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  );
  const copyTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalA11y(isOpen, dialogRef, onClose, { handleEscape: false });

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const safeSeconds = Math.max(0, Math.floor(initialSeconds));
  const timeLabel = formatSecondsToTimestamp(safeSeconds);
  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://dengeki-analyze-bn51.vercel.app';

  const shareUrlObj = new URL(`/s/${encodeURIComponent(videoId)}`, origin);
  if (includeStartTime && safeSeconds > 0) {
    shareUrlObj.searchParams.set('t', String(safeSeconds));
  }
  const shareUrl = shareUrlObj.toString();

  const headline = includeStartTime
    ? `【${timeLabel}】${sceneLabel}`
    : sceneLabel;
  const postText =
    customPostText?.trim() || `${headline}\n${videoTitle}\n#電撃ニコ #ニコすこ`;
  const copyWithCaptionText = customPostText?.trim()
    ? `${customPostText.trim()}\n${shareUrl}`
    : `${headline}\n${videoTitle}\n${shareUrl}`;

  const xShareHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    postText
  )}&url=${encodeURIComponent(shareUrl)}`;

  const lineShareHref = `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(
    shareUrl
  )}&text=${encodeURIComponent(`${headline}｜${videoTitle}`)}`;

  const writeToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fallback
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      return true;
    } catch {
      return false;
    }
  };

  const showHelperNotice = (msg: string) => {
    setHelperNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setHelperNotice('');
    }, 3500);
  };

  const handleCopy = async () => {
    const ok = await writeToClipboard(shareUrl);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 2200);
    }
  };

  const handleInstagramShare = async () => {
    await writeToClipboard(shareUrl);
    showHelperNotice('URLをコピーしました！InstagramのストーリーズやDMに貼り付けて共有できます');
    window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
  };

  const handleDiscordShare = async () => {
    await writeToClipboard(copyWithCaptionText);
    showHelperNotice('シーン名＋URLをコピーしました！DiscordのチャンネルやDMに貼り付けて共有できます');
    window.open('https://discord.com/channels/@me', '_blank', 'noopener,noreferrer');
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      return;
    }
    try {
      await navigator.share({
        title: `${headline}｜ニコすこ！`,
        text: `${headline}\n${videoTitle}`,
        url: shareUrl,
      });
    } catch {
      // ユーザーキャンセル時は何もしない
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-nico-navy/65 backdrop-blur-[2px] p-3 sm:p-4"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-dialog-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-[460px] rounded-2xl bg-nico-base border border-nico-navy/15 shadow-2xl text-nico-navy overflow-hidden animate-fadeIn focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ヘッダー */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-nico-navy/10">
          <h3
            id="share-dialog-title"
            className="font-heading font-normal text-base text-nico-navy"
          >
            {dialogTitle}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="共有ダイアログを閉じる"
            className="w-8 h-8 flex items-center justify-center rounded-full text-nico-navy/65 hover:text-nico-navy hover:bg-nico-main/70 transition-colors cursor-pointer"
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

        <div className="px-5 py-4 space-y-4">
          {/* 対象シーンのプレビュー */}
          <div className="rounded-lg bg-nico-main/55 border border-nico-navy/10 px-3 py-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {includeStartTime && (
                <span className="font-mono tabular-nums font-bold text-nico-teal shrink-0">
                  {timeLabel}
                </span>
              )}
              <span className="font-bold text-nico-navy truncate">
                {sceneLabel}
              </span>
            </div>
            <p className="text-[11px] text-nico-navy/65 truncate mt-0.5">
              {videoTitle}
            </p>
          </div>

          {/* YouTube風 丸型SNSアイコン横並び */}
          <div className="flex items-start justify-around gap-2 overflow-x-auto py-1">
            <a
              href={xShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1.5 min-w-[60px] group"
            >
              <span className="w-12 h-12 rounded-full bg-[#141414] text-white border border-white/15 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </span>
              <span className="text-[11px] font-bold text-nico-navy/85">X</span>
            </a>

            <a
              href={lineShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1.5 min-w-[60px] group"
            >
              <span className="w-12 h-12 rounded-full bg-[#06C755] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314" />
                </svg>
              </span>
              <span className="text-[11px] font-bold text-nico-navy/85">LINE</span>
            </a>

            <button
              type="button"
              onClick={handleInstagramShare}
              className="flex flex-col items-center gap-1.5 min-w-[64px] group cursor-pointer"
              title="URLをコピーしてInstagramを開く"
            >
              <span
                className="w-12 h-12 rounded-full text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform"
                style={{
                  background:
                    'radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285AEB 90%)',
                }}
              >
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                </svg>
              </span>
              <span className="text-[11px] font-bold text-nico-navy/85">Instagram</span>
            </button>

            <button
              type="button"
              onClick={handleDiscordShare}
              className="flex flex-col items-center gap-1.5 min-w-[64px] group cursor-pointer"
              title="シーン名＋URLをコピーしてDiscordを開く"
            >
              <span className="w-12 h-12 rounded-full bg-[#5865F2] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                </svg>
              </span>
              <span className="text-[11px] font-bold text-nico-navy/85">Discord</span>
            </button>

            {canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="flex flex-col items-center gap-1.5 min-w-[64px] group cursor-pointer"
              >
                <span className="w-12 h-12 rounded-full bg-nico-main border border-nico-navy/15 text-nico-navy flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <svg
                    className="w-5 h-5"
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
                </span>
                <span className="text-[11px] font-bold text-nico-navy/85">その他</span>
              </button>
            )}
          </div>

          {helperNotice && (
            <p className="text-[11px] font-bold text-nico-teal bg-nico-teal/10 border border-nico-teal/25 rounded-lg px-3 py-1.5 text-center">
              {helperNotice}
            </p>
          )}

          {/* YouTube風 URL表示＋右端コピーボタン */}
          <div className="flex items-center gap-2 rounded-xl border border-nico-navy/20 bg-nico-main/35 p-1.5 pl-3">
            <input
              id="share-url-input"
              name="shareUrl"
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="共有URL"
              className="flex-1 min-w-0 bg-transparent text-xs font-mono text-nico-navy focus:outline-none truncate"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="nico-btn-cta bg-nico-coral hover:bg-nico-coral/95 text-nico-navy font-extrabold text-xs px-4 py-2 rounded-full shrink-0 cursor-pointer whitespace-nowrap"
            >
              {copied ? '✓ コピー済' : 'コピー'}
            </button>
          </div>

          {/* YouTube風 開始位置チェックボックス */}
          {safeSeconds > 0 && (
            <div className="border-t border-nico-navy/10 pt-3 flex items-center justify-between gap-2">
              <label
                htmlFor="share-start-time-checkbox"
                className="inline-flex items-center gap-2.5 text-xs font-bold text-nico-navy cursor-pointer select-none"
              >
                <input
                  id="share-start-time-checkbox"
                  name="includeStartTime"
                  type="checkbox"
                  checked={includeStartTime}
                  onChange={(e) => setIncludeStartTime(e.target.checked)}
                  className="w-4 h-4 accent-nico-navy rounded cursor-pointer"
                />
                <span>開始位置</span>
                <span className="font-mono tabular-nums px-2 py-0.5 rounded bg-nico-main/70 border border-nico-navy/15 text-nico-navy">
                  {timeLabel}
                </span>
              </label>
              <span className="text-[10px] text-nico-navy/55">
                {includeStartTime ? 'このシーンから再生' : '配信の最初から共有'}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
