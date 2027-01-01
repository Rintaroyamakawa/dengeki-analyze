'use client';

import { useMemo, useState } from 'react';
import { formatPublishedDate } from '@/lib/format';
import type { ArchiveItem } from '@/types/archive';

type GlobalChatMetricMode = 'peak' | 'avg';

type GlobalHeatRankingPanelProps = {
  archives: ArchiveItem[];
  activeVideoId?: string | null;
  onSelectArchive: (videoId: string) => void;
  onPlayClip: (clip: {
    videoId: string;
    videoTitle: string;
    time: string;
    seconds: number;
    label: string;
  }) => void;
};

export default function GlobalHeatRankingPanel({
  archives,
  activeVideoId,
  onSelectArchive,
  onPlayClip,
}: GlobalHeatRankingPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [metricMode, setMetricMode] = useState<GlobalChatMetricMode>('peak');

  const measuredCount = useMemo(
    () => archives.filter((a) => (a.maxChatPerMin ?? 0) > 0).length,
    [archives]
  );

  const rankedItems = useMemo(() => {
    if (!isOpen) return [];
    const eligible = archives.filter((a) =>
      metricMode === 'peak'
        ? (a.maxChatPerMin ?? 0) > 0
        : (a.avgChatPerMin ?? 0) > 0
    );

    const sorted = [...eligible].sort((a, b) => {
      if (metricMode === 'avg') {
        const diff = (b.avgChatPerMin ?? 0) - (a.avgChatPerMin ?? 0);
        if (diff !== 0) return diff;
        return (b.maxChatPerMin ?? 0) - (a.maxChatPerMin ?? 0);
      }
      const diff = (b.maxChatPerMin ?? 0) - (a.maxChatPerMin ?? 0);
      if (diff !== 0) return diff;
      return (b.avgChatPerMin ?? 0) - (a.avgChatPerMin ?? 0);
    });

    return sorted.slice(0, 10);
  }, [archives, isOpen, metricMode]);

  if (measuredCount < 2) return null;

  const topValue = Math.max(
    1,
    rankedItems.length > 0
      ? metricMode === 'peak'
        ? rankedItems[0].maxChatPerMin ?? 1
        : rankedItems[0].avgChatPerMin ?? 1
      : 1
  );

  return (
    <section
      aria-label="全配信 盛り上がりランキング"
      className="nico-panel bg-nico-base border border-nico-navy/15 rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-xs space-y-3"
    >
      {/* ヘッダー（デフォルト閉じた状態の省スペース1行バー） */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
        >
          <span className="font-heading font-normal text-sm text-nico-navy flex items-center gap-1.5 shrink-0 group-hover:text-nico-teal transition-colors">
            <span className="nico-emoji" aria-hidden="true">
              🏆
            </span>
            <span>全配信 盛り上がりランキング</span>
          </span>
          <span className="font-mono tabular-nums text-[10px] font-bold bg-nico-main/80 text-nico-navy/75 border border-nico-navy/10 px-2 py-0.5 rounded-full shrink-0">
            全{measuredCount}配信
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {isOpen && (
            <div
              role="group"
              aria-label="集計指標の切替"
              className="inline-flex items-center rounded-lg bg-nico-main/60 border border-nico-navy/12 p-0.5 text-[11px]"
            >
              <button
                type="button"
                onClick={() => setMetricMode('peak')}
                aria-pressed={metricMode === 'peak'}
                className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  metricMode === 'peak'
                    ? 'nico-btn-sub bg-nico-sub text-nico-navy shadow-2xs'
                    : 'text-nico-navy/70 hover:text-nico-navy'
                }`}
              >
                <span className="nico-emoji mr-0.5" aria-hidden="true">
                  🔥
                </span>
                瞬間風速
              </button>
              <button
                type="button"
                onClick={() => setMetricMode('avg')}
                aria-pressed={metricMode === 'avg'}
                className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  metricMode === 'avg'
                    ? 'nico-btn-sub bg-nico-sub text-nico-navy shadow-2xs'
                    : 'text-nico-navy/70 hover:text-nico-navy'
                }`}
              >
                <span className="nico-emoji mr-0.5" aria-hidden="true">
                  💬
                </span>
                平均熱量
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            aria-expanded={isOpen}
            className="nico-btn-soft text-[11px] font-bold text-nico-navy/80 hover:text-nico-navy bg-nico-main/60 hover:bg-nico-main border border-nico-navy/12 px-2.5 py-1 rounded-lg cursor-pointer whitespace-nowrap transition-colors"
          >
            {isOpen ? '閉じる ▴' : 'TOP 10 を見る ▾'}
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="space-y-2 pt-1 border-t border-nico-navy/10">
          <p className="text-[11px] text-nico-navy/60">
            {metricMode === 'peak'
              ? 'ライブチャットの最大瞬間風速（1分あたりの最大コメント数）が高い上位10配信です。カードで解析グラフ、名場面チップで該当シーンをすぐ再生できます。'
              : '配信全体を通してのライブチャット平均熱量（1分あたりの平均コメント数）が高い上位10配信です。'}
          </p>

          <ol className="space-y-1.5">
            {rankedItems.map((item, idx) => {
              const rank = idx + 1;
              const value =
                metricMode === 'peak'
                  ? item.maxChatPerMin ?? 0
                  : item.avgChatPerMin ?? 0;
              const barPercent = Math.max(
                8,
                Math.min(100, Math.round((value / topValue) * 100))
              );
              const isSelected = activeVideoId === item.videoId;
              const dateLabel = formatPublishedDate(item.publishedAt);
              const highlight = item.topHighlight;

              const rankBadgeClass =
                rank === 1
                  ? 'bg-nico-sub text-nico-navy ring-1 ring-nico-navy/20 font-black'
                  : rank === 2
                  ? 'bg-nico-teal/18 text-nico-teal border border-nico-teal/35 font-extrabold'
                  : rank === 3
                  ? 'bg-nico-main text-nico-navy border border-nico-navy/20 font-extrabold'
                  : 'bg-nico-main/50 text-nico-navy/70 font-bold';

              return (
                <li
                  key={item.videoId}
                  className={`rounded-lg border p-2 sm:p-2.5 transition-colors ${
                    isSelected
                      ? 'border-nico-sub bg-nico-sub/15 ring-1 ring-nico-sub/50'
                      : 'border-nico-navy/12 bg-nico-base hover:bg-nico-main/35'
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-2.5">
                    <span
                      className={`font-mono tabular-nums text-[11px] w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${rankBadgeClass}`}
                    >
                      {rank}
                    </span>

                    <button
                      type="button"
                      onClick={() => onSelectArchive(item.videoId)}
                      className="w-20 sm:w-24 aspect-video rounded-md overflow-hidden bg-nico-navy/10 border border-nico-navy/12 shrink-0 cursor-pointer relative group"
                      title="クリックして盛り上がりグラフを開く"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`}
                        alt={item.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <button
                        type="button"
                        onClick={() => onSelectArchive(item.videoId)}
                        className="block text-left text-xs sm:text-sm font-bold text-nico-navy hover:text-nico-teal line-clamp-1 cursor-pointer transition-colors"
                      >
                        {item.title}
                      </button>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <div className="flex items-center gap-1.5 min-w-[120px] flex-1 max-w-[220px]">
                          <div className="flex-1 h-2 rounded-full bg-nico-navy/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                rank === 1 ? 'bg-nico-coral' : 'bg-nico-teal'
                              }`}
                              style={{ width: `${barPercent}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums text-[11px] font-extrabold text-nico-navy shrink-0">
                            {metricMode === 'peak'
                              ? `${value}件/分`
                              : `${value.toFixed(1)}件/分`}
                          </span>
                        </div>

                        {dateLabel && (
                          <span className="font-mono tabular-nums text-[10px] text-nico-navy/55 shrink-0">
                            {dateLabel}
                          </span>
                        )}

                        {highlight?.label && (
                          <button
                            type="button"
                            onClick={() =>
                              onPlayClip({
                                videoId: item.videoId,
                                videoTitle: item.title,
                                time: highlight.time,
                                seconds: highlight.seconds,
                                label: highlight.label,
                              })
                            }
                            className="group inline-flex items-center gap-1 max-w-full sm:max-w-[280px] text-[10px] sm:text-[11px] font-bold bg-nico-main/70 hover:bg-nico-sub text-nico-navy hover:text-nico-navy border border-nico-navy/12 px-2 py-0.5 rounded-full cursor-pointer transition-colors"
                            title={`${highlight.time} ${highlight.label} を再生`}
                          >
                            <span className="font-mono tabular-nums text-[#D44E32] dark:text-[#FF8F75] group-hover:text-[#9E2A14] shrink-0">
                              ▶ {highlight.time}
                            </span>
                            <span className="truncate">{highlight.label}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
