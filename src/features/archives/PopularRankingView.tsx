'use client';

import { useMemo, useState } from 'react';
import BookmarkButton from '@/components/BookmarkButton';
import type { PreparedSearchEntry } from '@/features/archives/CrossSearchPanel';
import { formatPublishedDate } from '@/lib/format';
import {
  isExcludedHighlightLabel,
  isSingingHighlightLabel,
} from '@/lib/highlightFilter';
import type { ArchiveItem, IchinikoPlayPayload } from '@/types/archive';

type RankingDepartment = 'timestamps' | 'archives';
type TimestampMetricMode = 'chatPeak' | 'multiVotes';
type ArchiveMetricMode = 'peak' | 'avg' | 'timestamps';

type PopularRankingViewProps = {
  archives: ArchiveItem[];
  searchEntries: PreparedSearchEntry[];
  isLoadingSearchIndex: boolean;
  onEnsureSearchIndex: () => void;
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
  voteCount: number;
  barValue: number;
};

function getRankBadgeClass(rank: number): string {
  if (rank === 1) return 'bg-[#F2D47E] text-[#352C4E] border border-[#352C4E]/25 shadow-xs';
  if (rank === 2) return 'bg-slate-200 text-[#352C4E] border border-[#352C4E]/20';
  if (rank === 3) return 'bg-amber-200/90 text-[#352C4E] border border-[#352C4E]/20';
  return 'bg-nico-main text-nico-navy/80 border border-nico-navy/15';
}

export default function PopularRankingView({
  archives,
  searchEntries,
  isLoadingSearchIndex,
  onEnsureSearchIndex,
  bookmarkedClipIds,
  onToggleBookmark,
  onSelectArchive,
  onPlayClip,
}: PopularRankingViewProps) {
  const [department, setDepartment] = useState<RankingDepartment>('timestamps');
  const [tsMetric, setTsMetric] = useState<TimestampMetricMode>('chatPeak');
  const [archiveMetric, setArchiveMetric] = useState<ArchiveMetricMode>('peak');

  const archiveMap = useMemo(
    () => new Map(archives.map((a) => [a.videoId, a])),
    [archives]
  );

  // ⚡ タイムスタンプ部門（名場面 TOP10・歌系タイムスタンプは除外）
  const rankedTimestamps = useMemo<RankedTimestampRow[]>(() => {
    if (tsMetric === 'chatPeak') {
      const list = archives
        .filter(
          (a) =>
            a.topHighlight &&
            (a.topHighlight.chatPeak ?? 0) > 0 &&
            !isExcludedHighlightLabel(a.topHighlight.label) &&
            !isSingingHighlightLabel(a.topHighlight.label, a.title)
        )
        .map((a) => {
          const h = a.topHighlight!;
          return {
            id: `${a.videoId}_${h.seconds}`,
            videoId: a.videoId,
            videoTitle: a.title,
            publishedAt: a.publishedAt ?? null,
            seconds: h.seconds,
            time: h.time,
            label: h.label,
            chatPeak: h.chatPeak,
            voteCount: Math.max(1, h.count ?? 1),
            barValue: h.chatPeak,
          };
        });
      list.sort(
        (a, b) =>
          b.chatPeak - a.chatPeak ||
          b.voteCount - a.voteCount ||
          (b.publishedAt || '').localeCompare(a.publishedAt || '')
      );
      return list.slice(0, 10);
    }

    // 👥 みんなの注目（複数人が独立して見どころ登録した名場面・1配信1枠・歌系除外）
    const bestPerVideo = new Map<string, RankedTimestampRow>();
    for (const entry of searchEntries) {
      const arch = archiveMap.get(entry.videoId);
      const maxChat = arch?.maxChatPerMin ?? 0;
      for (const item of entry.timestamps) {
        if (item.count < 2) continue;
        if (isExcludedHighlightLabel(item.label)) continue;
        if (isSingingHighlightLabel(item.label, entry.title)) continue;
        if (/^[∟└┣├┗]/.test(item.label.trim())) continue;

        const prev = bestPerVideo.get(entry.videoId);
        if (
          !prev ||
          item.count > prev.voteCount ||
          (item.count === prev.voteCount && item.seconds < prev.seconds)
        ) {
          bestPerVideo.set(entry.videoId, {
            id: `${entry.videoId}_${item.seconds}`,
            videoId: entry.videoId,
            videoTitle: entry.title,
            publishedAt: entry.publishedAt ?? null,
            seconds: item.seconds,
            time: item.time,
            label: item.label,
            chatPeak: maxChat,
            voteCount: item.count,
            barValue: item.count,
          });
        }
      }
    }

    const deduped = Array.from(bestPerVideo.values());
    deduped.sort(
      (a, b) =>
        b.voteCount - a.voteCount ||
        b.chatPeak - a.chatPeak ||
        (b.publishedAt || '').localeCompare(a.publishedAt || '')
    );
    return deduped.slice(0, 10);
  }, [archives, searchEntries, archiveMap, tsMetric]);

  // 🎬 アーカイブ全体部門（配信まるごと TOP10）
  const rankedArchives = useMemo(() => {
    const eligible = archives.filter((a) => {
      if (archiveMetric === 'peak') return (a.maxChatPerMin ?? 0) > 0;
      if (archiveMetric === 'avg') return (a.avgChatPerMin ?? 0) > 0;
      return (a.timestampCount ?? 0) > 0;
    });

    const sorted = [...eligible].sort((a, b) => {
      if (archiveMetric === 'avg') {
        const diff = (b.avgChatPerMin ?? 0) - (a.avgChatPerMin ?? 0);
        if (diff !== 0) return diff;
        return (b.maxChatPerMin ?? 0) - (a.maxChatPerMin ?? 0);
      }
      if (archiveMetric === 'timestamps') {
        const diff = (b.timestampCount ?? 0) - (a.timestampCount ?? 0);
        if (diff !== 0) return diff;
        return (b.maxChatPerMin ?? 0) - (a.maxChatPerMin ?? 0);
      }
      const diff = (b.maxChatPerMin ?? 0) - (a.maxChatPerMin ?? 0);
      if (diff !== 0) return diff;
      return (b.avgChatPerMin ?? 0) - (a.avgChatPerMin ?? 0);
    });

    return sorted.slice(0, 10);
  }, [archives, archiveMetric]);

  const topTsBarValue = Math.max(1, rankedTimestamps[0]?.barValue ?? 1);
  const topArchiveBarValue = Math.max(
    1,
    rankedArchives.length > 0
      ? archiveMetric === 'peak'
        ? rankedArchives[0].maxChatPerMin ?? 1
        : archiveMetric === 'avg'
        ? rankedArchives[0].avgChatPerMin ?? 1
        : rankedArchives[0].timestampCount ?? 1
      : 1
  );

  const handleSelectTsMetric = (mode: TimestampMetricMode) => {
    setTsMetric(mode);
    if (mode === 'multiVotes') {
      onEnsureSearchIndex();
    }
  };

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
              チャットが爆発した名場面や、神回アーカイブのランキングをすぐ再生できます！
            </p>
          </div>
        </div>

        {/* 2部門切替（押しやすい大きめスイッチ） */}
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

        {/* 部門ごとの並び替え軸 */}
        {department === 'timestamps' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <p className="text-[11px] sm:text-xs text-nico-navy/70">
              {tsMetric === 'chatPeak'
                ? 'チャットが一気に爆発した「名場面ピンポイント」TOP10（1配信1枠・歌系除外）'
                : '複数の視聴者が同じ瞬間に見どころ登録した「共感シーン」TOP10（1配信1枠・歌系除外）'}
            </p>
            <div
              role="group"
              aria-label="タイムスタンプ部門の集計軸"
              className="inline-flex items-center rounded-lg bg-nico-main/60 border border-nico-navy/12 p-0.5 text-[11px] shrink-0"
            >
              <button
                type="button"
                onClick={() => handleSelectTsMetric('chatPeak')}
                aria-pressed={tsMetric === 'chatPeak'}
                className={`px-2.5 py-1 rounded-md font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  tsMetric === 'chatPeak'
                    ? 'nico-btn-sub bg-nico-sub text-nico-navy'
                    : 'text-nico-navy/70 hover:text-nico-navy'
                }`}
              >
                🔥 チャット爆発
              </button>
              <button
                type="button"
                onClick={() => handleSelectTsMetric('multiVotes')}
                aria-pressed={tsMetric === 'multiVotes'}
                className={`px-2.5 py-1 rounded-md font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  tsMetric === 'multiVotes'
                    ? 'nico-btn-sub bg-nico-sub text-nico-navy'
                    : 'text-nico-navy/70 hover:text-nico-navy'
                }`}
              >
                👥 みんなの注目
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <p className="text-[11px] sm:text-xs text-nico-navy/70">
              {archiveMetric === 'peak'
                ? '1分あたりの最大チャット数（瞬間風速）が高かった配信 TOP10'
                : archiveMetric === 'avg'
                ? '配信全体を通してずっとチャット熱量が高かった配信 TOP10'
                : '見どころ（タイムスタンプ）がたくさん集まった名作配信 TOP10'}
            </p>
            <div
              role="group"
              aria-label="アーカイブ全体部門の集計軸"
              className="inline-flex items-center rounded-lg bg-nico-main/60 border border-nico-navy/12 p-0.5 text-[11px] shrink-0"
            >
              <button
                type="button"
                onClick={() => setArchiveMetric('peak')}
                aria-pressed={archiveMetric === 'peak'}
                className={`px-2.5 py-1 rounded-md font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  archiveMetric === 'peak'
                    ? 'nico-btn-sub bg-nico-sub text-nico-navy'
                    : 'text-nico-navy/70 hover:text-nico-navy'
                }`}
              >
                🔥 瞬間風速
              </button>
              <button
                type="button"
                onClick={() => setArchiveMetric('avg')}
                aria-pressed={archiveMetric === 'avg'}
                className={`px-2.5 py-1 rounded-md font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  archiveMetric === 'avg'
                    ? 'nico-btn-sub bg-nico-sub text-nico-navy'
                    : 'text-nico-navy/70 hover:text-nico-navy'
                }`}
              >
                💬 平均熱量
              </button>
              <button
                type="button"
                onClick={() => setArchiveMetric('timestamps')}
                aria-pressed={archiveMetric === 'timestamps'}
                className={`px-2.5 py-1 rounded-md font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  archiveMetric === 'timestamps'
                    ? 'nico-btn-sub bg-nico-sub text-nico-navy'
                    : 'text-nico-navy/70 hover:text-nico-navy'
                }`}
              >
                ⚡ 見どころ数
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ランキング本体 */}
      {department === 'timestamps' ? (
        tsMetric === 'multiVotes' &&
        isLoadingSearchIndex &&
        rankedTimestamps.length === 0 ? (
          <div className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl p-8 text-center text-xs sm:text-sm text-nico-navy/70">
            名場面データを集計中...
          </div>
        ) : (
          <ol className="space-y-2.5">
            {rankedTimestamps.map((row, idx) => {
              const rank = idx + 1;
              const widthPercent = Math.max(
                10,
                Math.round((row.barValue / topTsBarValue) * 100)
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
                            {tsMetric === 'chatPeak'
                              ? `🔥 ${row.chatPeak}件/分`
                              : `👥 ${row.voteCount}人が登録`}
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
        )
      ) : (
        <ol className="space-y-2.5">
          {rankedArchives.map((item, idx) => {
            const rank = idx + 1;
            const value =
              archiveMetric === 'peak'
                ? item.maxChatPerMin ?? 0
                : archiveMetric === 'avg'
                ? item.avgChatPerMin ?? 0
                : item.timestampCount ?? 0;
            const widthPercent = Math.max(
              10,
              Math.round((value / topArchiveBarValue) * 100)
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
                          {(item.maxChatPerMin ?? 0) > 0 && (
                            <span>最大 {item.maxChatPerMin}件/分</span>
                          )}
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
                          {archiveMetric === 'peak'
                            ? `🔥 ${value}件/分`
                            : archiveMetric === 'avg'
                            ? `💬 平均 ${value}件/分`
                            : `⚡ 見どころ ${value}件`}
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
