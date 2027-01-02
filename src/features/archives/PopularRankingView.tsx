'use client';

import { useMemo, useState } from 'react';
import BookmarkButton from '@/components/BookmarkButton';
import { formatPublishedDate } from '@/lib/format';
import {
  isExcludedHighlightLabel,
  isSingingHighlightLabel,
} from '@/lib/highlightFilter';
import type { ArchiveItem, IchinikoPlayPayload } from '@/types/archive';

type RankingDepartment = 'timestamps' | 'archives';

type PopularRankingViewProps = {
  archives: ArchiveItem[];
  bookmarkedClipIds: string[];
  onToggleBookmark: (payload: IchinikoPlayPayload) => void;
  onSelectArchive: (videoId: string, title?: string) => void;
  onPlayClip: (payload: IchinikoPlayPayload) => void;
};

type RankedTimestampRow = {
  id: string;
  videoId: string;
  videoTitle: string;
  publishedAt: string | null;
  seconds: number;
  time: string;
  label: string;
  chatPeak: number;
  surgeRatio: number;
  score: number;
};

type RankedArchiveRow = {
  item: ArchiveItem;
  maxChatPerMin: number;
  surgeRatio: number;
  score: number;
};

function getRankBadgeClass(rank: number): string {
  if (rank === 1) return 'bg-[#F2D47E] text-[#352C4E] border border-[#352C4E]/25 shadow-xs';
  if (rank === 2) return 'bg-slate-200 text-[#352C4E] border border-[#352C4E]/20';
  if (rank === 3) return 'bg-amber-200/90 text-[#352C4E] border border-[#352C4E]/20';
  return 'bg-nico-main text-nico-navy/80 border border-nico-navy/15';
}

export default function PopularRankingView({
  archives,
  bookmarkedClipIds,
  onToggleBookmark,
  onSelectArchive,
  onPlayClip,
}: PopularRankingViewProps) {
  const [department, setDepartment] = useState<RankingDepartment>('timestamps');

  // ⚡ タイムスタンプ部門（ココ注目！総合判定 1本化・歌/挨拶除外・1配信1枠）
  const rankedTimestamps = useMemo<RankedTimestampRow[]>(() => {
    const eligible = archives.filter(
      (a) =>
        a.topHighlight &&
        (a.topHighlight.chatPeak ?? 0) >= 25 &&
        !isExcludedHighlightLabel(a.topHighlight.label) &&
        !isSingingHighlightLabel(a.topHighlight.label, a.title) &&
        !/自己紹介/.test(a.topHighlight.label)
    );
    if (eligible.length === 0) return [];

    const maxRatio = Math.max(
      1,
      ...eligible.map(
        (a) => a.topHighlight!.chatPeak / Math.max(a.avgChatPerMin || 8, 8)
      )
    );
    const maxPeak = Math.max(1, ...eligible.map((a) => a.topHighlight!.chatPeak));

    const scored: RankedTimestampRow[] = eligible.map((a) => {
      const h = a.topHighlight!;
      const surgeRatio = h.chatPeak / Math.max(a.avgChatPerMin || 8, 8);
      const votes = Math.max(1, h.count ?? 1);
      // 普段からの盛り上がり倍率(65%) + コメント量(25%) + 複数人の軽い加点(10%)
      const score =
        (surgeRatio / maxRatio) * 0.65 +
        (h.chatPeak / maxPeak) * 0.25 +
        (Math.min(votes - 1, 3) / 3) * 0.1;

      return {
        id: `${a.videoId}_${h.seconds}`,
        videoId: a.videoId,
        videoTitle: a.title,
        publishedAt: a.publishedAt ?? null,
        seconds: h.seconds,
        time: h.time,
        label: h.label,
        chatPeak: h.chatPeak,
        surgeRatio,
        score,
      };
    });

    scored.sort(
      (a, b) =>
        b.score - a.score ||
        b.chatPeak - a.chatPeak ||
        (b.publishedAt || '').localeCompare(a.publishedAt || '')
    );
    return scored.slice(0, 10);
  }, [archives]);

  // 🎬 アーカイブ全体部門（ココ注目！総合判定 1本化）
  const rankedArchives = useMemo<RankedArchiveRow[]>(() => {
    const eligible = archives.filter((a) => (a.maxChatPerMin ?? 0) >= 20);
    if (eligible.length === 0) return [];

    const maxPeak = Math.max(1, ...eligible.map((a) => a.maxChatPerMin ?? 0));
    const maxRatio = Math.max(
      1,
      ...eligible.map(
        (a) => (a.maxChatPerMin ?? 0) / Math.max(a.avgChatPerMin || 8, 8)
      )
    );
    const maxTsCap = Math.max(
      1,
      ...eligible.map((a) => Math.min(a.timestampCount ?? 0, 150))
    );

    const scored: RankedArchiveRow[] = eligible.map((item) => {
      const peak = item.maxChatPerMin ?? 0;
      const surgeRatio = peak / Math.max(item.avgChatPerMin || 8, 8);
      const tsCap = Math.min(item.timestampCount ?? 0, 150);
      // 最大コメント量(40%) + 普段比の盛り上がり倍率(40%) + 見どころ充実度(20%)
      const score =
        (peak / maxPeak) * 0.4 +
        (surgeRatio / maxRatio) * 0.4 +
        (tsCap / maxTsCap) * 0.2;

      return {
        item,
        maxChatPerMin: peak,
        surgeRatio,
        score,
      };
    });

    scored.sort(
      (a, b) =>
        b.score - a.score ||
        b.maxChatPerMin - a.maxChatPerMin ||
        (b.item.publishedAt || '').localeCompare(a.item.publishedAt || '')
    );
    return scored.slice(0, 10);
  }, [archives]);

  const topTsScore = Math.max(0.01, rankedTimestamps[0]?.score ?? 1);
  const topArchiveScore = Math.max(0.01, rankedArchives[0]?.score ?? 1);

  return (
    <section className="space-y-4 sm:space-y-5">
      {/* ヘッダー＆2部門タブ */}
      <div className="nico-panel bg-nico-base border border-nico-navy/15 border-l-4 border-l-nico-sub rounded-xl p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex items-center gap-3 min-w-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo/ranking-mark.png"
            alt=""
            aria-hidden="true"
            width={48}
            height={48}
            className="nico-emoji w-10 h-10 sm:w-12 sm:h-12 object-contain shrink-0 select-none pointer-events-none rounded-xl dark:bg-[#F8F2E4]/90 dark:p-[3px] dark:ring-1 dark:ring-nico-sub/30"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading font-normal text-xl sm:text-2xl text-nico-navy leading-tight">
                <span className="nico-heading-accent">人気 TOP 10</span>
              </h2>
              <span className="font-mono tabular-nums text-[11px] font-extrabold bg-nico-sub/70 text-nico-navy border border-nico-navy/15 px-2.5 py-0.5 rounded-full shrink-0">
                全{archives.length}配信から集計
              </span>
            </div>
            <p className="text-xs text-nico-navy/75 mt-1 leading-snug">
              コメント欄の盛り上がりから総合判定した「ココ注目！」TOP10 をすぐ再生できます！
            </p>
          </div>
        </div>

        {/* 2部門切替 */}
        <div
          role="tablist"
          aria-label="人気TOP10の部門"
          className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-nico-main/65 border border-nico-navy/12"
        >
          <button
            type="button"
            role="tab"
            aria-selected={department === 'timestamps'}
            onClick={() => setDepartment('timestamps')}
            className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-extrabold cursor-pointer inline-flex items-center justify-center gap-1.5 transition-all ${
              department === 'timestamps'
                ? 'nico-btn-sub bg-nico-sub text-nico-navy shadow-[0_2px_0_rgba(53,44,78,0.16)] ring-1 ring-nico-navy/15'
                : 'text-nico-navy/75 hover:text-nico-navy hover:bg-nico-base/70'
            }`}
          >
            <span className="nico-emoji" aria-hidden="true">⚡</span>
            <span>タイムスタンプ部門</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={department === 'archives'}
            onClick={() => setDepartment('archives')}
            className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-extrabold cursor-pointer inline-flex items-center justify-center gap-1.5 transition-all ${
              department === 'archives'
                ? 'nico-btn-sub bg-nico-sub text-nico-navy shadow-[0_2px_0_rgba(53,44,78,0.16)] ring-1 ring-nico-navy/15'
                : 'text-nico-navy/75 hover:text-nico-navy hover:bg-nico-base/70'
            }`}
          >
            <span className="nico-emoji" aria-hidden="true">🎬</span>
            <span>アーカイブ全体部門</span>
          </button>
        </div>

        <p className="text-[11px] sm:text-xs text-nico-navy/70">
          {department === 'timestamps'
            ? '🔥 ココ注目！普段より一気にコメントが跳ね上がった名場面 TOP10（1配信1枠・歌系除外）'
            : '🔥 ココ注目！コメントの盛り上がり＆見どころの充実度で選んだ神回 TOP10'}
        </p>
      </div>

      {/* ランキング本体 */}
      {department === 'timestamps' ? (
        <ol className="space-y-2.5">
          {rankedTimestamps.map((row, idx) => {
            const rank = idx + 1;
            const widthPercent = Math.max(
              18,
              Math.round((row.score / topTsScore) * 100)
            );
            const payload: IchinikoPlayPayload = {
              videoId: row.videoId,
              videoTitle: row.videoTitle,
              seconds: row.seconds,
              time: row.time,
              label: row.label,
            };
            const isBookmarked = bookmarkedClipIds.includes(row.id);
            const dateLabel = formatPublishedDate(row.publishedAt);

            return (
              <li
                key={row.id}
                className="nico-card-lift bg-nico-base border border-nico-navy/15 hover:border-nico-sub rounded-xl p-3 sm:p-4 shadow-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <span
                      className={`w-8 h-8 rounded-full font-mono tabular-nums text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 ${getRankBadgeClass(
                        rank
                      )}`}
                    >
                      #{rank}
                    </span>

                    <button
                      type="button"
                      onClick={() => onPlayClip(payload)}
                      className="group relative w-28 sm:w-36 aspect-video rounded-lg overflow-hidden bg-nico-navy border border-nico-navy/15 shrink-0 cursor-pointer"
                      title={`${row.time} ${row.label} をすぐ再生`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`https://i.ytimg.com/vi/${row.videoId}/mqdefault.jpg`}
                        alt={row.videoTitle}
                        width={320}
                        height={180}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      <span className="absolute bottom-1 right-1 bg-nico-navy/90 text-white font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded">
                        {row.time}
                      </span>
                    </button>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => onPlayClip(payload)}
                        className="text-left block w-full cursor-pointer group"
                      >
                        <div className="text-sm sm:text-base font-extrabold text-nico-navy group-hover:text-[#D44E32] transition-colors line-clamp-2 leading-snug">
                          {row.label}
                        </div>
                        <div className="text-[11px] text-nico-navy/65 truncate mt-0.5">
                          {row.videoTitle}
                          {dateLabel ? ` ・ ${dateLabel}` : ''}
                        </div>
                      </button>

                      <div className="flex items-center gap-2 max-w-md">
                        <div className="flex-1 h-2 rounded-full bg-nico-navy/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#FF7C60]"
                            style={{ width: `${widthPercent}%` }}
                          />
                        </div>
                        <span className="font-mono tabular-nums text-[11px] font-extrabold text-nico-teal shrink-0">
                          🔥 普段の{row.surgeRatio.toFixed(1)}倍（{row.chatPeak}コメ/分）
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-nico-navy/10">
                    <button
                      type="button"
                      onClick={() => onPlayClip(payload)}
                      className="nico-btn-cta bg-nico-coral hover:bg-nico-coral/95 active:translate-y-[1px] text-nico-navy font-extrabold text-xs px-3.5 py-2 rounded-xl shadow-[0_2px_0_rgba(53,44,78,0.2)] cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span aria-hidden="true">▶</span>
                      <span>すぐ再生</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectArchive(row.videoId, row.videoTitle)}
                      className="nico-btn-soft bg-nico-main/70 hover:bg-nico-main text-nico-navy border border-nico-navy/15 font-bold text-xs px-3 py-2 rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      📊 グラフ
                    </button>
                    <BookmarkButton
                      bookmarked={isBookmarked}
                      onToggle={() => onToggleBookmark(payload)}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <ol className="space-y-2.5">
          {rankedArchives.map(({ item, maxChatPerMin, surgeRatio, score }, idx) => {
            const rank = idx + 1;
            const widthPercent = Math.max(
              18,
              Math.round((score / topArchiveScore) * 100)
            );
            const dateLabel = formatPublishedDate(item.publishedAt || item.updatedAt);
            const highlight = item.topHighlight;

            return (
              <li
                key={item.videoId}
                className="nico-card-lift bg-nico-base border border-nico-navy/15 hover:border-nico-sub rounded-xl p-3 sm:p-4 shadow-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <span
                      className={`w-8 h-8 rounded-full font-mono tabular-nums text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 ${getRankBadgeClass(
                        rank
                      )}`}
                    >
                      #{rank}
                    </span>

                    <button
                      type="button"
                      onClick={() => onSelectArchive(item.videoId, item.title)}
                      className="group relative w-28 sm:w-36 aspect-video rounded-lg overflow-hidden bg-nico-navy border border-nico-navy/15 shrink-0 cursor-pointer"
                      title="見どころグラフを見る"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`}
                        alt={item.title}
                        width={320}
                        height={180}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    </button>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectArchive(item.videoId, item.title)}
                        className="text-left block w-full cursor-pointer group"
                      >
                        <div className="text-sm sm:text-base font-extrabold text-nico-navy group-hover:text-[#D44E32] transition-colors line-clamp-2 leading-snug">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-nico-navy/60 font-mono mt-0.5 flex flex-wrap items-center gap-2">
                          {dateLabel && <span>{dateLabel}</span>}
                          <span>見どころ {item.timestampCount}件</span>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 max-w-md">
                        <div className="flex-1 h-2 rounded-full bg-nico-navy/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-nico-teal"
                            style={{ width: `${widthPercent}%` }}
                          />
                        </div>
                        <span className="font-mono tabular-nums text-[11px] font-extrabold text-nico-teal shrink-0">
                          🔥 普段の{surgeRatio.toFixed(1)}倍（最大{maxChatPerMin}コメ/分）
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-nico-navy/10">
                    {highlight && (
                      <button
                        type="button"
                        onClick={() =>
                          onPlayClip({
                            videoId: item.videoId,
                            videoTitle: item.title,
                            seconds: highlight.seconds,
                            time: highlight.time,
                            label: highlight.label,
                          })
                        }
                        className="nico-btn-cta bg-nico-coral hover:bg-nico-coral/95 active:translate-y-[1px] text-nico-navy font-extrabold text-xs px-3.5 py-2 rounded-xl shadow-[0_2px_0_rgba(53,44,78,0.2)] cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                        title={`${highlight.time} ${highlight.label}`}
                      >
                        <span aria-hidden="true">▶</span>
                        <span>名場面を再生</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectArchive(item.videoId, item.title)}
                      className="nico-btn-sub bg-nico-sub/85 hover:bg-nico-sub text-nico-navy border border-nico-navy/15 font-extrabold text-xs px-3.5 py-2 rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      📊 グラフを見る
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
