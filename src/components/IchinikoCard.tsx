'use client';

import { useEffect, useState, useRef } from 'react';
import BookmarkButton from '@/components/BookmarkButton';

export type IchinikoItem = {
  id?: string;
  videoId: string;
  title?: string;
  videoTitle?: string;
  time?: string;
  seconds: number;
  label: string;
  source?: string;
  authors?: string[];
  count?: number;
};

type IchinikoApiResponse = {
  date?: string;
  item?: IchinikoItem | null;
  items?: IchinikoItem[];
};

export type IchinikoPlayPayload = {
  videoId: string;
  videoTitle: string;
  seconds: number;
  time: string;
  label: string;
};

type Props = {
  onOpenArchive?: (videoId: string, title?: string) => void;
  onPlayTimestamp?: (payload: IchinikoPlayPayload) => void;
  bookmarkedClipIds?: string[];
  onToggleBookmark?: (payload: IchinikoPlayPayload) => void;
};

const formatSeconds = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export default function IchinikoCard({
  onOpenArchive,
  onPlayTimestamp,
  bookmarkedClipIds = [],
  onToggleBookmark,
}: Props) {
  const [pickup, setPickup] = useState<IchinikoItem | null>(null);
  const [dateLabel, setDateLabel] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const handledPushActionRef = useRef<boolean>(false);

  useEffect(() => {
    let active = true;

    const loadIchiniko = async () => {
      try {
        const res = await fetch('/api/ichiniko', { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json: IchinikoApiResponse = await res.json();
        if (!active) return;

        const first =
          json.item ??
          (Array.isArray(json.items) && json.items.length > 0 ? json.items[0] : null);

        setPickup(first ?? null);
        setDateLabel(json.date ?? '');
      } catch (err) {
        console.error('今日のいちニコの取得に失敗しました:', err);
        if (active) {
          setPickup(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadIchiniko();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!pickup || !pickup.videoId || typeof window === 'undefined') return;
    if (handledPushActionRef.current) return;

    const params = new URLSearchParams(window.location.search);
    if (params.get('ichiniko') !== '1') return;

    handledPushActionRef.current = true;

    const el = document.getElementById('ichiniko-card-section');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });

    if (params.get('play') === '1') {
      const seconds = Math.max(0, Math.floor(pickup.seconds ?? 0));
      const formattedTime = pickup.time || formatSeconds(seconds);
      const videoTitle = pickup.videoTitle || pickup.title || 'アーカイブ配信';

      if (onPlayTimestamp) {
        onPlayTimestamp({
          videoId: pickup.videoId,
          videoTitle,
          seconds,
          time: formattedTime,
          label: pickup.label,
        });
      } else {
        onOpenArchive?.(pickup.videoId, videoTitle);
      }
    }
  }, [pickup, onPlayTimestamp, onOpenArchive]);

  if (loading) {
    return (
      <section
        id="ichiniko-card-section"
        className="bg-gradient-to-r from-amber-50 via-yellow-50 to-orange-50 border border-amber-200/80 rounded-xl p-4 shadow-sm"
      >
        <div className="h-5 w-40 bg-amber-100 rounded animate-pulse mb-2" />
        <div className="h-4 w-3/4 bg-amber-100/80 rounded animate-pulse" />
      </section>
    );
  }

  if (!pickup || !pickup.videoId) {
    return null;
  }

  const seconds = Math.max(0, Math.floor(pickup.seconds ?? 0));
  const formattedTime = pickup.time || formatSeconds(seconds);
  const videoTitle = pickup.videoTitle || pickup.title || 'アーカイブ配信';
  const clipId = `${pickup.videoId}_${seconds}`;
  const isBookmarked = bookmarkedClipIds.includes(clipId);

  const payload: IchinikoPlayPayload = {
    videoId: pickup.videoId,
    videoTitle,
    seconds,
    time: formattedTime,
    label: pickup.label,
  };

  const handlePlayClick = () => {
    if (onPlayTimestamp) {
      onPlayTimestamp(payload);
      return;
    }
    onOpenArchive?.(pickup.videoId, videoTitle);
  };

  return (
    <section
      id="ichiniko-card-section"
      className="bg-gradient-to-r from-amber-50 via-yellow-50 to-orange-50 border border-amber-200 rounded-xl p-3.5 sm:p-4 shadow-sm"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div
          onClick={handlePlayClick}
          className="flex items-start sm:items-center gap-3 min-w-0 flex-1 cursor-pointer group"
        >
          <div className="w-24 sm:w-28 aspect-video rounded-lg overflow-hidden bg-gray-900 shrink-0 relative border border-amber-200/70">
            <img
              src={`https://i.ytimg.com/vi/${pickup.videoId}/mqdefault.jpg`}
              alt={videoTitle}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
            />
            <span className="absolute bottom-1 right-1 bg-black/80 text-white text-[10px] font-mono font-bold px-1.5 py-0.5 rounded">
              {formattedTime}
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="bg-amber-500 text-white text-[10px] sm:text-[11px] font-extrabold px-2 py-0.5 rounded-full">
                ✨ 今日のいちニコ
              </span>
              {dateLabel && (
                <span className="text-[10px] font-mono text-amber-800/70">
                  {dateLabel}
                </span>
              )}
              {(pickup.count ?? 1) > 1 && (
                <span className="bg-orange-100 text-orange-700 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  🔥 {pickup.count}人設定
                </span>
              )}
            </div>

            <p className="text-xs sm:text-sm font-extrabold text-gray-900 group-hover:text-amber-700 transition-colors line-clamp-2">
              {pickup.label}
            </p>

            <p className="text-[11px] text-gray-500 truncate">
              {videoTitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          {onToggleBookmark && (
            <BookmarkButton
              initialBookmarked={isBookmarked}
              onToggle={() => onToggleBookmark(payload)}
            />
          )}
          <button
            type="button"
            onClick={handlePlayClick}
            className="bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            ▶ 再生する
          </button>
          {onOpenArchive && (
            <button
              type="button"
              onClick={() => onOpenArchive(pickup.videoId, videoTitle)}
              className="bg-white hover:bg-amber-100/70 text-amber-900 border border-amber-300 text-xs font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              📊 配信解析
            </button>
          )}
        </div>
      </div>
    </section>
  );
}