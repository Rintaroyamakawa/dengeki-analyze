'use client';

import { useEffect, useState, useRef } from 'react';
import BookmarkButton from '@/components/BookmarkButton';
import ShareDialog from '@/features/player/ShareDialog';
import type { IchinikoItem, IchinikoPlayPayload } from '@/types/archive';

type IchinikoHistoryEntry = {
  date: string;
  item: IchinikoItem;
};

type IchinikoHistoryApiResponse = {
  date?: string;
  item?: IchinikoItem | null;
  history?: IchinikoHistoryEntry[];
};

type Props = {
  onOpenArchive?: (videoId: string, title?: string) => void;
  onPlayTimestamp?: (payload: IchinikoPlayPayload) => void;
  bookmarkedClipIds?: string[];
  onToggleBookmark?: (payload: IchinikoPlayPayload) => void;
  autoPlayToday?: boolean;
  onAutoPlayHandled?: () => void;
};

const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'] as const;

let cachedHistoryResponse: {
  fetchedDate: string;
  data: IchinikoHistoryApiResponse;
} | null = null;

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

const formatDateWithWeekday = (dateKey: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  const weekday = WEEKDAYS_JA[parsed.getUTCDay()] ?? '';
  return `${year}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')} (${weekday})`;
};

const getRelativeDayLabel = (index: number): string | null => {
  if (index === 0) return '昨日';
  if (index === 1) return 'おととい';
  return `${index + 1}日前`;
};

const getClientJstDateKey = (): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return '';
  }
};

export default function IchinikoView({
  onOpenArchive,
  onPlayTimestamp,
  bookmarkedClipIds = [],
  onToggleBookmark,
  autoPlayToday = false,
  onAutoPlayHandled,
}: Props) {
  const todayKey = getClientJstDateKey();
  const initialCached =
    cachedHistoryResponse && cachedHistoryResponse.fetchedDate === todayKey
      ? cachedHistoryResponse.data
      : null;

  const [pickup, setPickup] = useState<IchinikoItem | null>(initialCached?.item ?? null);
  const [dateLabel, setDateLabel] = useState<string>(initialCached?.date ?? '');
  const [history, setHistory] = useState<IchinikoHistoryEntry[]>(
    Array.isArray(initialCached?.history) ? initialCached.history : []
  );
  const [loading, setLoading] = useState<boolean>(!initialCached);
  const [retrySeq, setRetrySeq] = useState<number>(0);
  const [isShareTodayOpen, setIsShareTodayOpen] = useState<boolean>(false);
  const autoPlayedRef = useRef<boolean>(false);

  useEffect(() => {
    let active = true;
    const currentKey = getClientJstDateKey();
    if (
      retrySeq === 0 &&
      cachedHistoryResponse &&
      cachedHistoryResponse.fetchedDate === currentKey
    ) {
      return;
    }

    const loadIchinikoHistory = async () => {
      try {
        const res = await fetch('/api/ichiniko?history=30');
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json: IchinikoHistoryApiResponse = await res.json();
        if (!active) return;

        cachedHistoryResponse = {
          fetchedDate: json.date || currentKey,
          data: json,
        };
        setPickup(json.item ?? null);
        setDateLabel(json.date ?? '');
        setHistory(Array.isArray(json.history) ? json.history : []);
      } catch (err) {
        console.error('今日のいちニコ・履歴の取得に失敗しました:', err);
        if (active) {
          setPickup(null);
          setHistory([]);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadIchinikoHistory();
    return () => {
      active = false;
    };
  }, [retrySeq]);

  useEffect(() => {
    if (!autoPlayToday || autoPlayedRef.current) return;
    if (!pickup || !pickup.videoId) return;

    autoPlayedRef.current = true;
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
        fromNotification: true,
      });
    } else {
      onOpenArchive?.(pickup.videoId, videoTitle);
    }
    onAutoPlayHandled?.();
  }, [autoPlayToday, pickup, onPlayTimestamp, onOpenArchive, onAutoPlayHandled]);

  const toPlayPayload = (item: IchinikoItem): IchinikoPlayPayload => {
    const seconds = Math.max(0, Math.floor(item.seconds ?? 0));
    return {
      videoId: item.videoId,
      videoTitle: item.videoTitle || item.title || 'アーカイブ配信',
      seconds,
      time: item.time || formatSeconds(seconds),
      label: item.label,
    };
  };

  const handlePlayItem = (item: IchinikoItem) => {
    const payload = toPlayPayload(item);
    if (onPlayTimestamp) {
      onPlayTimestamp(payload);
      return;
    }
    onOpenArchive?.(payload.videoId, payload.videoTitle);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <section className="bg-nico-main/70 border border-nico-sub rounded-xl p-5 shadow-xs space-y-3">
          <div className="h-5 w-44 bg-nico-sub/45 rounded animate-pulse" />
          <div className="flex flex-col md:flex-row gap-4">
            <div className="w-full md:w-64 aspect-video bg-nico-sub/30 rounded-lg animate-pulse shrink-0" />
            <div className="flex-1 space-y-2.5">
              <div className="h-5 w-4/5 bg-nico-sub/35 rounded animate-pulse" />
              <div className="h-4 w-3/5 bg-nico-sub/25 rounded animate-pulse" />
              <div className="h-9 w-40 bg-nico-sub/35 rounded-lg animate-pulse mt-4" />
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <div className="h-5 w-56 bg-nico-main rounded animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 bg-nico-main/50 border border-nico-navy/10 rounded-xl animate-pulse"
              />
            ))}
          </div>
        </section>
      </div>
    );
  }

  if (!pickup || !pickup.videoId) {
    return (
      <section className="bg-nico-base border border-nico-navy/15 rounded-xl p-8 text-center text-nico-navy/70 text-sm space-y-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo/empty-mascot.png"
          alt=""
          aria-hidden="true"
          className="nico-emoji w-20 h-20 sm:w-24 sm:h-24 mx-auto object-contain select-none pointer-events-none"
        />
        <p>今日のいちニコを読み込めませんでした。しばらくしてから再度お試しください。</p>
        <button
          type="button"
          onClick={() => {
            cachedHistoryResponse = null;
            setLoading(true);
            setRetrySeq((n) => n + 1);
          }}
          className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/85 text-nico-navy font-bold text-xs px-4 py-2 rounded-lg cursor-pointer"
        >
          再読み込み
        </button>
      </section>
    );
  }

  const todayPayload = toPlayPayload(pickup);
  const todayClipId = `${todayPayload.videoId}_${todayPayload.seconds}`;
  const isTodayBookmarked = bookmarkedClipIds.includes(todayClipId);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* ページ見出しヒーロー */}
      <div className="nico-panel bg-nico-base border border-nico-navy/15 border-l-4 border-l-nico-sub rounded-xl p-3.5 sm:p-4 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo/ichiniko-mark.png?v=4"
            alt=""
            aria-hidden="true"
            className="nico-emoji w-10 h-10 sm:w-12 sm:h-12 object-contain shrink-0 rounded-xl dark:bg-[#F8F2E4]/90 dark:p-[3px] dark:ring-1 dark:ring-nico-sub/30 select-none pointer-events-none"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading font-normal text-xl sm:text-2xl text-nico-navy leading-tight">
                <span className="nico-heading-accent">今日のいちニコ</span>
              </h2>
              <span className="font-mono text-[11px] font-extrabold bg-nico-sub/70 text-nico-navy border border-nico-navy/15 px-2.5 py-0.5 rounded-full shrink-0">
                毎日 0:00 更新
              </span>
            </div>
            <p className="text-xs text-nico-navy/75 mt-1 leading-snug">
              全アーカイブから毎日1本だけ届く、今日のおすすめ見どころシーン！
            </p>
          </div>
        </div>
      </div>

      {/* 今日のいちニコ（メインピックアップ） */}
      <section
        id="ichiniko-card-section"
        className="nico-panel bg-gradient-to-br from-nico-main via-nico-main/85 to-nico-sub/35 border border-nico-sub rounded-xl p-4 sm:p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="bg-nico-sub text-nico-navy ring-1 ring-nico-navy/15 font-heading font-normal text-xs sm:text-sm px-3 py-1 rounded-full inline-flex items-center gap-1">
              <span>✨ 本日のピックアップ</span>
            </span>
            {dateLabel && (
              <span className="text-xs font-mono tabular-nums font-bold text-nico-navy/75">
                {formatDateWithWeekday(dateLabel)}
              </span>
            )}
            {(pickup.count ?? 1) > 1 && (
              <span className="bg-nico-teal/15 text-nico-teal border border-nico-teal/35 text-[11px] font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                <span className="nico-emoji" aria-hidden="true">🔥</span>
                <span>{pickup.count}人が設定</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center gap-4">
          <div
            onClick={() => handlePlayItem(pickup)}
            className="w-full md:w-64 lg:w-72 aspect-video rounded-lg overflow-hidden bg-nico-navy shrink-0 relative border border-nico-navy/15 cursor-pointer group"
          >
            <img
              src={`https://i.ytimg.com/vi/${todayPayload.videoId}/mqdefault.jpg`}
              alt={todayPayload.videoTitle}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
            />
            <span className="absolute bottom-1.5 right-1.5 bg-nico-navy/90 text-white text-xs font-mono tabular-nums font-bold px-2 py-0.5 rounded">
              {todayPayload.time}
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div
              onClick={() => handlePlayItem(pickup)}
              className="space-y-1.5 cursor-pointer group"
            >
              <h2 className="text-base sm:text-lg font-extrabold text-nico-navy group-hover:text-[#D44E32] transition-colors leading-snug">
                {todayPayload.label}
              </h2>
              <p className="text-xs sm:text-sm text-nico-navy/75 line-clamp-2">
                {todayPayload.videoTitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handlePlayItem(pickup)}
                className="group/play nico-btn-play bg-nico-coral hover:bg-[#FF886E] text-nico-navy text-xs sm:text-sm font-extrabold px-5 py-2.5 rounded-xl cursor-pointer inline-flex items-center gap-1.5"
              >
                <span
                  className="inline-block transition-transform duration-200 group-hover/play:translate-x-0.5 group-hover/play:scale-110"
                  aria-hidden="true"
                >
                  ▶
                </span>
                <span>再生する</span>
              </button>
              {onOpenArchive && (
                <button
                  type="button"
                  onClick={() => onOpenArchive(todayPayload.videoId, todayPayload.videoTitle)}
                  className="nico-btn-soft bg-nico-base hover:bg-nico-sub/35 text-nico-navy border border-nico-navy/25 text-xs sm:text-sm font-bold px-3.5 py-2 rounded-lg cursor-pointer inline-flex items-center gap-1"
                >
                  <span className="nico-emoji" aria-hidden="true">📊</span>
                  <span>見どころ一覧</span>
                </button>
              )}
              {onToggleBookmark && (
                <BookmarkButton
                  bookmarked={isTodayBookmarked}
                  onToggle={() => onToggleBookmark(todayPayload)}
                />
              )}
              <button
                type="button"
                onClick={() => setIsShareTodayOpen(true)}
                className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy border border-nico-navy/20 text-xs sm:text-sm font-extrabold px-3.5 py-2 rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                title="今日のいちニコを X / LINE / Discord へシェア"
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
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                </svg>
                <span>今日のいちニコをシェア</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {isShareTodayOpen && (
        <ShareDialog
          isOpen={isShareTodayOpen}
          videoId={todayPayload.videoId}
          videoTitle={todayPayload.videoTitle}
          sceneLabel={todayPayload.label}
          initialSeconds={todayPayload.seconds}
          dialogTitle="今日のいちニコをシェア"
          customPostText={`今日のいちニコ${
            dateLabel ? `（${formatDateWithWeekday(dateLabel)}）` : ''
          }は【${todayPayload.time}】${todayPayload.label}！⚡\n${
            todayPayload.videoTitle
          }\n#電撃ニコ #ニコすこ #今日のいちニコ`}
          onClose={() => setIsShareTodayOpen(false)}
        />
      )}

      {/* これまでのいちニコ（過去1か月） */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-heading font-normal text-base sm:text-lg text-nico-navy flex items-center gap-2">
            <span className="nico-emoji" aria-hidden="true">🗓️</span>
            <span className="nico-heading-accent">これまでのいちニコ</span>
            <span className="font-sans text-xs font-normal text-nico-navy/60">
              {history.length > 0
                ? `直近1か月（過去${history.length}日分）`
                : '毎日 0:00（JST）に1本ずつ追加'}
            </span>
          </h3>
        </div>

        {history.length === 0 ? (
          <div className="bg-nico-base border border-nico-navy/15 rounded-xl p-6 text-center text-nico-navy/65 text-xs sm:text-sm leading-relaxed">
            これまでのいちニコはまだありません。毎日 0:00（JST）に更新されるたび、過去1か月分がここにたまっていきます！
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {history.map((entry, idx) => {
              const payload = toPlayPayload(entry.item);
              const clipId = `${payload.videoId}_${payload.seconds}`;
              const isBookmarked = bookmarkedClipIds.includes(clipId);
              const relativeLabel = getRelativeDayLabel(idx);

              return (
                <article
                  key={`${entry.date}_${entry.item.videoId}_${entry.item.seconds}`}
                  className="nico-card-lift bg-nico-base border border-nico-navy/15 hover:border-nico-sub rounded-xl p-3 flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="bg-nico-main text-nico-navy text-[11px] font-mono tabular-nums font-bold px-2 py-0.5 rounded-full">
                        {formatDateWithWeekday(entry.date)}
                      </span>
                      {relativeLabel && (
                        <span className="text-[10px] font-bold text-nico-navy/55">
                          {relativeLabel}
                        </span>
                      )}
                    </div>
                    {(entry.item.count ?? 1) > 1 && (
                      <span className="bg-nico-teal/15 text-nico-teal border border-nico-teal/35 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 inline-flex items-center gap-0.5">
                        <span className="nico-emoji" aria-hidden="true">🔥</span>
                        <span>{entry.item.count}人</span>
                      </span>
                    )}
                  </div>

                  <div
                    onClick={() => handlePlayItem(entry.item)}
                    className="flex items-start gap-3 cursor-pointer group min-w-0"
                  >
                    <div className="w-24 sm:w-28 aspect-video rounded-lg overflow-hidden bg-nico-navy shrink-0 relative border border-nico-navy/15">
                      <img
                        src={`https://i.ytimg.com/vi/${payload.videoId}/mqdefault.jpg`}
                        alt={payload.videoTitle}
                        width={320}
                        height={180}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      <span className="absolute bottom-1 right-1 bg-nico-navy/90 text-white text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded">
                        {payload.time}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs sm:text-sm font-extrabold text-nico-navy group-hover:text-[#D44E32] transition-colors line-clamp-2 leading-snug">
                        {payload.label}
                      </p>
                      <p className="text-[11px] text-nico-navy/65 line-clamp-1">
                        {payload.videoTitle}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-nico-navy/10">
                    {onToggleBookmark && (
                      <BookmarkButton
                        bookmarked={isBookmarked}
                        onToggle={() => onToggleBookmark(payload)}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => handlePlayItem(entry.item)}
                      className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy ring-1 ring-nico-navy/15 text-[11px] sm:text-xs font-extrabold px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      ▶ 再生
                    </button>
                    {onOpenArchive && (
                      <button
                        type="button"
                        onClick={() => onOpenArchive(payload.videoId, payload.videoTitle)}
                        className="nico-btn-soft bg-nico-base hover:bg-nico-main/60 text-nico-navy border border-nico-navy/20 text-[11px] sm:text-xs font-bold px-2.5 py-1 rounded-lg cursor-pointer inline-flex items-center gap-1"
                      >
                        <span className="nico-emoji" aria-hidden="true">📊</span>
                        <span>解析</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
